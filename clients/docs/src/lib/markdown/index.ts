import type { Element, ElementContent, Properties, Root } from "hast";
import { h } from "hastscript";
import { toString } from "hast-util-to-string";
import type { MdxJsxAttribute, MdxJsxFlowElement, MdxJsxTextElement } from "mdast-util-mdx-jsx";
import type { State } from "mdast-util-to-hast";
import { mdxJsxFromMarkdown } from "mdast-util-mdx-jsx";
import { mdxJsx } from "micromark-extension-mdx-jsx";
import rehypeParse from "rehype-parse";
import rehypeRaw from "rehype-raw";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype, { type Options as RemarkRehypeOptions } from "remark-rehype";
import { unified, type Processor } from "unified";
import { visit, SKIP } from "unist-util-visit";
import type { VFile } from "vfile";
import { Memo } from "../cache";
import { rehypeComponents } from "./components";
import { codeFigure, highlighter, highlightToHast, labelOf, rehypeCode } from "./shiki";
import { toHtml } from "hast-util-to-html";

export interface Heading {
  depth: 2 | 3;
  id: string;
  text: string;
}

export interface Rendered {
  html: string;
  headings: Heading[];
  hasMermaid: boolean;
  plainText: string;
}

interface DocData {
  headings?: Heading[];
  hasMermaid?: boolean;
  plainText?: string;
}

/** MDX JSX without the JavaScript parts: `{2}` stays a string, text braces stay text. */
function remarkJsx(this: Processor) {
  const data = this.data() as { micromarkExtensions?: unknown[]; fromMarkdownExtensions?: unknown[] };
  // As in MDX, indentation is layout inside components, never an indented code block.
  (data.micromarkExtensions ??= []).push(mdxJsx(), { disable: { null: ["codeIndented"] } });
  (data.fromMarkdownExtensions ??= []).push(mdxJsxFromMarkdown());
}

