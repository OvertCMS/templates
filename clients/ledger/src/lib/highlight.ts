/**
 * A small syntax highlighter for code blocks, with no dependencies. It splits code into the
 * pieces a reader tells apart (keywords, strings, comments, numbers, names, tags, attributes) for
 * the languages a site like this one shows, and leaves anything else as plain text. It returns
 * kinds, not colours: `markdown.ts` maps each kind to a class, so the palette lives in CSS.
 *
 * Pure TypeScript with no imports.
 */

export type Kind =
  | "keyword"
  | "operator"
  | "punct"
  | "string"
  | "comment"
  | "number"
  | "constant"
  | "builtin"
  | "function"
  | "type"
  | "object"
  | "property"
  | "tag"
  | "attr"
  | "variable"
  | "unit"
  | "inserted"
  | "deleted"
  | "meta";

export interface Piece {
  text: string;
  kind?: Kind;
}

const ALIASES: Record<string, string> = {
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  console: "bash",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  ts: "typescript",
  mts: "typescript",
  cts: "typescript",
  yml: "yaml",
  py: "python",
  rs: "rust",
  golang: "go",
  xml: "html",
  svg: "html",
  astro: "html",
  vue: "html",
  svelte: "html",
  jsonc: "json",
  json5: "json",
  patch: "diff",
  postgres: "sql",
  postgresql: "sql",
  mysql: "sql",
  sqlite: "sql",
};

/** The canonical name of a fence language (`ts` → `typescript`). */
export function languageOf(lang: string): string {
  const l = lang.toLowerCase();
  return ALIASES[l] ?? l;
}

/**
 * The code as lines of pieces, or `undefined` for a language this highlighter does not know
 * (Markdown and plain text included), which the caller shows as plain lines.
 */
export function highlight(code: string, lang: string): Piece[][] | undefined {
  const tokenize = LANGUAGES[languageOf(lang)];
  return tokenize ? toLines(tokenize(code)) : undefined;
}

/** Splits pieces at line breaks and merges neighbours of the same kind. */
function toLines(pieces: Piece[]): Piece[][] {
  const lines: Piece[][] = [[]];
  for (const piece of pieces) {
    piece.text.split("\n").forEach((text, i) => {
      if (i > 0) lines.push([]);
      if (!text) return;
      const line = lines[lines.length - 1]!;
      const last = line[line.length - 1];
      if (last && last.kind === piece.kind) last.text += text;
      else line.push({ text, kind: piece.kind });
    });
  }
  return lines;
}

/* ------------------------------------------------------------------------------------------ */
/* The scanner: at each position the first rule that matches wins; anything else is plain.     */
/* ------------------------------------------------------------------------------------------ */

/** A rule's verdict: a kind for the whole match, pieces, or `null` to let the next rule try. */
type Verdict = Kind | undefined | Piece[] | null;
type Rule = [RegExp, Kind | undefined | ((match: RegExpExecArray, src: string, at: number) => Verdict)];

function scan(src: string, rules: Rule[]): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  let plain = "";
  const flush = () => {
    if (plain) out.push({ text: plain });
    plain = "";
  };
  next: while (at < src.length) {
    for (const [re, judge] of rules) {
      re.lastIndex = at;
      const match = re.exec(src);
      if (!match || !match[0]) continue;
      const verdict = typeof judge === "function" ? judge(match, src, at) : judge;
      if (verdict === null) continue;
      flush();
      if (Array.isArray(verdict)) out.push(...verdict);
      else out.push({ text: match[0], kind: verdict });
      at += match[0].length;
      continue next;
    }
    plain += src[at];
    at++;
  }
  flush();
  return out;
}

const words = (list: string) => new Set(list.split(/\s+/).filter(Boolean));

/** The text since the start of the line, before `at`. */
const lineBefore = (src: string, at: number) => src.slice(src.lastIndexOf("\n", at - 1) + 1, at);

/** The last character before `at` that is not a space or tab. */
function charBefore(src: string, at: number): string {
  let i = at - 1;
  while (i >= 0 && (src[i] === " " || src[i] === "\t")) i--;
  return i >= 0 ? src[i]! : "";
}

const peek = (re: RegExp, src: string, at: number) => {
  re.lastIndex = at;
  return re.test(src);
};

