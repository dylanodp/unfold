import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import {
  BoldIcon,
  FileTextIcon,
  ImageIcon,
  LayoutTemplateIcon,
  LinkIcon,
  MinusIcon,
  PilcrowIcon,
  SquareCodeIcon,
  CodeIcon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  ItalicIcon,
  ListChecksIcon,
  ListIcon,
  ListOrderedIcon,
  ChevronDownIcon,
  PlusIcon,
  SparklesIcon,
  QuoteIcon,
  StrikethroughIcon,
  TableIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { displayName } from "../lib/documents";
import { relativeHref } from "../lib/links";
import { documentExtensions } from "../lib/markdownExtensions";
import { TEMPLATES } from "../lib/templates";
import { MenuBridge, suggestionExtension, SuggestionPopup, type SuggestionItem } from "./editor/SuggestionMenu";
import { Button, cn } from "./ui";
import { useMenu } from "./Menu";
import { askAgent } from "../lib/events";
import { FileKindIcon } from "./FileIcon";

const matches = (query: string, ...texts: ReadonlyArray<string | undefined>) => {
  const wanted = query.toLowerCase().trim();
  return !wanted || texts.some((text) => text?.toLowerCase().includes(wanted));
};

const pickImage = () =>
  new Promise<File | null>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });


function ToolbarButton(props: {
  readonly label: string;
  readonly active?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <Button
      variant="muted"
      size="icon"
      aria-label={props.label}
      title={props.label}
      aria-pressed={props.active}
      className={cn("size-8 text-foreground/80", props.active && "bg-accent text-foreground")}
      // Keep the selection in the document while clicking the toolbar.
      onMouseDown={(event) => event.preventDefault()}
      onClick={props.onClick}
    >
      {props.children}
    </Button>
  );
}

/** Link the selection to a page in this workspace (searched by name) or to a web address. */
function LinkPopover(props: {
  readonly editor: Editor;
  readonly at: { x: number; y: number };
  readonly path: string;
  readonly documents: ReadonlyArray<string>;
  readonly onClose: () => void;
}) {
  const { editor } = props;
  const existing = (editor.getAttributes("link").href as string | undefined) ?? "";
  const [query, setQuery] = useState(existing);
  const [highlighted, setHighlighted] = useState(0);
  const looksLikeUrl = /^(https?:\/\/|mailto:|www\.)/i.test(query.trim()) || /^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(query.trim());
  const pages = looksLikeUrl
    ? []
    : props.documents.filter((doc) => doc !== props.path && matches(query, displayName(doc), doc)).slice(0, 6);
  useEffect(() => {
    const close = () => props.onClose();
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [props]);
  const apply = (href: string, label: string) => {
    const chain = editor.chain().focus();
    if (editor.state.selection.empty && !editor.isActive("link")) {
      chain.insertContent([{ type: "text", text: label, marks: [{ type: "link", attrs: { href } }] }, { type: "text", text: " " }]).run();
    } else {
      chain.extendMarkRange("link").setLink({ href }).run();
    }
    props.onClose();
  };
  const applyUrl = () => {
    const raw = query.trim();
    if (!raw) return;
    const href = /^www\./i.test(raw) ? `https://${raw}` : raw;
    apply(href, raw);
  };
  return (
    <div
      className="fixed z-50 w-80 rounded-xl border border-border bg-popover p-1.5 shadow-xl shadow-black/10"
      style={{ left: Math.max(8, Math.min(props.at.x, window.innerWidth - 328)), top: props.at.y }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <input
        autoFocus
        className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-[13px] outline-none focus:border-ring"
        placeholder="Search pages or paste a link"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setHighlighted(0);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") props.onClose();
          else if (event.key === "ArrowDown") {
            event.preventDefault();
            setHighlighted((n) => Math.min(n + 1, Math.max(pages.length - 1, 0)));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setHighlighted((n) => Math.max(n - 1, 0));
          } else if (event.key === "Enter") {
            event.preventDefault();
            const page = pages[highlighted];
            if (page) apply(relativeHref(props.path, page), displayName(page));
            else applyUrl();
          }
        }}
        aria-label="Link to"
      />
      {pages.length > 0 ? (
        <div className="mt-1 flex flex-col" role="listbox" aria-label="Pages">
          {pages.map((page, index) => (
            <button
              key={page}
              type="button"
              role="option"
              aria-selected={index === highlighted}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px]",
                index === highlighted ? "bg-accent" : "hover:bg-accent",
              )}
              onMouseEnter={() => setHighlighted(index)}
              onClick={() => apply(relativeHref(props.path, page), displayName(page))}
            >
              <FileKindIcon path={page} />
              <span className="min-w-0 flex-1 truncate">{displayName(page)}</span>
              <span className="max-w-28 truncate text-xs text-muted-foreground">{page}</span>
            </button>
          ))}
        </div>
      ) : query.trim() ? (
        <button
          type="button"
          className="mt-1 flex w-full cursor-pointer items-center gap-2 rounded-md bg-accent px-2 py-1.5 text-left text-[13px]"
          onClick={applyUrl}
        >
          <LinkIcon className="size-3.5 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate">Link to {query.trim()}</span>
        </button>
      ) : (
        <p className="px-2 py-1.5 text-xs text-muted-foreground">Type a page name, or paste a web address.</p>
      )}
      {existing ? (
        <div className="mt-1 border-t border-border pt-1">
          <button
            type="button"
            className="w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-[13px] text-removed hover:bg-removed-bg"
            onClick={() => {
              editor.chain().focus().extendMarkRange("link").unsetLink().run();
              props.onClose();
            }}
          >
            Remove link
          </button>
        </div>
      ) : null}
    </div>
  );
}

