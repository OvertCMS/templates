import { ApiError } from "@/api/client";
import { mediaApi } from "@/api/endpoints";
import type { MediaAsset, MediaKind } from "@/api/types";
import { errorMessage } from "@/lib/errors";

export const DIRECT_UPLOAD_MAX_BYTES = 25 * 1024 * 1024; // 25 MiB

const EXT_MIME_MAP: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  svg: "image/svg+xml",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  flac: "audio/flac",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  pdf: "application/pdf",
  csv: "text/csv",
  txt: "text/plain",
  json: "application/json",
  zip: "application/zip",
};

export function inferMimeType(file: File): string {
  if (file.type && file.type.trim() !== "") {
    return file.type;
  }
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return EXT_MIME_MAP[ext] ?? "application/octet-stream";
}

export function getMediaDisplayUrl(asset: Pick<MediaAsset, "id" | "url">): string {
  return asset.url?.trim() || `/delivery/v1/media/${encodeURIComponent(asset.id)}`;
}

export function formatDurationMs(ms?: number): string {
  if (!ms || ms <= 0) return "—";
  const totalSec = Math.round(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function acceptStringForKinds(kinds?: MediaKind[]): string | undefined {
  if (!kinds || kinds.length === 0) return undefined;
  const parts: string[] = [];
  for (const k of kinds) {
    if (k === "image") parts.push("image/*");
    else if (k === "audio") parts.push("audio/*");
    else if (k === "video") parts.push("video/*");
    else if (k === "document") parts.push("application/pdf,text/*,.doc,.docx,.csv,.json,.zip");
  }
  return parts.join(",");
}

export interface MediaInUseRef {
  entryId: string;
  field: string;
}

export interface MediaInUseConflict {
  assetId: string;
  message: string;
  referencedBy: MediaInUseRef[];
}

export function parseMediaInUseError(err: unknown): MediaInUseConflict | null {
  if (!(err instanceof ApiError)) return null;
  if (err.status !== 409 || err.code !== "media_in_use") return null;
  const details = err.details ?? {};
  const rawRefs = Array.isArray(details.referencedBy)
    ? (details.referencedBy as Array<{ entryId?: string; field?: string }>)
    : [];
  return {
    assetId: typeof details.assetId === "string" ? details.assetId : "",
    message: errorMessage(err),
    referencedBy: rawRefs
      .filter((r) => Boolean(r?.entryId))
      .map((r) => ({ entryId: String(r.entryId), field: String(r.field ?? "") })),
  };
}

export interface UploadFileResult {
  asset: MediaAsset;
  deduplicated: boolean;
  mode: "direct" | "presigned";
}

export async function uploadMediaFile(
  siteSlug: string,
  file: File,
  options: {
    forcePresigned?: boolean;
    onProgress?: (pct: number) => void;
  } = {},
): Promise<UploadFileResult> {
  const usePresigned = Boolean(options.forcePresigned) || file.size > DIRECT_UPLOAD_MAX_BYTES;
  const onProgress = options.onProgress;

  if (!usePresigned) {
    onProgress?.(20);
    const formData = new FormData();
    formData.append("file", file, file.name);
    const res = await mediaApi.uploadDirect(siteSlug, formData);
    onProgress?.(100);
    return {
      asset: res.asset,
      deduplicated: Boolean(res.deduplicated),
      mode: "direct",
    };
  }

  // Presigned 3-step upload: upload-intent -> PUT uploadUrl -> complete
  onProgress?.(15);
  const contentType = inferMimeType(file);
  const intent = await mediaApi.createUploadIntent(siteSlug, {
    filename: file.name,
    contentType,
    byteSize: file.size,
  });

  onProgress?.(40);
  const putHeaders = new Headers(intent.upload.headers ?? {});
  if (!putHeaders.has("Content-Type")) {
    putHeaders.set("Content-Type", contentType);
  }
  const uploadUrl = intent.upload.url;
  const putResp = await fetch(uploadUrl, {
    method: intent.upload.method || "PUT",
    headers: putHeaders,
    body: file,
    credentials: uploadUrl.startsWith("/") ? "same-origin" : "omit",
  });
  if (!putResp.ok) {
    const errText = await putResp.text().catch(() => "");
    throw new Error(errText || `Presigned PUT upload failed with status ${putResp.status}`);
  }

  onProgress?.(80);
  const completed = await mediaApi.completeUploadIntent(siteSlug, intent.asset.id);
  onProgress?.(100);

  return {
    asset: completed.asset,
    deduplicated: Boolean(completed.deduplicated),
    mode: "presigned",
  };
}
