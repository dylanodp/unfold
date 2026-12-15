import { documentCategoryOf, documentIconUrls, type DocumentIconName } from "../lib/fileIcons";
import { cn } from "./ui";

/** Unfold's own icon for a kind of file, in the version for the current theme. */
export function DocumentIcon(props: { readonly name: DocumentIconName; readonly className?: string }) {
  const urls = documentIconUrls(props.name);
  return (
    <span className={cn("flex size-4 shrink-0", props.className)} aria-hidden>
      <img src={urls.light} alt="" draggable={false} className="theme-light-only size-full" />
      <img src={urls.dark} alt="" draggable={false} className="theme-dark-only size-full" />
    </span>
  );
}

/** The Documents-style icon for a file path. */
export const FileKindIcon = (props: { readonly path: string; readonly className?: string }) => (
  <DocumentIcon name={documentCategoryOf(props.path)} className={props.className} />
);