const Divider = () => <span className="mx-1.5 h-5 w-px bg-border" aria-hidden />;

function FormattingToolbar(props: {
  readonly editor: Editor;
  readonly onInsertImage: (() => void) | null;
  readonly path: string;
  readonly documents: ReadonlyArray<string>;
}) {
  const { editor } = props;
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      h1: current.isActive("heading", { level: 1 }),
      h2: current.isActive("heading", { level: 2 }),
      h3: current.isActive("heading", { level: 3 }),
      quote: current.isActive("blockquote"),
      codeBlock: current.isActive("codeBlock"),
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      strike: current.isActive("strike"),
      link: current.isActive("link"),
      bullet: current.isActive("bulletList"),
      task: current.isActive("taskList"),
    }),
  });
  const chain = () => editor.chain().focus();
  const styleMenu = useMenu();
  const insertMenu = useMenu();
  const style = state.h1 ? "Heading 1" : state.h2 ? "Heading 2" : state.h3 ? "Heading 3" : state.quote ? "Quote" : state.codeBlock ? "Code" : "Paragraph";
  const [linkAt, setLinkAt] = useState<{ x: number; y: number } | null>(null);
  return (
    <div className="sticky top-0 z-10 bg-background px-10 pb-2 @max-2xl:px-4">
      <div
        className="flex items-center gap-0.5 overflow-x-auto rounded-xl border border-border bg-card p-1 shadow-xs/5 [scrollbar-width:none]"
        role="toolbar"
        aria-label="Formatting"
      >
        <Button
          variant="muted"
          size="sm"
          className="h-8 gap-1 px-2.5 text-[13.5px] text-foreground"
          onMouseDown={(event) => event.preventDefault()}
          onClick={styleMenu.open}
          aria-label={`Text style: ${style}`}
        >
          {style}
          <ChevronDownIcon className="size-3! text-muted-foreground" />
        </Button>
        {styleMenu.render(
          [
            { label: "Paragraph", icon: <PilcrowIcon />, checked: style === "Paragraph", run: () => chain().setParagraph().run() },
            { label: "Heading 1", icon: <Heading1Icon />, checked: state.h1, run: () => chain().setHeading({ level: 1 }).run() },
            { label: "Heading 2", icon: <Heading2Icon />, checked: state.h2, run: () => chain().setHeading({ level: 2 }).run() },
            { label: "Heading 3", icon: <Heading3Icon />, checked: state.h3, run: () => chain().setHeading({ level: 3 }).run() },
            { label: "Quote", icon: <QuoteIcon />, checked: state.quote, run: () => chain().toggleBlockquote().run() },
            { label: "Code", icon: <SquareCodeIcon />, checked: state.codeBlock, run: () => chain().toggleCodeBlock().run() },
          ],
          200,
        )}
        <Divider />
        <ToolbarButton label="Bold" active={state.bold} onClick={() => chain().toggleBold().run()}>
          <BoldIcon />
        </ToolbarButton>
        <ToolbarButton label="Italic" active={state.italic} onClick={() => chain().toggleItalic().run()}>
          <ItalicIcon />
        </ToolbarButton>
        <ToolbarButton label="Strikethrough" active={state.strike} onClick={() => chain().toggleStrike().run()}>
          <StrikethroughIcon />
        </ToolbarButton>
        <span
          className="contents"
          onClickCapture={(event) => {
            const rect = (event.target as HTMLElement).closest("button")?.getBoundingClientRect();
            if (rect) setLinkAt(linkAt ? null : { x: rect.left, y: rect.bottom + 6 });
          }}
        >
          <ToolbarButton label={state.link ? "Edit link" : "Link"} active={state.link} onClick={() => undefined}>
            <LinkIcon />
          </ToolbarButton>
        </span>
        {linkAt ? (
          <LinkPopover editor={editor} at={linkAt} path={props.path} documents={props.documents} onClose={() => setLinkAt(null)} />
        ) : null}
        <Divider />
        <ToolbarButton label="Bulleted list" active={state.bullet} onClick={() => chain().toggleBulletList().run()}>
          <ListIcon />
        </ToolbarButton>
        <ToolbarButton label="Checklist" active={state.task} onClick={() => chain().toggleTaskList().run()}>
          <ListChecksIcon />
        </ToolbarButton>
        <Divider />
        <Button
          variant="muted"
          size="sm"
          className="h-8 gap-1.5 px-2.5 text-[13.5px] text-foreground"
          onMouseDown={(event) => event.preventDefault()}
          onClick={insertMenu.open}
        >
          <PlusIcon />
          <span className="@max-3xl:hidden">Insert</span>
        </Button>
        {insertMenu.render(
          [
            { label: "Numbered list", icon: <ListOrderedIcon />, run: () => chain().toggleOrderedList().run() },
            { label: "Table", icon: <TableIcon />, run: () => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
            ...(props.onInsertImage ? [{ label: "Image", icon: <ImageIcon />, run: props.onInsertImage }] : []),
            { label: "Divider", icon: <MinusIcon />, run: () => chain().setHorizontalRule().run() },
            { label: "Code block", icon: <SquareCodeIcon />, run: () => chain().toggleCodeBlock().run() },
            { label: "Inline code", icon: <CodeIcon />, run: () => chain().toggleCode().run() },
            null,
            { label: "Link to a page", icon: <FileTextIcon />, hint: "[[", run: () => chain().insertContent("[[").run() },
            { label: "Template…", icon: <LayoutTemplateIcon />, hint: "/", run: () => chain().insertContent("/").run() },
          ],
          230,
        )}
        <span className="flex-1" />
        <Button
          variant="muted"
          size="sm"
          className="h-8 gap-1.5 bg-primary/8 px-3 text-[13.5px] text-primary hover:bg-primary/14 hover:text-primary @max-3xl:px-2"
          onClick={askAgent}
          aria-label="Ask agent"
          title="Ask agent"
        >
          <SparklesIcon />
          <span className="@max-3xl:hidden">Ask agent</span>
        </Button>
      </div>
    </div>
  );
}

