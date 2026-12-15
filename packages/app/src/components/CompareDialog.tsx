import { useEffect, useState } from "react";

import { parsePatch, unifiedPatch } from "../lib/diff";
import { nameOf } from "../lib/paths";
import { useWorkspace } from "../lib/store";
import type { FileVersion } from "../lib/types";
import { DiffView } from "./DiffView";
import { Dialog, inputClass } from "./ui";

/** "Current" is the text as it is now in this browser, uncommitted edits included. */
const CURRENT = ":current";

const label = (version: FileVersion) =>
  `${new Date(version.date).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })} · ${version.message || "(no message)"}`;

/** Any two versions of a document side by side as a readable diff. */
export function CompareDialog(props: {
  readonly path: string;
  readonly versions: ReadonlyArray<FileVersion>;
  readonly from: string;
  readonly onClose: () => void;
}) {
  const source = useWorkspace((state) => state.source);
  const readFile = useWorkspace((state) => state.readFile);
  const [from, setFrom] = useState(props.from);
  const [to, setTo] = useState(CURRENT);
  const [texts, setTexts] = useState<{ from: string; to: string } | { error: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setTexts(null);
    const read = (ref: string) => (ref === CURRENT ? readFile(props.path) : source!.readTextAt(props.path, ref));
    Promise.all([read(from), read(to)])
      .then(([before, after]) => !cancelled && setTexts({ from: before, to: after }))
      .catch((error: unknown) => !cancelled && setTexts({ error: (error as Error).message }));
    return () => {
      cancelled = true;
    };
  }, [from, to, props.path, readFile, source]);

  const lines = texts && "from" in texts ? parsePatch(unifiedPatch(texts.from, texts.to)) : [];
  const added = lines.filter((line) => line.kind === "added").length;
  const removed = lines.filter((line) => line.kind === "removed").length;
  const select = (value: string, onChange: (value: string) => void, name: string) => (
    <select aria-label={name} value={value} onChange={(event) => onChange(event.target.value)} className={`${inputClass} min-w-0 flex-1`}>
      <option value={CURRENT}>Current (as you have it now)</option>
      {props.versions.map((version) => (
        <option key={version.ref} value={version.ref}>
          {label(version)}
        </option>
      ))}
    </select>
  );

  return (
    <Dialog title={`Compare versions of ${nameOf(props.path)}`} onClose={props.onClose} wide>
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {select(from, setFrom, "From")}
          <span className="text-center text-xs text-muted-foreground">to</span>
          {select(to, setTo, "To")}
        </div>
        <p className="text-xs text-muted-foreground">
          {texts === null ? "Loading…" : "error" in texts ? <span className="text-removed">{texts.error}</span> : lines.length === 0 ? "These versions are the same." : (
            <>
              <span className="text-added">{added} lines added</span> · <span className="text-removed">{removed} removed</span>
            </>
          )}
        </p>
        {lines.length > 0 ? (
          <div className="max-h-[50vh] overflow-y-auto rounded-xl border border-border bg-card">
            <DiffView lines={lines} />
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
