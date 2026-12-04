/** Escapes text for HTML. */
export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * Tiny inline Markdown for short OpenAPI descriptions: `code`, **bold**, *em* and
 * [links](url). Thousands of schema fields render through this, so it stays a regex pass.
 */
export function inlineMarkdown(value: string | undefined): string {
  if (!value) return "";
  const codes: string[] = [];
  let out = escapeHtml(value.trim()).replace(/`([^`]+)`/g, (_m, code: string) => {
    codes.push(`<code>${code}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  out = out
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\(((?:https?:\/\/|\/|#)[^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\n{2,}/g, "</p><p>")
    .replace(/\n/g, " ");
  out = out.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => codes[Number(i)] ?? "");
  return out.includes("</p><p>") ? `<p>${out}</p>` : out;
}

/** Plain text from Markdown and MDX, for search and descriptions. */
export function markdownToText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<([A-Z][A-Za-z]*)\b[^>]*\btitle="([^"]*)"[^>]*>/g, " $2. ")
    .replace(/<\/?[A-Za-z][^>]*>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/^\s*>\s?(\[![A-Z]+\])?/gm, "")
    .replace(/\|/g, " ")
    .replace(/^\s*:?-{3,}:?\s*$/gm, " ")
    .replace(/[*~`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