const DQ = /"(?:\\[\s\S]|[^"\\\n])*"?/y;
const SQ = /'(?:\\[\s\S]|[^'\\\n])*'?/y;
const NUMBER = /(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*(?:\.\d[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d+)?)[a-zA-Z]*/y;
const CALL = /\s*\(/y;
const MEMBER = /\s*\??\.(?!\.)/y;
const SLASH_COMMENTS: Rule[] = [
  [/\/\/[^\n]*/y, "comment"],
  [/\/\*[\s\S]*?(?:\*\/|$)/y, "comment"],
];

/* ------------------------------------------------------------------------------ C-like code */

interface CLike {
  keywords: string;
  constants: string;
  builtins?: string;
  /** Rules tried before strings, numbers and names (comments, special strings, tags). */
  before?: Rule[];
  /** Capitalised names are types. */
  types?: boolean;
  /** Keywords that declare a constant whose name follows (`const`). */
  declares?: string;
  /** Whether ALL_CAPS names are constants (otherwise they are types, as in Swift). Default true. */
  capsConstants?: boolean;
  caseInsensitive?: boolean;
}

function cLike(o: CLike): (src: string) => Piece[] {
  const fold = (w: string) => (o.caseInsensitive ? w.toLowerCase() : w);
  const keywords = words(fold(o.keywords));
  const constants = words(fold(o.constants));
  const builtins = words(fold(o.builtins ?? ""));
  const declares = words(o.declares ?? "");
  let declared = false;
  const rules: Rule[] = [
    ...(o.before ?? SLASH_COMMENTS),
    [DQ, "string"],
    [SQ, "string"],
    [NUMBER, "number"],
    [
      /[A-Za-z_$][\w$]*/y,
      (m, src, at) => {
        const word = m[0];
        const key = fold(word);
        const after = at + word.length;
        const wasDeclared = declared;
        declared = declares.has(word);
        if (keywords.has(key)) return "keyword";
        if (constants.has(key)) return "constant";
        if (builtins.has(key)) return "builtin";
        if (peek(CALL, src, after)) return "function";
        if (wasDeclared) return "constant";
        if (o.types && /^[A-Z]/.test(word)) return o.capsConstants !== false && /^[A-Z][A-Z\d_]+$/.test(word) ? "constant" : "type";
        if (peek(MEMBER, src, after)) return "object";
        if (src[at - 1] === "." && src[at - 2] !== ".") return "property";
        return undefined;
      },
    ],
    [/=>|->|\.\.\.|===?|!==?|<=|>=|&&=?|\|\|=?|\?\?=?|<<=?|>>>?=?|[-+*/%&|^~!?:=]=?/y, "operator"],
    [/,/y, "punct"],
  ];
  return (src) => {
    declared = false;
    return scan(src, rules);
  };
}

const JS_KEYWORDS =
  "async await break case catch class const continue debugger default delete do else export extends finally for from function get if import in instanceof let new of return set static super switch throw try typeof var void while with yield as";
const JS_CONSTANTS = "true false null undefined NaN Infinity this";
// `void` is a type in TypeScript, coloured with the other built-in types.
const TS_KEYWORDS = `${JS_KEYWORDS.replace(" void", "")} abstract accessor asserts declare enum global implements infer interface is keyof module namespace override private protected public readonly satisfies type unique`;
const TS_BUILTINS = "any bigint boolean never number object string symbol unknown void";
const TEMPLATE: Rule = [/`(?:\\[\s\S]|[^`\\])*`?/y, "string"];
const DECORATOR: Rule = [/@[A-Za-z_]\w*/y, "meta"];

/** `<Tag` and `</Tag` where an expression can start (not `a < b`). */
const JSX_TAG: Rule = [
  /(<\/?)([A-Za-z][\w.:-]*)/y,
  (m, src, at) => {
    const before = charBefore(src, at);
    const word = /(\w+)\s*$/.exec(src.slice(Math.max(0, at - 12), at))?.[1];
    if (before && !"(=>{,?:;&|[}".includes(before) && word !== "return") return null;
    return [{ text: m[1]! }, { text: m[2]!, kind: "tag" }];
  },
];

const javascript = cLike({ keywords: JS_KEYWORDS, constants: JS_CONSTANTS, before: [...SLASH_COMMENTS, TEMPLATE], types: true, declares: "const" });
const typescript = cLike({
  keywords: TS_KEYWORDS,
  constants: JS_CONSTANTS,
  builtins: TS_BUILTINS,
  before: [...SLASH_COMMENTS, TEMPLATE, DECORATOR],
  types: true,
  declares: "const",
});
const jsx = cLike({ keywords: JS_KEYWORDS, constants: JS_CONSTANTS, before: [...SLASH_COMMENTS, TEMPLATE, JSX_TAG], types: true, declares: "const" });
const tsx = cLike({
  keywords: TS_KEYWORDS,
  constants: JS_CONSTANTS,
  builtins: TS_BUILTINS,
  before: [...SLASH_COMMENTS, TEMPLATE, DECORATOR, JSX_TAG],
  types: true,
  declares: "const",
});

const swift = cLike({
  keywords:
    "actor any as associatedtype async await break case catch class continue convenience default defer deinit didSet do dynamic else enum extension fallthrough fileprivate final for func get guard if import in indirect init inout internal is lazy let mutating nonisolated open operator override private protocol public repeat required rethrows return set some static struct subscript super switch throw throws try typealias unowned var weak where while willSet",
  constants: "true false nil self Self",
  builtins: "Int Int8 Int16 Int32 Int64 UInt UInt8 UInt16 UInt32 UInt64 Double Float CGFloat String Character Bool Void Array Dictionary Set Optional Data Date URL Error",
  // A colon in Swift separates a name from its type and reads as punctuation, not an operator.
  before: [...SLASH_COMMENTS, [/"""[\s\S]*?(?:"""|$)/y, "string"], [/@[A-Za-z_]\w*/y, "meta"], [/#[A-Za-z_]\w*/y, "meta"], [/:/y, undefined]],
  types: true,
  capsConstants: false,
});

const go = cLike({
  keywords: "break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var",
  constants: "true false nil iota",
  builtins: "any bool byte complex64 complex128 error float32 float64 int int8 int16 int32 int64 rune string uint uint8 uint16 uint32 uint64 uintptr append cap close copy delete len make new panic print println recover",
  before: [...SLASH_COMMENTS, [/`[^`]*`?/y, "string"]],
  types: true,
  declares: "const",
});

