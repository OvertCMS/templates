import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, History, Minus, Pencil, Plus } from "lucide-react";
import { schemaApi } from "@/api/endpoints";
import type { FieldDefinition, FieldType, PostType } from "@/api/types";
import { EmptyState } from "@/components/EmptyState";
import { FormErrorBanner } from "@/components/FormErrorBanner";
import { CodeBlock } from "@/components/patterns";
import { ListFrame } from "@/components/patterns/settings-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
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
import { FIELD_TYPE_MAP } from "@/lib/schema-meta";
import { cn, formatRelativeDate, formatTimeAgo } from "@/lib/utils";

interface SchemaVersionsSheetProps {
  siteSlug: string;
  postType: PostType | null;
  onClose: () => void;
}

interface ParsedSchemaSnapshot {
  fields: FieldDefinition[];
  urlTemplate?: string;
  kind?: string;
  singularName?: string;
  pluralName?: string;
  rawObject: Record<string, unknown> | null;
}

interface FieldChangePill {
  kind: "added" | "updated" | "removed";
  key: string;
  label: string;
  typeLabel: string;
}

const FRIENDLY_FIELD_TYPE_LABELS: Record<FieldType, string> = {
  string: "Short Text",
  text: "Long Text",
  slug: "URL Slug",
  rich_html: "Rich Text",
  number: "Number",
  boolean: "Boolean",
  date: "Date",
  datetime: "Date & Time",
  time: "Time",
  url: "URL",
  select: "Select",
  reference: "Reference",
  image: "Image",
  audio: "Audio",
  video: "Video",
  file: "File",
  object: "Object",
  list: "List",
  json: "JSON",
};

function friendlyTypeLabel(type: string | undefined): string {
  if (!type) return "Field";
  if (type in FRIENDLY_FIELD_TYPE_LABELS) {
    return FRIENDLY_FIELD_TYPE_LABELS[type as FieldType];
  }
  const meta = FIELD_TYPE_MAP[type as FieldType];
  return meta?.shortLabel || type;
}

function parseSnapshot(snapshot: unknown): ParsedSchemaSnapshot {
  let obj: unknown = snapshot;
  if (typeof snapshot === "string") {
    try {
      obj = JSON.parse(snapshot);
    } catch {
      obj = null;
    }
  }
  if (!obj || typeof obj !== "object") {
    return { fields: [], rawObject: null };
  }
  const rec = obj as Record<string, unknown>;
  const rawFields = Array.isArray(rec.fields) ? rec.fields : [];
  const fields: FieldDefinition[] = rawFields.filter(
    (item): item is FieldDefinition => Boolean(item && typeof item === "object" && "key" in item),
  );
  return {
    fields,
    urlTemplate: typeof rec.urlTemplate === "string" ? rec.urlTemplate : undefined,
    kind: typeof rec.kind === "string" ? rec.kind : undefined,
    singularName: typeof rec.singularName === "string" ? rec.singularName : undefined,
    pluralName: typeof rec.pluralName === "string" ? rec.pluralName : undefined,
    rawObject: rec,
  };
}

function fieldIdentity(field: FieldDefinition): string {
  return field.fieldId?.trim() || field.key;
}

function stableFieldSignature(field: FieldDefinition): string {
  try {
    return JSON.stringify({
      key: field.key,
      label: field.label,
      type: field.type,
      required: Boolean(field.required),
      requiredOn: field.requiredOn,
      readOnly: Boolean(field.readOnly),
      filterable: Boolean(field.filterable),
      sortable: Boolean(field.sortable),
      unique: Boolean(field.unique),
      localized: Boolean(field.localized),
      deprecated: Boolean(field.deprecated),
      instruction: field.instruction ?? "",
      description: field.description ?? "",
      constraints: field.constraints ?? null,
    });
  } catch {
    return `${field.key}:${field.type}:${field.label}`;
  }
}

