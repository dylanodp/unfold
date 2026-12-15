import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { readProperties, renameProperty, writeProperty, type Property } from "../lib/frontMatter";
import { cn } from "./ui";

const LIST_HINT = /^(tags|aliases|categories|keywords|authors)$/i;

function ValueInput(props: { readonly property: Property; readonly onCommit: (value: string | string[]) => void }) {
  const { property } = props;
  const isList = Array.isArray(property.value);
  const text = isList ? (property.value as string[]).join(", ") : (property.value as string);
  const commit = (raw: string) => {
    const next = isList || LIST_HINT.test(property.key) ? raw.split(",").map((part) => part.trim()).filter(Boolean) : raw;
    if (JSON.stringify(next) !== JSON.stringify(property.value)) props.onCommit(next);
  };
  if (!property.editable) {
    return <span className="truncate font-mono text-xs text-muted-foreground" title="Edit nested values in the Markdown source">{text}</span>;
  }
  if (property.value === "true" || property.value === "false") {
    return (
      <input
        type="checkbox"
        aria-label={property.key}
        className="size-4 cursor-pointer accent-primary"
        checked={property.value === "true"}
        onChange={(event) => props.onCommit(String(event.target.checked))}
      />
    );
  }
  return (
    <input
      key={text}
      defaultValue={text}
      aria-label={property.key}
      placeholder={isList || LIST_HINT.test(property.key) ? "Comma-separated" : "Empty"}
      className="h-7 w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 text-[13px] outline-none hover:border-border focus:border-ring focus:bg-background"
      onBlur={(event) => commit(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );
}

/**
 * The document's YAML front matter as editable properties, like Obsidian's or Notion's. Edits
 * change one key at a time, so the rest of the YAML (order, comments, nested values) is kept.
 */
export function PropertiesPanel(props: { readonly frontMatter: string; readonly onChange: (frontMatter: string | null) => void }) {
  const { properties, error } = readProperties(props.frontMatter);
  const [adding, setAdding] = useState(props.frontMatter.trim() === "");
  const update = (next: string) => props.onChange(next.trim() === "" ? null : next);
  return (
    <section aria-label="Properties" className="mx-auto mt-4 w-full max-w-3xl px-8">
      <div className="rounded-xl border border-border bg-card/60 p-2 shadow-xs/5">
        {error ? <p className="px-2 py-1 text-xs text-removed">The properties can't be read ({error}). Fix them in the Markdown source.</p> : null}
        {properties.map((property) => (
          <div key={property.key} className="group flex items-center gap-2">
            <input
              key={property.key}
              defaultValue={property.key}
              aria-label="Property name"
              className="h-7 w-36 shrink-0 rounded-md border border-transparent bg-transparent px-2 text-[13px] text-muted-foreground outline-none hover:border-border focus:border-ring focus:bg-background"
              onBlur={(event) => {
                const name = event.target.value.trim();
                if (name && name !== property.key) update(renameProperty(props.frontMatter, property.key, name));
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
            <div className="flex min-w-0 flex-1 items-center">
              <ValueInput property={property} onCommit={(value) => update(writeProperty(props.frontMatter, property.key, value))} />
            </div>
            <button
              type="button"
              aria-label={`Remove ${property.key}`}
              className="cursor-pointer rounded p-1 text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-accent hover:text-foreground focus:opacity-100 [&_svg]:size-3.5"
              onClick={() => update(writeProperty(props.frontMatter, property.key, null))}
            >
              <XIcon />
            </button>
          </div>
        ))}
        {adding ? (
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const name = String(data.get("name") ?? "").trim();
              if (!name) return;
              update(writeProperty(props.frontMatter, name, String(data.get("value") ?? "")));
              event.currentTarget.reset();
              setAdding(false);
            }}
          >
            <input name="name" autoFocus placeholder="Name" className="h-7 w-36 shrink-0 rounded-md border border-border bg-background px-2 text-[13px] outline-none focus:border-ring" />
            <input name="value" placeholder="Value" className="h-7 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-[13px] outline-none focus:border-ring" />
            <button type="submit" className="h-7 cursor-pointer rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground">
              Add
            </button>
          </form>
        ) : (
          <button
            type="button"
            className={cn(
              "flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-3.5",
            )}
            onClick={() => setAdding(true)}
          >
            <PlusIcon />
            Add property
          </button>
        )}
      </div>
    </section>
  );
}

/** Properties as a quiet header in the reader: tags as chips, the rest as name and value. */
export function PropertiesSummary(props: { readonly frontMatter: string }) {
  const { properties } = readProperties(props.frontMatter);
  const shown = properties.filter((property) => property.editable && property.key !== "title" && String(property.value) !== "");
  if (shown.length === 0) return null;
  return (
    <dl className="mb-8 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 border-b border-border pb-6 text-[13px]">
      {shown.map((property) => (
        <div key={property.key} className="contents">
          <dt className="text-muted-foreground">{property.key}</dt>
          <dd className="flex min-w-0 flex-wrap gap-1">
            {Array.isArray(property.value)
              ? property.value.map((value) => (
                  <span key={value} className="rounded-full bg-accent px-2 py-px text-xs">
                    {value}
                  </span>
                ))
              : property.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
