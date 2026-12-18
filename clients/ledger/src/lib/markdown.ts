import { Marked, type Token, type Tokens } from "marked";
import { asideNote, demoPanel, directive, ICON, linkCard, metaOutput, outputBlock, splitCard, type DemoWords } from "./blocks";
import { highlight, type Kind, type Piece } from "./highlight";
import { createSanitizer, escapeAttr, escapeText, safeUrl, type Sanitizer } from "./sanitize";

/**
 * Markdown to HTML with `marked` (GitHub Flavored Markdown: tables, task lists, strikethrough,
 * autolinks) and a few additions of its own:
 *
 *  - headings get GitHub-style slug ids; an h1 becomes an h2 (the page title is the only h1), and
 *    the h2s and h3s make the post's contents list;
 *  - footnotes (`[^1]` and `[^1]: text`), numbered in order of first reference;
 *  - code blocks are highlighted by `highlight.ts` and framed with a label strip;
 *  - the post blocks in `blocks.ts` (split cards, demo panels, output blocks, asides, link cards);
 *  - safe output: raw HTML is reduced to an allowlist (`sanitize.ts`), links and images keep safe
 *    addresses only, images load lazily and tables scroll inside a wrapper.
 */

export interface Heading {
  depth: 2 | 3;
  id: string;
  text: string;
}

export interface Rendered {
  html: string;
  headings: Heading[];
  words: number;
}

/* ------------------------------------------------------------------------------------------ */
/* Code: highlighted pieces mapped onto seven ink classes, so the colours follow the site       */
/* palette in both themes. Each block becomes a figure with a label strip (icon and language)  */
/* once it has two lines, and numbered lines.                                                  */
/* ------------------------------------------------------------------------------------------ */

/** Highlight kinds → ink classes (keyword, string, function, name, tag, value, comment). */
const INK: Partial<Record<Kind, string>> = {
  keyword: "tk-k",
  operator: "tk-k",
  unit: "tk-k",
  deleted: "tk-k",
  string: "tk-s",
  function: "tk-f",
  meta: "tk-f",
  type: "tk-n",
  variable: "tk-n",
  tag: "tk-t",
  inserted: "tk-t",
  number: "tk-v",
  constant: "tk-v",
  builtin: "tk-v",
  attr: "tk-v",
  comment: "tk-c",
};

/** Blocks named after what they hold rather than the language, with their own icon. */
function kindOf(lang: string): { kind: "code" | "shell" | "text" | "react"; label: string } {
  if (["bash", "sh", "shell", "zsh", "console"].includes(lang)) return { kind: "shell", label: "Terminal" };
  if (["md", "markdown", "text", "txt", "plaintext", ""].includes(lang)) return { kind: "text", label: "Text" };
  if (["jsx", "tsx"].includes(lang)) return { kind: "react", label: "React" };
  return { kind: "code", label: lang };
}

function codeFigure(code: string, lang: string): string {
  const pieces: Piece[][] = highlight(code, lang) ?? code.split("\n").map((text) => (text ? [{ text }] : []));
  const lines = pieces.map(
    (line) =>
      `<span class="line">${line
        .map((p) => {
          const ink = p.kind ? INK[p.kind] : undefined;
          return ink ? `<span class="${ink}">${escapeText(p.text)}</span>` : escapeText(p.text);
        })
        .join("")}</span>`,
  );
  const { kind, label } = kindOf(lang);
  const many = lines.length > 1;
  const head = many ? `<div class="code-head"><span class="code-icon" aria-hidden="true"></span>${escapeText(label)}</div>` : "";
  return (
    `<figure class="code" data-kind="${kind}" data-lines="${many ? "many" : "one"}">${head}` +
    `<pre tabindex="0"${lang ? ` data-lang="${escapeAttr(lang)}"` : ""}${lines.length >= 10 ? " data-wide" : ""}><code>${lines.join("\n")}</code></pre></figure>\n`
  );
}

/* ------------------------------------------------------------------------------------------ */
/* One document's state: heading ids, footnotes, demo words and the raw-HTML sanitizer.         */
/* Rendering is synchronous, so a single module-level state is safe.                           */
/* ------------------------------------------------------------------------------------------ */

interface FootnoteDef extends Tokens.Generic {
  type: "footnoteDef";
  label: string;
  tokens: Token[];
}

interface DocState {
  headings: Heading[];
  slugs: Map<string, number>;
  footnotes: Map<string, FootnoteDef>;
  /** Footnote labels in order of first reference, and how often each is referenced. */
  order: string[];
  refs: Map<string, number>;
  inFootnote: boolean;
  demo: DemoWords;
  sanitizer: Sanitizer;
}

const NO_WORDS: DemoWords = { replay: "", pause: "", play: "", new_note: "" };
let doc: DocState = newDoc();

