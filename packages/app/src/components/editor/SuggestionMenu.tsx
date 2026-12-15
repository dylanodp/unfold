import { Extension, type Editor, type Range } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { Suggestion } from "@tiptap/suggestion";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";

import { cn } from "../ui";

export interface SuggestionItem {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly icon?: ReactNode;
  readonly group?: string;
  readonly run: (editor: Editor, range: Range) => void;
}

interface MenuState {
  readonly items: ReadonlyArray<SuggestionItem>;
  readonly rect: DOMRect | null;
  readonly selected: number;
  readonly choose: (item: SuggestionItem) => void;
  readonly empty: string;
}

/** Connects TipTap's suggestion plugin (outside React) to the popup (inside React). */
export class MenuBridge {
  private state: MenuState | null = null;
  private readonly listeners = new Set<() => void>();
  readonly get = () => this.state;
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  set(next: MenuState | null) {
    this.state = next;
    for (const listener of this.listeners) listener();
  }
  select(index: number) {
    if (this.state) this.set({ ...this.state, selected: index });
  }
  onKeyDown(event: KeyboardEvent): boolean {
    const state = this.state;
    if (!state) return false;
    const count = state.items.length;
    if (event.key === "ArrowDown" && count) this.select((state.selected + 1) % count);
    else if (event.key === "ArrowUp" && count) this.select((state.selected - 1 + count) % count);
    else if (event.key === "Enter" || event.key === "Tab") {
      const item = state.items[state.selected];
      if (!item) return false;
      state.choose(item);
    } else if (event.key === "Escape") this.set(null);
    else return false;
    return true;
  }
}

/** A TipTap extension that opens the shared popup when `char` is typed. */
export function suggestionExtension(options: {
  readonly name: string;
  readonly char: string;
  readonly bridge: MenuBridge;
  readonly items: (query: string) => SuggestionItem[];
  readonly empty: string;
  readonly allowSpaces?: boolean;
}) {
  return Extension.create({
    name: options.name,
    addProseMirrorPlugins() {
      return [
        Suggestion<SuggestionItem, SuggestionItem>({
          editor: this.editor,
          pluginKey: new PluginKey(options.name),
          char: options.char,
          allowSpaces: options.allowSpaces ?? false,
          allowedPrefixes: null,
          items: ({ query }) => options.items(query),
          command: ({ editor, range, props }) => props.run(editor, range),
          render: () => {
            const show = (props: { items: SuggestionItem[]; clientRect?: (() => DOMRect | null) | null; command: (item: SuggestionItem) => void }) =>
              options.bridge.set({ items: props.items, rect: props.clientRect?.() ?? null, selected: 0, choose: props.command, empty: options.empty });
            return {
              onStart: show,
              onUpdate: show,
              onKeyDown: ({ event }) => options.bridge.onKeyDown(event),
              onExit: () => options.bridge.set(null),
            };
          },
        }),
      ];
    },
  });
}

/** The popup under the cursor: items grouped, arrow keys and Enter to choose. */
export function SuggestionPopup(props: { readonly bridge: MenuBridge }) {
  const state = useSyncExternalStore(props.bridge.subscribe, props.bridge.get);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, [state?.selected]);
  if (!state?.rect) return null;
  const top = Math.min(state.rect.bottom + 6, window.innerHeight - 320);
  const left = Math.min(state.rect.left, window.innerWidth - 300);
  let lastGroup: string | undefined;
  return (
    <div
      ref={listRef}
      role="listbox"
      className="fixed z-50 max-h-80 w-72 overflow-y-auto rounded-xl border border-border bg-popover p-1 shadow-xl shadow-black/10"
      style={{ top, left }}
      onMouseDown={(event) => event.preventDefault()}
    >
      {state.items.length === 0 ? <p className="px-2.5 py-2 text-[13px] text-muted-foreground">{state.empty}</p> : null}
      {state.items.map((item, index) => {
        const heading = item.group && item.group !== lastGroup ? item.group : null;
        lastGroup = item.group;
        return (
          <div key={item.id}>
            {heading ? <p className="px-2.5 pt-2 pb-1 text-[11px] font-medium text-muted-foreground">{heading}</p> : null}
            <button
              type="button"
              role="option"
              aria-selected={index === state.selected}
              onMouseEnter={() => props.bridge.select(index)}
              onClick={() => state.choose(item)}
              className={cn(
                "flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground",
                index === state.selected && "bg-accent",
              )}
            >
              {item.icon}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px]">{item.label}</span>
                {item.hint ? <span className="block truncate text-[11px] text-muted-foreground">{item.hint}</span> : null}
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
