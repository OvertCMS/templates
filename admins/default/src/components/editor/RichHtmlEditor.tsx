import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { EditorContent, useEditor, type Editor as TiptapEditor } from "@tiptap/react";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import Highlight from "@tiptap/extension-highlight";
import Link from "@tiptap/extension-link";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { Table } from "@tiptap/extension-table";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import TableRow from "@tiptap/extension-table-row";
import Underline from "@tiptap/extension-underline";
import StarterKit from "@tiptap/starter-kit";
import type { Awareness } from "y-protocols/awareness";
import type * as Y from "yjs";
import {
  Bold,
  Boxes,
  Check,
  ChevronDown,
  Code,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  MoreHorizontal,
  Pilcrow,
  Plus,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  Table as TableIcon,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
  Unlink,
  type LucideIcon,
} from "lucide-react";
import type { BodyPatch, BodyPatchOp, Component, FieldConstraints, MediaAsset } from "@/api/types";
import { CmsBlockDialog } from "@/components/editor/CmsBlockDialog";
import {
  CanonicalImage,
  CanonicalTaskItem,
  CanonicalTaskList,
  canonicalizeEditorHtml,
  CmsBlockExtension,
  countHtmlWords,
} from "@/components/editor/CmsBlockExtension";
import { MediaPickerDialog } from "@/components/media/MediaPickerDialog";
import { Code as CodeChip, ListFrame } from "@/components/patterns";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { SimpleTooltip, TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export interface RichHtmlCollabConfig {
  ydoc: Y.Doc;
  awareness: Awareness;
  fieldKey: string;
  user: { name: string; color: string };
  canEdit: boolean;
  synced?: boolean;
}

export interface RichHtmlEditorProps {
  value: string;
  onChange: (nextHtml: string) => void;
  constraints?: FieldConstraints;
  components: Component[];
  siteSlug: string;
  postTypeSlug: string;
  disabled?: boolean;
  isExistingEntry?: boolean;
  bodyPatches?: BodyPatch[];
  onBodyPatchesChange?: (patches: BodyPatch[]) => void;
  label?: string;
  variant?: "document" | "card";
  /** Document variant: notices rendered between the toolbar and the writing surface. */
  documentBanner?: ReactNode;
  collab?: RichHtmlCollabConfig;
  onFocusField?: () => void;
}

function normalizeCollabColor(color?: string): string {
  if (color && /^#[0-9a-fA-F]{6}$/.test(color)) {
    return color;
  }
  return "#2563EB";
}

type EditorMode = "visual" | "html" | "patches";

interface SlashCommandItem {
  id: string;
  group: "Blocks" | "CMS Blocks";
  title: string;
  description: string;
  keywords: string[];
  icon: LucideIcon;
  action: (ed: TiptapEditor) => void;
}

interface SlashMenuState {
  open: boolean;
  query: string;
  range: { from: number; to: number } | null;
  coords: { top: number; left: number };
  selectedIndex: number;
}

const CLOSED_SLASH_STATE: SlashMenuState = {
  open: false,
  query: "",
  range: null,
  coords: { top: 0, left: 0 },
  selectedIndex: 0,
};

function ToolbarButton({
  active,
  disabled,
  onClick,
  title,
  shortcut,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  title: string;
  shortcut?: string;
  children: React.ReactNode;
}) {
  return (
    <SimpleTooltip content={title} shortcut={shortcut}>
      <Button
        type="button"
        size="icon-sm"
        variant="ghost-muted"
        className={cn("shrink-0", active && "bg-accent text-foreground")}
        onClick={onClick}
        disabled={disabled}
        aria-label={title}
        aria-pressed={active === undefined ? undefined : active}
      >
        {children}
      </Button>
    </SimpleTooltip>
  );
}

function ToolbarDivider() {
  return <Separator orientation="vertical" className="mx-1 h-4 shrink-0" />;
}

function StyleMenuItem({
  icon: Icon,
  label,
  active,
  onSelect,
}: {
  icon: LucideIcon;
  label: string;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <DropdownMenuItem onSelect={onSelect}>
      <Icon />
      <span>{label}</span>
      {active ? <Check className="ml-auto !text-foreground" /> : null}
    </DropdownMenuItem>
  );
}

export function RichHtmlEditor({
  value,
  onChange,
  constraints,
  components,
  siteSlug,
  postTypeSlug,
  disabled = false,
  isExistingEntry = false,
  bodyPatches = [],
  onBodyPatchesChange,
  label,
  variant = "card",
  documentBanner,
  collab,
  onFocusField,
}: RichHtmlEditorProps) {
  const isDocument = variant === "document";
  const uid = useId();

  const [mode, setMode] = useState<EditorMode>("visual");
  const [mediaOpen, setMediaOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkHref, setLinkHref] = useState("");
  const [slashState, setSlashState] = useState<SlashMenuState>(CLOSED_SLASH_STATE);
  const [blockDialog, setBlockDialog] = useState<{
    open: boolean;
    pos: number | null;
    type?: string;
    props?: Record<string, unknown>;
  }>({ open: false, pos: null });

  const editorCanvasRef = useRef<HTMLDivElement | null>(null);
  const slashMenuElRef = useRef<HTMLDivElement | null>(null);

  const disallowH1 = Boolean(constraints?.disallowH1);
  const allowChecklists = Boolean(constraints?.allowChecklists);
  const allowInlineMedia = constraints?.allowInlineMedia !== false;
  const allowedComponentSlugs = useMemo(
    () => constraints?.allowedComponents ?? [],
    [constraints?.allowedComponents],
  );
  const allowedComponents = useMemo(() => {
    if (allowedComponentSlugs.length === 0) return [];
    const set = new Set(allowedComponentSlugs);
    return components.filter((c) => set.has(c.slug));
  }, [components, allowedComponentSlugs]);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const lastEmittedRef = useRef<string>(value || "");

  const headingLevels = useMemo<Array<1 | 2 | 3 | 4>>(
    () => (disallowH1 ? [2, 3, 4] : [1, 2, 3, 4]),
    [disallowH1],
  );

  // Slash command catalog
  const slashCommands = useMemo<SlashCommandItem[]>(() => {
    const items: SlashCommandItem[] = [];

    if (!disallowH1) {
      items.push({
        id: "h1",
        group: "Blocks",
        title: "Heading 1",
        description: "Large document heading",
        keywords: ["h1", "heading", "title"],
        icon: Heading1,
        action: (ed) => ed.chain().focus().toggleHeading({ level: 1 }).run(),
      });
    }

    items.push(
      {
        id: "h2",
        group: "Blocks",
        title: "Heading 2",
        description: "Major section heading",
        keywords: ["h2", "heading", "section"],
        icon: Heading2,
        action: (ed) => ed.chain().focus().toggleHeading({ level: 2 }).run(),
      },
      {
        id: "h3",
        group: "Blocks",
        title: "Heading 3",
        description: "Subsection heading",
        keywords: ["h3", "heading", "subheading"],
        icon: Heading3,
        action: (ed) => ed.chain().focus().toggleHeading({ level: 3 }).run(),
      },
      {
        id: "bullet-list",
        group: "Blocks",
        title: "Bullet List",
        description: "Simple unordered list",
        keywords: ["ul", "bullet", "list"],
        icon: List,
        action: (ed) => ed.chain().focus().toggleBulletList().run(),
      },
      {
        id: "ordered-list",
        group: "Blocks",
        title: "Numbered List",
        description: "Ordered list with numbers",
        keywords: ["ol", "ordered", "numbered", "list"],
        icon: ListOrdered,
        action: (ed) => ed.chain().focus().toggleOrderedList().run(),
      },
    );

    items.push(
      {
        id: "blockquote",
        group: "Blocks",
        title: "Quote",
        description: "Capture a pull quote or note",
        keywords: ["quote", "blockquote", "callout"],
        icon: Quote,
        action: (ed) => ed.chain().focus().toggleBlockquote().run(),
      },
      {
        id: "code-block",
        group: "Blocks",
        title: "Code Block",
        description: "Formatted code snippet",
        keywords: ["code", "pre", "snippet"],
        icon: Code2,
        action: (ed) => ed.chain().focus().toggleCodeBlock().run(),
      },
      {
        id: "divider",
        group: "Blocks",
        title: "Divider",
        description: "Horizontal section rule",
        keywords: ["hr", "divider", "line", "rule"],
        icon: Minus,
        action: (ed) => ed.chain().focus().setHorizontalRule().run(),
      },
      {
        id: "table",
        group: "Blocks",
        title: "Table",
        description: "Insert a 3×3 table with header",
        keywords: ["table", "grid", "rows"],
        icon: TableIcon,
        action: (ed) => ed.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
      },
    );

    if (allowInlineMedia) {
      items.push({
        id: "image",
        group: "Blocks",
        title: "Image",
        description: "Insert an image from Media Library",
        keywords: ["image", "img", "photo", "media"],
        icon: ImageIcon,
        action: () => setMediaOpen(true),
      });
    }

    for (const comp of allowedComponents) {
      items.push({
        id: `cms-block-${comp.slug}`,
        group: "CMS Blocks",
        title: comp.label,
        description: comp.instruction || `Insert ${comp.slug} block`,
        keywords: [comp.slug, comp.label.toLowerCase(), "block", "component"],
        icon: Boxes,
        action: () => {
          setBlockDialog({
            open: true,
            pos: null,
            type: comp.slug,
            props: {},
          });
        },
      });
    }

    return items;
  }, [disallowH1, allowChecklists, allowInlineMedia, allowedComponents]);

  const filteredSlashCommands = useMemo(() => {
    const q = slashState.query.trim().toLowerCase();
    if (!q) return slashCommands;
    return slashCommands.filter(
      (cmd) =>
        cmd.title.toLowerCase().includes(q) ||
        cmd.description.toLowerCase().includes(q) ||
        cmd.keywords.some((kw) => kw.includes(q)),
    );
  }, [slashCommands, slashState.query]);

  const evaluateSlashTrigger = useCallback(
    (ed: TiptapEditor) => {
      if (disabled || !ed.isEditable) {
        setSlashState((prev) => (prev.open ? CLOSED_SLASH_STATE : prev));
        return;
      }

      const { selection } = ed.state;
      if (!selection.empty) {
        setSlashState((prev) => (prev.open ? CLOSED_SLASH_STATE : prev));
        return;
      }

      const { $from } = selection;
      if ($from.parent.type.name === "codeBlock") {
        setSlashState((prev) => (prev.open ? CLOSED_SLASH_STATE : prev));
        return;
      }

      const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, "\ufffc");
      const match = /(?:^|\s)\/([a-zA-Z0-9_-]*)$/.exec(textBefore);

      if (!match) {
        setSlashState((prev) => (prev.open ? CLOSED_SLASH_STATE : prev));
        return;
      }

      const query = match[1] ?? "";
      const from = $from.pos - query.length - 1;
      const to = $from.pos;

      let coords = { top: 40, left: 16 };
      try {
        const caret = ed.view.coordsAtPos($from.pos);
        const containerRect = editorCanvasRef.current?.getBoundingClientRect();
        if (containerRect) {
          const maxLeft = Math.max(8, containerRect.width - 296);
          coords = {
            top: Math.max(8, caret.bottom - containerRect.top + 6),
            left: Math.min(Math.max(8, caret.left - containerRect.left), maxLeft),
          };
        }
      } catch {
        // Fallback coordinates for non-layout environments (e.g. jsdom)
      }

      setSlashState((prev) => ({
        open: true,
        query,
        range: { from, to },
        coords,
        selectedIndex: prev.query === query ? prev.selectedIndex : 0,
      }));
    },
    [disabled],
  );

  const slashRuntimeRef = useRef<{
    state: SlashMenuState;
    items: SlashCommandItem[];
    execute: (item: SlashCommandItem, ed: TiptapEditor) => void;
  }>({
    state: CLOSED_SLASH_STATE,
    items: [],
    execute: () => {},
  });

  const executeSlashItem = useCallback((item: SlashCommandItem, ed: TiptapEditor) => {
    const range = slashRuntimeRef.current.state.range;
    setSlashState(CLOSED_SLASH_STATE);
    if (range) {
      ed.chain().focus().deleteRange(range).run();
    }
    item.action(ed);
  }, []);

  slashRuntimeRef.current = {
    state: slashState,
    items: filteredSlashCommands,
    execute: executeSlashItem,
  };

  const evaluateSlashRef = useRef(evaluateSlashTrigger);
  evaluateSlashRef.current = evaluateSlashTrigger;

  const onFocusFieldRef = useRef(onFocusField);
  onFocusFieldRef.current = onFocusField;

  const valueRef = useRef<string>(value || "");
  valueRef.current = value || "";

  const collabFragment = useMemo(
    () => (collab ? collab.ydoc.getXmlFragment(`rich:${collab.fieldKey}`) : null),
    [collab?.ydoc, collab?.fieldKey],
  );

  // Track whether the shared fragment already holds live CRDT content so read-only
  // viewers can display saved HTML when alone and switch seamlessly to live CRDT
  // as soon as any editor populates the room.
  const [hasFragmentContent, setHasFragmentContent] = useState<boolean>(
    () => Boolean(collabFragment && collabFragment.length > 0),
  );

  useEffect(() => {
    if (!collabFragment) {
      setHasFragmentContent(false);
      return;
    }
    setHasFragmentContent(collabFragment.length > 0);
    const handleFragmentChange = () => {
      if (collabFragment.length > 0) {
        setHasFragmentContent(true);
      }
    };
    collabFragment.observe(handleFragmentChange);
    return () => {
      collabFragment.unobserve(handleFragmentChange);
    };
  }, [collabFragment]);

  const useCollabEditor = Boolean(
    collab && collabFragment && (collab.canEdit || hasFragmentContent),
  );
  const collabSynced = collab?.synced ?? true;

  const collabUserRef = useRef<{ name: string; color: string }>({
    name: collab?.user.name || "Editor",
    color: normalizeCollabColor(collab?.user.color),
  });
  collabUserRef.current = {
    name: collab?.user.name || "Editor",
    color: normalizeCollabColor(collab?.user.color),
  };

  const seededFragmentRef = useRef<Y.XmlFragment | null>(null);

  const editor = useEditor(
    {
      immediatelyRender: false,
      editable: !disabled,
      content: useCollabEditor ? undefined : value || "",
      editorProps: {
        handleKeyDown: (_view, event) => {
          const { state, items, execute } = slashRuntimeRef.current;
          if (!state.open) return false;

          if (event.key === "Escape") {
            event.preventDefault();
            setSlashState(CLOSED_SLASH_STATE);
            return true;
          }

          if (items.length === 0) return false;

          if (event.key === "ArrowDown") {
            event.preventDefault();
            setSlashState((prev) => ({
              ...prev,
              selectedIndex: (prev.selectedIndex + 1) % items.length,
            }));
            return true;
          }

          if (event.key === "ArrowUp") {
            event.preventDefault();
            setSlashState((prev) => ({
              ...prev,
              selectedIndex: (prev.selectedIndex - 1 + items.length) % items.length,
            }));
            return true;
          }

          if (event.key === "Enter" || event.key === "Tab") {
            event.preventDefault();
            const chosen = items[Math.min(state.selectedIndex, items.length - 1)];
            if (chosen && editorRef.current) {
              execute(chosen, editorRef.current);
            }
            return true;
          }

          return false;
        },
      },
      extensions: [
        StarterKit.configure({
          heading: { levels: headingLevels },
          link: false,
          underline: false,
          ...(useCollabEditor ? { undoRedo: false } : {}),
        }),
        Underline,
        Highlight,
        Subscript,
        Superscript,
        Link.configure({
          openOnClick: false,
          autolink: false,
          HTMLAttributes: {
            rel: "noopener noreferrer",
          },
        }),
        ...(allowInlineMedia ? [CanonicalImage.configure({ inline: false })] : []),
        ...(allowChecklists
          ? [CanonicalTaskList, CanonicalTaskItem.configure({ nested: true })]
          : []),
        Table.configure({ resizable: false }),
        TableRow,
        TableHeader,
        TableCell,
        CmsBlockExtension.configure({
          components,
          readOnly: disabled,
          onEditBlock: (pos, type, props) => {
            setBlockDialog({ open: true, pos, type, props });
          },
        }),
        ...(useCollabEditor && collab && collabFragment
          ? [
              Collaboration.configure({
                document: collab.ydoc,
                fragment: collabFragment,
              }),
              CollaborationCaret.configure({
                provider: { awareness: collab.awareness },
                user: collabUserRef.current,
              }),
            ]
          : []),
      ],
      onUpdate: ({ editor: ed }) => {
        const html = canonicalizeEditorHtml(ed.getHTML());
        const normalized = html === "<p></p>" ? "" : html;
        lastEmittedRef.current = normalized;
        onChangeRef.current(normalized);
        evaluateSlashRef.current(ed);
      },
      onSelectionUpdate: ({ editor: ed }) => {
        evaluateSlashRef.current(ed);
      },
      onFocus: () => {
        onFocusFieldRef.current?.();
      },
    },
    [
      disallowH1,
      allowChecklists,
      allowInlineMedia,
      disabled,
      components,
      useCollabEditor,
      collab?.ydoc,
      collab?.fieldKey,
    ],
  );

  const editorRef = useRef<TiptapEditor | null>(null);
  editorRef.current = editor;

  // Keep collaborative caret user identity/color up to date without recreating the editor
  useEffect(() => {
    if (!editor || editor.isDestroyed || !useCollabEditor || !collab) return;
    try {
      editor.commands.updateUser({
        name: collab.user.name || "Editor",
        color: normalizeCollabColor(collab.user.color),
      });
    } catch {
      // Ignore if editor is mid-teardown.
    }
  }, [editor, useCollabEditor, collab?.user.name, collab?.user.color]);

  // Seed empty Y.XmlFragment from initial saved HTML ONCE after the room finishes syncing
  useEffect(() => {
    if (!editor || editor.isDestroyed || !useCollabEditor || !collab || !collabFragment) return;
    if (!collabSynced) return;
    if (seededFragmentRef.current === collabFragment) return;

    try {
      const initial = valueRef.current;
      if (
        collabFragment.length === 0 &&
        collab.canEdit &&
        initial &&
        initial.trim() !== "" &&
        initial.trim() !== "<p></p>"
      ) {
        lastEmittedRef.current = initial;
        editor.commands.setContent(initial, { emitUpdate: false });
      } else if (collabFragment.length > 0) {
        const html = canonicalizeEditorHtml(editor.getHTML());
        const normalized = html === "<p></p>" ? "" : html;
        if (normalized !== lastEmittedRef.current) {
          lastEmittedRef.current = normalized;
          onChangeRef.current(normalized);
        }
      }
      seededFragmentRef.current = collabFragment;
    } catch {
      // Editor view not mounted yet / mid-teardown (e.g. StrictMode); retry on next run.
    }
  }, [editor, useCollabEditor, collabSynced, collab?.canEdit, collabFragment]);

  // Sync external value changes (e.g. reload, restore version, HTML mode edits) into TipTap
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (useCollabEditor) {
      if (!collabSynced || !collab?.canEdit || seededFragmentRef.current !== collabFragment) {
        return;
      }
    }
    const incoming = value || "";
    if (incoming !== lastEmittedRef.current) {
      try {
        editor.commands.setContent(incoming, { emitUpdate: false });
        lastEmittedRef.current = incoming;
      } catch {
        // Editor view not mounted yet / mid-teardown; the next run will retry.
      }
    }
  }, [editor, value, useCollabEditor, collabSynced, collab?.canEdit, collabFragment]);

  // Close slash menu on outside click or mode change
  useEffect(() => {
    if (!slashState.open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (slashMenuElRef.current?.contains(e.target as Node)) return;
      setSlashState(CLOSED_SLASH_STATE);
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [slashState.open]);

  useEffect(() => {
    if (!slashState.open) return;
    const el = slashMenuElRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    el?.scrollIntoView?.({ block: "nearest" });
  }, [slashState.open, slashState.selectedIndex, slashState.query]);

  useEffect(() => {
    if (mode !== "visual") {
      setSlashState(CLOSED_SLASH_STATE);
    }
  }, [mode]);

  const wordCount = useMemo(() => countHtmlWords(value || ""), [value]);
  const readingMinutes = wordCount === 0 ? 0 : Math.max(1, Math.ceil(wordCount / 200));
  const minWords = constraints?.minWords;
  const maxWords = constraints?.maxWords;
  const wordsUnderMin = typeof minWords === "number" && wordCount < minWords;
  const wordsOverMax = typeof maxWords === "number" && wordCount > maxWords;
  const isEmpty = !value || value.trim() === "" || value.trim() === "<p></p>";
  const isInTable = Boolean(editor?.isActive("table"));

  const handleInsertMedia = (asset: MediaAsset) => {
    if (!editor) return;
    const src = asset.url || `/delivery/v1/media/${asset.id}`;
    editor
      .chain()
      .focus()
      .setImage({
        src,
        alt: asset.defaultAlt || asset.filename,
        title: asset.defaultTitle || undefined,
      })
      .updateAttributes("image", { assetId: asset.id })
      .run();
  };

  const handleOpenLinkPopover = () => {
    if (!editor) return;
    const current = editor.getAttributes("link").href as string | undefined;
    setLinkHref(current ?? "");
    setLinkOpen(true);
  };

  const handleApplyLink = () => {
    if (!editor) return;
    const trimmed = linkHref.trim();
    if (!trimmed) {
      editor.chain().focus().unsetLink().run();
    } else {
      editor.chain().focus().extendMarkRange("link").setLink({ href: trimmed }).run();
    }
    setLinkOpen(false);
  };

  const handleSaveBlock = (type: string, props: Record<string, unknown>) => {
    if (!editor) return;
    if (blockDialog.pos !== null) {
      editor.chain().focus().updateCmsBlockAt(blockDialog.pos, { type, props }).run();
    } else {
      editor.chain().focus().insertCmsBlock({ type, props }).run();
    }
  };

  const handleAddPatch = () => {
    if (!onBodyPatchesChange) return;
    onBodyPatchesChange([
      ...bodyPatches,
      { op: "replace_exact", oldHtml: "", newHtml: "" },
    ]);
  };

  const handleUpdatePatch = (idx: number, patch: BodyPatch) => {
    if (!onBodyPatchesChange) return;
    const next = [...bodyPatches];
    next[idx] = patch;
    onBodyPatchesChange(next);
  };

  const handleRemovePatch = (idx: number) => {
    if (!onBodyPatchesChange) return;
    onBodyPatchesChange(bodyPatches.filter((_, i) => i !== idx));
  };

  // Toolbar overflow awareness: fade the edges that have hidden buttons behind them.
  const toolbarScrollRef = useRef<HTMLDivElement | null>(null);
  const [toolbarOverflow, setToolbarOverflow] = useState({ start: false, end: false });
  useEffect(() => {
    const el = toolbarScrollRef.current;
    if (!el) return;
    const update = () => {
      const start = el.scrollLeft > 1;
      const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setToolbarOverflow((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    ro?.observe(el);
    for (const child of Array.from(el.children)) ro?.observe(child);
    return () => {
      el.removeEventListener("scroll", update);
      ro?.disconnect();
    };
  }, [mode]);
  const handleToolbarWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    const el = event.currentTarget;
    if (el.scrollWidth <= el.clientWidth || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    el.scrollLeft += event.deltaY;
  };

  const renderModeSwitcher = () => {
    const modeButton = (target: EditorMode, text: string, extra?: React.ReactNode) => (
      <button
        key={target}
        type="button"
        aria-pressed={mode === target}
        onClick={() => setMode(target)}
        className={cn(
          "inline-flex h-full select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[5px] px-2.5 text-xs font-medium outline-none transition-[color,background-color,box-shadow] duration-150 ease-snappy",
          "focus-visible:ring-2 focus-visible:ring-ring/60",
          mode === target
            ? "bg-segment-active text-foreground shadow-segment"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        {text}
        {extra}
      </button>
    );

    return (
      <div
        className="inline-flex h-8 shrink-0 items-center gap-0.5 rounded-md bg-muted p-[3px] ring-1 ring-inset ring-border/60"
        role="group"
        aria-label="Editor mode"
      >
        {modeButton("visual", "Visual")}
        {modeButton("html", "HTML")}
        {isExistingEntry &&
          onBodyPatchesChange &&
          modeButton(
            "patches",
            "Patch",
            bodyPatches.length > 0 ? (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground/10 px-1 text-2xs tabular-nums">
                {bodyPatches.length}
              </span>
            ) : null,
          )}
      </div>
    );
  };

  // Group filtered slash commands cleanly for display
  const slashBlocks = filteredSlashCommands.filter((c) => c.group === "Blocks");
  const slashCmsBlocks = filteredSlashCommands.filter((c) => c.group === "CMS Blocks");

  const activeBlockStyle = useMemo(() => {
    if (!editor) return { label: "Normal", Icon: Pilcrow };
    if (!disallowH1 && editor.isActive("heading", { level: 1 })) return { label: "Heading 1", Icon: Heading1 };
    if (editor.isActive("heading", { level: 2 })) return { label: "Heading 2", Icon: Heading2 };
    if (editor.isActive("heading", { level: 3 })) return { label: "Heading 3", Icon: Heading3 };
    if (editor.isActive("heading", { level: 4 })) return { label: "Heading 4", Icon: Heading4 };
    if (editor.isActive("blockquote")) return { label: "Quote", Icon: Quote };
    if (editor.isActive("codeBlock")) return { label: "Code Block", Icon: Code2 };
    return { label: "Normal", Icon: Pilcrow };
  }, [
    editor,
    disallowH1,
    editor?.state.selection,
    editor?.state.doc,
  ]);
  const ActiveBlockIcon = activeBlockStyle.Icon;

  const moreFormattingActive = Boolean(
    editor?.isActive("code") ||
      editor?.isActive("highlight") ||
      editor?.isActive("subscript") ||
      editor?.isActive("superscript"),
  );

  const renderSlashGroup = (title: string, items: SlashCommandItem[], withDivider: boolean) => (
    <div role="group" aria-label={title} className={cn(withDivider && "mt-1 border-t border-border pt-1")}>
      <p className="px-2 pb-1 pt-1.5 text-2xs font-medium text-faint">{title}</p>
      {items.map((cmd) => {
        const flatIndex = filteredSlashCommands.indexOf(cmd);
        const isSelected = flatIndex === slashState.selectedIndex;
        const Icon = cmd.icon;
        return (
          <button
            key={cmd.id}
            id={`${uid}-slash-${cmd.id}`}
            type="button"
            role="option"
            aria-selected={isSelected}
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => setSlashState((prev) => ({ ...prev, selectedIndex: flatIndex }))}
            onClick={() => {
              if (editor) executeSlashItem(cmd, editor);
            }}
            className={cn(
              "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors",
              isSelected ? "bg-accent text-accent-foreground" : "text-foreground",
            )}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground">
              <Icon className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium leading-5">{cmd.title}</span>
              <span className="block truncate text-xs leading-4 text-muted-foreground">{cmd.description}</span>
            </span>
          </button>
        );
      })}
    </div>
  );

  const toolbarShell = cn(
    "flex items-center gap-2 border-b border-border",
    isDocument
      ? "sticky top-0 z-20 h-12 bg-background/90 px-2 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:px-3"
      : "h-11 rounded-t-[5px] bg-muted/40 px-1.5",
  );
  /** Centred reading column used by every document-variant surface below the toolbar. */
  const documentColumn = "mx-auto w-full max-w-[800px] px-4 sm:px-8";

  const wordTone = wordsOverMax
    ? "font-medium text-destructive"
    : wordsUnderMin
      ? "text-warning"
      : undefined;

  return (
    <TooltipProvider>
      <div
        data-variant={variant}
        className={cn(
          "relative",
          isDocument && "flex min-h-full flex-col",
          !isDocument &&
            "rounded-md border border-input bg-field shadow-xs transition-[border-color,box-shadow] duration-150 ease-snappy focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/15",
        )}
      >
        <div className={toolbarShell}>
          <div
            ref={toolbarScrollRef}
            onWheel={handleToolbarWheel}
            data-overflow-start={toolbarOverflow.start || undefined}
            data-overflow-end={toolbarOverflow.end || undefined}
            className="tiptap-toolbar-scroll flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto py-1"
          >
            {mode === "visual" ? (
              <>
                {/* History */}
                <ToolbarButton
                  title="Undo"
                  shortcut="⌘Z"
                  disabled={disabled || !editor?.can().undo()}
                  onClick={() => editor?.chain().focus().undo().run()}
                >
                  <Undo2 />
                </ToolbarButton>
                <ToolbarButton
                  title="Redo"
                  shortcut="⇧⌘Z"
                  disabled={disabled || !editor?.can().redo()}
                  onClick={() => editor?.chain().focus().redo().run()}
                >
                  <Redo2 />
                </ToolbarButton>

                <ToolbarDivider />

                {/* Text style */}
                <DropdownMenu>
                  <SimpleTooltip content="Text style">
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost-muted"
                        className="w-[7.5rem] shrink-0 justify-between gap-1.5 px-2 text-foreground"
                        disabled={disabled || !editor}
                        aria-label="Text style"
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <ActiveBlockIcon className="text-muted-foreground" />
                          <span className="truncate">{activeBlockStyle.label}</span>
                        </span>
                        <ChevronDown className="!size-3 text-faint" />
                      </Button>
                    </DropdownMenuTrigger>
                  </SimpleTooltip>
                  <DropdownMenuContent align="start" className="w-48">
                    <StyleMenuItem
                      icon={Pilcrow}
                      label="Paragraph"
                      active={activeBlockStyle.label === "Normal"}
                      onSelect={() => editor?.chain().focus().setParagraph().run()}
                    />
                    {!disallowH1 && (
                      <StyleMenuItem
                        icon={Heading1}
                        label="Heading 1"
                        active={activeBlockStyle.label === "Heading 1"}
                        onSelect={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}
                      />
                    )}
                    <StyleMenuItem
                      icon={Heading2}
                      label="Heading 2"
                      active={activeBlockStyle.label === "Heading 2"}
                      onSelect={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
                    />
                    <StyleMenuItem
                      icon={Heading3}
                      label="Heading 3"
                      active={activeBlockStyle.label === "Heading 3"}
                      onSelect={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
                    />
                    <StyleMenuItem
                      icon={Heading4}
                      label="Heading 4"
                      active={activeBlockStyle.label === "Heading 4"}
                      onSelect={() => editor?.chain().focus().toggleHeading({ level: 4 }).run()}
                    />
                    <DropdownMenuSeparator />
                    <StyleMenuItem
                      icon={Quote}
                      label="Blockquote"
                      active={activeBlockStyle.label === "Quote"}
                      onSelect={() => editor?.chain().focus().toggleBlockquote().run()}
                    />
                    <StyleMenuItem
                      icon={Code2}
                      label="Code Block"
                      active={activeBlockStyle.label === "Code Block"}
                      onSelect={() => editor?.chain().focus().toggleCodeBlock().run()}
                    />
                  </DropdownMenuContent>
                </DropdownMenu>

                <ToolbarDivider />

                {/* Inline formatting */}
                <ToolbarButton
                  title="Bold"
                  shortcut="⌘B"
                  active={editor?.isActive("bold")}
                  disabled={disabled || !editor}
                  onClick={() => editor?.chain().focus().toggleBold().run()}
                >
                  <Bold />
                </ToolbarButton>
                <ToolbarButton
                  title="Italic"
                  shortcut="⌘I"
                  active={editor?.isActive("italic")}
                  disabled={disabled || !editor}
                  onClick={() => editor?.chain().focus().toggleItalic().run()}
                >
                  <Italic />
                </ToolbarButton>
                <ToolbarButton
                  title="Underline"
                  shortcut="⌘U"
                  active={editor?.isActive("underline")}
                  disabled={disabled || !editor}
                  onClick={() => editor?.chain().focus().toggleUnderline().run()}
                >
                  <UnderlineIcon />
                </ToolbarButton>
                <ToolbarButton
                  title="Strikethrough"
                  shortcut="⇧⌘S"
                  active={editor?.isActive("strike")}
                  disabled={disabled || !editor}
                  onClick={() => editor?.chain().focus().toggleStrike().run()}
                >
                  <Strikethrough />
                </ToolbarButton>

                <ToolbarDivider />

                {/* Lists */}
                <ToolbarButton
                  title="Bullet List"
                  shortcut="⇧⌘8"
                  active={editor?.isActive("bulletList")}
                  disabled={disabled || !editor}
                  onClick={() => editor?.chain().focus().toggleBulletList().run()}
                >
                  <List />
                </ToolbarButton>
                <ToolbarButton
                  title="Numbered List"
                  shortcut="⇧⌘7"
                  active={editor?.isActive("orderedList")}
                  disabled={disabled || !editor}
                  onClick={() => editor?.chain().focus().toggleOrderedList().run()}
                >
                  <ListOrdered />
                </ToolbarButton>

                <ToolbarDivider />

                {/* Link */}
                <Popover open={linkOpen} onOpenChange={setLinkOpen}>
                  <SimpleTooltip content="Link" disabled={linkOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost-muted"
                        className={cn("shrink-0", editor?.isActive("link") && "bg-accent text-foreground")}
                        disabled={disabled || !editor}
                        onClick={handleOpenLinkPopover}
                        aria-label="Insert or Edit Link"
                      >
                        <Link2 />
                      </Button>
                    </PopoverTrigger>
                  </SimpleTooltip>
                  <PopoverContent className="w-80" align="start">
                    <Field label="Link URL" htmlFor={`${uid}-link-url`}>
                      <Input
                        id={`${uid}-link-url`}
                        placeholder="https://… or /internal-path"
                        value={linkHref}
                        onChange={(e) => setLinkHref(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleApplyLink();
                          }
                        }}
                      />
                    </Field>
                    <div className="mt-3 flex items-center justify-end gap-2">
                      {editor?.isActive("link") && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="mr-auto text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => {
                            editor.chain().focus().unsetLink().run();
                            setLinkOpen(false);
                          }}
                        >
                          <Unlink />
                          Remove
                        </Button>
                      )}
                      <Button type="button" size="sm" onClick={handleApplyLink}>
                        Apply
                      </Button>
                    </div>
                  </PopoverContent>
                </Popover>

                {allowInlineMedia && (
                  <ToolbarButton
                    title="Insert Image"
                    disabled={disabled || !editor}
                    onClick={() => setMediaOpen(true)}
                  >
                    <ImageIcon />
                  </ToolbarButton>
                )}

                {/* Table */}
                <DropdownMenu>
                  <SimpleTooltip content="Table">
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost-muted"
                        className={cn("shrink-0", isInTable && "bg-accent text-foreground")}
                        disabled={disabled || !editor}
                        aria-label="Table"
                      >
                        <TableIcon />
                      </Button>
                    </DropdownMenuTrigger>
                  </SimpleTooltip>
                  <DropdownMenuContent align="start" className="w-48">
                    <DropdownMenuItem
                      onSelect={() =>
                        editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
                      }
                    >
                      Insert 3×3 Table
                    </DropdownMenuItem>
                    {isInTable && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          disabled={!editor?.can().addRowAfter()}
                          onSelect={() => editor?.chain().focus().addRowAfter().run()}
                        >
                          Add Row Below
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={!editor?.can().addColumnAfter()}
                          onSelect={() => editor?.chain().focus().addColumnAfter().run()}
                        >
                          Add Column Right
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={!editor?.can().deleteRow()}
                          onSelect={() => editor?.chain().focus().deleteRow().run()}
                        >
                          Delete Row
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={!editor?.can().deleteColumn()}
                          onSelect={() => editor?.chain().focus().deleteColumn().run()}
                        >
                          Delete Column
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          disabled={!editor?.can().deleteTable()}
                          onSelect={() => editor?.chain().focus().deleteTable().run()}
                        >
                          Delete Table
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>

                {/* More formatting (Inline Code / Highlight / Divider / Subscript / Superscript / Clear) */}
                <DropdownMenu>
                  <SimpleTooltip content="More formatting">
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost-muted"
                        className={cn("shrink-0", moreFormattingActive && "bg-accent text-foreground")}
                        disabled={disabled || !editor}
                        aria-label="More formatting"
                      >
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                  </SimpleTooltip>
                  <DropdownMenuContent align="start" className="w-52">
                    <DropdownMenuItem onSelect={() => editor?.chain().focus().toggleCode().run()}>
                      <Code />
                      <span>Inline Code</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => editor?.chain().focus().toggleHighlight().run()}>
                      <Highlighter />
                      <span>Highlight</span>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => editor?.chain().focus().setHorizontalRule().run()}>
                      <Minus />
                      <span>Horizontal Divider</span>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => editor?.chain().focus().toggleSubscript().run()}>
                      <SubscriptIcon />
                      <span>Subscript</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => editor?.chain().focus().toggleSuperscript().run()}>
                      <SuperscriptIcon />
                      <span>Superscript</span>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => editor?.chain().focus().unsetAllMarks().run()}>
                      <RemoveFormatting />
                      <span>Clear formatting</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

              </>
            ) : (
              <span className="px-2 text-xs font-medium text-muted-foreground">
                {mode === "html" ? "Canonical HTML5 source" : "Surgical body patches"}
              </span>
            )}
          </div>

          {/* Pinned: always visible no matter how narrow the canvas gets (e.g. panel open). */}
          <div className="flex shrink-0 items-center gap-1.5">
            {mode === "visual" && allowedComponents.length > 0 && (
              <DropdownMenu>
                <SimpleTooltip content="Insert CMS block">
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost-muted"
                      className="shrink-0 px-2"
                      disabled={disabled || !editor}
                      aria-label="Insert CMS block"
                    >
                      <Boxes />
                      <span className="hidden sm:inline">Block</span>
                      <ChevronDown className="!size-3 text-faint" />
                    </Button>
                  </DropdownMenuTrigger>
                </SimpleTooltip>
                <DropdownMenuContent align="end" className="w-72">
                  <DropdownMenuLabel className="px-2 py-1 text-xs font-normal text-muted-foreground">
                    CMS blocks
                  </DropdownMenuLabel>
                  {allowedComponents.map((comp) => (
                    <DropdownMenuItem
                      key={comp.slug}
                      className="h-auto items-start gap-2.5 py-1.5"
                      onSelect={() =>
                        setBlockDialog({
                          open: true,
                          pos: null,
                          type: comp.slug,
                          props: {},
                        })
                      }
                    >
                      <span className="mt-px flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-background">
                        <Boxes />
                      </span>
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-medium text-foreground">{comp.label}</span>
                          <CodeChip>{comp.slug}</CodeChip>
                        </span>
                        {comp.instruction && (
                          <span className="block truncate text-xs text-muted-foreground">
                            {comp.instruction}
                          </span>
                        )}
                      </span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {renderModeSwitcher()}
          </div>
        </div>

        {isDocument && documentBanner ? (
          <div className={cn(documentColumn, "space-y-3 pt-6")}>{documentBanner}</div>
        ) : null}

        {/* Visual editor surface + floating slash command menu */}
        {/* Kept mounted in every mode so the editor view stays alive for programmatic commands. */}
        {(
          <div
            ref={editorCanvasRef}
            data-empty={isEmpty ? "true" : undefined}
            className={cn(
              "tiptap-editor relative",
              isDocument ? cn("tiptap-editor-document flex-1 pb-24 pt-8 sm:pt-12", documentColumn) : "px-3.5 py-3",
              mode !== "visual" && "hidden",
            )}
          >
            <EditorContent editor={editor} aria-label={label || "Rich HTML editor"} />

            {mode === "visual" && slashState.open && !disabled && (
              <div
                ref={slashMenuElRef}
                role="listbox"
                aria-label="Slash commands"
                style={{ top: slashState.coords.top, left: slashState.coords.left }}
                className="absolute z-30 w-72 overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-popover animate-in fade-in-0 zoom-in-[0.98]"
              >
                <div className="max-h-72 overflow-y-auto p-1">
                  {filteredSlashCommands.length === 0 ? (
                    <div className="px-3 py-5 text-center">
                      <p className="text-sm text-muted-foreground">No commands found</p>
                      <p className="mt-0.5 text-xs text-faint">
                        Nothing matches <span className="font-mono">/{slashState.query}</span>
                      </p>
                    </div>
                  ) : (
                    <>
                      {slashBlocks.length > 0 && renderSlashGroup("Blocks", slashBlocks, false)}
                      {slashCmsBlocks.length > 0 &&
                        renderSlashGroup("CMS Blocks", slashCmsBlocks, slashBlocks.length > 0)}
                    </>
                  )}
                </div>
                <div className="flex items-center justify-between border-t border-border bg-muted/40 px-2.5 py-1.5 text-2xs text-faint">
                  <span className="inline-flex items-center gap-1">
                    <Kbd>↑</Kbd>
                    <Kbd>↓</Kbd>
                    navigate
                    <Kbd className="ml-1">↵</Kbd>
                    insert
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Kbd>esc</Kbd>
                    close
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* HTML source mode */}
        {mode === "html" && (
          <div className={cn("space-y-2", isDocument ? cn(documentColumn, "flex-1 py-8") : "p-3")}>
            <Textarea
              aria-label={`${label || "Rich HTML"} canonical HTML source`}
              value={value || ""}
              onFocus={() => onFocusField?.()}
              onChange={(e) => {
                lastEmittedRef.current = e.target.value;
                onChange(e.target.value);
              }}
              disabled={disabled}
              rows={isDocument ? 18 : 12}
              spellCheck={false}
              className="font-mono text-xs leading-relaxed"
              placeholder='<p>Write HTML5 or embed <cms-block type="callout" data-props=&apos;{"body":"Hello"}&apos;></cms-block></p>'
            />
            <p className="text-xs text-muted-foreground">
              Canonical HTML5 is validated on save. Use{" "}
              <CodeChip>
                &lt;cms-block type=&quot;…&quot; data-props=&apos;{"{...}"}&apos;&gt;&lt;/cms-block&gt;
              </CodeChip>{" "}
              for reusable blocks.
            </p>
          </div>
        )}

        {/* Body patches mode */}
        {mode === "patches" && onBodyPatchesChange && (
          <div className={cn("space-y-3", isDocument ? cn(documentColumn, "flex-1 py-8") : "p-3")}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Surgical body patches</p>
                <p className="text-xs text-muted-foreground">
                  Queue targeted HTML edits so saving applies patches instead of replacing the full body.
                </p>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={handleAddPatch} disabled={disabled}>
                <Plus />
                Add Patch
              </Button>
            </div>

            {bodyPatches.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border-strong/70 bg-muted/25 px-4 py-6 text-center text-sm text-muted-foreground">
                No patches queued. Add one to apply a targeted <CodeChip>replace_exact</CodeChip>,{" "}
                <CodeChip>append_after</CodeChip> or <CodeChip>prepend_before</CodeChip> edit.
              </div>
            ) : (
              <ListFrame>
                {bodyPatches.map((patch, idx) => {
                  const isReplace = patch.op === "replace_exact";
                  const idBase = `${uid}-patch-${idx}`;
                  return (
                    <div key={idx} className="space-y-3 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="shrink-0 font-mono text-xs tabular-nums text-faint">
                            Patch #{idx + 1}
                          </span>
                          <Select
                            value={patch.op}
                            onValueChange={(nextOp) => {
                              const op = nextOp as BodyPatchOp;
                              if (op === "replace_exact") {
                                handleUpdatePatch(idx, {
                                  op,
                                  oldHtml: patch.oldHtml ?? patch.anchorHtml ?? "",
                                  newHtml: patch.newHtml ?? patch.insertHtml ?? "",
                                });
                              } else {
                                handleUpdatePatch(idx, {
                                  op,
                                  anchorHtml: patch.anchorHtml ?? patch.oldHtml ?? "",
                                  insertHtml: patch.insertHtml ?? patch.newHtml ?? "",
                                });
                              }
                            }}
                            disabled={disabled}
                          >
                            <SelectTrigger
                              aria-label={`Patch ${idx + 1} operation`}
                              className="h-8 w-48 font-mono text-xs"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="replace_exact">replace_exact</SelectItem>
                              <SelectItem value="append_after">append_after</SelectItem>
                              <SelectItem value="prepend_before">prepend_before</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost-muted"
                          className="hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => handleRemovePatch(idx)}
                          disabled={disabled}
                          aria-label={`Remove patch ${idx + 1}`}
                        >
                          <Trash2 />
                        </Button>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field
                          label={isReplace ? "Old HTML (exact target)" : "Anchor HTML (exact match)"}
                          htmlFor={`${idBase}-a`}
                        >
                          <Textarea
                            id={`${idBase}-a`}
                            rows={3}
                            spellCheck={false}
                            className="font-mono text-xs"
                            placeholder={isReplace ? "<p>Exact snippet to replace</p>" : "<h2>Section Heading</h2>"}
                            value={(isReplace ? patch.oldHtml : patch.anchorHtml) ?? ""}
                            onChange={(e) =>
                              handleUpdatePatch(
                                idx,
                                isReplace
                                  ? { ...patch, oldHtml: e.target.value }
                                  : { ...patch, anchorHtml: e.target.value },
                              )
                            }
                            disabled={disabled}
                          />
                        </Field>
                        <Field
                          label={
                            isReplace
                              ? "New HTML"
                              : `Insert HTML (${patch.op === "append_after" ? "after anchor" : "before anchor"})`
                          }
                          htmlFor={`${idBase}-b`}
                        >
                          <Textarea
                            id={`${idBase}-b`}
                            rows={3}
                            spellCheck={false}
                            className="font-mono text-xs"
                            placeholder={isReplace ? "<p>Replacement HTML</p>" : "<p>Inserted HTML</p>"}
                            value={(isReplace ? patch.newHtml : patch.insertHtml) ?? ""}
                            onChange={(e) =>
                              handleUpdatePatch(
                                idx,
                                isReplace
                                  ? { ...patch, newHtml: e.target.value }
                                  : { ...patch, insertHtml: e.target.value },
                              )
                            }
                            disabled={disabled}
                          />
                        </Field>
                      </div>
                    </div>
                  );
                })}
              </ListFrame>
            )}
          </div>
        )}

        {/* Quiet footer: counts, constraint hint and slash hint */}
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-faint",
            isDocument
              ? "sticky bottom-0 z-10 h-10 border-t border-border bg-background/90 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:px-4"
              : "rounded-b-[5px] border-t border-border bg-muted/30 px-3 py-1.5",
          )}
        >
          <div className="flex flex-wrap items-center gap-x-2 tabular-nums">
            <span className={wordTone}>
              {wordCount} {wordCount === 1 ? "word" : "words"}
              {typeof minWords === "number" || typeof maxWords === "number"
                ? ` · target ${minWords ?? 0}–${maxWords ?? "∞"}`
                : ""}
            </span>
            <span aria-hidden="true">·</span>
            <span>~{readingMinutes} min read</span>
          </div>

          {mode === "visual" && !disabled && (
            <span className="hidden items-center gap-1.5 sm:inline-flex">
              Type <Kbd>/</Kbd> for commands
            </span>
          )}
        </div>

        {/* Inline media picker */}
        {mediaOpen && (
          <MediaPickerDialog
            open={mediaOpen}
            onOpenChange={setMediaOpen}
            acceptKinds={["image"]}
            title="Insert Inline Image"
            onSelect={handleInsertMedia}
          />
        )}

        {/* CMS block dialog */}
        <CmsBlockDialog
          open={blockDialog.open}
          onOpenChange={(open) => setBlockDialog((prev) => ({ ...prev, open }))}
          components={components}
          allowedComponents={allowedComponentSlugs}
          siteSlug={siteSlug}
          postTypeSlug={postTypeSlug}
          isEditing={blockDialog.pos !== null}
          initialType={blockDialog.type}
          initialProps={blockDialog.props}
          onSave={handleSaveBlock}
        />
      </div>
    </TooltipProvider>
  );
}