function newDoc(demo: DemoWords = NO_WORDS): DocState {
  return { headings: [], slugs: new Map(), footnotes: new Map(), order: [], refs: new Map(), inFootnote: false, demo, sanitizer: createSanitizer() };
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };
const decode = (value: string) => value.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, name: string) => ENTITIES[name] ?? "");

/** The plain text of inline tokens, as a reader sees it. */
function plainText(tokens: Token[] | undefined): string {
  return (tokens ?? [])
    .map((t) => {
      if (t.type === "image" || t.type === "html" || t.type === "footnoteRef") return "";
      if ("tokens" in t && Array.isArray(t.tokens) && t.type !== "codespan") return plainText(t.tokens);
      return "text" in t && typeof t.text === "string" ? decode(t.text) : "";
    })
    .join("");
}

/** GitHub's heading ids: lowercase, punctuation dropped, spaces to dashes, repeats numbered. */
function slug(text: string): string {
  const base = text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "").replace(/ /g, "-");
  let id = base;
  let n = doc.slugs.get(base) ?? 0;
  while (doc.slugs.has(id)) id = `${base}-${++n}`;
  doc.slugs.set(base, n);
  doc.slugs.set(id, 0);
  return id;
}

const footnoteId = (label: string) => encodeURIComponent(label.toLowerCase());

/* ------------------------------------------------------------------------------------------ */

