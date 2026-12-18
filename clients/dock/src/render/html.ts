/**
 * Tiny HTML-string helpers for the shared render functions in `src/render/`. They reproduce how
 * Astro serialises templates, so pages rendered through `set:html` are byte-identical to the
 * markup Astro would write itself.
 *
 * Plain TypeScript with no imports.
 */

const TEXT = /[&<>'"]/g;
const TEXT_ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" };

/** Escapes a text expression like Astro's `{value}`. */
export function esc(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return "";
  return String(value).replace(TEXT, (c) => TEXT_ENTITIES[c]!);
}

/** One attribute like Astro's `name={value}`: left out when nullish, bare when empty. */
export function attr(name: string, value: string | number | undefined | null): string {
  if (value === undefined || value === null) return "";
  const str = String(value);
  if (str === "") return ` ${name}`;
  return ` ${name}="${str.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"`;
}

type ClassValue = string | undefined | null | false | Record<string, boolean | undefined>;

/** `class:list={[...]}`: the truthy names joined by spaces; the attribute is left out when empty. */
export function classList(...values: ClassValue[]): string {
  const names: string[] = [];
  for (const value of values) {
    if (!value) continue;
    if (typeof value === "string") names.push(value);
    else for (const [name, on] of Object.entries(value)) if (on) names.push(name);
  }
  return names.length ? attr("class", names.join(" ")) : "";
}

/** Opens links to other sites in a new tab, like `{...external(href)}` in the templates. */
export function externalAttrs(external: boolean, rel = "noopener"): string {
  return external ? ` target="_blank" rel="${rel}"` : "";
}