const rust = cLike({
  keywords:
    "as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return static struct super trait type unsafe use where while",
  constants: "true false self Self None Some Ok Err",
  builtins: "i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 bool char str String Vec Option Result Box",
  before: [
    ...SLASH_COMMENTS,
    [/r#*"[\s\S]*?"#*/y, "string"],
    [/'(?:\\.|[^'\\\n])'/y, "string"],
    [/'[A-Za-z_]\w*/y, "meta"],
    [/#!?\[[^\]\n]*\]?/y, "meta"],
    [/[A-Za-z_]\w*!(?=\s*[([{])/y, "function"],
  ],
  types: true,
});

const python = cLike({
  keywords:
    "and as assert async await break case class continue def del elif else except finally for from global if import in is lambda match nonlocal not or pass raise return try while with yield",
  constants: "True False None self cls",
  builtins: "bool bytes dict float frozenset int list object print range set str tuple type len",
  before: [
    [/#[^\n]*/y, "comment"],
    [/[rRbBuUfF]{0,2}("""|''')[\s\S]*?(?:\1|$)/y, "string"],
    [/[rRbBuUfF]{1,2}(?=["'])/y, "string"],
    [/@[A-Za-z_][\w.]*/y, "meta"],
  ],
  types: true,
});

const sql = cLike({
  keywords:
    "add all alter and as asc begin between by case check column commit constraint create cross default delete desc distinct drop else end exists foreign from full group having if in index inner insert into is join key left like limit not null offset on or order outer primary references returning right rollback select set table then transaction union unique update using values view when where with",
  constants: "true false null",
  builtins: "bigint boolean char date decimal float int integer json jsonb numeric real serial smallint text time timestamp timestamptz uuid varchar",
  before: [[/--[^\n]*/y, "comment"], [/\/\*[\s\S]*?(?:\*\/|$)/y, "comment"], [/'(?:''|[^'])*'?/y, "string"]],
  caseInsensitive: true,
});

/* -------------------------------------------------------------------------------------- CSS */

function css(src: string): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  let depth = 0;
  let value = false;
  let prelude = false;
  let plain = "";
  const push = (text: string, kind?: Kind) => {
    if (!kind) {
      plain += text;
      return;
    }
    if (plain) out.push({ text: plain });
    plain = "";
    out.push({ text, kind });
  };
  const take = (re: RegExp) => {
    re.lastIndex = at;
    const m = re.exec(src);
    return m && m[0] ? m : null;
  };
  while (at < src.length) {
    let m: RegExpExecArray | null;
    if ((m = take(/\/\*[\s\S]*?(?:\*\/|$)/y))) push(m[0], "comment");
    else if ((m = take(DQ)) || (m = take(SQ))) push(m[0], "string");
    else if (value) {
      const c = src[at]!;
      if (c === ";" || c === "}" || c === "{") {
        value = false;
        if (c === "}") depth--;
        if (c === "{") depth++;
        push(c);
      } else if ((m = take(/!important\b/y))) push(m[0], "keyword");
      else if ((m = take(/#[\da-fA-F]{3,8}\b/y))) push(m[0], "constant");
      else if ((m = take(/(-?(?:\d+\.?\d*|\.\d+))([a-zA-Z%]+)?/y))) {
        push(m[1]!, "number");
        if (m[2]) push(m[2], "unit");
      } else if ((m = take(/--[\w-]+/y))) push(m[0], "variable");
      else if ((m = take(/[A-Za-z-][\w-]*(?=\()/y))) push(m[0], "function");
      else if ((m = take(/[A-Za-z-][\w-]*/y))) push(m[0], "constant");
      else push(c);
    } else if ((m = take(/@[\w-]+/y))) {
      push(m[0], "keyword");
      prelude = true;
    } else if (prelude) {
      const c = src[at]!;
      if (c === "{" || c === ";") {
        prelude = false;
        if (c === "{") depth++;
        push(c);
      } else if ((m = take(/(\d+\.?\d*|\.\d+)([a-zA-Z%]+)?/y))) {
        push(m[1]!, "number");
        if (m[2]) push(m[2], "unit");
      } else if ((m = take(/[\w-]+/y))) push(m[0]);
      else push(c);
    } else {
      const c = src[at]!;
      if (c === "{") {
        depth++;
        push(c);
      } else if (c === "}") {
        depth--;
        push(c);
      } else if (depth > 0 && (m = take(/(?:--)?[A-Za-z-][\w-]*(?=\s*:)/y)) && isProperty(src, at + m[0].length)) {
        push(m[0], "attr");
        at += m[0].length;
        const colon = take(/\s*:/y)!;
        push(colon[0]);
        at += colon[0].length;
        value = true;
        continue;
      } else if ((m = take(/::?[\w-]+/y)) || (m = take(/[.#][\w-]+/y)) || (m = take(/\[[^\]\n]*\]?/y))) push(m[0], "attr");
      else if ((m = take(/[A-Za-z][\w-]*|\*/y))) push(m[0], "tag");
      else push(c);
    }
    at += m ? m[0].length : 1;
  }
  if (plain) out.push({ text: plain });
  return out;
}

/** `name:` starts a declaration unless a `{` comes before the next `;` or `}` (then it is a selector). */
function isProperty(src: string, from: number): boolean {
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (c === "{") return false;
    if (c === ";" || c === "}") return true;
  }
  return true;
}

/* ------------------------------------------------------------------------------------- HTML */

const TAG = /<\/?[A-Za-z][\w:-]*(?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*\s*\/?>?/y;

function tagPieces(text: string): Piece[] {
  const head = /^(<\/?)([A-Za-z][\w:-]*)/.exec(text)!;
  const out: Piece[] = [{ text: head[1]! }, { text: head[2]!, kind: "tag" }];
  const re = /(\s*)([^\s"'>/=]+)(?:(\s*=\s*)("[^"]*"|'[^']*'|[^\s"'=<>`]+))?|(\s*\/?>)/y;
  re.lastIndex = head[0].length;
  let m: RegExpExecArray | null;
  let at = head[0].length;
  while (at < text.length && (m = re.exec(text)) && m[0]) {
    if (m[5]) out.push({ text: m[5] });
    else {
      if (m[1]) out.push({ text: m[1] });
      out.push({ text: m[2]!, kind: "attr" });
      if (m[3]) out.push({ text: m[3] }, { text: m[4]!, kind: "string" });
    }
    at = re.lastIndex;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/** `<style>` and `<script>` with their contents in CSS and JavaScript. */
function embedded(m: RegExpExecArray): Piece[] {
  const open = m[1]!;
  const body = m[3] ?? "";
  const inner = m[2]!.toLowerCase() === "style" ? css(body) : javascript(body);
  return [...tagPieces(open), ...inner];
}

const html = (src: string) =>
  scan(src, [
    [/<!--[\s\S]*?(?:-->|$)/y, "comment"],
    [/<!DOCTYPE[^>]*>?/iy, "meta"],
    [/(<(style|script)\b[^>]*>)([\s\S]*?)(?=<\/\2>|$)/iy, embedded],
    [TAG, (m) => tagPieces(m[0])],
    [/&(?:#\d+|#x[\da-fA-F]+|\w+);/y, "constant"],
  ]);

/* ------------------------------------------------------------------------------------- JSON */

const json = (src: string) =>
  scan(src, [
    ...SLASH_COMMENTS,
    [/"(?:\\.|[^"\\\n])*"(?=\s*:)/y, "attr"],
    [DQ, "string"],
    [/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y, "number"],
    [/\b(?:true|false|null)\b/y, "constant"],
  ]);

/* ------------------------------------------------------------------------------------- YAML */

const YAML_KEY = /([ \t]*)((?:-[ \t]+)*)("[^"\n]*"|'[^'\n]*'|[^\s#:'"\-[\]{},&*!|>%@`][^:#\n]*?|-[^\s:#][^:#\n]*?)([ \t]*:)(?=\s|$)/y;

const yaml = (src: string) =>
  scan(src, [
    [
      YAML_KEY,
      (m, s, at) => {
        if (at > 0 && s[at - 1] !== "\n") return null;
        const out: Piece[] = [];
        if (m[1]) out.push({ text: m[1] });
        if (m[2]) out.push({ text: m[2], kind: "operator" });
        out.push({ text: m[3]!, kind: "tag" }, { text: m[4]! });
        return out;
      },
    ],
    [/#[^\n]*/y, (_m, s, at) => (at === 0 || /\s/.test(s[at - 1]!) ? "comment" : null)],
    [/^(?:---|\.\.\.)(?=\s|$)/my, "meta"],
    [DQ, "string"],
    [SQ, "string"],
    [/[&*][\w-]+/y, "variable"],
    [/-(?=[ \t])|[|>][-+]?(?=[ \t]*(?:#|$))/my, "operator"],
    [/(?:true|false|null|yes|no|on|off|~)(?=[ \t]*(?:#|,|\]|\}|$))/imy, "constant"],
    [/-?\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?(?=[ \t]*(?:#|,|\]|\}|$))/my, "number"],
    [/[^\s#,[\]{}][^#\n,[\]{}]*?(?=[ \t]+#|[ \t]*(?:,|\]|\})|[ \t]*$)/my, "string"],
  ]);

/* ------------------------------------------------------------------------------------- Bash */

const BASH_KEYWORDS = words(
  "if then else elif fi for while until do done case esac in function select time return export local readonly declare unset source alias break continue exit",
);
const COMMAND_AFTER = words("then do else elif sudo time exec xargs env");

const bash = (src: string) =>
  scan(src, [
    [/\$(?:\{[^}\n]*\}?|[A-Za-z_]\w*|[0-9@#?*!$-])/y, "variable"],
    [/#[^\n]*/y, (_m, s, at) => (at === 0 || /\s/.test(s[at - 1]!) ? "comment" : null)],
    [/"(?:\\[\s\S]|[^"\\])*"?/y, "string"],
    [/'[^']*'?/y, "string"],
    [/&&|\|\||[|;&]|[<>]{1,2}&?\d?/y, "operator"],
    [/(?<![\w./-])\d+(?![\w./-])/y, "number"],
    [
      /[A-Za-z_][\w.+-]*(?==)/y,
      (_m, s, at) => (isCommandPosition(s, at) ? "variable" : undefined),
    ],
    [
      /[A-Za-z_./~][\w./~+-]*/y,
      (m, s, at) => {
        if (BASH_KEYWORDS.has(m[0])) return "keyword";
        return isCommandPosition(s, at) ? "function" : undefined;
      },
    ],
  ]);

function isCommandPosition(src: string, at: number): boolean {
  const line = lineBefore(src, at);
  if (/^\s*(?:\$\s+)?$/.test(line)) return true;
  const before = charBefore(src, at);
  if (before && "|;&(`".includes(before)) return true;
  const word = /([\w-]+)\s+$/.exec(line)?.[1];
  return word !== undefined && COMMAND_AFTER.has(word) && line.trimEnd().endsWith(word);
}

/* ------------------------------------------------------------------------------------- diff */

function diff(src: string): Piece[] {
  return src.split("\n").flatMap((line, i): Piece[] => {
    const piece: Piece = { text: line };
    if (/^(?:\+\+\+|---|diff |index )/.test(line)) piece.kind = "meta";
    else if (line.startsWith("@@")) piece.kind = "meta";
    else if (line.startsWith("+")) piece.kind = "inserted";
    else if (line.startsWith("-")) piece.kind = "deleted";
    return i > 0 ? [{ text: "\n" }, piece] : [piece];
  });
}

/* ------------------------------------------------------------------------------------------ */

const LANGUAGES: Record<string, (src: string) => Piece[]> = {
  bash,
  css,
  diff,
  go,
  html,
  javascript,
  json,
  jsx,
  python,
  rust,
  sql,
  swift,
  tsx,
  typescript,
  yaml,
};
