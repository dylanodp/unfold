import DOMPurify from "dompurify";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { parseDelimited, serializeDelimited } from "../../lib/csv";
import { extensionOf } from "../../lib/paths";
import { cn } from "../ui";

const MAX_ROWS = 5000;

/**
 * A spreadsheet as a table: sticky header, row numbers, sort by a column (view only). Editable
 * tables save back through `onChange` as CSV/TSV; a cell edits on double-click.
 */
export function TableView(props: {
  readonly rows: ReadonlyArray<ReadonlyArray<string>>;
  readonly onChange?: (rows: string[][]) => void;
  readonly caption?: string;
}) {
  const [sort, setSort] = useState<{ column: number; descending: boolean } | null>(null);
  const [editing, setEditing] = useState<{ row: number; column: number } | null>(null);
  const [header = [], ...body] = props.rows;
  const width = Math.max(header.length, ...body.slice(0, 200).map((row) => row.length));
  const indexed = body.slice(0, MAX_ROWS).map((row, index) => ({ row, index }));
  if (sort) {
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
    indexed.sort((a, b) => collator.compare(a.row[sort.column] ?? "", b.row[sort.column] ?? "") * (sort.descending ? -1 : 1));
  }
  const commit = (rowIndex: number, column: number, value: string) => {
    setEditing(null);
    if (!props.onChange) return;
    const next = props.rows.map((row) => [...row]);
    const target = next[rowIndex + 1]!;
    while (target.length <= column) target.push("");
    if (target[column] === value) return;
    target[column] = value;
    props.onChange(next);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-auto" data-table-view>
        <table className="w-max min-w-full border-separate border-spacing-0 text-[13px]">
          <thead className="sticky top-0 z-10">
            <tr>
              <th className="sticky left-0 z-20 w-12 border-r border-b border-border bg-muted px-2 py-1.5 text-right text-[11px] font-normal text-muted-foreground" />
              {Array.from({ length: width }, (_, column) => (
                <th key={column} className="border-r border-b border-border bg-muted px-0 text-left font-semibold">
                  <button
                    type="button"
                    className="flex w-full min-w-24 cursor-pointer items-center gap-1 px-3 py-1.5 hover:bg-accent [&_svg]:size-3"
                    onClick={() =>
                      setSort(sort?.column === column ? (sort.descending ? null : { column, descending: true }) : { column, descending: false })
                    }
                  >
                    <span className="truncate">{header[column] ?? ""}</span>
                    {sort?.column === column ? sort.descending ? <ArrowDownIcon /> : <ArrowUpIcon /> : null}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {indexed.map(({ row, index }) => (
              <tr key={index} className="hover:bg-accent/60">
                <td className="sticky left-0 border-r border-b border-border bg-background px-2 py-1 text-right text-[11px] text-muted-foreground tabular-nums">
                  {index + 1}
                </td>
                {Array.from({ length: width }, (_, column) => {
                  const value = row[column] ?? "";
                  const isEditing = editing?.row === index && editing.column === column;
                  return (
                    <td
                      key={column}
                      className={cn("max-w-96 border-r border-b border-border px-3 py-1 align-top", props.onChange && "cursor-cell")}
                      onDoubleClick={() => props.onChange && setEditing({ row: index, column })}
                    >
                      {isEditing ? (
                        <input
                          autoFocus
                          defaultValue={value}
                          className="w-full min-w-24 rounded border border-ring bg-background px-1 outline-none"
                          onBlur={(event) => commit(index, column, event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") commit(index, column, event.currentTarget.value);
                            if (event.key === "Escape") setEditing(null);
                          }}
                        />
                      ) : (
                        <span className={cn("block truncate", /^-?[\d,.]+%?$/.test(value) && "text-right tabular-nums")} title={value}>
                          {value}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex h-9 shrink-0 items-center gap-3 border-t border-border px-4 text-xs text-muted-foreground">
        <span className="flex-1">
          {props.caption ? `${props.caption} · ` : ""}
          {body.length.toLocaleString()} rows · {width} columns
          {body.length > MAX_ROWS ? ` · showing the first ${MAX_ROWS.toLocaleString()}` : ""}
          {props.onChange ? " · double-click a cell to edit" : ""}
        </span>
        {props.onChange ? (
          <button
            type="button"
            className="flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 hover:bg-accent hover:text-foreground [&_svg]:size-3.5"
            onClick={() => props.onChange?.([...props.rows.map((row) => [...row]), Array.from({ length: width }, () => "")])}
          >
            <PlusIcon />
            Add row
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** CSV or TSV text as a table; editable when `onChange` is given. */
export function DelimitedView(props: { readonly path: string; readonly text: string; readonly onChange?: (text: string) => void }) {
  const delimiter = extensionOf(props.path) === "tsv" ? "\t" : ",";
  const rows = parseDelimited(props.text, delimiter);
  return (
    <TableView
      rows={rows}
      {...(props.onChange ? { onChange: (next: string[][]) => props.onChange!(serializeDelimited(next, delimiter)) } : {})}
    />
  );
}

/** An Excel workbook, read-only, one sheet at a time. */
export function ExcelView(props: { readonly url: string }) {
  const [sheets, setSheets] = useState<{ name: string; rows: string[][] }[] | null>(null);
  const [current, setCurrent] = useState(0);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { default: readXlsxFile } = await import("read-excel-file/browser");
        const blob = await (await fetch(props.url)).blob();
        const workbook = await readXlsxFile(blob);
        if (cancelled) return;
        setSheets(
          workbook.map((sheet) => ({
            name: sheet.sheet,
            rows: sheet.data.map((row) =>
              row.map((cell: unknown) =>
                cell === null || cell === undefined ? "" : cell instanceof Date ? cell.toLocaleDateString() : String(cell),
              ),
            ),
          })),
        );
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "This workbook could not be read.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [props.url]);
  if (error) return <p className="p-8 text-sm text-removed">{error}</p>;
  if (!sheets) return <p className="p-8 text-sm text-muted-foreground">Opening workbook…</p>;
  const sheet = sheets[Math.min(current, sheets.length - 1)];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {sheets.length > 1 ? (
        <div className="flex h-9 shrink-0 items-center gap-1 overflow-x-auto border-b border-border px-3">
          {sheets.map((entry, index) => (
            <button
              key={entry.name}
              type="button"
              onClick={() => setCurrent(index)}
              className={cn(
                "h-6 shrink-0 cursor-pointer rounded-md px-2 text-xs",
                index === current ? "bg-card font-medium shadow-xs/5 ring-1 ring-border" : "text-muted-foreground hover:bg-accent",
              )}
            >
              {entry.name}
            </button>
          ))}
        </div>
      ) : null}
      {sheet ? <TableView key={sheet.name} rows={sheet.rows} caption={sheet.name} /> : <p className="p-8 text-sm text-muted-foreground">This workbook is empty.</p>}
    </div>
  );
}

/** A Word document converted to clean HTML (headings, lists, tables, images), read-only. */
export function WordView(props: { readonly url: string }) {
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const mammoth = await import("mammoth/mammoth.browser");
        const arrayBuffer = await (await fetch(props.url)).arrayBuffer();
        const result = await mammoth.convertToHtml({ arrayBuffer });
        if (!cancelled) setHtml(DOMPurify.sanitize(result.value));
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "This document could not be read.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [props.url]);
  if (error) return <p className="p-8 text-sm text-removed">{error}</p>;
  if (html === null) return <p className="p-8 text-sm text-muted-foreground">Opening document…</p>;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-muted px-4 py-8">
      <article
        className="doc mx-auto max-w-3xl rounded-lg bg-card px-12 py-14 shadow-sm ring-1 ring-border"
        // Sanitized above.
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
