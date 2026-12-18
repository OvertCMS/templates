import { escapeAttr, escapeText } from "./sanitize";

/**
 * Post blocks, all written in plain Markdown so they survive any editor and read well as text:
 *
 * ```split            a two-pane figure card: a button on the left, notes cycling on the right
 * ```demo             an animated demo panel with replay, pause and numbered note markers
 *                     (`kind:`, `label:`, `alt:`, `caption:` and `1: 50% 40% Note` lines)
 * ```lang output="…"  a quiet output block (label top right, faded edges) instead of a code frame
 * > [!aside] note     a hand-drawn bracket beside the paragraph with a handwritten margin note
 * > [!link] url       a full-width link card with an arrow
 *
 * `markdown.ts` calls these while it renders. They build trusted markup from the author's text
 * (always escaped), so authors never need classes, styles or scripts.
 */

/** One attribute: nothing for undefined, a bare name for "". */
function attr(name: string, value: string | number | undefined): string {
  if (value === undefined) return "";
  return value === "" ? ` ${name}` : ` ${name}="${escapeAttr(String(value))}"`;
}

export const ICON = {
  replay:
    '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M13.2 6.3A5.4 5.4 0 1 0 13.4 9.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="2.6 2.2"/><path d="M13.6 2.9v3.7H9.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  pause:
    '<svg class="i-pause" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M5.5 3.5v9M10.5 3.5v9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><svg class="i-play" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M5.2 3.6 12.4 8l-7.2 4.4Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  ring: '<svg class="split-ring" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><circle cx="8" cy="8" r="6.5" pathLength="100"/></svg>',
  arrow:
    '<svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true"><path d="M4.2 9.8 9.8 4.2M5.2 4.2h4.6v4.6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  external:
    '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M7 3.5H4.5a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1V9M9.5 3.5h3v3M12.5 3.5 7.5 8.5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  bracket:
    '<svg class="aside-bracket" viewBox="0 0 10 100" preserveAspectRatio="none" aria-hidden="true"><path d="M1.2 1.6C3.6 1.1 6.4 1.2 8.7 1.9C8.3 18 8.9 34 8.5 51C8.2 67 8.8 83 8.4 98.3C6.1 98.9 3.4 98.7 1.3 98.1"/></svg>',
};

/** Demo art: three original CSS animations, picked with `kind:` inside a ```demo block. */
const DEMOS: Record<string, { label: string; html: string }> = {
  // The send button's text comes from the block's `label:` line, so only its spinner and tick are fixed.
  send: {
    label: "A button that turns into a spinner, then a tick",
    html: '<span class="ds-spin"></span><svg class="ds-tick" viewBox="0 0 16 16"><path d="M3.6 8.4 6.6 11.4 12.4 4.8" pathLength="1"/></svg>',
  },
  toggle: {
    label: "A switch that slides on, holds, and slides off again",
    html: '<span class="demo-art demo-toggle"><span class="dt-track"><span class="dt-knob"></span></span></span>',
  },
  bookmark: {
    label: "A bookmark that fills in with a small pop",
    html: '<span class="demo-art demo-bookmark"><svg viewBox="0 0 24 24"><path class="db-shape" d="M7 4.5h10a1 1 0 0 1 1 1V20l-6-3.6L6 20V5.5a1 1 0 0 1 1-1Z"/></svg><i></i><i></i><i></i><i></i></span>',
  },
};

/** `key: value` lines and the rest, from a fenced block body. */
function parseBody(source: string, keys: string[]) {
  const fields: Record<string, string> = {};
  const rest: string[] = [];
  for (const line of source.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const m = /^([a-z]+)\s*:\s*(.*)$/i.exec(trimmed);
    if (m && keys.includes(m[1]!.toLowerCase())) fields[m[1]!.toLowerCase()] = m[2]!.trim();
    else rest.push(trimmed);
  }
  return { fields, rest };
}

const caption = (value: string | undefined) => (value ? `<figcaption>${escapeText(value)}</figcaption>` : "");

/** ```split: `button:`, `label:`, `caption:`, then one `"Quote" | sub-label` line per stage. */
export function splitCard(source: string): string {
  const { fields, rest } = parseBody(source, ["button", "label", "caption"]);
  const stages = rest
    .map((line) => line.replace(/^[-*]\s+/, "").split("|").map((part) => part.trim()))
    .filter(([quote]) => quote)
    .slice(0, 6);
  if (!stages.length) stages.push(["…", ""]);
  const button = fields.button || "Save";
  const label = fields.label || "";
  return (
    `<figure class="split" data-split><div class="split-card">` +
    `<div class="split-left"><span class="split-button" data-press>${escapeText(button)}</span></div>` +
    `<div class="split-right"><div class="split-top">${ICON.ring}<span>${escapeText(label)}</span></div>` +
    `<ol class="split-stages"${attr("aria-label", label || undefined)}>` +
    stages
      .map(
        ([quote, sub], i) =>
          `<li${attr("data-on", i === 0 ? "" : undefined)}><span class="split-quote">${escapeText(quote!)}</span>` +
          `${sub ? `<span class="split-sub">${escapeText(sub)}</span>` : ""}</li>`,
      )
      .join("") +
    `</ol><div class="split-dashes">` +
    stages
      .map(
        ([, sub], i) =>
          `<button type="button"${attr("data-on", i === 0 ? "" : undefined)}${attr("aria-label", `Show stage ${i + 1}${sub ? `: ${sub}` : ""}`)}><i></i></button>`,
      )
      .join("") +
    `</div></div></div>${caption(fields.caption)}</figure>`
  );
}

