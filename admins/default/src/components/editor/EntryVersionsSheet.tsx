import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronRight,
  Code2,
  FileText,
  History,
  Image as ImageIcon,
  Link2,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import { entriesApi } from "@/api/endpoints";
import type { Entry, FieldDefinition } from "@/api/types";
import { EntryStatusPill } from "@/components/editor/EntryStatusPill";
import { FormErrorBanner } from "@/components/FormErrorBanner";
import { CodeBlock } from "@/components/patterns/code-block";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useSite } from "@/contexts/SiteContext";
import { cn, createIdempotencyKey, formatRelativeDate, formatTimeAgo, getInitials } from "@/lib/utils";

interface EntryVersionsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  siteSlug: string;
  postTypeSlug: string;
  entry: Entry;
  canRestore: boolean;
  onRestored: (entry: Entry) => void;
}

function keyToTitleCase(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function stripHtmlToPlainText(html: string): string {
  if (typeof DOMParser !== "undefined") {
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc.querySelectorAll("script, style").forEach((el) => el.remove());
    doc.querySelectorAll("br").forEach((el) => el.replaceWith(" "));
    doc.querySelectorAll("p, div, li, h1, h2, h3, h4, h5, h6, blockquote").forEach((el) => {
      el.append(" ");
    });
    return (doc.body.textContent ?? "")
      .replace(/\u00a0/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  return html.replace(/[<>]/g, " ").replace(/\s+/g, " ").trim();
}

function looksLikeHtml(value: string): boolean {
  return /<[a-z][\s\S]*>/i.test(value);
}

function truncateText(text: string, max = 240): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max).trimEnd()}…`;
}

function isMediaObject(obj: Record<string, unknown>): boolean {
  return (
    "assetId" in obj ||
    "mimeType" in obj ||
    ("url" in obj && ("filename" in obj || "alt" in obj || "width" in obj || "height" in obj))
  );
}

function isReferenceObject(obj: Record<string, unknown>): boolean {
  return (
    typeof obj.id === "string" &&
    ("displayLabel" in obj || "postType" in obj || "slug" in obj || Object.keys(obj).length === 1)
  );
}

function summarizeRecord(obj: Record<string, unknown>): string {
  const candidates = ["displayLabel", "title", "headline", "name", "label", "filename", "alt", "slug", "type", "id"];
  for (const key of candidates) {
    const val = obj[key];
    if (typeof val === "string" && val.trim()) {
      return val.trim();
    }
  }
  const keys = Object.keys(obj);
  return keys.length > 0 ? `${keys.length} ${keys.length === 1 ? "property" : "properties"}` : "Empty object";
}

function renderHumanFieldValue(value: unknown, fieldDef?: FieldDefinition): ReactNode {
  if (value === null || value === undefined || value === "") {
    return <span className="text-xs italic text-muted-foreground">Empty</span>;
  }

  if (typeof value === "boolean") {
    return (
      <Badge variant={value ? "success" : "neutral"}>{value ? "Yes" : "No"}</Badge>
    );
  }

  if (typeof value === "number") {
    return <span className="text-sm tabular-nums text-foreground">{value.toLocaleString()}</span>;
  }

  if (typeof value === "string") {
    if (fieldDef?.type === "rich_html" || looksLikeHtml(value)) {
      const plain = stripHtmlToPlainText(value);
      return (
        <div className="space-y-1">
          <p className="text-sm leading-relaxed text-foreground">
            {plain ? truncateText(plain, 240) : <span className="italic text-muted-foreground">Empty rich text</span>}
          </p>
        </div>
      );
    }

    if (fieldDef?.type === "select" && fieldDef.constraints?.options?.length) {
      const opt = fieldDef.constraints.options.find((o) => o.value === value);
      return (
        <Badge variant="neutral">
          {opt?.label || value}
        </Badge>
      );
    }

    if (fieldDef?.type === "reference") {
      return (
        <span className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-muted/60 px-2 py-0.5 text-xs text-foreground">
          <Link2 className="h-3 w-3 shrink-0 text-muted-foreground" />
          <span className="truncate font-mono">{value}</span>
        </span>
      );
    }

    if (fieldDef?.type === "image" || fieldDef?.type === "audio" || fieldDef?.type === "video" || fieldDef?.type === "file") {
      const MediaIcon = fieldDef.type === "image" ? ImageIcon : FileText;
      return (
        <span className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-muted/60 px-2 py-0.5 text-xs text-foreground">
          <MediaIcon className="h-3 w-3 shrink-0 text-muted-foreground" />
          <span className="truncate">{value}</span>
        </span>
      );
    }

    if (fieldDef?.type === "datetime") {
      return <span className="text-sm text-foreground">{formatRelativeDate(value)}</span>;
    }

    return <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">{truncateText(value, 280)}</p>;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return <span className="text-xs italic text-muted-foreground">Empty list</span>;
    }

    const optionMap = new Map((fieldDef?.constraints?.options ?? []).map((o) => [o.value, o.label]));
    const visible = value.slice(0, 6);
    const remaining = value.length - visible.length;

    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {visible.map((item, idx) => {
          if (typeof item === "string" || typeof item === "number") {
            const str = String(item);
            if (fieldDef?.type === "reference") {
              return (
                <span
                  key={`${str}-${idx}`}
                  className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted/60 px-2 py-0.5 text-xs text-foreground"
                >
                  <Link2 className="h-3 w-3 shrink-0 text-muted-foreground" />
                  <span className="truncate font-mono">{str}</span>
                </span>
              );
            }
            return (
              <Badge key={`${str}-${idx}`} variant="neutral">
                {optionMap.get(str) || str}
              </Badge>
            );
          }
          if (typeof item === "boolean") {
            return (
              <Badge key={idx} variant="outline">
                {item ? "Yes" : "No"}
              </Badge>
            );
          }
          if (item && typeof item === "object") {
            const rec = item as Record<string, unknown>;
            if (isMediaObject(rec)) {
              const label =
                (typeof rec.filename === "string" && rec.filename) ||
                (typeof rec.alt === "string" && rec.alt) ||
                (typeof rec.assetId === "string" && rec.assetId) ||
                "Media asset";
              return (
                <span
                  key={idx}
                  className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted/60 px-2 py-0.5 text-xs text-foreground"
                >
                  <ImageIcon className="h-3 w-3 shrink-0 text-muted-foreground" />
                  <span className="truncate">{label}</span>
                </span>
              );
            }
            if (isReferenceObject(rec)) {
              const label =
                (typeof rec.displayLabel === "string" && rec.displayLabel) ||
                (typeof rec.slug === "string" && rec.slug) ||
                String(rec.id);
              return (
                <span
                  key={idx}
                  className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted/60 px-2 py-0.5 text-xs text-foreground"
                >
                  <Link2 className="h-3 w-3 shrink-0 text-muted-foreground" />
                  <span className="truncate">{label}</span>
                </span>
              );
            }
            return (
              <Badge key={idx} variant="outline" className="max-w-full">
                <span className="truncate">{summarizeRecord(rec)}</span>
              </Badge>
            );
          }
          return null;
        })}
        {remaining > 0 && (
          <Badge variant="outline">
            +{remaining} more
          </Badge>
        )}
      </div>
    );
  }

  if (typeof value === "object") {
    const rec = value as Record<string, unknown>;
    if (isMediaObject(rec)) {
      const label =
        (typeof rec.filename === "string" && rec.filename) ||
        (typeof rec.alt === "string" && rec.alt) ||
        (typeof rec.url === "string" && rec.url) ||
        (typeof rec.assetId === "string" && rec.assetId) ||
        "Media asset";
      const alt = typeof rec.alt === "string" && rec.alt.trim() && rec.alt !== label ? rec.alt.trim() : null;
      return (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-muted/60 px-2.5 py-1 text-xs text-foreground">
            <ImageIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate font-medium">{label}</span>
          </span>
          {alt && <span className="truncate text-xs text-muted-foreground">Alt: {alt}</span>}
        </div>
      );
    }

    if (isReferenceObject(rec)) {
      const label =
        (typeof rec.displayLabel === "string" && rec.displayLabel) ||
        (typeof rec.slug === "string" && rec.slug) ||
        String(rec.id);
      return (
        <span className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-muted/60 px-2.5 py-1 text-xs text-foreground">
          <Link2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate font-medium">{label}</span>
        </span>
      );
    }

    const entries = Object.entries(rec);
    if (entries.length === 0) {
      return <span className="text-xs italic text-muted-foreground">Empty</span>;
    }

    return (
      <div className="space-y-1 rounded-md bg-muted/40 px-2.5 py-2">
        {entries.slice(0, 6).map(([k, v]) => (
          <div key={k} className="flex flex-wrap items-baseline gap-x-2 text-xs">
            <span className="font-medium text-muted-foreground">{keyToTitleCase(k)}:</span>
            <span className="min-w-0 break-words text-foreground">
              {v === null || v === undefined || v === ""
                ? "—"
                : typeof v === "boolean"
                  ? v
                    ? "Yes"
                    : "No"
                  : typeof v === "string"
                    ? truncateText(looksLikeHtml(v) ? stripHtmlToPlainText(v) : v, 120)
                    : typeof v === "number"
                      ? v.toLocaleString()
                      : Array.isArray(v)
                        ? `${v.length} ${v.length === 1 ? "item" : "items"}`
                        : typeof v === "object"
                          ? summarizeRecord(v as Record<string, unknown>)
                          : String(v)}
            </span>
          </div>
        ))}
        {entries.length > 6 && (
          <p className="text-xs text-muted-foreground">+{entries.length - 6} more fields</p>
        )}
      </div>
    );
  }

  return <span className="text-sm text-foreground">{String(value)}</span>;
}

export function EntryVersionsSheet({
  open,
  onOpenChange,
  siteSlug,
  postTypeSlug,
  entry,
  canRestore,
  onRestored,
}: EntryVersionsSheetProps) {
  const { schema } = useSite();
  const [expandedVersion, setExpandedVersion] = useState<number | null>(null);
  const [rawJsonVersions, setRawJsonVersions] = useState<Set<number>>(() => new Set());
  const [restoreError, setRestoreError] = useState<unknown>(null);
  const [restoreTarget, setRestoreTarget] = useState<number | null>(null);

  const postType = useMemo(
    () => schema?.postTypes.find((pt) => pt.slug === postTypeSlug) ?? null,
    [schema, postTypeSlug],
  );

  const fieldsByKey = useMemo(() => {
    const map = new Map<string, FieldDefinition>();
    for (const f of postType?.fields ?? []) {
      map.set(f.key, f);
    }
    return map;
  }, [postType]);

  const versionsQuery = useQuery({
    queryKey: ["entry-versions", siteSlug, postTypeSlug, entry.id],
    queryFn: () => entriesApi.listVersions(siteSlug, postTypeSlug, entry.id, 50),
    enabled: open && Boolean(siteSlug && postTypeSlug && entry.id),
  });

  const restoreMutation = useMutation({
    mutationFn: (versionNumber: number) =>
      entriesApi.restoreVersion(
        siteSlug,
        postTypeSlug,
        entry.id,
        versionNumber,
        {
          expectedVersion: entry.version,
          commitMessage: `Restored snapshot from v${versionNumber}`,
        },
        { idempotencyKey: createIdempotencyKey("restore_ver") },
      ),
    onSuccess: (res, versionNumber) => {
      setRestoreError(null);
      setRestoreTarget(null);
      toast.success(`Restored to v${versionNumber} (saved as v${res.entry.version})`);
      onRestored(res.entry);
      onOpenChange(false);
    },
    onError: (err) => {
      setRestoreTarget(null);
      setRestoreError(err);
    },
  });

  const versions = versionsQuery.data?.versions ?? [];

  const toggleRawJson = (versionNumber: number) => {
    setRawJsonVersions((prev) => {
      const next = new Set(prev);
      if (next.has(versionNumber)) next.delete(versionNumber);
      else next.add(versionNumber);
      return next;
    });
  };

  /** Human-readable list of field labels that differ from the next-older snapshot. */
  const changedLabelsFor = (index: number): string[] | null => {
    const current = versions[index];
    const older = versions[index + 1];
    if (!current || !older) return null;
    const a = current.dataSnapshot ?? {};
    const b = older.dataSnapshot ?? {};
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    const labels: string[] = [];
    for (const k of keys) {
      if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) {
        labels.push(fieldsByKey.get(k)?.label || keyToTitleCase(k));
      }
    }
    return labels;
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-xl">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <History className="h-4 w-4 text-muted-foreground" />
            Version History
          </SheetTitle>
          <SheetDescription>
            Revision history for <strong>{entry.displayLabel || entry.slug || entry.id}</strong> (currently v
            {entry.version}). Restoring creates a new version without losing earlier snapshots.
          </SheetDescription>
        </SheetHeader>

        <SheetBody className="space-y-4">
          <FormErrorBanner error={versionsQuery.error || restoreError} title="Version history error" />

          {versionsQuery.isLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : versions.length === 0 ? (
            <div className="rounded-lg bg-muted/40 p-8 text-center text-sm text-muted-foreground">
              No saved versions yet.
            </div>
          ) : (
            <ol className="relative">
              {versions.map((ver, index) => {
                const isExpanded = expandedVersion === ver.version;
                const showRawJson = rawJsonVersions.has(ver.version);
                const isCurrent = ver.version === entry.version;
                const isLast = index === versions.length - 1;
                const actorName = ver.actor?.name || ver.actor?.id || "System";
                const snapshot = ver.dataSnapshot ?? {};
                const changed = changedLabelsFor(index);

                const orderedKeys: string[] = [];
                const seen = new Set<string>();
                for (const f of postType?.fields ?? []) {
                  if (f.key in snapshot) {
                    orderedKeys.push(f.key);
                    seen.add(f.key);
                  }
                }
                for (const k of Object.keys(snapshot)) {
                  if (!seen.has(k)) {
                    orderedKeys.push(k);
                    seen.add(k);
                  }
                }

                return (
                  <li key={ver.id} className="relative flex gap-3 pb-6 last:pb-0">
                    {/* Timeline rail */}
                    <div className="relative flex w-3 shrink-0 justify-center pt-1.5" aria-hidden="true">
                      {!isLast && <span className="absolute bottom-[-1.5rem] top-3 w-px bg-border" />}
                      <span
                        className={cn(
                          "relative h-2.5 w-2.5 rounded-full border-2 border-popover",
                          isCurrent ? "bg-brand" : "bg-border-strong",
                        )}
                      />
                    </div>

                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={isCurrent ? "brand" : "neutral"} className="font-mono">
                              v{ver.version}
                            </Badge>
                            <EntryStatusPill status={ver.status} />
                            {isCurrent && <span className="text-xs font-medium text-muted-foreground">Current</span>}
                          </div>

                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            <Avatar className="h-5 w-5">
                              <AvatarFallback className="text-2xs">{getInitials(actorName)}</AvatarFallback>
                            </Avatar>
                            <span className="font-medium text-foreground">{actorName}</span>
                            <span aria-hidden="true">·</span>
                            <span title={formatRelativeDate(ver.createdAt)}>{formatTimeAgo(ver.createdAt)}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost-muted"
                            aria-expanded={isExpanded}
                            onClick={() => setExpandedVersion(isExpanded ? null : ver.version)}
                          >
                            {isExpanded ? <ChevronDown /> : <ChevronRight />}
                            Preview
                          </Button>
                          {canRestore && !isCurrent && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={restoreMutation.isPending}
                              onClick={() => setRestoreTarget(ver.version)}
                            >
                              <RotateCcw />
                              Restore
                            </Button>
                          )}
                        </div>
                      </div>

                      {ver.commitMessage && (
                        <p className="text-sm text-foreground">&ldquo;{ver.commitMessage}&rdquo;</p>
                      )}
                      {ver.diffSummary && <p className="text-xs text-muted-foreground">{ver.diffSummary}</p>}
                      {changed && changed.length > 0 && (
                        <p className="text-xs text-muted-foreground">
                          Changed <span className="text-foreground">{changed.slice(0, 4).join(", ")}</span>
                          {changed.length > 4 ? ` and ${changed.length - 4} more` : ""}
                        </p>
                      )}
                      {changed && changed.length === 0 && (
                        <p className="text-xs text-muted-foreground">No content changes (status or metadata only)</p>
                      )}

                      {isExpanded && (
                        <div className="space-y-3 rounded-lg bg-muted/40 p-3.5">
                          {orderedKeys.length === 0 ? (
                            <p className="text-xs italic text-muted-foreground">
                              No field data recorded in this snapshot.
                            </p>
                          ) : (
                            <dl className="divide-y divide-border">
                              {orderedKeys.map((key) => {
                                const fieldDef = fieldsByKey.get(key);
                                const label = fieldDef?.label || keyToTitleCase(key);
                                return (
                                  <div key={key} className="space-y-1 py-2.5 first:pt-0 last:pb-0">
                                    <dt className="flex items-center justify-between gap-2">
                                      <span className="text-xs font-medium text-muted-foreground">{label}</span>
                                      <code className="font-mono text-2xs text-faint">{key}</code>
                                    </dt>
                                    <dd>{renderHumanFieldValue(snapshot[key], fieldDef)}</dd>
                                  </div>
                                );
                              })}
                            </dl>
                          )}

                          <div className="space-y-2">
                            <button
                              type="button"
                              onClick={() => toggleRawJson(ver.version)}
                              aria-expanded={showRawJson}
                              className="inline-flex items-center gap-1.5 rounded-sm text-xs font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
                            >
                              {showRawJson ? (
                                <ChevronDown className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5" />
                              )}
                              <Code2 className="h-3.5 w-3.5" />
                              View raw JSON
                            </button>
                            {showRawJson && (
                              <CodeBlock
                                code={JSON.stringify(snapshot, null, 2)}
                                language="json"
                                title="Raw snapshot payload"
                                copyLabel={`Copy v${ver.version} JSON`}
                                maxHeight="16rem"
                              />
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </SheetBody>

        <SheetFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </SheetFooter>
      </SheetContent>

      <AlertDialog open={restoreTarget !== null} onOpenChange={(o) => !o && setRestoreTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore v{restoreTarget}?</AlertDialogTitle>
            <AlertDialogDescription>
              Your current draft will be replaced with the contents of v{restoreTarget} and saved as a new version.
              Earlier versions are kept, so you can undo this from the history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={restoreMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (restoreTarget !== null) restoreMutation.mutate(restoreTarget);
              }}
            >
              {restoreMutation.isPending ? "Restoring…" : `Restore v${restoreTarget}`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sheet>
  );
}
