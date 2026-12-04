import type { Element, ElementContent, Root } from "hast";
import { toString } from "hast-util-to-string";
import { createHighlighterCore, type HighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import {
  transformerMetaHighlight,
  transformerNotationDiff,
  transformerNotationFocus,
  transformerNotationHighlight,
} from "@shikijs/transformers";
import { visit, SKIP } from "unist-util-visit";
import type { VFile } from "vfile";

/**
 * Shiki with the JavaScript regex engine: no WebAssembly, so it runs unchanged on Workers.
 * Languages are imported one by one to keep the Worker bundle small.
 */

const THEMES = { light: "github-light-default", dark: "github-dark-default" } as const;

let instance: Promise<HighlighterCore> | undefined;

export function highlighter(): Promise<HighlighterCore> {
  instance ??= createHighlighterCore({
    themes: [import("shiki/themes/github-light-default.mjs"), import("shiki/themes/github-dark-default.mjs")],
    langs: [
      import("shiki/langs/bash.mjs"),
      import("shiki/langs/css.mjs"),
      import("shiki/langs/diff.mjs"),
      import("shiki/langs/dockerfile.mjs"),
      import("shiki/langs/dotenv.mjs"),
      import("shiki/langs/go.mjs"),
      import("shiki/langs/graphql.mjs"),
      import("shiki/langs/html.mjs"),
      import("shiki/langs/http.mjs"),
      import("shiki/langs/ini.mjs"),
      import("shiki/langs/javascript.mjs"),
      import("shiki/langs/json.mjs"),
      import("shiki/langs/jsx.mjs"),
      import("shiki/langs/markdown.mjs"),
      import("shiki/langs/nginx.mjs"),
      import("shiki/langs/python.mjs"),
      import("shiki/langs/sql.mjs"),
      import("shiki/langs/toml.mjs"),
      import("shiki/langs/tsx.mjs"),
      import("shiki/langs/typescript.mjs"),
      import("shiki/langs/xml.mjs"),
      import("shiki/langs/yaml.mjs"),
    ],
    engine: createJavaScriptRegexEngine({ forgiving: true }),
  });
  return instance;
}

const ALIASES: Record<string, string> = {
  sh: "bash",
  shell: "bash",
  shellscript: "bash",
  zsh: "bash",
  console: "bash",
  terminal: "bash",
  curl: "bash",
  ts: "typescript",
  mts: "typescript",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  yml: "yaml",
  env: "dotenv",
  jsonc: "json",
  json5: "json",
  ndjson: "json",
  md: "markdown",
  mdx: "markdown",
  golang: "go",
  py: "python",
  docker: "dockerfile",
  conf: "ini",
  svg: "xml",
  gql: "graphql",
};

const LABELS: Record<string, string> = {
  bash: "Bash",
  css: "CSS",
  diff: "Diff",
  dockerfile: "Dockerfile",
  dotenv: ".env",
  go: "Go",
  graphql: "GraphQL",
  html: "HTML",
  http: "HTTP",
  ini: "INI",
  javascript: "JavaScript",
  json: "JSON",
  jsx: "JSX",
  markdown: "Markdown",
  nginx: "Nginx",
  python: "Python",
  sql: "SQL",
  toml: "TOML",
  tsx: "TSX",
  typescript: "TypeScript",
  xml: "XML",
  yaml: "YAML",
  text: "Text",
  mermaid: "Mermaid",
};

export function languageOf(lang: string | undefined): string {
  const key = (lang ?? "").toLowerCase().trim();
  if (!key || key === "plaintext" || key === "txt" || key === "plain") return "text";
  return ALIASES[key] ?? key;
}

export function labelOf(lang: string): string {
  return LABELS[lang] ?? lang.toUpperCase();
}

export interface CodeMeta {
  title?: string;
  highlight?: string;
  raw: string;
}

/** Parses fence meta such as `Terminal`, `title="app.ts" {2,4-6}` or `{1}`. */
export function parseMeta(meta: string | undefined | null): CodeMeta {
  const raw = (meta ?? "").trim();
  let rest = raw;
  let highlight: string | undefined;
  rest = rest.replace(/\{[\d,\s-]+\}/g, (match) => {
    highlight = match;
    return " ";
  });
  let title: string | undefined;
  rest = rest.replace(/\b(?:title|filename)=(?:"([^"]*)"|'([^']*)'|(\S+))/, (_m, a, b, c) => {
    title = a ?? b ?? c;
    return " ";
  });
  rest = rest.replace(/\b[\w-]+=(?:"[^"]*"|'[^']*'|\S+)/g, " ").trim();
  if (!title && rest) title = rest;
  return { title, highlight, raw };
}

