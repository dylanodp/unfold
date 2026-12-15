import type { ButtonHTMLAttributes, ReactNode } from "react";

export const cn = (...classes: Array<string | false | null | undefined>) =>
  classes.filter(Boolean).join(" ");

const BASE =
  "relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border font-medium outline-none transition-[background-color,box-shadow,scale,color] select-none active:not-disabled:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-60 [&_svg]:pointer-events-none [&_svg]:shrink-0";

const VARIANTS = {
  primary:
    "border-primary bg-primary text-primary-foreground shadow-xs shadow-primary/25 inset-shadow-[0_1px_rgb(255_255_255/0.16)] hover:bg-primary/90",
  /** The strongest action on screen, such as "Review & publish": solid foreground colour. */
  solid:
    "border-foreground bg-foreground text-background shadow-xs hover:bg-foreground/88",
  outline:
    "border-input bg-popover text-foreground shadow-xs/5 hover:bg-accent dark:bg-input/30 dark:hover:bg-input/60",
  ghost: "border-transparent text-foreground hover:bg-accent [&_svg]:text-muted-foreground hover:[&_svg]:text-foreground",
  muted: "border-transparent text-muted-foreground hover:bg-accent hover:text-foreground",
  danger: "border-transparent text-muted-foreground hover:bg-removed-bg hover:text-removed",
} as const;

const SIZES = {
  xs: "h-6 rounded-md px-2 text-xs [&_svg]:size-3.5",
  sm: "h-7 rounded-md px-2.5 text-[13px] [&_svg]:size-3.5",
  md: "h-8 px-3 text-sm [&_svg]:size-4",
  icon: "size-7 rounded-md [&_svg]:size-4",
  "icon-xs": "size-6 rounded-md [&_svg]:size-3.5",
} as const;

export function Button({
  variant = "ghost",
  size = "md",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
}) {
  return (
    <button type="button" {...props} className={cn(BASE, VARIANTS[variant], SIZES[size], className)} />
  );
}

export function Kbd(props: { readonly children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-border bg-muted px-1 font-sans text-[11px] text-muted-foreground">
      {props.children}
    </kbd>
  );
}

export function Dialog(props: {
  readonly title: string;
  readonly description?: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  readonly wide?: boolean;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/32 p-4 pt-[12vh] backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") props.onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={props.title}
        className={cn(
          "flex max-h-[76vh] w-full flex-col overflow-hidden rounded-2xl border border-border bg-popover shadow-2xl shadow-black/10",
          props.wide ? "max-w-3xl" : "max-w-md",
        )}
      >
        <div className="px-6 pt-5 pb-3">
          <h2 className="text-base font-semibold tracking-tight">{props.title}</h2>
          {props.description ? (
            <p className="mt-1 text-sm text-muted-foreground">{props.description}</p>
          ) : null}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-5">{props.children}</div>
        {props.footer ? (
          <div className="flex justify-end gap-2 border-t border-border bg-muted px-6 py-3">{props.footer}</div>
        ) : null}
      </div>
    </div>
  );
}

export const inputClass =
  "h-9 w-full rounded-lg border border-input bg-background px-3 text-sm shadow-xs/5 outline-none transition-shadow placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/24 dark:bg-input/30";

/** The bar along the top of each column; all three share one height, like a title bar. */
export function ColumnHeader(props: { readonly children: ReactNode; readonly className?: string }) {
  return (
    <div
      className={cn(
        "flex h-(--topbar-height) shrink-0 items-center gap-1 border-b border-border px-3",
        props.className,
      )}
    >
      {props.children}
    </div>
  );
}

export function EmptyState(props: {
  readonly icon: ReactNode;
  readonly title: string;
  readonly children?: ReactNode;
}) {
  return (
    <div className="m-auto flex max-w-72 flex-col items-center gap-3 p-6 text-center">
      <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground shadow-xs/5 [&_svg]:size-5">
        {props.icon}
      </div>
      <div>
        <p className="text-sm font-medium">{props.title}</p>
        {props.children ? <p className="mt-1 text-[13px] text-muted-foreground">{props.children}</p> : null}
      </div>
    </div>
  );
}