function diffSchemaFields(current: FieldDefinition[], previous: FieldDefinition[]): FieldChangePill[] {
  const prevById = new Map<string, FieldDefinition>();
  const prevByKey = new Map<string, FieldDefinition>();
  for (const f of previous) {
    prevById.set(fieldIdentity(f), f);
    prevByKey.set(f.key, f);
  }

  const matchedPrevIds = new Set<string>();
  const changes: FieldChangePill[] = [];

  for (const curr of current) {
    const id = fieldIdentity(curr);
    const prev = prevById.get(id) ?? prevByKey.get(curr.key);
    if (!prev) {
      changes.push({
        kind: "added",
        key: curr.key,
        label: curr.label || curr.key,
        typeLabel: friendlyTypeLabel(curr.type),
      });
    } else {
      matchedPrevIds.add(fieldIdentity(prev));
      if (stableFieldSignature(curr) !== stableFieldSignature(prev)) {
        changes.push({
          kind: "updated",
          key: curr.key,
          label: curr.label || curr.key,
          typeLabel: friendlyTypeLabel(curr.type),
        });
      }
    }
  }

  for (const prev of previous) {
    if (!matchedPrevIds.has(fieldIdentity(prev))) {
      changes.push({
        kind: "removed",
        key: prev.key,
        label: prev.label || prev.key,
        typeLabel: friendlyTypeLabel(prev.type),
      });
    }
  }

  return changes;
}

const CHANGE_STYLE = {
  added: { icon: Plus, tone: "text-success", verb: "Added" },
  updated: { icon: Pencil, tone: "text-warning", verb: "Updated" },
  removed: { icon: Minus, tone: "text-destructive", verb: "Removed" },
} as const;

function shortFingerprint(fp: string): string {
  const clean = fp.replace(/^sha256:/, "");
  return clean.length > 12 ? `${clean.slice(0, 12)}…` : clean;
}

