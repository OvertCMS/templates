import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Code2,
  Eye,
  Layers3,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import type { Component, FieldDefinition, PostType } from "@/api/types";
import { EmptyState } from "@/components/EmptyState";
import { ListFrame } from "@/components/patterns/settings-section";
import { FieldEditorDialog } from "@/components/schema/FieldEditorDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { SimpleTooltip, TooltipProvider } from "@/components/ui/tooltip";
import {
  FIELD_TYPE_ICONS,
  FIELD_TYPE_MAP,
  MAX_POST_TYPE_DEPTH,
  sanitizeFieldDefinition,
} from "@/lib/schema-meta";
import { cn } from "@/lib/utils";
import { jsonErrorMessage } from "@/lib/errors";

interface FieldBuilderProps {
  fields: FieldDefinition[];
  onChange: (fields: FieldDefinition[]) => void;
  components: Component[];
  postTypes: PostType[];
  currentPostTypeSlug?: string;
  currentComponentSlug?: string;
  depth?: number;
  maxDepth?: number;
  compact?: boolean;
  /** Optional field key to auto-open for editing (e.g. when jumping from AI Readiness). */
  autoOpenFieldKey?: string | null;
  onAutoOpenHandled?: () => void;
  /** Hide the "Fields N" title when the surrounding UI already labels the list (e.g. a tab). */
  hideHeading?: boolean;
  /**
   * Render the builder's actions (JSON toggle + Add Field) into this element instead of
   * above the list — e.g. a page header slot. Logic stays inside the builder.
   */
  actionsContainer?: HTMLElement | null;
  /** Visual weight of the Add Field button (outline when another primary action is shown). */
  addFieldVariant?: "default" | "outline";
}

/** Short, human summary of a field's structure (choices, targets, sub-fields…). */
export function summarizeField(field: FieldDefinition): string[] {
  const bits: string[] = [];
  const c = field.constraints;
  if (field.type === "select" && c?.options?.length) {
    bits.push(`${c.options.length} ${c.options.length === 1 ? "choice" : "choices"}`);
  }
  if (field.type === "reference" && c?.targets?.length) {
    bits.push(`→ ${c.targets.join(", ")}`);
  }
  if (field.type === "rich_html" && c?.allowedComponents?.length) {
    bits.push(`${c.allowedComponents.length} embeddable ${c.allowedComponents.length === 1 ? "block" : "blocks"}`);
  }
  if (field.type === "object") {
    if (c?.componentRef) bits.push(c.componentRef);
    else if (c?.fields?.length) bits.push(`${c.fields.length} sub-fields`);
  }
  if (field.type === "list" && c?.of) {
    if (c.of.variants?.length) bits.push(`${c.of.variants.length} section types`);
    else if (c.of.componentRef) bits.push(c.of.componentRef);
    else if (c.of.fields?.length) bits.push(`${c.of.fields.length} sub-fields`);
    else if (c.of.type) bits.push(`of ${c.of.type}`);
  }
  return bits;
}

/** Sentinel for `autoOpenFieldKey`: open the "Add field" dialog straight away. */
export const NEW_FIELD_SENTINEL = "__overt_new_field__";

/**
 * One compact line per field: type tile, label, key, only the flags that are on, then the
 * type and a guideline indicator. The guideline text itself is shown on demand (tooltip),
 * while a missing guideline is always flagged because it needs attention.
 */
export function FieldRowInfo({
  field,
  interactiveIndicator = true,
}: {
  field: FieldDefinition;
  /** False when the row itself is a button (no nested focusable elements). */
  interactiveIndicator?: boolean;
}) {
  const typeMeta = FIELD_TYPE_MAP[field.type];
  const TypeIcon = FIELD_TYPE_ICONS[field.type];
  const instruction = field.instruction?.trim() ?? "";
  const summaryBits = summarizeField(field);
  const flags = [
    field.required && { label: "Required", variant: "outline" as const },
    field.unique && { label: "Unique", variant: "outline" as const },
    field.localized && { label: "Localized", variant: "outline" as const },
    field.readOnly && { label: "Read-only", variant: "outline" as const },
    field.aiWritable === false && { label: "Human-only", variant: "outline" as const },
    field.deprecated && { label: "Deprecated", variant: "destructive" as const },
  ].filter(Boolean) as Array<{ label: string; variant: "outline" | "destructive" }>;

  const indicatorIcon = instruction ? (
    <Sparkles className="h-3.5 w-3.5 text-faint" />
  ) : (
    <TriangleAlert className="h-3.5 w-3.5 text-warning" />
  );
  const indicatorLabel = instruction ? `Writing guidelines: ${instruction}` : "No AI writing guidelines yet";

  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <span
        aria-hidden="true"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-muted/60 text-muted-foreground"
      >
        {TypeIcon ? <TypeIcon className="h-3.5 w-3.5" /> : null}
      </span>

      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="truncate text-sm font-medium text-foreground">{field.label || field.key}</span>
        <code className="code-chip hidden sm:inline-flex">{field.key}</code>
        {flags.map((flag) => (
          <Badge key={flag.label} variant={flag.variant} size="sm">
            {flag.label}
          </Badge>
        ))}
        {summaryBits.map((bit) => (
          <span key={bit} className="hidden text-xs text-faint md:inline">
            {bit}
          </span>
        ))}
      </div>

      <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{typeMeta?.label ?? field.type}</span>

      {interactiveIndicator ? (
        <SimpleTooltip content={instruction || "No AI writing guidelines yet"} side="top" align="end">
          <span
            tabIndex={0}
            aria-label={indicatorLabel}
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            {indicatorIcon}
          </span>
        </SimpleTooltip>
      ) : (
        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center" title={indicatorLabel}>
          {indicatorIcon}
          <span className="sr-only">{indicatorLabel}</span>
        </span>
      )}
    </div>
  );
}

