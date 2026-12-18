/**
 * Safe rendering for content written by editors: raw HTML inside Markdown is reduced to a small
 * allowlist of tags and attributes, and every link and image address goes through `safeUrl()`.
 *
 * Pure TypeScript with no imports.
 */

/** Text content, escaped for HTML. */
export function escapeText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** An attribute value, escaped for a double-quoted attribute. */
export function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", colon: ":", tab: "\t", newline: "\n", lpar: "(", rpar: ")", sol: "/", nbsp: " " };

/** Decodes character references, so `javascript&colon;` cannot hide a scheme. */
function decodeEntities(value: string): string | undefined {
  let unknown = false;
  const out = value.replace(/&(#\d+|#x[\da-f]+|[a-z]+);?/gi, (whole, ref: string) => {
    if (ref[0] === "#") {
      const code = ref[1] === "x" || ref[1] === "X" ? Number.parseInt(ref.slice(2), 16) : Number.parseInt(ref.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    }
    const named = NAMED[ref.toLowerCase()];
    if (named === undefined && whole.endsWith(";")) unknown = true;
    return named ?? whole;
  });
  return unknown ? undefined : out;
}

/**
 * The address when it is safe to link or load: site-relative, fragment, http(s), mailto and tel
 * links; for images also PNG, JPEG, GIF, WebP and AVIF data URLs. Anything else is `undefined`.
 */
export function safeUrl(value: unknown, kind: "href" | "src" = "href"): string | undefined {
  if (typeof value !== "string") return undefined;
  const decoded = decodeEntities(value);
  if (decoded === undefined) return undefined;
  const url = decoded.replace(/[\u0000- \u007f-\u009f]/g, (c) => (c === " " ? "%20" : "")).trim();
  if (!url) return undefined;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1]?.toLowerCase();
  if (!scheme) return url;
  if (scheme === "http" || scheme === "https") return url;
  if (kind === "href" && (scheme === "mailto" || scheme === "tel")) return url;
  if (kind === "src" && /^data:image\/(?:png|jpe?g|gif|webp|avif);/i.test(url)) return url;
  return undefined;
}

/* ------------------------------------------------------------------------------------------ */
/* Raw HTML                                                                                    */
/* ------------------------------------------------------------------------------------------ */