const pct = (value: string | undefined, fallback: number) => {
  const n = Number.parseFloat(value ?? "");
  return Number.isFinite(n) ? Math.min(96, Math.max(4, n)) : fallback;
};

/** Tooltips of the demo controls, from the Interface words in Site settings. */
export interface DemoWords {
  replay: string;
  pause: string;
  play: string;
  /** A dropped note's tooltip, with {x} and {y} for its position. */
  new_note: string;
}

/**
 * ```demo: `kind:` (send, toggle or bookmark), `label:` (the send button's text), `alt:` (what the
 * animation shows, for screen readers), `caption:`, and `1: 50% 40% Note` marker lines.
 */
export function demoPanel(source: string, words: DemoWords): string {
  const { fields, rest } = parseBody(source, ["kind", "label", "alt", "caption"]);
  const kind = DEMOS[fields.kind?.toLowerCase() ?? ""] ? fields.kind!.toLowerCase() : "send";
  const markers = rest
    .map((line) => /^(\d{1,2})\s*[:.)]\s*([\d.]+)%?\s*[, ]\s*([\d.]+)%?\s*(.*)$/.exec(line))
    .filter((m): m is RegExpExecArray => Boolean(m))
    .slice(0, 9)
    .map((m, i) => ({ n: i + 1, x: pct(m[2], 50), y: pct(m[3], 50), note: m[4]!.trim() }));
  const art =
    kind === "send"
      ? `<span class="demo-art demo-send"><span class="ds-label">${escapeText(fields.label || "Send")}</span>${DEMOS.send!.html}</span>`
      : DEMOS[kind]!.html;
  return (
    `<figure class="demo"${attr("data-demo", kind)}${attr("data-new-note", words.new_note)}>` +
    `<div class="demo-stage" data-stage role="group"${attr("aria-label", fields.alt || DEMOS[kind]!.label)}>` +
    `<span class="demo-hold" data-art>${art}</span>` +
    `<button type="button" class="demo-replay" data-replay aria-label="Replay the demo and clear new notes"${attr("title", words.replay)}>${ICON.replay}</button>` +
    `<button type="button" class="demo-pause" data-pause aria-label="Pause the demo" aria-pressed="false"${attr("title", words.pause)}` +
    `${attr("data-title-pause", words.pause)}${attr("data-title-play", words.play)}>${ICON.pause}</button>` +
    markers
      .map(
        (m) =>
          `<button type="button" class="demo-marker" data-marker${attr("style", `left:${m.x}%;top:${m.y}%`)}` +
          `${attr("aria-label", `Note ${m.n}${m.note ? `: ${m.note}` : ""}`)}>${m.n}` +
          `${m.note ? `<span class="demo-tip" aria-hidden="true">${escapeText(m.note)}</span>` : ""}</button>`,
      )
      .join("") +
    `</div>${caption(fields.caption)}</figure>`
  );
}

/** The label of ```lang output or ```lang output="Label", or undefined for an ordinary block. */
export function metaOutput(meta: string): string | undefined {
  const m = /(?:^|\s)output(?:=(?:"([^"]*)"|'([^']*)'|(\S+)))?(?=\s|$)/.exec(meta);
  if (!m) return undefined;
  return (m[1] ?? m[2] ?? m[3] ?? "Output").trim() || "Output";
}

/** ```lang output: the output block. */
export function outputBlock(code: string, label: string): string {
  return (
    `<figure class="output"><span class="output-label">${escapeText(label)}</span>` +
    `<pre class="output-area" tabindex="0"><code>${escapeText(code)}</code></pre></figure>`
  );
}

/** The directive on a quote's first line: `[!aside] the gap` or `[!link] /writing/x`, and the rest. */
export function directive(markdown: string): { kind: "aside" | "link"; arg: string; body: string } | undefined {
  const m = /^\s*\[!(aside|link)\][ \t]*([^\n]*)\n?/i.exec(markdown);
  if (!m) return undefined;
  return { kind: m[1]!.toLowerCase() as "aside" | "link", arg: m[2]!.trim(), body: markdown.slice(m[0].length) };
}

/** `> [!aside] note`: the quote's text beside a hand-drawn bracket, with the note in the margin. */
export function asideNote(note: string, bodyHtml: string): string {
  return (
    `<div class="aside" data-aside><div class="aside-body">${bodyHtml.trimEnd()}${ICON.bracket}</div>` +
    `<p class="aside-note" role="note">${escapeText(note)}</p></div>`
  );
}

/** `> [!link] url`: a full-width card; the quote's text (inline, paragraphs unwrapped) is its title. */
export function linkCard(href: string, bodyHtml: string): string {
  const external = /^(?:https?:)?\/\//i.test(href);
  const inner = bodyHtml.replace(/<\/?p>/g, "").trim();
  return (
    `<div class="card-wrap"><a class="card" data-card${attr("href", href)}${external ? ' target="_blank" rel="noopener noreferrer"' : ""}>` +
    `<span class="card-text">${inner || escapeText(href)}</span>` +
    `${external ? '<span class="sr-only"> (opens in a new tab)</span>' : ""}` +
    `<span class="card-arrow">${ICON.arrow}</span></a></div>`
  );
}