function attributeValue(attr: MdxJsxAttribute): string | boolean {
  const { value } = attr;
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value;
  const expr = value.value.trim();
  if (expr === "true") return true;
  if (expr === "false") return false;
  return expr.replace(/^["'`]|["'`]$/g, "");
}

function jsxHandler(state: State, node: MdxJsxFlowElement | MdxJsxTextElement) {
  const children = state.all(node) as ElementContent[];
  if (!node.name) return children; // <>fragment</>
  const attrs = node.attributes.filter((a): a is MdxJsxAttribute => a.type === "mdxJsxAttribute");
  const isComponent = /^[A-Z]/.test(node.name) || node.name.includes(".");
  if (isComponent) {
    const properties: Properties = {};
    for (const attr of attrs) properties[attr.name] = attributeValue(attr);
    const element: Element = {
      type: "element",
      tagName: node.name.toLowerCase(),
      properties,
      children,
      data: { component: true } as unknown as Element["data"],
    };
    return element;
  }
  const props: Record<string, string | boolean> = {};
  for (const attr of attrs) props[attr.name === "className" ? "class" : attr.name] = attributeValue(attr);
  return h(node.name, props, children) as Element;
}

const handlers = {
  mdxJsxFlowElement: jsxHandler,
  mdxJsxTextElement: jsxHandler,
} as unknown as RemarkRehypeOptions["handlers"];

/** Headings, anchors, tables and images: the finishing pass shared by every input. */
function rehypeDocs() {
  return (tree: Root, file: VFile) => {
    const headings: Heading[] = [];
    visit(tree, "element", (node, index, parent) => {
      if (node.tagName === "script" && parent && index !== undefined) {
        parent.children.splice(index, 1);
        return [SKIP, index];
      }
      for (const key of Object.keys(node.properties)) {
        if (/^on/i.test(key)) delete node.properties[key];
      }
      if (node.tagName === "h1") node.tagName = "h2";
      if ((node.tagName === "h2" || node.tagName === "h3") && typeof node.properties.id === "string") {
        const inside = parent && parent.type === "element" ? (parent as Element) : null;
        const nested = inside && inside.tagName !== "article" && inside.tagName !== "section";
        const text = toString(node).trim();
        if (!nested && text) headings.push({ depth: node.tagName === "h2" ? 2 : 3, id: node.properties.id, text });
        node.children.push({
          type: "element",
          tagName: "a",
          properties: { className: ["heading-anchor"], href: `#${node.properties.id}`, ariaLabel: `Link to ${text}` },
          children: [{ type: "text", value: "#" }],
        });
        return SKIP;
      }
      if (node.tagName === "table" && parent && index !== undefined) {
        const parentEl = parent as Element;
        if (parentEl.type === "element" && (parentEl.properties?.className as string[] | undefined)?.includes("table-wrap")) return;
        parent.children[index] = {
          type: "element",
          tagName: "div",
          properties: { className: ["table-wrap"] },
          children: [node],
        };
        return SKIP;
      }
      if (node.tagName === "img") {
        node.properties.loading ??= "lazy";
        node.properties.decoding ??= "async";
      }
      return undefined;
    });
    const data = file.data as DocData;
    data.headings = headings;
    data.plainText = plainText(tree);
  };
}

function plainText(tree: Root): string {
  const parts: string[] = [];
  visit(tree, (node) => {
    if (node.type === "element" && (node.tagName === "figure" || node.tagName === "pre" || node.tagName === "button")) return SKIP;
    if (node.type === "element" && (node.properties?.className as string[] | undefined)?.includes("heading-anchor")) return SKIP;
    if (node.type === "text") parts.push(node.value);
    return undefined;
  });
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

/** Fence meta lives on `data`, which rehype-raw drops: copy it to a property first. */
function rehypeKeepMeta() {
  return (tree: Root) => {
    visit(tree, "element", (node) => {
      const meta = (node.data as { meta?: string } | undefined)?.meta;
      if (node.tagName === "code" && meta) node.properties.dataMeta = meta;
    });
  };
}

function markdownProcessor(jsx: boolean) {
  const base = unified().use(remarkParse).use(remarkGfm);
  if (jsx) base.use(remarkJsx);
  const withHast = base.use(remarkRehype, { allowDangerousHtml: true, handlers }).use(rehypeKeepMeta);
  if (!jsx) withHast.use(rehypeRaw);
  return withHast.use(rehypeComponents).use(rehypeSlug).use(rehypeDocs).use(rehypeCode).use(rehypeStringify);
}

const jsxProcessor = markdownProcessor(true);
const plainProcessor = markdownProcessor(false);
const htmlProcessor = unified()
  .use(rehypeParse, { fragment: true })
  .use(rehypeComponents)
  .use(rehypeSlug)
  .use(rehypeDocs)
  .use(rehypeCode)
  .use(rehypeStringify);

/** HTML comments are not valid in MDX; they never render anyway. */
function stripComments(source: string): string {
  let out = source;
  for (;;) {
    const start = out.indexOf("<!--");
    if (start === -1) return out;
    const end = out.indexOf("-->", start + 4);
    if (end === -1) return out.slice(0, start);
    out = out.slice(0, start) + out.slice(end + 3);
  }
}

function lineColumnToOffset(src: string, line: number, column: number) {
  let offset = 0;
  for (let l = 1; l < line; l++) {
    const next = src.indexOf("\n", offset);
    if (next < 0) return null;
    offset = next + 1;
  }
  return offset + column - 1;
}

/** Where the offending tag starts: "closing tag" errors name it as `(line:col-line:col)`. */
function errorOffset(src: string, error: unknown): number | null {
  const message = error instanceof Error ? error.message : String(error);
  const named = /\((\d+):(\d+)-\d+:\d+\)/.exec(message);
  if (named) return lineColumnToOffset(src, Number(named[1]), Number(named[2]));
  const place = (error as { place?: { offset?: number; start?: { offset?: number } } }).place;
  const offset = place?.offset ?? place?.start?.offset;
  return typeof offset === "number" ? offset : null;
}

/**
 * MDX JSX is strict about `<`. When an editor writes a stray `a < b` or `<placeholder>`,
 * escape that one character and try again instead of giving up on the components.
 */
function parseableJsx(source: string): string | null {
  let src = stripComments(source);
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      jsxProcessor.parse(src);
      return src;
    } catch (error) {
      const offset = errorOffset(src, error);
      if (offset === null) return null;
      const lt = src.lastIndexOf("<", Math.min(offset, src.length - 1));
      if (lt < 0 || offset - lt > 400) return null;
      src = `${src.slice(0, lt)}&lt;${src.slice(lt + 1)}`;
    }
  }
  return null;
}

function hash(value: string) {
  let h1 = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    h1 ^= value.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return `${value.length}:${(h1 >>> 0).toString(36)}`;
}

async function run(processor: typeof jsxProcessor, source: string): Promise<Rendered> {
  const file = await processor.process(source);
  const data = file.data as DocData;
  return {
    html: String(file),
    headings: data.headings ?? [],
    hasMermaid: Boolean(data.hasMermaid),
    plainText: data.plainText ?? "",
  };
}

const memo = new Memo<Promise<Rendered>>(400);

export function renderMarkdown(source: string): Promise<Rendered> {
  return memo.get(`md:${hash(source)}`, async () => {
    const jsxSource = parseableJsx(source);
    if (jsxSource !== null) {
      try {
        return await run(jsxProcessor, jsxSource);
      } catch {
        // Fall through to plain Markdown.
      }
    }
    return run(plainProcessor, source);
  });
}

export function renderHtml(source: string): Promise<Rendered> {
  return memo.get(`html:${hash(source)}`, () => run(htmlProcessor as unknown as typeof jsxProcessor, source));
}

/** Short Markdown strings (OpenAPI descriptions, summaries). */
export async function renderInline(source: string | undefined): Promise<string> {
  if (!source?.trim()) return "";
  return (await renderMarkdown(source)).html;
}

const blockMemo = new Memo<Promise<string>>(300);

/** One highlighted, captioned code figure as HTML (API examples). */
export function highlightBlock(code: string, lang: string, title?: string): Promise<string> {
  return blockMemo.get(`${lang}:${title ?? ""}:${hash(code)}`, async () => {
    const hl = await highlighter();
    const { pre, lang: resolved } = highlightToHast(hl, code, lang);
    if (!pre) return "";
    return toHtml(codeFigure(pre, { lang: resolved, title, label: labelOf(resolved) }));
  });
}
