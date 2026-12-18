import type { ContentSource, MediaFile } from "./delivery";
import { isRecord } from "./delivery";
import type { OvertImageValue } from "./cms";

/**
 * Uploaded media is copied into the build: every asset referenced by content is fetched once
 * from `/delivery/v1/media/{id}` and served by `src/pages/media/[file].ts` as
 * `/media/<assetId>.<ext>`. Readers' browsers never talk to OvertCMS Core.
 */

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
  "image/svg+xml": "svg",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "audio/mpeg": "mp3",
  "application/pdf": "pdf",
};

export interface Asset extends MediaFile {
  id: string;
  file: string;
  path: string;
}

const assets = new Map<string, Asset>();

/** True for an image, video, audio or file field value. */
export function isMediaValue(value: unknown): value is OvertImageValue {
  return isRecord(value) && typeof value.assetId === "string" && value.assetId.length > 0;
}

/** Walks any content and returns every media asset id it references. */
export function collectAssetIds(value: unknown, into = new Set<string>()): Set<string> {
  if (isMediaValue(value)) into.add(value.assetId);
  if (Array.isArray(value)) for (const item of value) collectAssetIds(item, into);
  else if (isRecord(value)) for (const child of Object.values(value)) collectAssetIds(child, into);
  return into;
}

/** Downloads the given assets (once each) so pages can link to their static copies. */
export async function loadAssets(src: ContentSource, ids: Iterable<string>): Promise<void> {
  await Promise.all(
    [...ids].map(async (id) => {
      if (assets.has(id)) return;
      const file = await src.media(id);
      if (!file) return;
      const ext = EXTENSIONS[file.contentType] ?? "bin";
      const name = `${id.replace(/[^a-zA-Z0-9_-]/g, "")}.${ext}`;
      assets.set(id, { ...file, id, file: name, path: `/media/${name}` });
    }),
  );
}

/** Static URL of a media value, or undefined when it is empty or could not be fetched. */
export function mediaUrl(value: unknown): string | undefined {
  return isMediaValue(value) ? assets.get(value.assetId)?.path : undefined;
}

/** MIME type of a media value's copied file, for example "video/mp4". */
export function mediaType(value: unknown): string | undefined {
  return isMediaValue(value) ? assets.get(value.assetId)?.contentType : undefined;
}

export function allAssets(): Asset[] {
  return [...assets.values()];
}
