import { useMemo, useState, type ReactNode } from "react";
import { FileText, GitCompare, Image as ImageIcon, Link2, Minus, Plus } from "lucide-react";
import type { Entry, FieldDefinition, PostType } from "@/api/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { cn, formatRelativeDate } from "@/lib/utils";

interface DraftPublishedDiffDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entry: Entry;
  postType: PostType;
}

function stableStringify(val: unknown): string {
  if (val === undefined) return "— (empty)";
  if (val === null) return "null";
  if (typeof val === "string") return val;
  try {
    return JSON.stringify(val, null, 2);
  } catch {
    return String(val);
  }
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
    doc.querySelectorAll("br").forEach((el) => el.replaceWith("\n"));
    doc.querySelectorAll("p, div, li, h1, h2, h3, h4, h5, h6, blockquote").forEach((el) => {
      el.append("\n");
    });
    return (doc.body.textContent ?? "")
      .replace(/\u00a0/g, " ")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }
  return html.replace(/[<>]/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

function looksLikeHtml(value: string): boolean {
  return /<[a-z][\s\S]*>/i.test(value);
}

function truncateText(text: string, max = 360): string {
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

function renderHumanDiffValue(value: unknown, fieldDef?: FieldDefinition): ReactNode {
  if (value === undefined || value === null || value === "") {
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
      return plain ? (
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
          {truncateText(plain, 360)}
        </p>
      ) : (
        <span className="text-xs italic text-muted-foreground">Empty rich text</span>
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

    return (
      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
        {truncateText(value, 360)}
      </p>
    );
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return <span className="text-xs italic text-muted-foreground">Empty list</span>;
    }

    const optionMap = new Map((fieldDef?.constraints?.options ?? []).map((o) => [o.value, o.label]));
    const visible = value.slice(0, 8);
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
        <div className="space-y-1">
          <span className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-muted/60 px-2.5 py-1 text-xs text-foreground">
            <ImageIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate font-medium">{label}</span>
          </span>
          {alt && <p className="text-xs text-muted-foreground">Alt: {alt}</p>}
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
      <div className="space-y-1">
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
                    ? truncateText(looksLikeHtml(v) ? stripHtmlToPlainText(v) : v, 140)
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

export function hasDraftVsPublishedDiff(entry: Entry | null | undefined): boolean {
  if (!entry || !entry.publishedData) return false;
  try {
    return JSON.stringify(entry.draftData ?? {}) !== JSON.stringify(entry.publishedData ?? {});
  } catch {
    return true;
  }
}

type DiffLayout = "split" | "unified";

function DiffSide({
  kind,
  label,
  raw,
  children,
}: {
  kind: "removed" | "added";
  label: string;
  raw?: string;
  children: ReactNode;
}) {
  const removed = kind === "removed";
  return (
    <div
      className={cn(
        "min-w-0 space-y-1.5 rounded-md px-3 py-2.5",
        removed ? "bg-destructive/[0.06]" : "bg-success/[0.07]",
      )}
    >
      <p
        className={cn(
          "flex items-center gap-1 text-xs font-medium",
          removed ? "text-destructive" : "text-success",
        )}
      >
        {removed ? <Minus className="h-3 w-3" aria-hidden="true" /> : <Plus className="h-3 w-3" aria-hidden="true" />}
        {label}
      </p>
      {raw !== undefined ? (
        <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-foreground">
          {raw}
        </pre>
      ) : (
        <div className="max-h-48 overflow-auto">{children}</div>
      )}
    </div>
  );
}

export function DraftPublishedDiffDialog({
  open,
  onOpenChange,
  entry,
  postType,
}: DraftPublishedDiffDialogProps) {
  const [showRawJson, setShowRawJson] = useState(false);
  const [layout, setLayout] = useState<DiffLayout>("split");
  const [onlyChanged, setOnlyChanged] = useState(true);

  const rows = useMemo(() => {
    const draft = entry.draftData ?? {};
    const published = entry.publishedData ?? {};
    const keyOrder: string[] = [];
    const seen = new Set<string>();

    for (const f of postType.fields) {
      keyOrder.push(f.key);
      seen.add(f.key);
    }
    for (const k of [...Object.keys(draft), ...Object.keys(published)]) {
      if (!seen.has(k)) {
        keyOrder.push(k);
        seen.add(k);
      }
    }

    return keyOrder.map((key) => {
      const f = postType.fields.find((field) => field.key === key);
      const pubVal = published[key];
      const draftVal = draft[key];
      const pubStr = stableStringify(pubVal);
      const draftStr = stableStringify(draftVal);
      const changed = JSON.stringify(pubVal) !== JSON.stringify(draftVal);
      return {
        key,
        fieldDef: f,
        label: f?.label || keyToTitleCase(key),
        pubVal,
        draftVal,
        pubStr,
        draftStr,
        changed,
      };
    });
  }, [entry, postType]);

  const changedCount = rows.filter((r) => r.changed).length;
  const visibleRows = onlyChanged && changedCount > 0 ? rows.filter((r) => r.changed) : rows;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-muted-foreground" />
            Compare Draft vs Live
          </DialogTitle>
          <DialogDescription>
            {changedCount === 0
              ? "Your draft matches the currently published version."
              : `${changedCount} field${changedCount === 1 ? "" : "s"} differ between the live published version and your current draft.`}
          </DialogDescription>
        </DialogHeader>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <SegmentedControl<DiffLayout>
            aria-label="Diff layout"
            size="sm"
            value={layout}
            onValueChange={setLayout}
            options={[
              { value: "split", label: "Side by side" },
              { value: "unified", label: "Unified" },
            ]}
          />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex items-center gap-2">
              <Switch id="diff-only-changed" size="sm" checked={onlyChanged} onCheckedChange={setOnlyChanged} />
              <Label htmlFor="diff-only-changed" className="cursor-pointer text-xs font-medium text-muted-foreground">
                Only changed
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch id="diff-show-raw-json" size="sm" checked={showRawJson} onCheckedChange={setShowRawJson} />
              <Label htmlFor="diff-show-raw-json" className="cursor-pointer text-xs font-medium text-muted-foreground">
                Show raw JSON
              </Label>
            </div>
          </div>
        </div>

        <DialogBody>
          <div className="divide-y divide-border">
            {visibleRows.map((row) => (
              <section key={row.key} className="space-y-2.5 py-4 first:pt-1 last:pb-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <h3 className="truncate text-sm font-medium text-foreground">{row.label}</h3>
                    <span className="truncate font-mono text-xs text-muted-foreground">{row.key}</span>
                  </div>
                  <Badge variant={row.changed ? "warning" : "neutral"} dot={row.changed}>
                    {row.changed ? "Changed" : "Unchanged"}
                  </Badge>
                </div>

                {row.changed ? (
                  <div className={cn("grid gap-2", layout === "split" && "sm:grid-cols-2")}>
                    <DiffSide kind="removed" label="Live published" raw={showRawJson ? row.pubStr : undefined}>
                      {renderHumanDiffValue(row.pubVal, row.fieldDef)}
                    </DiffSide>
                    <DiffSide kind="added" label="Current draft" raw={showRawJson ? row.draftStr : undefined}>
                      {renderHumanDiffValue(row.draftVal, row.fieldDef)}
                    </DiffSide>
                  </div>
                ) : (
                  <div className="max-h-32 overflow-auto rounded-md bg-muted/40 px-3 py-2.5">
                    {showRawJson ? (
                      <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-muted-foreground">
                        {row.draftStr}
                      </pre>
                    ) : (
                      renderHumanDiffValue(row.draftVal, row.fieldDef)
                    )}
                  </div>
                )}
              </section>
            ))}
          </div>
        </DialogBody>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