export function SchemaVersionsSheet({ siteSlug, postType, onClose }: SchemaVersionsSheetProps) {
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());
  const [jsonIds, setJsonIds] = useState<Set<string>>(() => new Set());

  const versionsQuery = useQuery({
    queryKey: ["post-type-schema-versions", siteSlug, postType?.slug],
    queryFn: () => schemaApi.listPostTypeSchemaVersions(siteSlug, postType!.slug),
    enabled: Boolean(siteSlug && postType),
  });

  const versions = useMemo(() => versionsQuery.data?.schemaVersions ?? [], [versionsQuery.data]);

  const parsedVersions = useMemo(
    () =>
      versions.map((ver) => ({
        ver,
        parsed: parseSnapshot(ver.snapshot),
      })),
    [versions],
  );

  const toggle = (setter: typeof setOpenIds, id: string, open: boolean) => {
    setter((prev) => {
      const next = new Set(prev);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  return (
    <Sheet open={postType !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full max-w-2xl sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <History className="h-4 w-4 text-muted-foreground" />
            Version History · {postType?.pluralName}
          </SheetTitle>
          <SheetDescription>
            Every saved change to <code className="code-chip">{postType?.slug}</code>, newest first.
          </SheetDescription>
        </SheetHeader>

        <SheetBody>
          <FormErrorBanner error={versionsQuery.error} title="Unable to load version history" />

          {versionsQuery.isLoading ? (
            <div className="space-y-5">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : parsedVersions.length === 0 ? (
            <EmptyState
              icon={History}
              size="sm"
              title="No versions recorded yet"
              description="Each time this model is saved, a version appears here."
            />
          ) : (
            <ol className="relative">
              {parsedVersions.map(({ ver, parsed }, idx) => {
                const isLast = idx === parsedVersions.length - 1;
                const isCurrent = idx === 0;
                const isOpen = openIds.has(ver.id);
                const showJson = jsonIds.has(ver.id);
                const prevEntry = parsedVersions[idx + 1];
                const fieldChanges = prevEntry ? diffSchemaFields(parsed.fields, prevEntry.parsed.fields) : [];
                const fieldCount = parsed.fields.length;
                const snapshotJson =
                  typeof ver.snapshot === "string" ? ver.snapshot : JSON.stringify(ver.snapshot, null, 2);

                return (
                  <li key={ver.id} className={cn("relative pl-7", !isLast && "pb-6")}>
                    {!isLast && <span aria-hidden="true" className="absolute bottom-0 left-[7px] top-4 w-px bg-border" />}
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute left-0 top-1.5 h-[15px] w-[15px] rounded-full border-2 bg-background",
                        isCurrent ? "border-foreground" : "border-border-strong",
                      )}
                    />

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Badge variant={isCurrent ? "solid" : "neutral"} className="font-mono">
                        v{ver.version}
                      </Badge>
                      {isCurrent && (
                        <Badge variant="success" dot>
                          Current
                        </Badge>
                      )}
                      <span className="text-sm text-muted-foreground" title={formatRelativeDate(ver.createdAt)}>
                        {formatTimeAgo(ver.createdAt)}
                      </span>
                      <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                        {fieldCount} {fieldCount === 1 ? "field" : "fields"}
                      </span>
                    </div>

                    <div className="mt-2.5 space-y-1.5">
                      {!prevEntry ? (
                        <p className="text-sm text-muted-foreground">Initial version of this model.</p>
                      ) : fieldChanges.length === 0 ? (
                        <p className="text-sm text-muted-foreground">Model settings updated.</p>
                      ) : (
                        <ul className="space-y-1">
                          {fieldChanges.map((change) => {
                            const style = CHANGE_STYLE[change.kind];
                            const Icon = style.icon;
                            return (
                              <li key={`${change.kind}-${change.key}`} className="flex items-center gap-2 text-sm">
                                <Icon className={cn("h-3.5 w-3.5 shrink-0", style.tone)} aria-hidden="true" />
                                <span className="text-foreground">
                                  {style.verb} <span className="font-medium">{change.label}</span>
                                </span>
                                {change.kind !== "removed" && (
                                  <span className="text-xs text-muted-foreground">{change.typeLabel}</span>
                                )}
                                <code className="code-chip ml-auto">{change.key}</code>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>

                    <Collapsible open={isOpen} onOpenChange={(o) => toggle(setOpenIds, ver.id, o)} className="mt-2.5">
                      <CollapsibleTrigger asChild>
                        <Button type="button" variant="ghost-muted" size="xs" className="-ml-2">
                          <ChevronRight className={cn("transition-transform", isOpen && "rotate-90")} />
                          {isOpen ? "Hide details" : "Show details"}
                        </Button>
                      </CollapsibleTrigger>
                      <CollapsibleContent className="mt-2 space-y-3">
                        {parsed.fields.length === 0 ? (
                          <p className="text-sm text-muted-foreground">No fields recorded in this version.</p>
                        ) : (
                          <ListFrame className="shadow-none">
                            {parsed.fields.map((field) => {
                              const refTargets =
                                field.type === "reference" && field.constraints?.targets?.length
                                  ? field.constraints.targets.join(", ")
                                  : null;
                              return (
                                <div
                                  key={field.fieldId || field.key}
                                  className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3.5 py-2.5"
                                >
                                  <span className="text-sm font-medium text-foreground">{field.label || field.key}</span>
                                  <Badge variant="neutral">{friendlyTypeLabel(field.type)}</Badge>
                                  {field.required && <Badge variant="outline">Required</Badge>}
                                  {field.localized && <Badge variant="outline">Localized</Badge>}
                                  {field.deprecated && <Badge variant="destructive">Deprecated</Badge>}
                                  {refTargets && (
                                    <span className="text-xs text-muted-foreground">
                                      Links to <span className="font-mono">{refTargets}</span>
                                    </span>
                                  )}
                                  <code className="code-chip ml-auto">{field.key}</code>
                                </div>
                              );
                            })}
                          </ListFrame>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            Fingerprint
                            <code className="code-chip" title={ver.schemaFingerprint}>
                              {shortFingerprint(ver.schemaFingerprint)}
                            </code>
                          </span>
                          <Button
                            type="button"
                            variant="ghost-muted"
                            size="xs"
                            aria-expanded={showJson}
                            onClick={() => toggle(setJsonIds, ver.id, !showJson)}
                          >
                            {showJson ? "Hide technical JSON" : "View technical JSON"}
                          </Button>
                        </div>

                        {showJson && (
                          <CodeBlock
                            code={snapshotJson}
                            title={`Snapshot v${ver.version}`}
                            language="json"
                            copyLabel={`Copy snapshot JSON for version ${ver.version}`}
                            maxHeight="18rem"
                          />
                        )}
                      </CollapsibleContent>
                    </Collapsible>
                  </li>
                );
              })}
            </ol>
          )}
        </SheetBody>

        <SheetFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
