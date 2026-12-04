/**
 * An entry's public URL for the site's *current* base URL.
 *
 * Core stores `entry.publicUrl` when the entry is written, so entries saved before the site's
 * Public Website URL was set (or changed) keep a bare path like `/blog/hello`. This rebuilds the
 * URL the same way Core does (`computePublicURL`: template → `{slug}` / `{locale}` → base + path)
 * so copying and opening always use the full, current address.
 */
export function entryPublicUrl({
  baseUrl,
  urlTemplate,
  slug,
  locale,
  storedUrl,
}: {
  baseUrl?: string;
  urlTemplate?: string;
  slug?: string;
  locale?: string;
  storedUrl?: string;
}): string {
  const base = (baseUrl ?? "").trim().replace(/\/+$/, "");
  const template = (urlTemplate ?? "").trim();

  // Templates without {slug} (e.g. a singleton homepage at "/") don't need one.
  if (template && (slug || !template.includes("{slug}"))) {
    let path = template.split("{slug}").join(slug ?? "").split("{locale}").join(locale ?? "");
    if (!path.startsWith("/")) path = `/${path}`;
    return base ? base + path : path;
  }

  // No template to rebuild from: complete a stored bare path with the current base URL.
  const stored = (storedUrl ?? "").trim();
  if (stored.startsWith("/") && base) return base + stored;
  return stored;
}

export function isAbsoluteHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

/**
 * The entry's public page with a draft preview token: `<publicUrl>?preview=<token>`, the
 * convention frontends read and forward to Delivery as `X-Preview-Token`. Existing query
 * parameters and the hash are preserved. `publicUrl` must be an absolute http(s) URL.
 */
export function buildPreviewUrl(publicUrl: string, token: string): string {
  const url = new URL(publicUrl);
  url.searchParams.set("preview", token);
  return url.toString();
}