const FOOTNOTE_DEF =
  /^\[\^([^\]\s]+)\]:[ \t]*([^\n]*(?:\n(?:[ \t]+\S[^\n]*|(?!\[\^[^\]\s]+\]:)(?![ \t]*(?:[-*+]|\d+[.)])[ \t])(?![ \t]*(?:#|>|```|~~~|\|))[^\s][^\n]*)|\n(?=\n(?: {2,}|\t)\S))*)(?:\n|$)/;

const md = new Marked({ gfm: true });

md.use({
  extensions: [
    {
      name: "footnoteDef",
      level: "block",
      start: (src) => src.match(/^\[\^[^\]\s]+\]:/m)?.index,
      tokenizer(src) {
        // The first line, then indented lines (a blank line may come before them) and lazy
        // continuation lines that do not start another block.
        const m = FOOTNOTE_DEF.exec(src);
        if (!m) return undefined;
        const body = m[2]!.replace(/^(?: {1,4}|\t)/gm, "");
        return { type: "footnoteDef", raw: m[0], label: m[1]!, tokens: this.lexer.blockTokens(body, []) } satisfies FootnoteDef;
      },
      renderer: () => "",
    },
    {
      name: "footnoteRef",
      level: "inline",
      start: (src) => {
        const i = src.indexOf("[^");
        return i === -1 ? undefined : i;
      },
      tokenizer(src) {
        const m = /^\[\^([^\]\s]+)\]/.exec(src);
        return m ? { type: "footnoteRef", raw: m[0], label: m[1]! } : undefined;
      },
      renderer(token) {
        const label = String(token.label).toLowerCase();
        if (!doc.footnotes.has(label)) return escapeText(token.raw);
        if (!doc.refs.has(label)) doc.order.push(label);
        const count = (doc.refs.get(label) ?? 0) + 1;
        doc.refs.set(label, count);
        const n = doc.order.indexOf(label) + 1;
        const id = footnoteId(label);
        return (
          `<sup><a href="#user-content-fn-${id}" id="user-content-fnref-${id}${count > 1 ? `-${count}` : ""}" ` +
          `data-footnote-ref aria-describedby="footnote-label">${n}</a></sup>`
        );
      },
    },
  ],
  renderer: {
    heading({ tokens, depth }) {
      const level = Math.max(2, depth);
      const inner = this.parser.parseInline(tokens);
      const text = plainText(tokens).trim();
      const id = slug(plainText(tokens));
      if ((level === 2 || level === 3) && text) doc.headings.push({ depth: level, id, text });
      return `<h${level} id="${escapeAttr(id)}">${inner}</h${level}>\n`;
    },
    code({ text, lang: info }) {
      const [, rawLang = "", meta = ""] = /^(\S*)\s*([\s\S]*)$/.exec(info ?? "") ?? [];
      const lang = rawLang.toLowerCase();
      const code = text.replace(/\n$/, "");
      if (lang === "split") return `${splitCard(code)}\n`;
      if (lang === "demo") return `${demoPanel(code, doc.demo)}\n`;
      const output = metaOutput(meta);
      if (output) return `${outputBlock(code, output)}\n`;
      return codeFigure(code, lang);
    },
    blockquote({ text, tokens }) {
      const found = directive(text);
      if (found?.kind === "aside" && found.arg) {
        return `${asideNote(found.arg.slice(0, 60), this.parser.parse(md.lexer(found.body)))}\n`;
      }
      const href = found?.kind === "link" ? safeUrl(found.arg) : undefined;
      if (href) return `${linkCard(href, this.parser.parse(md.lexer(found!.body)))}\n`;
      return `<blockquote>\n${this.parser.parse(tokens)}</blockquote>\n`;
    },
    link({ href, title, tokens }) {
      const inner = this.parser.parseInline(tokens);
      const url = safeUrl(href);
      if (!url) return inner;
      const external = /^https?:\/\//i.test(url);
      if (external && doc.inFootnote) {
        return (
          `<a href="${escapeAttr(url)}"${title ? ` title="${escapeAttr(title)}"` : ""} rel="noopener" class="ext" target="_blank">${inner}` +
          `<span class="ext-icon">${ICON.external}</span><span class="sr-only"> (opens in a new tab)</span></a>`
        );
      }
      return `<a href="${escapeAttr(url)}"${title ? ` title="${escapeAttr(title)}"` : ""}${external ? ' rel="noopener"' : ""}>${inner}</a>`;
    },
    image({ href, title, text }) {
      const src = safeUrl(href, "src");
      if (!src) return escapeText(text);
      return `<img src="${escapeAttr(src)}" alt="${escapeAttr(text)}"${title ? ` title="${escapeAttr(title)}"` : ""} loading="lazy" decoding="async">`;
    },
    html({ text }) {
      return doc.sanitizer.html(text);
    },
  },
});

/** The notes section: every referenced footnote, each with links back to its references. */
function footnotesHtml(parse: (tokens: Token[]) => string): string {
  if (!doc.order.length) return "";
  const items: string[] = [];
  doc.inFootnote = true;
  // Notes can reference further notes, which join the end of the list.
  for (let i = 0; i < doc.order.length; i++) {
    const label = doc.order[i]!;
    const def = doc.footnotes.get(label)!;
    const id = footnoteId(label);
    const n = i + 1;
    const backs = Array.from({ length: doc.refs.get(label) ?? 1 }, (_, k) =>
      k === 0
        ? `<a href="#user-content-fnref-${id}" data-footnote-backref aria-label="Back to reference ${n}" class="data-footnote-backref">↩</a>`
        : `<a href="#user-content-fnref-${id}-${k + 1}" data-footnote-backref aria-label="Back to reference ${n}-${k + 1}" class="data-footnote-backref">↩<sup>${k + 1}</sup></a>`,
    ).join(" ");
    let body = parse(def.tokens).trimEnd();
    body = body.endsWith("</p>") ? `${body.slice(0, -4)} ${backs}</p>` : `${body}\n<p>${backs}</p>`;
    items.push(`<li id="user-content-fn-${id}">\n${body}\n</li>`);
  }
  doc.inFootnote = false;
  return `<section data-footnotes class="footnotes"><h2 class="sr-only" id="footnote-label">Notes</h2>\n<ol>\n${items.join("\n")}\n</ol>\n</section>\n`;
}

function render(markdown: string, demo?: DemoWords): Rendered {
  doc = newDoc(demo);
  const tokens = md.lexer(markdown);
  md.walkTokens(tokens, (token) => {
    if (token.type !== "footnoteDef") return;
    const def = token as FootnoteDef;
    const label = def.label.toLowerCase();
    if (!doc.footnotes.has(label)) doc.footnotes.set(label, def);
  });
  let html = md.parser(tokens);
  html += doc.sanitizer.close();
  html += footnotesHtml((t) => md.parser(t));
  html = html.replace(/<table>/g, '<div class="table"><table>').replace(/<\/table>/g, "</table></div>");
  // Words as a reader sees them: tags are dropped without adding a gap, as text runs together.
  const text = decode(html.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, ""));
  return { html, headings: doc.headings, words: text.split(/\s+/).filter(Boolean).length };
}

const memo = new Map<string, Rendered>();

/**
 * Renders Markdown to HTML. `key` (entry id + updatedAt) memoises the result across pages; `demo`
 * holds the tooltips of demo panel controls (the Interface words in Site settings).
 */
export async function renderMarkdown(markdown: string, key?: string, demo?: DemoWords): Promise<Rendered> {
  const cacheKey = `${key ?? markdown}${demo ? `\u0000${demo.replay}\u0000${demo.pause}\u0000${demo.play}\u0000${demo.new_note}` : ""}`;
  let result = memo.get(cacheKey);
  if (!result) {
    result = render(markdown, demo);
    memo.set(cacheKey, result);
    if (memo.size > 500) memo.delete(memo.keys().next().value!);
  }
  return result;
}

/** Renders a short Markdown snippet (an intro line) without the wrapping paragraph. */
export async function renderInline(markdown: string | undefined): Promise<string> {
  if (!markdown?.trim()) return "";
  const { html } = await renderMarkdown(markdown.trim());
  const single = html.trim().match(/^<p>([\s\S]*)<\/p>$/);
  return single && !single[1]!.includes("<p>") ? single[1]! : html;
}