/**
 * Notion-style editing for a Markdown file. Markdown stays the source of truth: every edit is
 * serialized back to Markdown and saved through the caller; outside changes replace the content.
 */
export function RichMarkdownEditor(props: {
  readonly contents: string;
  readonly onChange: (markdown: string) => void;
  readonly autoFocus?: boolean;
  /** The document's path, for relative links and images. */
  readonly path: string;
  /** Other documents, for `[[` links. */
  readonly documents?: ReadonlyArray<string>;
  readonly resolveImage?: (src: string) => Promise<string | null>;
  /** Saves a pasted or dropped image next to the document; returns the `src` to write. */
  readonly uploadImage?: (file: File) => Promise<string | null>;
  /** Shown above the document, scrolling with it (the properties panel). */
  readonly header?: ReactNode;
}) {
  const liveRef = useRef(props);
  liveRef.current = props;
  const bridge = useMemo(() => new MenuBridge(), []);
  const insertImageRef = useRef<(editor: Editor, file: File, position?: number) => Promise<void>>(async () => undefined);
  const extensions = useMemo(() => {
    const insertImage = async (editor: Editor, file: File, position?: number) => {
      const src = await liveRef.current.uploadImage?.(file);
      if (!src) return;
      const image = { type: "image", attrs: { src, alt: file.name.replace(/\.[^.]+$/, "") } };
      const chain = editor.chain().focus();
      (position === undefined ? chain.insertContent(image) : chain.insertContentAt(position, image)).run();
    };
    insertImageRef.current = insertImage;
    const block = (id: string, label: string, hint: string, icon: ReactNode, run: (editor: Editor) => void): SuggestionItem => ({
      id,
      label,
      hint,
      icon,
      group: "Blocks",
      run: (editor, range) => {
        editor.chain().focus().deleteRange(range).run();
        run(editor);
      },
    });
    const slashItems = (query: string): SuggestionItem[] =>
      [
        block("text", "Text", "Plain paragraph", <PilcrowIcon />, (e) => e.chain().setParagraph().run()),
        block("h1", "Heading 1", "Page title", <Heading1Icon />, (e) => e.chain().toggleHeading({ level: 1 }).run()),
        block("h2", "Heading 2", "Section", <Heading2Icon />, (e) => e.chain().toggleHeading({ level: 2 }).run()),
        block("h3", "Heading 3", "Subsection", <Heading3Icon />, (e) => e.chain().toggleHeading({ level: 3 }).run()),
        block("bullet", "Bulleted list", "", <ListIcon />, (e) => e.chain().toggleBulletList().run()),
        block("ordered", "Numbered list", "", <ListOrderedIcon />, (e) => e.chain().toggleOrderedList().run()),
        block("task", "Checklist", "To-dos with checkboxes", <ListChecksIcon />, (e) => e.chain().toggleTaskList().run()),
        block("quote", "Quote", "", <QuoteIcon />, (e) => e.chain().toggleBlockquote().run()),
        block("code", "Code block", "", <SquareCodeIcon />, (e) => e.chain().toggleCodeBlock().run()),
        block("table", "Table", "3 × 3 with a header row", <TableIcon />, (e) => e.chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()),
        block("divider", "Divider", "", <MinusIcon />, (e) => e.chain().setHorizontalRule().run()),
        ...(liveRef.current.uploadImage
          ? [block("image", "Image", "Upload from your device", <ImageIcon />, (e) => void pickImage().then((file) => file && insertImage(e, file)))]
          : []),
        block("link", "Link to a page", "Type [[ to search pages", <LinkIcon />, (e) => e.chain().insertContent("[[").run()),
        ...TEMPLATES.map(
          (template): SuggestionItem => ({
            id: `template-${template.id}`,
            label: template.label,
            hint: template.hint,
            icon: <LayoutTemplateIcon />,
            group: "Templates",
            run: (editor, range) => editor.chain().focus().deleteRange(range).insertContent(template.markdown(), { contentType: "markdown" }).run(),
          }),
        ),
      ]
        .filter((item) => matches(query, item.label, item.hint))
        .slice(0, 30);
    const pageItems = (query: string): SuggestionItem[] => {
      const { path, documents = [] } = liveRef.current;
      return documents
        .filter((doc) => doc !== path && matches(query, displayName(doc), doc))
        .slice(0, 12)
        .map((doc) => ({
          id: doc,
          label: displayName(doc),
          hint: doc,
          icon: <FileTextIcon />,
          run: (editor, range) =>
            editor
              .chain()
              .focus()
              .deleteRange(range)
              .insertContent([
                { type: "text", text: displayName(doc), marks: [{ type: "link", attrs: { href: relativeHref(liveRef.current.path, doc) } }] },
                { type: "text", text: " " },
              ])
              .run(),
        }));
    };
    return [
      ...documentExtensions({ resolveImage: (src) => liveRef.current.resolveImage?.(src) ?? Promise.resolve(null) }),
      suggestionExtension({ name: "slashMenu", char: "/", bridge, items: slashItems, empty: "No matching blocks" }),
      suggestionExtension({ name: "pageLinks", char: "[[", bridge, items: pageItems, empty: "No matching pages", allowSpaces: true }),
    ];
  }, [bridge]);
  const imageFiles = (files: FileList | null | undefined) => [...(files ?? [])].filter((file) => file.type.startsWith("image/"));

  // The Markdown this editor last produced or loaded, so an echo of its own save is not reloaded.
  const lastMarkdownRef = useRef(props.contents);
  // Saves land and echo back while the user keeps typing; an echo of any recent version of this
  // editor's own output must not replace newer text.
  const recentOutputRef = useRef<string[]>([props.contents]);
  const onChangeRef = useRef(props.onChange);
  onChangeRef.current = props.onChange;
  const editor = useEditor({
    extensions,
    content: props.contents,
    contentType: "markdown",
    immediatelyRender: true,
    autofocus: props.autoFocus ? "end" : false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      // Images pasted or dropped in are saved next to the document and linked relatively.
      handlePaste: (_view, event) => {
        const files = imageFiles(event.clipboardData?.files);
        if (files.length === 0 || !liveRef.current.uploadImage || !editorRef.current) return false;
        event.preventDefault();
        for (const file of files) void insertImageRef.current(editorRef.current, file);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = imageFiles(event.dataTransfer?.files);
        if (moved || files.length === 0 || !liveRef.current.uploadImage || !editorRef.current) return false;
        event.preventDefault();
        const position = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        for (const file of files) void insertImageRef.current(editorRef.current, file, position);
        return true;
      },
      attributes: {
        class: "doc mx-auto max-w-3xl px-8 pt-8 pb-16 @max-2xl:px-4",
        "aria-label": "Document",
        spellcheck: "true",
      },
    },
    onUpdate: ({ editor: current }) => {
      // One trailing newline, like most editors save.
      const markdown = `${current.getMarkdown().trim()}\n`;
      if (markdown === lastMarkdownRef.current) return;
      lastMarkdownRef.current = markdown;
      recentOutputRef.current = [...recentOutputRef.current.slice(-49), markdown];
      onChangeRef.current(markdown);
    },
  });

  const editorRef = useRef<Editor | null>(null);
  editorRef.current = editor;

  useEffect(() => {
    if (!editor || recentOutputRef.current.includes(props.contents)) return;
    lastMarkdownRef.current = props.contents;
    recentOutputRef.current = [props.contents];
    editor.commands.setContent(props.contents, { contentType: "markdown", emitUpdate: false });
  }, [editor, props.contents]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto" data-rich-markdown-editor>
      {props.header}
      {editor ? (
        <FormattingToolbar
          editor={editor}
          path={props.path}
          documents={props.documents ?? []}
          onInsertImage={props.uploadImage ? () => void pickImage().then((file) => file && editor && insertImageRef.current(editor, file)) : null}
        />
      ) : null}
      <EditorContent editor={editor} className="flex-1" />
      <SuggestionPopup bridge={bridge} />
    </div>
  );
}
