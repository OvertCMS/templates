import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge taught about the design-system's custom scale steps so that
 * `cn("text-sm", "text-2xs")` or `cn("shadow-sm", "shadow-popover")` resolve
 * conflicts correctly instead of emitting both classes.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["2xs", "md"],
      shadow: ["card", "popover", "dialog", "panel", "segment"],
      ease: ["snappy", "drawer"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatRelativeDate(iso?: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function formatTimeAgo(iso?: string | null): string {
  if (!iso) return "Never";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const diffSec = Math.round((Date.now() - date.getTime()) / 1000);
  if (diffSec < 0) {
    const absSec = Math.abs(diffSec);
    if (absSec < 60) return "in a moment";
    if (absSec < 3600) return `in ${Math.round(absSec / 60)}m`;
    if (absSec < 86400) return `in ${Math.round(absSec / 3600)}h`;
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
  }
  if (diffSec < 45) return "just now";
  if (diffSec < 3600) return `${Math.max(1, Math.round(diffSec / 60))}m ago`;
  if (diffSec < 86400) return `${Math.round(diffSec / 3600)}h ago`;
  if (diffSec < 86400 * 7) return `${Math.round(diffSec / 86400)}d ago`;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  }).format(date);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / 1024 ** idx;
  return `${val >= 10 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

export function arrayBufferToBase64Url(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlToUint8Array(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = base64url.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (base64url.length % 4)) % 4);
  const binary = atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function getInitials(name?: string, fallback?: string): string {
  const source = (name || fallback || "?").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function createIdempotencyKey(prefix = "adm"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function slugifyText(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 128);
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  "entry.created": "created an entry",
  "entry.updated": "updated an entry",
  "entry.published": "published an entry",
  "entry.unpublished": "unpublished an entry",
  "entry.scheduled": "scheduled an entry",
  "entry.archived": "archived an entry",
  "entry.trashed": "moved an entry to trash",
  "entry.restored": "restored an entry",
  "entry.purged": "permanently deleted an entry",
  "singleton.updated": "updated a singleton page",
  "media.created": "uploaded a media asset",
  "media.updated": "updated media details",
  "media.deleted": "deleted a media asset",
  "post_type.created": "created a content model",
  "post_type.updated": "updated a content model",
  "post_type.deleted": "deleted a content model",
  "component.created": "created a reusable block",
  "component.updated": "updated a reusable block",
  "component.deleted": "deleted a reusable block",
  "schema.updated": "updated the content schema",
  "site.updated": "updated site settings",
  "site.agent_writes_paused": "paused AI agent writes",
  "site.agent_writes_resumed": "resumed AI agent writes",
  "organization.updated": "updated organization settings",
  "api_key.created": "created an API key",
  "api_key.revoked": "revoked an API key",
  "form.create": "created a form",
  "form.update": "updated a form",
  "form.delete": "deleted a form",
  "form_submission.update": "updated a form submission",
  "form_submission.delete": "deleted a form submission",
  "webhook.created": "added a webhook",
  "webhook.updated": "updated a webhook",
  "webhook.deleted": "removed a webhook",
  "user.invited": "invited a teammate",
  "user.role_updated": "updated teammate permissions",
  "user.profile_updated": "updated their profile",
};

export function describeAuditAction(action: string, resourceType?: string): string {
  if (AUDIT_ACTION_LABELS[action]) return AUDIT_ACTION_LABELS[action];
  const parts = action.split(".");
  if (parts.length === 2) {
    const noun = (parts[0] || resourceType || "item").replace(/_/g, " ");
    const verb = (parts[1] || "updated").replace(/_/g, " ");
    return `${verb} ${noun}`;
  }
  return action.replace(/[._]/g, " ");
}
