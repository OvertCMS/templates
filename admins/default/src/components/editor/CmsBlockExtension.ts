import { mergeAttributes, Node, ReactNodeViewRenderer } from "@tiptap/react";
import Image from "@tiptap/extension-image";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import { CmsBlockNodeView, type CmsBlockExtensionOptions } from "./CmsBlockNodeView";

declare module "@tiptap/react" {
  interface Commands<ReturnType> {
    cmsBlock: {
      insertCmsBlock: (attrs: { type: string; props: Record<string, unknown> }) => ReturnType;
      updateCmsBlockAt: (pos: number, attrs: { type: string; props: Record<string, unknown> }) => ReturnType;
    };
  }
}

export function parseCmsBlockProps(raw: string | null | undefined): Record<string, unknown> {
  if (!raw || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Ignore malformed JSON during initial parse; Core will surface validation if saved raw.
  }
  return {};
}

export function serializeCmsBlockProps(props: Record<string, unknown> | undefined | null): string {
  try {
    return JSON.stringify(props ?? {});
  } catch {
    return "{}";
  }
}

export function formatCmsBlockTag(type: string, props: Record<string, unknown>): string {
  const escapedType = type.replace(/"/g, "&quot;");
  const json = serializeCmsBlockProps(props).replace(/'/g, "&#39;");
  return `<cms-block type="${escapedType}" data-props='${json}'></cms-block>`;
}

/**
 * Normalizes serialized TipTap HTML so `<cms-block>` tags use single-quoted `data-props='{...}'`
 * (clean canonical format accepted identically by Core's WHATWG HTML5 parser) and strips any
 * non-canonical empty TipTap scaffolding.
 */
export function canonicalizeEditorHtml(rawHtml: string): string {
  if (!rawHtml) return "";
  return rawHtml.replace(
    /<cms-block\b([^>]*)><\/cms-block>/gi,
    (fullMatch, attrStr: string) => {
      const typeMatch = attrStr.match(/\btype="([^"]*)"/i) || attrStr.match(/\btype='([^']*)'/i);
      const propsMatch =
        attrStr.match(/\bdata-props="([^"]*)"/i) || attrStr.match(/\bdata-props='([^']*)'/i);
      if (!typeMatch) return fullMatch;
      const decodedProps = (propsMatch?.[1] ?? "{}")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&");
      const parsed = parseCmsBlockProps(decodedProps);
      return formatCmsBlockTag(typeMatch[1] ?? "", parsed);
    },
  );
}

/**
 * Counts words in an HTML string (stripping tags & cms-block elements) matching Core's HTML projection.
 */
export function countHtmlWords(html: string): number {
  if (!html) return 0;
  const text = html
    .replace(/<cms-block\b[^>]*>[\s\S]*?<\/cms-block>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return 0;
  return text.split(" ").filter(Boolean).length;
}

/**
 * Custom TipTap Node extension for OvertCMS `<cms-block type="<slug>" data-props='<json>'></cms-block>`.
 */
export const CmsBlockExtension = Node.create<CmsBlockExtensionOptions>({
  name: "cmsBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,

  addOptions() {
    return {
      components: [],
      readOnly: false,
      onEditBlock: undefined,
    };
  },

  addAttributes() {
    return {
      type: {
        default: "",
        parseHTML: (element) => element.getAttribute("type")?.trim() ?? "",
        renderHTML: (attributes) => ({
          type: String(attributes.type ?? ""),
        }),
      },
      props: {
        default: {},
        parseHTML: (element) => parseCmsBlockProps(element.getAttribute("data-props")),
        renderHTML: (attributes) => ({
          "data-props": serializeCmsBlockProps(attributes.props as Record<string, unknown>),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "cms-block" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["cms-block", mergeAttributes(HTMLAttributes)];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CmsBlockNodeView);
  },

  addCommands() {
    return {
      insertCmsBlock:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: {
              type: attrs.type,
              props: attrs.props ?? {},
            },
          });
        },
      updateCmsBlockAt:
        (pos, attrs) =>
        ({ tr, dispatch }) => {
          const node = tr.doc.nodeAt(pos);
          if (!node || node.type.name !== this.name) return false;
          if (dispatch) {
            tr.setNodeMarkup(pos, undefined, {
              type: attrs.type,
              props: attrs.props ?? {},
            });
            dispatch(tr);
          }
          return true;
        },
    };
  },
});

/**
 * Canonical HTML5 Image extension preserving `data-asset-id` for Core media reference tracking.
 */
export const CanonicalImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      assetId: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-asset-id"),
        renderHTML: (attributes) => {
          if (!attributes.assetId) return {};
          return { "data-asset-id": String(attributes.assetId) };
        },
      },
    };
  },
});

/**
 * Canonical HTML5 Checklist extensions emitting `<ul data-checklist="true"><li data-checked="true|false">`
 * matching overt-cms-core's `internal/validate/html.go` strict allowlist.
 */
export const CanonicalTaskList = TaskList.extend({
  parseHTML() {
    return [
      { tag: 'ul[data-checklist]', priority: 60 },
      { tag: 'ul[data-type="taskList"]', priority: 51 },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const attrs = { ...HTMLAttributes };
    delete attrs["data-type"];
    return ["ul", mergeAttributes(attrs, { "data-checklist": "true" }), 0];
  },
});

export const CanonicalTaskItem = TaskItem.extend({
  parseHTML() {
    return [
      {
        tag: "li[data-checked]",
        priority: 60,
      },
      {
        tag: 'li[data-type="taskItem"]',
        priority: 51,
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const attrs = { ...HTMLAttributes };
    delete attrs["data-type"];
    return [
      "li",
      mergeAttributes(attrs, {
        "data-checked": node.attrs.checked ? "true" : "false",
      }),
      0,
    ];
  },
});