export function codeLanguage(code: Element): string | undefined {
  const classes = code.properties?.className as unknown;
  const list: unknown[] = Array.isArray(classes) ? classes : typeof classes === "string" ? classes.split(/\s+/) : [];
  for (const value of list) {
    const name = String(value);
    if (name.startsWith("language-")) return name.slice("language-".length);
    if (name.startsWith("lang-")) return name.slice("lang-".length);
  }
  return undefined;
}

export function codeMetaString(code: Element): string | undefined {
  const data = code.data as { meta?: string } | undefined;
  const meta = data?.meta ?? code.properties?.metastring ?? code.properties?.dataMeta;
  return typeof meta === "string" ? meta : undefined;
}

function copyButton(): Element {
  return {
    type: "element",
    tagName: "button",
    properties: { type: "button", className: ["code-copy"], dataCopy: "", ariaLabel: "Copy code" },
    children: [{ type: "text", value: "Copy" }],
  };
}

export function codeFigure(pre: ElementContent, opts: { lang: string; title?: string; label: string }): Element {
  const caption: Element = {
    type: "element",
    tagName: "figcaption",
    properties: { className: ["code-head"] },
    children: [
      {
        type: "element",
        tagName: "span",
        properties: { className: opts.title ? ["code-title"] : ["code-lang"] },
        children: [{ type: "text", value: opts.title ?? opts.label }],
      },
      copyButton(),
    ],
  };
  return {
    type: "element",
    tagName: "figure",
    properties: { className: ["code"], dataLang: opts.lang },
    children: [caption, pre],
  };
}

export function highlightToHast(hl: HighlighterCore, source: string, langInput: string | undefined, meta?: string) {
  let lang = languageOf(langInput);
  if (lang !== "text" && !hl.getLoadedLanguages().includes(lang)) lang = "text";
  const code = source.replace(/\n$/, "");
  const root = hl.codeToHast(code, {
    lang,
    themes: THEMES,
    defaultColor: false,
    meta: { __raw: meta ?? "" },
    transformers: [
      transformerMetaHighlight(),
      transformerNotationHighlight({ matchAlgorithm: "v3" }),
      transformerNotationDiff({ matchAlgorithm: "v3" }),
      transformerNotationFocus({ matchAlgorithm: "v3" }),
    ],
  });
  const pre = root.children.find((node): node is Element => node.type === "element" && node.tagName === "pre");
  if (pre) {
    // The page sets the code background; drop Shiki's inline theme colours on <pre>.
    delete pre.properties.style;
  }
  return { pre, lang };
}

/** Replaces every fenced block with a highlighted, captioned figure. Mermaid stays as source for the client. */
export function rehypeCode() {
  return async (tree: Root, file: VFile) => {
    const targets: { parent: Element | Root; index: number; pre: Element; code: Element }[] = [];
    visit(tree, "element", (node, index, parent) => {
      if (node.tagName !== "pre" || index === undefined || !parent) return;
      const code = node.children.find((c): c is Element => c.type === "element" && c.tagName === "code");
      if (!code) return;
      targets.push({ parent: parent as Element | Root, index, pre: node, code });
      return SKIP;
    });
    if (!targets.length) return;
    const hl = await highlighter();
    for (const { parent, index, code } of targets) {
      const langRaw = codeLanguage(code);
      const metaRaw = codeMetaString(code);
      const meta = parseMeta(metaRaw);
      const source = toString(code);
      if (languageOf(langRaw) === "mermaid") {
        (file.data as { hasMermaid?: boolean }).hasMermaid = true;
        parent.children[index] = {
          type: "element",
          tagName: "figure",
          properties: { className: ["diagram"] },
          children: [
            {
              type: "element",
              tagName: "pre",
              properties: { className: ["mermaid"], dataSource: source },
              children: [{ type: "text", value: source }],
            },
          ],
        };
        continue;
      }
      const { pre, lang } = highlightToHast(hl, source, langRaw, metaRaw);
      if (!pre) continue;
      parent.children[index] = codeFigure(pre, { lang, title: meta.title, label: labelOf(lang) });
    }
  };
}