const GLOBAL = ["title", "lang", "dir", "aria-label", "aria-hidden"];
const TAGS: Record<string, string[]> = {
  a: ["href", "id"],
  abbr: [],
  b: [],
  blockquote: ["cite"],
  br: [],
  caption: [],
  cite: [],
  code: ["class"],
  dd: [],
  del: [],
  details: ["open"],
  dfn: [],
  div: [],
  dl: [],
  dt: [],
  em: [],
  figcaption: [],
  figure: [],
  h1: ["id"],
  h2: ["id"],
  h3: ["id"],
  h4: ["id"],
  h5: ["id"],
  h6: ["id"],
  hr: [],
  i: [],
  img: ["src", "alt", "width", "height", "loading", "decoding"],
  input: ["type", "checked", "disabled"],
  ins: [],
  kbd: [],
  li: ["id"],
  mark: [],
  ol: ["start", "reversed"],
  p: [],
  picture: [],
  pre: [],
  q: ["cite"],
  s: [],
  samp: [],
  small: [],
  source: ["src", "srcset", "type", "media"],
  span: [],
  strong: [],
  sub: [],
  summary: [],
  sup: [],
  table: [],
  tbody: [],
  td: ["align"],
  tfoot: [],
  th: ["align", "scope"],
  thead: [],
  time: ["datetime"],
  tr: [],
  u: [],
  ul: [],
  var: [],
  video: ["src", "poster", "controls", "width", "height", "muted", "loop", "playsinline"],
  wbr: [],
};
/** Dropped together with everything inside them. Other unknown tags are unwrapped. */
const DROP = new Set([
  "script", "style", "iframe", "frame", "frameset", "object", "embed", "applet", "form", "textarea", "select",
  "option", "button", "template", "noscript", "link", "meta", "base", "svg", "math", "canvas", "dialog", "title", "head",
]);
const VOID = new Set(["br", "hr", "img", "input", "source", "wbr"]);
const BOOLEAN = new Set(["open", "checked", "disabled", "controls", "muted", "loop", "playsinline", "reversed"]);
const CLASSES = /^language-[\w+#.-]+$/;

const MARKUP =
  /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<![^>]*>?|<\?[^>]*>?|<(\/?)([A-Za-z][A-Za-z0-9-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/g;
const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function attributes(tag: string, source: string): string {
  const allowed = new Set([...GLOBAL, ...(TAGS[tag] ?? [])]);
  const seen = new Set<string>();
  let out = "";
  for (const m of source.matchAll(ATTRIBUTE)) {
    const name = m[1]!.toLowerCase();
    if (!allowed.has(name) || seen.has(name)) continue;
    seen.add(name);
    const raw = m[2] ?? m[3] ?? m[4];
    if (BOOLEAN.has(name)) {
      out += ` ${name}`;
      continue;
    }
    if (raw === undefined) continue;
    let value: string | undefined = raw;
    if (name === "href") value = safeUrl(raw, "href");
    else if (name === "src" || name === "poster") value = safeUrl(raw, "src");
    else if (name === "srcset") {
      const parts = raw.split(",").map((part) => part.trim());
      value = parts.every((part) => safeUrl(part.split(/\s+/)[0], "src")) ? parts.join(", ") : undefined;
    } else if (name === "class") {
      const names = raw.split(/\s+/).filter((c) => CLASSES.test(c));
      value = names.length ? names.join(" ") : undefined;
    }
    if (value !== undefined) out += ` ${name}="${escapeAttr(value)}"`;
  }
  if (tag === "input") return ' type="checkbox" disabled' + (seen.has("checked") ? " checked" : "");
  if (tag === "img") out += `${seen.has("loading") ? "" : ' loading="lazy"'}${seen.has("decoding") ? "" : ' decoding="async"'}`;
  return out;
}

export interface Sanitizer {
  /** One fragment of raw HTML, cleaned. */
  html(fragment: string): string;
  /** Closes the tags raw HTML opened and never closed, at the end of the document. */
  close(): string;
}

/**
 * A sanitizer for one document. Markdown hands raw HTML over in fragments (an opening tag in one,
 * its closing tag in another), so the tags it opens are tracked across fragments: a stray closing
 * tag never closes the page's own markup, and an unclosed one is closed at the end.
 */
export function createSanitizer(): Sanitizer {
  const open: string[] = [];
  return {
    html(fragment) {
      let out = "";
      let dropping: string | undefined;
      let at = 0;
      const text = (value: string) => {
        if (!dropping) out += value.replace(/</g, "&lt;");
      };
      for (const m of fragment.matchAll(MARKUP)) {
        text(fragment.slice(at, m.index));
        at = m.index + m[0].length;
        const tag = m[2]?.toLowerCase();
        if (!tag) continue;
        const closing = m[1] === "/";
        if (dropping) {
          if (closing && tag === dropping) dropping = undefined;
          continue;
        }
        if (DROP.has(tag)) {
          if (!closing && !m[4] && !VOID.has(tag)) dropping = tag;
          continue;
        }
        if (!(tag in TAGS)) continue;
        if (closing) {
          const i = open.lastIndexOf(tag);
          if (i === -1) continue;
          for (const inner of open.splice(i).reverse()) out += `</${inner}>`;
          continue;
        }
        out += `<${tag}${attributes(tag, m[3] ?? "")}>`;
        if (!VOID.has(tag)) open.push(tag);
      }
      text(fragment.slice(at));
      return out;
    },
    close() {
      return open
        .splice(0)
        .reverse()
        .map((tag) => `</${tag}>`)
        .join("");
    },
  };
}
