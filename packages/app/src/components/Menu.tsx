import { ArrowUpRightIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { cn } from "./ui";

export interface MenuItem {
  readonly label: string;
  readonly icon?: ReactNode;
  readonly run: () => void;
  /** Shows a tick, for choices such as the model or the paragraph style. */
  readonly checked?: boolean;
  readonly hint?: string;
  readonly danger?: boolean;
  readonly disabled?: boolean;
  /** Opens these items in place of the menu (with a way back), instead of running. */
  readonly submenu?: ReadonlyArray<MenuItem | null>;
  /** Opens in a new tab: shows a small arrow. */
  readonly external?: boolean;
}

/** A small menu at a point on screen; closes on any click outside it, a pick, or Escape. */
export function Menu(props: {
  readonly at: { x: number; y: number; alignRight?: boolean; above?: boolean };
  readonly onClose: () => void;
  readonly items: ReadonlyArray<MenuItem | null>;
  readonly width?: number;
}) {
  useEffect(() => {
    const close = () => props.onClose();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && props.onClose();
    window.addEventListener("pointerdown", close);
    window.addEventListener("blur", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("blur", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [props]);
  const [submenu, setSubmenu] = useState<{ label: string; items: ReadonlyArray<MenuItem | null> } | null>(null);
  const items: ReadonlyArray<MenuItem | null> = submenu
    ? [{ label: submenu.label, icon: <ChevronLeftIcon />, run: () => setSubmenu(null) }, null, ...submenu.items]
    : props.items;
  const width = props.width ?? 220;
  const left = props.at.alignRight ? props.at.x - width : props.at.x;
  return (
    <div
      role="menu"
      className="fixed z-50 rounded-xl border border-border bg-popover p-1 shadow-xl shadow-black/10"
      style={{
        left: Math.max(8, Math.min(left, window.innerWidth - width - 8)),
        width,
        ...(props.at.above ? { bottom: window.innerHeight - props.at.y } : { top: props.at.y }),
      }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {items.map((item, index) =>
        item ? (
          <button
            key={index}
            type="button"
            role={item.checked === undefined ? "menuitem" : "menuitemradio"}
            aria-checked={item.checked}
            disabled={item.disabled}
            className={cn(
              "flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] hover:bg-accent disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-muted-foreground",
              item.danger && "text-removed",
            )}
            onClick={() => {
              if (item.submenu) return setSubmenu({ label: item.label, items: item.submenu });
              if (submenu && index === 0) return setSubmenu(null);
              props.onClose();
              item.run();
            }}
          >
            {item.icon}
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            {item.hint ? <span className="text-xs text-muted-foreground">{item.hint}</span> : null}
            {item.checked ? <CheckIcon /> : null}
            {item.submenu ? <ChevronRightIcon /> : null}
            {item.external ? <ArrowUpRightIcon /> : null}
          </button>
        ) : (
          <div key={index} className="my-1 border-t border-border" />
        ),
      )}
    </div>
  );
}

/** A menu that opens from a button: returns the button's click handler and the menu to render. */
export function useMenu(options: { readonly alignRight?: boolean; readonly above?: boolean } = {}) {
  const [at, setAt] = useState<{ x: number; y: number; alignRight?: boolean; above?: boolean } | null>(null);
  const open = (event: { currentTarget: HTMLElement }) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setAt(
      at
        ? null
        : {
            x: options.alignRight ? rect.right : rect.left,
            y: options.above ? rect.top - 4 : rect.bottom + 4,
            ...options,
          },
    );
  };
  const render = (items: ReadonlyArray<MenuItem | null>, width?: number) =>
    at ? <Menu at={at} items={items} width={width} onClose={() => setAt(null)} /> : null;
  return { open, render, isOpen: at !== null };
}