/** Read-only field list; rows are clickable when `onSelect` is given. */
export function FieldSummaryList({
  fields,
  onSelect,
}: {
  fields: FieldDefinition[];
  onSelect?: (field: FieldDefinition) => void;
}) {
  return (
    <TooltipProvider>
      <ListFrame>
        {fields.map((field, idx) => {
          const instruction = field.instruction?.trim();
          const row = (
            <div className="group/field flex h-12 items-center gap-2 px-3.5">
              <FieldRowInfo field={field} interactiveIndicator={!onSelect} />
              {onSelect ? (
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-faint opacity-0 transition-opacity group-hover/field:opacity-100 [@media(hover:none)]:opacity-100"
                  aria-hidden="true"
                />
              ) : null}
            </div>
          );
          const key = field.fieldId || `${field.key}-${idx}`;
          if (!onSelect) return <div key={key}>{row}</div>;
          const button = (
            <button
              type="button"
              aria-label={`Open field ${field.key}`}
              onClick={() => onSelect(field)}
              className="block w-full text-left outline-none transition-colors hover:bg-accent/40 focus-visible:bg-accent/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60"
            >
              {row}
            </button>
          );
          // Guideline text is available on hover/focus instead of taking a line in every row.
          return instruction ? (
            <SimpleTooltip key={key} content={instruction} side="top" align="start">
              {button}
            </SimpleTooltip>
          ) : (
            <div key={key}>{button}</div>
          );
        })}
      </ListFrame>
    </TooltipProvider>
  );
}

export function FieldBuilder({
  fields,
  onChange,
  components,
  postTypes,
  currentPostTypeSlug,
  currentComponentSlug,
  depth = 0,
  maxDepth = MAX_POST_TYPE_DEPTH,
  compact = false,
  autoOpenFieldKey = null,
  onAutoOpenHandled,
  hideHeading = false,
  actionsContainer = null,
  addFieldVariant,
}: FieldBuilderProps) {
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [rawMode, setRawMode] = useState(false);
  const [rawJson, setRawJson] = useState("");
  const [rawError, setRawError] = useState<string | null>(null);

  useEffect(() => {
    if (!autoOpenFieldKey) return;
    if (autoOpenFieldKey === NEW_FIELD_SENTINEL) {
      setEditingIndex(null);
      setEditorOpen(true);
      onAutoOpenHandled?.();
      return;
    }
    const idx = fields.findIndex((f) => f.key === autoOpenFieldKey);
    if (idx >= 0) {
      setEditingIndex(idx);
      setEditorOpen(true);
    }
    onAutoOpenHandled?.();
  }, [autoOpenFieldKey, fields, onAutoOpenHandled]);

  const handleOpenAdd = () => {
    setEditingIndex(null);
    setEditorOpen(true);
  };

  const handleOpenEdit = (idx: number) => {
    setEditingIndex(idx);
    setEditorOpen(true);
  };

  const handleSaveField = (saved: FieldDefinition) => {
    if (editingIndex === null) {
      onChange([...fields, saved]);
    } else {
      const next = [...fields];
      next[editingIndex] = saved;
      onChange(next);
    }
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= fields.length) return;
    const next = [...fields];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    onChange(next);
  };

  const handleDelete = (index: number) => {
    onChange(fields.filter((_, i) => i !== index));
  };

  const toggleRawMode = () => {
    if (!rawMode) {
      setRawJson(JSON.stringify(fields, null, 2));
      setRawError(null);
      setRawMode(true);
    } else {
      setRawMode(false);
      setRawError(null);
    }
  };

  const applyRawJson = () => {
    try {
      const parsed = JSON.parse(rawJson) as unknown;
      if (!Array.isArray(parsed)) {
        setRawError("Raw JSON must be an array of FieldDefinition objects.");
        return;
      }
      const sanitized = (parsed as FieldDefinition[]).map(sanitizeFieldDefinition);
      onChange(sanitized);
      setRawError(null);
      setRawMode(false);
    } catch (err) {
      setRawError(jsonErrorMessage(err));
    }
  };

  const editingField = editingIndex !== null ? fields[editingIndex] ?? null : null;
  const siblingKeys = fields
    .filter((_, idx) => idx !== editingIndex)
    .map((f) => f.key)
    .filter(Boolean);

  const actions = (
    <>
      {!compact && (
        <SimpleTooltip content={rawMode ? "Switch to visual builder" : "View JSON"}>
          <Button
            type="button"
            variant="ghost-muted"
            size="icon"
            onClick={toggleRawMode}
            aria-label={rawMode ? "Visual builder" : "View JSON"}
          >
            {rawMode ? <Eye /> : <Code2 />}
          </Button>
        </SimpleTooltip>
      )}
      <Button
        type="button"
        variant={addFieldVariant ?? (compact ? "outline" : "default")}
        size={compact ? "sm" : "default"}
        onClick={handleOpenAdd}
      >
        <Plus />
        Add Field
      </Button>
    </>
  );

  return (
    <TooltipProvider>
      <div className="space-y-3">
        {actionsContainer && !compact
          ? createPortal(<div className="flex items-center gap-1.5">{actions}</div>, actionsContainer)
          : null}

        {hideHeading && depth === 0 && actionsContainer ? null : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className={cn("flex items-center gap-2", hideHeading && depth === 0 && "sr-only")}>
              <h4 className={cn("font-semibold text-foreground", compact ? "text-sm" : "text-base")}>Fields</h4>
              <Badge variant="neutral" size="sm" className="tabular-nums">
                {fields.length}
              </Badge>
              {depth > 0 && (
                <Badge variant="outline" size="sm">
                  Level {depth}/{maxDepth}
                </Badge>
              )}
            </div>

            {actionsContainer && !compact ? null : <div className="ml-auto flex items-center gap-1.5">{actions}</div>}
          </div>
        )}

        {rawMode ? (
          <div className="space-y-2.5 rounded-lg border border-border bg-muted/40 p-3">
            <Textarea
              aria-label="Raw Fields JSON"
              rows={14}
              className="font-mono text-xs"
              value={rawJson}
              onChange={(e) => {
                setRawJson(e.target.value);
                setRawError(null);
              }}
            />
            {rawError && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {rawError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setRawMode(false)}>
                Cancel
              </Button>
              <Button type="button" size="sm" onClick={applyRawJson}>
                Apply JSON
              </Button>
            </div>
          </div>
        ) : fields.length === 0 ? (
          <EmptyState
            icon={Layers3}
            size="sm"
            title="No fields yet"
            description="Fields are the building blocks of your content. Start with a title, then add text, media and references."
          />
        ) : (
          <ListFrame>
            {fields.map((field, idx) => {
              return (
                <div
                  key={field.fieldId || `${field.key}-${idx}`}
                  className="group flex min-h-12 items-center gap-x-2 px-3.5 py-1.5 transition-colors hover:bg-accent/40"
                >
                  <FieldRowInfo field={field} />

                  {/* Row actions appear on hover / keyboard focus (always on touch screens). */}
                  <div className="ml-1 flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                    <SimpleTooltip content="Move up">
                      <Button
                        type="button"
                        variant="ghost-muted"
                        size="icon-sm"
                        disabled={idx === 0}
                        aria-label={`Move ${field.key} up`}
                        onClick={() => handleMove(idx, -1)}
                      >
                        <ArrowUp />
                      </Button>
                    </SimpleTooltip>
                    <SimpleTooltip content="Move down">
                      <Button
                        type="button"
                        variant="ghost-muted"
                        size="icon-sm"
                        disabled={idx === fields.length - 1}
                        aria-label={`Move ${field.key} down`}
                        onClick={() => handleMove(idx, 1)}
                      >
                        <ArrowDown />
                      </Button>
                    </SimpleTooltip>
                    <SimpleTooltip content="Edit field">
                      <Button
                        type="button"
                        variant="ghost-muted"
                        size="icon-sm"
                        aria-label={`Edit field ${field.key}`}
                        onClick={() => handleOpenEdit(idx)}
                      >
                        <Pencil />
                      </Button>
                    </SimpleTooltip>
                    <SimpleTooltip content="Delete field">
                      <Button
                        type="button"
                        variant="ghost-muted"
                        size="icon-sm"
                        className="hover:bg-destructive/10 hover:text-destructive"
                        aria-label={`Delete field ${field.key}`}
                        onClick={() => handleDelete(idx)}
                      >
                        <Trash2 />
                      </Button>
                    </SimpleTooltip>
                  </div>
                </div>
              );
            })}
          </ListFrame>
        )}

        <FieldEditorDialog
          open={editorOpen}
          onOpenChange={setEditorOpen}
          initialField={editingField}
          context={{
            components,
            postTypes,
            currentPostTypeSlug,
            currentComponentSlug,
            siblingKeys,
            depth,
            maxDepth,
          }}
          onSave={handleSaveField}
        />
      </div>
    </TooltipProvider>
  );
}
