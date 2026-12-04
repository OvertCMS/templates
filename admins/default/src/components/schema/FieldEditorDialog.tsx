import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Check, Plus, Sparkles, Trash2, X } from "lucide-react";
import type {
  Component,
  FieldConstraints,
  FieldDefinition,
  FieldType,
  ListItemSpec,
  ListVariant,
  PostType,
  SelectOption,
} from "@/api/types";
import { SearchInput } from "@/components/patterns";
import { ListFrame } from "@/components/patterns/settings-section";
import { FieldBuilder } from "@/components/schema/FieldBuilder";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { SimpleTooltip } from "@/components/ui/tooltip";
import {
  createEmptyField,
  defaultConstraintsForType,
  FIELD_TYPE_GROUPS,
  FIELD_TYPE_ICONS,
  FIELD_TYPE_MAP,
  FIELD_TYPES,
  labelToFieldKey,
  labelToSlug,
  MAX_FIELD_DESCRIPTION,
  MAX_FIELD_INSTRUCTION,
  PRIMITIVE_LIST_ITEM_TYPES,
  sanitizeFieldDefinition,
} from "@/lib/schema-meta";
import { cn } from "@/lib/utils";
import { jsonErrorMessage } from "@/lib/errors";

export interface FieldEditorContext {
  components: Component[];
  postTypes: PostType[];
  currentPostTypeSlug?: string;
  currentComponentSlug?: string;
  siblingKeys: string[];
  depth: number;
  maxDepth: number;
}

interface FieldEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialField: FieldDefinition | null;
  context: FieldEditorContext;
  onSave: (field: FieldDefinition) => void;
}

function parseOptionalInt(val: string): number | undefined {
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  const n = Number.parseInt(trimmed, 10);
  return Number.isNaN(n) ? undefined : n;
}

function parseOptionalFloat(val: string): number | undefined {
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  const n = Number.parseFloat(trimmed);
  return Number.isNaN(n) ? undefined : n;
}

/* -------------------------------------------------------------------------- */
/* Local form helpers                                                          */
/* -------------------------------------------------------------------------- */

/** Quiet section heading used between groups of inputs inside a tab. */
function SectionTitle({
  title,
  description,
  trailing,
}: {
  title: ReactNode;
  description?: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 space-y-0.5">
        <h4 className="text-sm font-semibold text-foreground">{title}</h4>
        {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
      </div>
      {trailing}
    </div>
  );
}

/** Divided list of switch rows. */
function ToggleList({ children }: { children: ReactNode }) {
  return <ListFrame className="shadow-none">{children}</ListFrame>;
}

function ToggleRow({
  id,
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
}: {
  id: string;
  label: ReactNode;
  description?: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <Field orientation="horizontal" label={label} htmlFor={id} description={description} className="px-3.5 py-3">
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
    </Field>
  );
}

function NumberField({
  id,
  label,
  value,
  onChange,
  min,
  step,
  placeholder,
  description,
  float = false,
}: {
  id: string;
  label: string;
  value: number | undefined;
  onChange: (next: number | undefined) => void;
  min?: number;
  step?: string;
  placeholder?: string;
  description?: ReactNode;
  float?: boolean;
}) {
  return (
    <Field label={label} htmlFor={id} description={description}>
      <Input
        id={id}
        type="number"
        min={min}
        step={step}
        placeholder={placeholder}
        value={value ?? ""}
        onChange={(e) => onChange(float ? parseOptionalFloat(e.target.value) : parseOptionalInt(e.target.value))}
      />
    </Field>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  placeholder,
  mono = false,
  type,
  description,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  mono?: boolean;
  type?: string;
  description?: ReactNode;
}) {
  return (
    <Field label={label} htmlFor={id} description={description}>
      <Input
        id={id}
        type={type}
        placeholder={placeholder}
        className={mono ? "font-mono text-xs" : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

function SelectField({
  id,
  label,
  ariaLabel,
  value,
  onValueChange,
  placeholder,
  description,
  disabled,
  className,
  children,
}: {
  id: string;
  label: string;
  ariaLabel?: string;
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  description?: ReactNode;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Field label={label} htmlFor={id} description={description} className={className}>
      <Select value={value} onValueChange={onValueChange} disabled={disabled}>
        <SelectTrigger id={id} aria-label={ariaLabel ?? label}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>{children}</SelectContent>
      </Select>
    </Field>
  );
}

/** Labelled group of checkbox rows (allowed blocks, reference targets). */
function CheckGroup({
  label,
  description,
  empty,
  items,
}: {
  label: string;
  description?: ReactNode;
  empty: ReactNode;
  items: Array<{ key: string; title: string; code: string; checked: boolean; ariaLabel: string; onChange: (v: boolean) => void }>;
}) {
  return (
    <div role="group" aria-label={label} className="grid gap-1.5">
      <p className="text-sm font-medium text-foreground">{label}</p>
      {description ? <p className="-mt-1 text-xs text-muted-foreground">{description}</p> : null}
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border-strong/70 bg-muted/25 px-3.5 py-3 text-xs text-muted-foreground">
          {empty}
        </p>
      ) : (
        <ListFrame className="shadow-none">
          {items.map((item) => (
            <label
              key={item.key}
              className="flex cursor-pointer items-center gap-2.5 px-3 py-2.5 text-sm transition-colors hover:bg-accent/60"
            >
              <Checkbox checked={item.checked} aria-label={item.ariaLabel} onCheckedChange={(v) => item.onChange(v === true)} />
              <span className="min-w-0 truncate font-medium text-foreground">{item.title}</span>
              <code className="ml-auto truncate font-mono text-2xs text-muted-foreground">{item.code}</code>
            </label>
          ))}
        </ListFrame>
      )}
    </div>
  );
}

function TagInput({
  id,
  label,
  values,
  placeholder,
  helpText,
  onChange,
}: {
  id: string;
  label: string;
  values: string[];
  placeholder?: string;
  helpText?: string;
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState("");

  const addDraft = () => {
    const parts = draft
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const merged = Array.from(new Set([...values, ...parts]));
    onChange(merged);
    setDraft("");
  };

  return (
    <Field label={label} htmlFor={id} description={helpText}>
      <div className="flex gap-2">
        <Input
          id={id}
          value={draft}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              addDraft();
            }
          }}
        />
        <Button type="button" variant="outline" onClick={addDraft}>
          Add
        </Button>
      </div>
      {values.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {values.map((tag) => (
            <Badge key={tag} variant="outline" className="gap-1 pr-1 font-mono">
              {tag}
              <button
                type="button"
                aria-label={`Remove ${tag}`}
                className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-sm text-faint transition-colors hover:bg-accent hover:text-destructive"
                onClick={() => onChange(values.filter((t) => t !== tag))}
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}
    </Field>
  );
}

function RemoveRowButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <SimpleTooltip content={label}>
      <Button
        type="button"
        variant="ghost-muted"
        size="icon-xs"
        className="hover:bg-destructive/10 hover:text-destructive"
        aria-label={label}
        onClick={onClick}
      >
        <Trash2 />
      </Button>
    </SimpleTooltip>
  );
}

/** Icon tile used by the type picker and summary. */
function TypeTile({ type, selected = false }: { type: FieldType; selected?: boolean }) {
  const Icon = FIELD_TYPE_ICONS[type];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition-colors",
        selected ? "border-foreground bg-foreground text-background" : "border-border bg-muted/60 text-muted-foreground",
      )}
    >
      <Icon className="h-4 w-4" />
    </span>
  );
}

type ListItemMode = "primitive" | "component" | "inline_object" | "variants";
type DialogTab = "basic" | "validation" | "ai";

function detectListItemMode(of?: ListItemSpec): ListItemMode {
  if (!of) return "primitive";
  if (of.variants && of.variants.length > 0) return "variants";
  if (of.componentRef) return "component";
  if ((of.fields && of.fields.length > 0) || of.type === "object") return "inline_object";
  return "primitive";
}

export function FieldEditorDialog({
  open,
  onOpenChange,
  initialField,
  context,
  onSave,
}: FieldEditorDialogProps) {
  const isEditing = initialField !== null;
  const [activeTab, setActiveTab] = useState<DialogTab>("basic");
  const [showTypePicker, setShowTypePicker] = useState(!isEditing);
  const [typeQuery, setTypeQuery] = useState("");
  const [draft, setDraft] = useState<FieldDefinition>(() =>
    initialField ? structuredClone(initialField) : createEmptyField("string"),
  );
  const [keyManuallyEdited, setKeyManuallyEdited] = useState(isEditing);
  const [objectMode, setObjectMode] = useState<"component" | "inline">("inline");
  const [listMode, setListMode] = useState<ListItemMode>("primitive");
  const [jsonSchemaText, setJsonSchemaText] = useState("");
  const [jsonSchemaError, setJsonSchemaError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const base = initialField ? structuredClone(initialField) : createEmptyField("string");
    setDraft(base);
    setActiveTab("basic");
    setShowTypePicker(initialField === null);
    setTypeQuery("");
    setKeyManuallyEdited(initialField !== null);
    setObjectMode(base.constraints?.componentRef ? "component" : "inline");
    setListMode(detectListItemMode(base.constraints?.of));
    setJsonSchemaText(
      base.constraints?.jsonSchema ? JSON.stringify(base.constraints.jsonSchema, null, 2) : "",
    );
    setJsonSchemaError(null);
    setFormError(null);
  }, [open, initialField]);

  const c: FieldConstraints = draft.constraints ?? {};
  const canNestFurther = context.depth + 1 <= context.maxDepth;

  const availableComponents = context.components.filter(
    (comp) => comp.slug !== context.currentComponentSlug,
  );

  // Include current post type slug for self-references even if not yet saved!
  const availableReferenceTargets = (() => {
    const map = new Map<string, string>();
    for (const pt of context.postTypes) {
      map.set(pt.slug, pt.pluralName || pt.slug);
    }
    if (context.currentPostTypeSlug && !map.has(context.currentPostTypeSlug)) {
      map.set(context.currentPostTypeSlug, `${context.currentPostTypeSlug} (self)`);
    }
    return Array.from(map.entries()).map(([slug, label]) => ({
      slug,
      label: slug === context.currentPostTypeSlug ? `${label} (this model)` : label,
    }));
  })();

  const updateConstraints = (patch: Partial<FieldConstraints>) => {
    setDraft((prev) => ({
      ...prev,
      constraints: {
        ...(prev.constraints ?? {}),
        ...patch,
      },
    }));
  };

  const handleTypeChange = (nextType: FieldType) => {
    const nextConstraints = defaultConstraintsForType(nextType);
    setDraft((prev) => ({
      ...prev,
      type: nextType,
      unique: nextType === "slug" ? true : prev.unique,
      constraints: nextConstraints,
    }));
    if (nextType === "object") {
      setObjectMode(availableComponents.length > 0 ? "component" : "inline");
      if (availableComponents.length > 0) {
        setDraft((prev) => ({
          ...prev,
          type: "object",
          constraints: { componentRef: availableComponents[0]?.slug ?? "" },
        }));
      }
    } else if (nextType === "list") {
      setListMode("primitive");
    }
    setJsonSchemaText("");
    setJsonSchemaError(null);
    setShowTypePicker(false);
    setTypeQuery("");
  };

  const handleLabelChange = (nextLabel: string) => {
    setDraft((prev) => ({
      ...prev,
      label: nextLabel,
      key: !keyManuallyEdited ? labelToFieldKey(nextLabel) : prev.key,
    }));
  };

  const handleObjectModeChange = (mode: "component" | "inline") => {
    setObjectMode(mode);
    if (mode === "component") {
      updateConstraints({
        componentRef: c.componentRef || availableComponents[0]?.slug || "",
        fields: undefined,
      });
    } else {
      updateConstraints({
        componentRef: undefined,
        fields: c.fields ?? [],
      });
    }
  };

  const handleListModeChange = (mode: ListItemMode) => {
    setListMode(mode);
    if (mode === "primitive") {
      updateConstraints({ of: { type: "string" } });
    } else if (mode === "component") {
      updateConstraints({ of: { componentRef: availableComponents[0]?.slug ?? "" } });
    } else if (mode === "inline_object") {
      updateConstraints({ of: { type: "object", fields: c.of?.fields ?? [] } });
    } else {
      updateConstraints({
        of: {
          variants:
            c.of?.variants && c.of.variants.length > 0
              ? c.of.variants
              : [{ type: "block_1", label: "Block 1", instruction: "", fields: [] }],
        },
      });
    }
  };

  const updateListOf = (nextOf: ListItemSpec) => {
    updateConstraints({ of: nextOf });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setFormError(null);

    const trimmedKey = draft.key.trim();
    if (!trimmedKey) {
      setFormError("API Key is required.");
      setActiveTab("basic");
      return;
    }
    if (!/^[a-z][a-zA-Z0-9_]{0,63}$/.test(trimmedKey)) {
      setFormError("API Key must start with a lowercase letter and contain only letters, digits, or underscores.");
      setActiveTab("basic");
      return;
    }
    if (context.siblingKeys.includes(trimmedKey)) {
      setFormError(`A field with API key "${trimmedKey}" already exists in this model.`);
      setActiveTab("basic");
      return;
    }

    let nextDraft = draft;
    if (draft.type === "json") {
      const trimmedSchema = jsonSchemaText.trim();
      if (trimmedSchema) {
        try {
          const parsed = JSON.parse(trimmedSchema) as unknown;
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            setJsonSchemaError("JSON Schema must be a valid JSON object.");
            setActiveTab("validation");
            return;
          }
          nextDraft = {
            ...draft,
            constraints: { ...(draft.constraints ?? {}), jsonSchema: parsed as Record<string, unknown> },
          };
        } catch (err) {
          setJsonSchemaError(jsonErrorMessage(err));
          setActiveTab("validation");
          return;
        }
      } else {
        const rest = { ...(draft.constraints ?? {}) };
        delete rest.jsonSchema;
        nextDraft = { ...draft, constraints: rest };
      }
    }

    if (nextDraft.type === "select" && !nextDraft.constraints?.allowCustom) {
      const opts = (nextDraft.constraints?.options ?? []).filter((o) => o.value.trim() !== "");
      if (opts.length === 0) {
        setFormError("Select field requires at least one option (or enable Allow Custom Values).");
        setActiveTab("validation");
        return;
      }
    }

    if (nextDraft.type === "reference" && (!nextDraft.constraints?.targets || nextDraft.constraints.targets.length === 0)) {
      setFormError("Reference field requires at least one target content model.");
      setActiveTab("validation");
      return;
    }

    if (nextDraft.type === "object") {
      if (objectMode === "component" && !nextDraft.constraints?.componentRef?.trim()) {
        setFormError("Choose a reusable block or switch to inline sub-fields.");
        setActiveTab("validation");
        return;
      }
      if (objectMode === "inline" && (!nextDraft.constraints?.fields || nextDraft.constraints.fields.length === 0)) {
        setFormError("Inline object fields must define at least one sub-field.");
        setActiveTab("validation");
        return;
      }
    }

    if (nextDraft.type === "list") {
      const of = nextDraft.constraints?.of;
      if (listMode === "component" && !of?.componentRef?.trim()) {
        setFormError("Choose a reusable block for list items.");
        setActiveTab("validation");
        return;
      }
      if (listMode === "inline_object" && (!of?.fields || of.fields.length === 0)) {
        setFormError("Inline object list items must define at least one sub-field.");
        setActiveTab("validation");
        return;
      }
      if (listMode === "variants") {
        const variants = of?.variants ?? [];
        if (variants.length === 0) {
          setFormError("Typed union list requires at least one variant.");
          setActiveTab("validation");
          return;
        }
        for (const v of variants) {
          if (!v.type.trim()) {
            setFormError("Every variant requires a type slug.");
            setActiveTab("validation");
            return;
          }
          if (!v.componentRef?.trim() && (!v.fields || v.fields.length === 0)) {
            setFormError(`Variant "${v.type}" must reference a reusable block or define at least one inline field.`);
            setActiveTab("validation");
            return;
          }
        }
      }
    }

    onSave(sanitizeFieldDefinition(nextDraft));
    onOpenChange(false);
  };

  const selectOptions: SelectOption[] = c.options ?? [];
  const variants: ListVariant[] = c.of?.variants ?? [];
  const selectedTypeMeta = FIELD_TYPE_MAP[draft.type] ?? FIELD_TYPES[0]!;

  // Type picker: grouped + filterable like a command palette.
  const filteredGroups = useMemo(() => {
    const q = typeQuery.trim().toLowerCase();
    return FIELD_TYPE_GROUPS.map((group) => ({
      ...group,
      items: group.types
        .map((t) => FIELD_TYPE_MAP[t])
        .filter(
          (meta) =>
            !q ||
            meta.label.toLowerCase().includes(q) ||
            meta.description.toLowerCase().includes(q) ||
            meta.type.toLowerCase().includes(q),
        ),
    })).filter((group) => group.items.length > 0);
  }, [typeQuery]);

  const isTypeDisabled = (type: FieldType) => (type === "object" || type === "list") && !canNestFurther;

  const pickFirstMatch = () => {
    for (const group of filteredGroups) {
      const hit = group.items.find((meta) => !isTypeDisabled(meta.type));
      if (hit) {
        handleTypeChange(hit.type);
        return;
      }
    }
  };

  const typePickerSection = showTypePicker ? (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-foreground">Choose a field type</p>
        {isEditing ? (
          <Button type="button" variant="ghost-muted" size="xs" onClick={() => setShowTypePicker(false)}>
            Keep {selectedTypeMeta.label}
          </Button>
        ) : null}
      </div>
      <div className="overflow-hidden rounded-lg border border-border bg-popover">
        <div className="border-b border-border p-2">
          <SearchInput
            value={typeQuery}
            onValueChange={setTypeQuery}
            placeholder="Search field types…"
            aria-label="Search field types"
            className="w-full sm:w-full"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                pickFirstMatch();
              }
            }}
          />
        </div>
        <div className="max-h-[19rem] overflow-y-auto p-1.5">
          {filteredGroups.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              No field types match &ldquo;{typeQuery}&rdquo;.
            </p>
          ) : (
            filteredGroups.map((group) => (
              <div key={group.id} className="py-1">
                <p className="px-2 pb-1 pt-1.5 text-2xs font-medium uppercase tracking-[0.06em] text-muted-foreground">
                  {group.label}
                </p>
                <div className="grid gap-0.5 sm:grid-cols-2">
                  {group.items.map((ft) => {
                    const isSelected = draft.type === ft.type;
                    const disabled = isTypeDisabled(ft.type);
                    return (
                      <button
                        key={ft.type}
                        type="button"
                        disabled={disabled}
                        aria-pressed={isSelected}
                        onClick={() => handleTypeChange(ft.type)}
                        className={cn(
                          "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left outline-none transition-colors",
                          "hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent",
                          isSelected && "bg-accent",
                        )}
                      >
                        <TypeTile type={ft.type} selected={isSelected} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-foreground">{ft.label}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {disabled ? "Maximum nesting depth reached" : ft.description}
                          </span>
                        </span>
                        {isSelected ? <Check className="h-3.5 w-3.5 shrink-0 text-foreground" /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  ) : (
    <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2.5">
      <TypeTile type={draft.type} selected />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">{selectedTypeMeta.label}</p>
        <p className="truncate text-xs text-muted-foreground">{selectedTypeMeta.description}</p>
      </div>
      <Badge variant="outline" className="hidden font-mono sm:inline-flex">
        {draft.type}
      </Badge>
      <Button type="button" variant="outline" size="sm" onClick={() => setShowTypePicker(true)}>
        Change type
      </Button>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{isEditing ? `Edit Field · ${draft.label || draft.key}` : "Add Field"}</DialogTitle>
          <DialogDescription>
            Pick a type, set the rules, and tell AI agents how to fill it in.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col gap-4">
          {formError && (
            <div
              role="alert"
              className="shrink-0 rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3.5 py-2.5 text-sm text-destructive"
            >
              {formError}
            </div>
          )}

          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as DialogTab)}
            className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden"
          >
            <TabsList className="grid w-full shrink-0 grid-cols-3">
              <TabsTrigger value="basic">Basic</TabsTrigger>
              <TabsTrigger value="validation">Validation &amp; Options</TabsTrigger>
              <TabsTrigger value="ai">AI &amp; Advanced</TabsTrigger>
            </TabsList>

            <DialogBody className="space-y-5">
              {/* TAB 1: BASIC */}
              <TabsContent value="basic" className="mt-0 space-y-5">
                {typePickerSection}

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Label" htmlFor="field-label" description="Shown to editors in the entry form.">
                    <Input
                      id="field-label"
                      placeholder="e.g. Article Headline"
                      value={draft.label}
                      onChange={(e) => handleLabelChange(e.target.value)}
                      required
                    />
                  </Field>
                  <Field label="API Key" htmlFor="field-key" description="Used in the API and SDKs. Letters, digits and underscores.">
                    <Input
                      id="field-key"
                      placeholder="e.g. articleHeadline"
                      value={draft.key}
                      onChange={(e) => {
                        setKeyManuallyEdited(true);
                        setDraft((prev) => ({ ...prev, key: e.target.value }));
                      }}
                      className="font-mono text-xs"
                      required
                    />
                  </Field>
                </div>

                <Field
                  label="Help text"
                  htmlFor="field-description"
                  trailing={
                    <span className="font-mono tabular-nums">
                      {(draft.description ?? "").length} / {MAX_FIELD_DESCRIPTION}
                    </span>
                  }
                >
                  <Input
                    id="field-description"
                    maxLength={MAX_FIELD_DESCRIPTION}
                    placeholder="Optional short note shown below the input for editors…"
                    value={draft.description ?? ""}
                    onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
                  />
                </Field>

                <ToggleList>
                  <ToggleRow
                    id="f-required"
                    label="Required field"
                    description="Prevent empty values when saving or publishing."
                    checked={draft.required}
                    onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, required: checked }))}
                  />
                  {/* Only relevant once the field is required. */}
                  {draft.required ? (
                    <Field
                      orientation="horizontal"
                      label="Enforce requirement on"
                      htmlFor="f-required-on"
                      className="px-3.5 py-3 animate-in fade-in-0 duration-150"
                    >
                      <Select
                        value={draft.requiredOn}
                        onValueChange={(v) =>
                          setDraft((prev) => ({ ...prev, requiredOn: v as "publish" | "draft" }))
                        }
                      >
                        <SelectTrigger id="f-required-on" aria-label="Enforce requirement on" className="w-56 shrink-0">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="publish">Publish only (recommended)</SelectItem>
                          <SelectItem value="draft">Draft &amp; Publish</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                  ) : null}
                </ToggleList>
              </TabsContent>

              {/* TAB 2: VALIDATION & OPTIONS */}
              <TabsContent value="validation" className="mt-0 space-y-6">
                <section className="space-y-4">
                  <SectionTitle
                    title={`${selectedTypeMeta.label} rules`}
                    trailing={
                      <Badge variant="outline" className="font-mono">
                        {draft.type}
                      </Badge>
                    }
                  />

                  {/* STRING */}
                  {draft.type === "string" && (
                    <div className="grid gap-4 sm:grid-cols-2">
                      <NumberField id="c-min-len" label="Min Length" min={0} value={c.minLength} onChange={(v) => updateConstraints({ minLength: v })} />
                      <NumberField id="c-max-len" label="Max Length" min={0} value={c.maxLength} onChange={(v) => updateConstraints({ maxLength: v })} />
                      <SelectField
                        id="c-length-unit"
                        label="Length Unit"
                        value={c.lengthUnit ?? "graphemes"}
                        onValueChange={(v) => updateConstraints({ lengthUnit: v as "graphemes" | "utf16" })}
                      >
                        <SelectItem value="graphemes">Graphemes (human characters)</SelectItem>
                        <SelectItem value="utf16">UTF-16 code units</SelectItem>
                      </SelectField>
                      <SelectField
                        id="c-format"
                        label="Format"
                        value={c.format ?? "plain"}
                        onValueChange={(v) => updateConstraints({ format: v as "plain" | "email" | "color" })}
                      >
                        <SelectItem value="plain">Plain text</SelectItem>
                        <SelectItem value="email">Email address</SelectItem>
                        <SelectItem value="color">Hex Color (#RRGGBB)</SelectItem>
                      </SelectField>
                      <TextField
                        id="c-pattern"
                        label="Regex Pattern"
                        mono
                        placeholder="^[A-Z0-9-]+$"
                        value={c.pattern ?? ""}
                        onChange={(v) => updateConstraints({ pattern: v })}
                      />
                      <div className="sm:col-span-2">
                        <ToggleList>
                          <ToggleRow
                            id="c-trim"
                            label="Trim Whitespace"
                            description="Strip leading and trailing spaces on save."
                            checked={Boolean(c.trim)}
                            onCheckedChange={(checked) => updateConstraints({ trim: checked })}
                          />
                        </ToggleList>
                      </div>
                    </div>
                  )}

                  {/* TEXT */}
                  {draft.type === "text" && (
                    <div className="grid gap-4 sm:grid-cols-2">
                      <NumberField id="c-min-len" label="Min Length" min={0} value={c.minLength} onChange={(v) => updateConstraints({ minLength: v })} />
                      <NumberField id="c-max-len" label="Max Length" min={0} value={c.maxLength} onChange={(v) => updateConstraints({ maxLength: v })} />
                      <NumberField id="c-max-lines" label="Max Lines" min={1} value={c.maxLines} onChange={(v) => updateConstraints({ maxLines: v })} />
                      <div className="sm:col-span-2">
                        <ToggleList>
                          <ToggleRow
                            id="c-disallow-html"
                            label="Disallow HTML"
                            description="Reject raw HTML tags in plain text."
                            checked={Boolean(c.disallowHtml)}
                            onCheckedChange={(checked) => updateConstraints({ disallowHtml: checked })}
                          />
                        </ToggleList>
                      </div>
                    </div>
                  )}

                  {/* SLUG */}
                  {draft.type === "slug" && (
                    <div className="grid gap-4 sm:grid-cols-2">
                      <NumberField id="c-min-len" label="Min Length" min={0} value={c.minLength} onChange={(v) => updateConstraints({ minLength: v })} />
                      <NumberField id="c-max-len" label="Max Length" min={0} value={c.maxLength} onChange={(v) => updateConstraints({ maxLength: v })} />
                      <div className="sm:col-span-2">
                        <TextField
                          id="c-pattern"
                          label="Regex Pattern"
                          mono
                          placeholder="^[a-z0-9-]+$"
                          value={c.pattern ?? ""}
                          onChange={(v) => updateConstraints({ pattern: v })}
                        />
                      </div>
                    </div>
                  )}

                  {/* RICH_HTML */}
                  {draft.type === "rich_html" && (
                    <div className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <NumberField id="c-min-words" label="Min Words" min={0} value={c.minWords} onChange={(v) => updateConstraints({ minWords: v })} />
                        <NumberField id="c-max-words" label="Max Words" min={0} value={c.maxWords} onChange={(v) => updateConstraints({ maxWords: v })} />
                        <NumberField id="c-max-bytes" label="Max Bytes" min={1} placeholder="e.g. 262144" value={c.maxBytes} onChange={(v) => updateConstraints({ maxBytes: v })} />
                        <SelectField
                          id="c-strictness"
                          label="Strictness"
                          value={c.strictness ?? "strict"}
                          onValueChange={(v) => updateConstraints({ strictness: v as "strict" | "sanitize" })}
                        >
                          <SelectItem value="strict">Strict (reject invalid tags)</SelectItem>
                          <SelectItem value="sanitize">Sanitize (strip &amp; warn)</SelectItem>
                        </SelectField>
                      </div>

                      <ToggleList>
                        <ToggleRow
                          id="c-disallow-h1"
                          label="Disallow H1 headings"
                          description="The page title is already the H1."
                          checked={Boolean(c.disallowH1)}
                          onCheckedChange={(checked) => updateConstraints({ disallowH1: checked })}
                        />
                        <ToggleRow
                          id="c-allow-inline-media"
                          label="Allow Inline Media"
                          checked={c.allowInlineMedia ?? true}
                          onCheckedChange={(checked) => updateConstraints({ allowInlineMedia: checked })}
                        />
                        <ToggleRow
                          id="c-allow-embeds"
                          label="Allow Embeds"
                          checked={Boolean(c.allowEmbeds)}
                          onCheckedChange={(checked) => updateConstraints({ allowEmbeds: checked })}
                        />
                        <ToggleRow
                          id="c-allow-checklists"
                          label="Allow Checklists"
                          checked={Boolean(c.allowChecklists)}
                          onCheckedChange={(checked) => updateConstraints({ allowChecklists: checked })}
                        />
                      </ToggleList>

                      <CheckGroup
                        label="Allowed Embedded Blocks"
                        empty="No reusable blocks defined yet. Create reusable blocks first to embed them inside rich text."
                        items={availableComponents.map((comp) => ({
                          key: comp.slug,
                          title: comp.label,
                          code: comp.slug,
                          checked: (c.allowedComponents ?? []).includes(comp.slug),
                          ariaLabel: `Allow component ${comp.label} (${comp.slug})`,
                          onChange: (val) => {
                            const current = c.allowedComponents ?? [];
                            updateConstraints({
                              allowedComponents: val
                                ? Array.from(new Set([...current, comp.slug]))
                                : current.filter((s) => s !== comp.slug),
                            });
                          },
                        }))}
                      />

                      <div className="grid gap-4 sm:grid-cols-2">
                        <TagInput
                          id="c-allowed-blocks"
                          label="Allowed HTML Blocks (optional)"
                          values={c.allowedBlocks ?? []}
                          placeholder="p, h2, h3, blockquote, pre"
                          helpText="Leave empty to use default HTML profile."
                          onChange={(next) => updateConstraints({ allowedBlocks: next })}
                        />
                        <TagInput
                          id="c-allowed-marks"
                          label="Allowed Inline Marks (optional)"
                          values={c.allowedMarks ?? []}
                          placeholder="strong, em, code, a"
                          helpText="Leave empty to use default inline marks."
                          onChange={(next) => updateConstraints({ allowedMarks: next })}
                        />
                      </div>
                    </div>
                  )}

                  {/* NUMBER */}
                  {draft.type === "number" && (
                    <div className="space-y-4">
                      <ToggleList>
                        <ToggleRow
                          id="c-integer"
                          label="Whole Numbers Only"
                          description="Disallow decimal values."
                          checked={Boolean(c.integer)}
                          onCheckedChange={(checked) => updateConstraints({ integer: checked })}
                        />
                      </ToggleList>
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <NumberField id="c-min" label="Min" step="any" float value={c.min} onChange={(v) => updateConstraints({ min: v })} />
                        <NumberField id="c-max" label="Max" step="any" float value={c.max} onChange={(v) => updateConstraints({ max: v })} />
                        <NumberField id="c-step" label="Step" step="any" min={0} float value={c.step} onChange={(v) => updateConstraints({ step: v })} />
                        <NumberField id="c-precision" label="Decimal Precision" min={0} value={c.precision} onChange={(v) => updateConstraints({ precision: v })} />
                      </div>
                    </div>
                  )}

                  {/* BOOLEAN */}
                  {draft.type === "boolean" && (
                    <p className="text-sm text-muted-foreground">
                      Toggle fields store true / false values and need no extra type rules.
                    </p>
                  )}

                  {/* DATE */}
                  {draft.type === "date" && (
                    <div className="grid gap-4 sm:grid-cols-2">
                      <TextField id="c-min-date" label="Earliest Date" type="date" value={c.minDate ?? ""} onChange={(v) => updateConstraints({ minDate: v })} />
                      <TextField id="c-max-date" label="Latest Date" type="date" value={c.maxDate ?? ""} onChange={(v) => updateConstraints({ maxDate: v })} />
                    </div>
                  )}

                  {/* DATETIME */}
                  {draft.type === "datetime" && (
                    <div className="grid gap-4 sm:grid-cols-2">
                      <TextField id="c-min-datetime" label="Min DateTime (RFC3339)" mono placeholder="2025-01-01T00:00:00Z" value={c.minDateTime ?? ""} onChange={(v) => updateConstraints({ minDateTime: v })} />
                      <TextField id="c-max-datetime" label="Max DateTime (RFC3339)" mono placeholder="2030-12-31T23:59:59Z" value={c.maxDateTime ?? ""} onChange={(v) => updateConstraints({ maxDateTime: v })} />
                    </div>
                  )}

                  {/* TIME */}
                  {draft.type === "time" && (
                    <div className="grid gap-4 sm:grid-cols-2">
                      <TextField id="c-min-time" label="Earliest Time (HH:mm)" mono placeholder="08:00" value={c.minTime ?? ""} onChange={(v) => updateConstraints({ minTime: v })} />
                      <TextField id="c-max-time" label="Latest Time (HH:mm)" mono placeholder="18:00" value={c.maxTime ?? ""} onChange={(v) => updateConstraints({ maxTime: v })} />
                    </div>
                  )}

                  {/* URL */}
                  {draft.type === "url" && (
                    <div className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <TagInput
                          id="c-allowed-schemes"
                          label="Allowed Schemes"
                          values={c.allowedSchemes ?? []}
                          placeholder="https, mailto"
                          onChange={(next) => updateConstraints({ allowedSchemes: next })}
                        />
                        <TagInput
                          id="c-allowed-hosts"
                          label="Allowed Hosts"
                          values={c.allowedHosts ?? []}
                          placeholder="example.com, docs.example.com"
                          onChange={(next) => updateConstraints({ allowedHosts: next })}
                        />
                      </div>
                      <ToggleList>
                        <ToggleRow
                          id="c-allow-relative"
                          label="Allow Relative URLs"
                          description="Allow internal paths like /pricing or /docs."
                          checked={Boolean(c.allowRelative)}
                          onCheckedChange={(checked) => updateConstraints({ allowRelative: checked })}
                        />
                      </ToggleList>
                    </div>
                  )}

                  {/* SELECT */}
                  {draft.type === "select" && (
                    <div className="space-y-4">
                      <ToggleList>
                        <ToggleRow
                          id="c-select-multiple"
                          label="Allow Multiple Selection"
                          checked={Boolean(c.multiple)}
                          onCheckedChange={(checked) => updateConstraints({ multiple: checked })}
                        />
                        <ToggleRow
                          id="c-select-custom"
                          label="Allow Custom Values"
                          description="Editors can type a value that is not in the list."
                          checked={Boolean(c.allowCustom)}
                          onCheckedChange={(checked) => updateConstraints({ allowCustom: checked })}
                        />
                      </ToggleList>

                      {c.multiple && (
                        <div className="grid gap-4 sm:grid-cols-2">
                          <NumberField id="c-select-min-items" label="Min Items" min={0} value={c.minItems} onChange={(v) => updateConstraints({ minItems: v })} />
                          <NumberField id="c-select-max-items" label="Max Items" min={0} value={c.maxItems} onChange={(v) => updateConstraints({ maxItems: v })} />
                        </div>
                      )}

                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-medium text-foreground">
                            Choices <span className="font-normal tabular-nums text-muted-foreground">({selectOptions.length})</span>
                          </p>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              updateConstraints({
                                options: [
                                  ...selectOptions,
                                  {
                                    value: `option_${selectOptions.length + 1}`,
                                    label: `Option ${selectOptions.length + 1}`,
                                    instruction: "",
                                  },
                                ],
                              })
                            }
                          >
                            <Plus />
                            Add Option
                          </Button>
                        </div>

                        {selectOptions.length === 0 ? (
                          <p className="rounded-lg border border-dashed border-border-strong/70 bg-muted/25 px-3.5 py-4 text-center text-xs text-muted-foreground">
                            No choices yet. Add at least one option, or allow custom values.
                          </p>
                        ) : (
                          <ListFrame className="shadow-none">
                            {selectOptions.map((opt, idx) => (
                              <div key={idx} className="grid gap-3 p-3.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-medium text-muted-foreground">Option {idx + 1}</span>
                                  <RemoveRowButton
                                    label={`Remove option ${idx + 1}`}
                                    onClick={() => updateConstraints({ options: selectOptions.filter((_, i) => i !== idx) })}
                                  />
                                </div>
                                <div className="grid gap-3 sm:grid-cols-2">
                                  <Field label="Value" htmlFor={`opt-val-${idx}`}>
                                    <Input
                                      id={`opt-val-${idx}`}
                                      aria-label={`Option ${idx + 1} Value`}
                                      value={opt.value}
                                      className="font-mono text-xs"
                                      onChange={(e) => {
                                        const next = [...selectOptions];
                                        next[idx] = { ...opt, value: e.target.value };
                                        updateConstraints({ options: next });
                                      }}
                                    />
                                  </Field>
                                  <Field label="Display label" htmlFor={`opt-lbl-${idx}`}>
                                    <Input
                                      id={`opt-lbl-${idx}`}
                                      aria-label={`Option ${idx + 1} Label`}
                                      value={opt.label}
                                      onChange={(e) => {
                                        const next = [...selectOptions];
                                        next[idx] = { ...opt, label: e.target.value };
                                        updateConstraints({ options: next });
                                      }}
                                    />
                                  </Field>
                                </div>
                                <Field label="Option Guideline" htmlFor={`opt-ins-${idx}`}>
                                  <Input
                                    id={`opt-ins-${idx}`}
                                    aria-label={`Option ${idx + 1} Instruction`}
                                    placeholder="When should editors or AI pick this?"
                                    value={opt.instruction ?? ""}
                                    onChange={(e) => {
                                      const next = [...selectOptions];
                                      next[idx] = { ...opt, instruction: e.target.value };
                                      updateConstraints({ options: next });
                                    }}
                                  />
                                </Field>
                              </div>
                            ))}
                          </ListFrame>
                        )}
                      </div>
                    </div>
                  )}

                  {/* REFERENCE */}
                  {draft.type === "reference" && (
                    <div className="space-y-4">
                      <CheckGroup
                        label="Allowed Target Models"
                        empty="Set a slug on this model or create another content model first."
                        items={availableReferenceTargets.map((target) => ({
                          key: target.slug,
                          title: target.label,
                          code: target.slug,
                          checked: (c.targets ?? []).includes(target.slug),
                          ariaLabel: `Target post type ${target.slug}`,
                          onChange: (val) => {
                            const current = c.targets ?? [];
                            updateConstraints({
                              targets: val
                                ? Array.from(new Set([...current, target.slug]))
                                : current.filter((t) => t !== target.slug),
                            });
                          },
                        }))}
                      />

                      <SelectField
                        id="c-ref-integrity"
                        label="Referential Integrity"
                        value={c.integrity ?? "strong"}
                        onValueChange={(v) => updateConstraints({ integrity: v as "strong" | "weak" })}
                      >
                        <SelectItem value="strong">Strong (prevent deleting referenced entries)</SelectItem>
                        <SelectItem value="weak">Weak (allow deleting target entries)</SelectItem>
                      </SelectField>

                      <ToggleList>
                        <ToggleRow
                          id="c-ref-multiple"
                          label="Allow Multiple"
                          description="Let editors link more than one entry."
                          checked={Boolean(c.multiple)}
                          onCheckedChange={(checked) => updateConstraints({ multiple: checked })}
                        />
                      </ToggleList>

                      {c.multiple && (
                        <div className="grid gap-4 sm:grid-cols-2">
                          <NumberField id="c-ref-min" label="Min Items" min={0} value={c.minItems} onChange={(v) => updateConstraints({ minItems: v })} />
                          <NumberField id="c-ref-max" label="Max Items" min={0} value={c.maxItems} onChange={(v) => updateConstraints({ maxItems: v })} />
                        </div>
                      )}
                    </div>
                  )}

                  {/* IMAGE */}
                  {draft.type === "image" && (
                    <div className="space-y-4">
                      <ToggleList>
                        <ToggleRow
                          id="c-require-alt"
                          label="Require Alt Text"
                          description="Enforce accessible alt descriptions on publish."
                          checked={c.requireAlt ?? true}
                          onCheckedChange={(checked) => updateConstraints({ requireAlt: checked })}
                        />
                      </ToggleList>
                      <TagInput
                        id="c-img-mimes"
                        label="Allowed File Types (MIME)"
                        values={c.allowedMimeTypes ?? []}
                        placeholder="image/webp, image/jpeg, image/png"
                        onChange={(next) => updateConstraints({ allowedMimeTypes: next })}
                      />
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <NumberField id="c-img-max-bytes" label="Max Bytes" min={1} value={c.maxBytes} onChange={(v) => updateConstraints({ maxBytes: v })} />
                        <NumberField id="c-img-min-w" label="Min Width (px)" min={0} value={c.minWidth} onChange={(v) => updateConstraints({ minWidth: v })} />
                        <NumberField id="c-img-min-h" label="Min Height (px)" min={0} value={c.minHeight} onChange={(v) => updateConstraints({ minHeight: v })} />
                        <TextField id="c-img-ratio" label="Aspect Ratio" mono placeholder="16:9" value={c.aspectRatio ?? ""} onChange={(v) => updateConstraints({ aspectRatio: v })} />
                      </div>
                    </div>
                  )}

                  {/* AUDIO / VIDEO */}
                  {(draft.type === "audio" || draft.type === "video") && (
                    <div className="space-y-4">
                      <TagInput
                        id="c-av-mimes"
                        label="Allowed File Types (MIME)"
                        values={c.allowedMimeTypes ?? []}
                        placeholder={draft.type === "audio" ? "audio/mpeg, audio/ogg" : "video/mp4, video/webm"}
                        onChange={(next) => updateConstraints({ allowedMimeTypes: next })}
                      />
                      <div className="grid gap-4 sm:grid-cols-2">
                        <NumberField id="c-av-max-bytes" label="Max Bytes" min={1} value={c.maxBytes} onChange={(v) => updateConstraints({ maxBytes: v })} />
                        <NumberField id="c-av-max-dur" label="Max Duration (ms)" min={1} placeholder="e.g. 300000" value={c.maxDurationMs} onChange={(v) => updateConstraints({ maxDurationMs: v })} />
                      </div>
                    </div>
                  )}

                  {/* FILE */}
                  {draft.type === "file" && (
                    <div className="space-y-4">
                      <TagInput
                        id="c-file-mimes"
                        label="Allowed File Types (MIME)"
                        values={c.allowedMimeTypes ?? []}
                        placeholder="application/pdf, text/csv"
                        onChange={(next) => updateConstraints({ allowedMimeTypes: next })}
                      />
                      <NumberField id="c-file-max-bytes" label="Max Bytes" min={1} value={c.maxBytes} onChange={(v) => updateConstraints({ maxBytes: v })} />
                    </div>
                  )}

                  {/* OBJECT */}
                  {draft.type === "object" && (
                    <div className="space-y-4">
                      <SegmentedControl
                        aria-label="Object structure"
                        value={objectMode}
                        onValueChange={handleObjectModeChange}
                        options={[
                          { value: "component", label: "Reusable block" },
                          { value: "inline", label: "Inline sub-fields" },
                        ]}
                      />

                      {objectMode === "component" ? (
                        <SelectField
                          id="c-obj-comp"
                          label="Reusable Block"
                          placeholder="Select a block…"
                          value={c.componentRef || "__none__"}
                          onValueChange={(v) =>
                            updateConstraints({ componentRef: v === "__none__" ? "" : v, fields: undefined })
                          }
                        >
                          <SelectItem value="__none__">Select a block…</SelectItem>
                          {availableComponents.map((comp) => (
                            <SelectItem key={comp.slug} value={comp.slug}>
                              {comp.label} ({comp.slug})
                            </SelectItem>
                          ))}
                        </SelectField>
                      ) : (
                        <FieldBuilder
                          fields={c.fields ?? []}
                          onChange={(nextFields) => updateConstraints({ fields: nextFields, componentRef: undefined })}
                          components={context.components}
                          postTypes={context.postTypes}
                          currentPostTypeSlug={context.currentPostTypeSlug}
                          currentComponentSlug={context.currentComponentSlug}
                          depth={context.depth + 1}
                          maxDepth={context.maxDepth}
                          compact
                        />
                      )}
                    </div>
                  )}

                  {/* LIST */}
                  {draft.type === "list" && (
                    <div className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <NumberField id="c-list-min" label="Min Items" min={0} value={c.minItems} onChange={(v) => updateConstraints({ minItems: v })} />
                        <NumberField id="c-list-max" label="Max Items" min={0} value={c.maxItems} onChange={(v) => updateConstraints({ maxItems: v })} />
                      </div>
                      <ToggleList>
                        <ToggleRow
                          id="c-list-unique"
                          label="Unique Items"
                          description="Reject duplicate entries in the list."
                          checked={Boolean(c.uniqueItems)}
                          onCheckedChange={(checked) => updateConstraints({ uniqueItems: checked })}
                        />
                      </ToggleList>

                      <SelectField
                        id="c-list-mode"
                        label="List Item Mode"
                        value={listMode}
                        onValueChange={(v) => handleListModeChange(v as ListItemMode)}
                      >
                        <SelectItem value="primitive">Single Value Type (text, number, image…)</SelectItem>
                        <SelectItem value="component">Reusable Block</SelectItem>
                        <SelectItem value="inline_object">Inline Group of Sub-Fields</SelectItem>
                        <SelectItem value="variants">Flexible Sections (multiple block variants)</SelectItem>
                      </SelectField>

                      {listMode === "primitive" && (
                        <SelectField
                          id="c-list-item-type"
                          label="Item Type"
                          value={c.of?.type ?? "string"}
                          onValueChange={(v) => updateListOf({ type: v as FieldType })}
                        >
                          {PRIMITIVE_LIST_ITEM_TYPES.map((t) => (
                            <SelectItem key={t} value={t}>
                              {FIELD_TYPE_MAP[t]?.label ?? t}
                            </SelectItem>
                          ))}
                        </SelectField>
                      )}

                      {listMode === "component" && (
                        <SelectField
                          id="c-list-comp"
                          label="Item Reusable Block"
                          placeholder="Select a block…"
                          value={c.of?.componentRef || "__none__"}
                          onValueChange={(v) => updateListOf({ componentRef: v === "__none__" ? "" : v })}
                        >
                          <SelectItem value="__none__">Select a block…</SelectItem>
                          {availableComponents.map((comp) => (
                            <SelectItem key={comp.slug} value={comp.slug}>
                              {comp.label} ({comp.slug})
                            </SelectItem>
                          ))}
                        </SelectField>
                      )}

                      {listMode === "inline_object" && (
                        <FieldBuilder
                          fields={c.of?.fields ?? []}
                          onChange={(nextFields) => updateListOf({ type: "object", fields: nextFields })}
                          components={context.components}
                          postTypes={context.postTypes}
                          currentPostTypeSlug={context.currentPostTypeSlug}
                          currentComponentSlug={context.currentComponentSlug}
                          depth={context.depth + 1}
                          maxDepth={context.maxDepth}
                          compact
                        />
                      )}

                      {listMode === "variants" && (
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-medium text-foreground">
                              Block Variants <span className="font-normal tabular-nums text-muted-foreground">({variants.length})</span>
                            </p>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                updateListOf({
                                  variants: [
                                    ...variants,
                                    {
                                      type: `variant_${variants.length + 1}`,
                                      label: `Variant ${variants.length + 1}`,
                                      instruction: "",
                                      fields: [],
                                    },
                                  ],
                                })
                              }
                            >
                              <Plus />
                              Add Variant
                            </Button>
                          </div>

                          {variants.length > 0 && (
                            <ListFrame className="shadow-none">
                              {variants.map((variant, vIdx) => {
                                const usesComponent = Boolean(variant.componentRef);
                                const updateVariant = (patch: Partial<ListVariant>) => {
                                  const next = [...variants];
                                  next[vIdx] = { ...variant, ...patch };
                                  updateListOf({ variants: next });
                                };
                                return (
                                  <div key={vIdx} className="grid gap-3 p-3.5">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-xs font-medium text-muted-foreground">
                                        Variant {vIdx + 1}
                                      </span>
                                      <RemoveRowButton
                                        label={`Remove variant ${vIdx + 1}`}
                                        onClick={() => updateListOf({ variants: variants.filter((_, i) => i !== vIdx) })}
                                      />
                                    </div>

                                    <div className="grid gap-3 sm:grid-cols-2">
                                      <Field label="Variant Label" htmlFor={`var-label-${vIdx}`}>
                                        <Input
                                          id={`var-label-${vIdx}`}
                                          aria-label={`Variant ${vIdx + 1} Label`}
                                          value={variant.label ?? ""}
                                          onChange={(e) => {
                                            const nextLabel = e.target.value;
                                            updateVariant({
                                              label: nextLabel,
                                              type:
                                                variant.type.startsWith("variant_") || variant.type.startsWith("block_")
                                                  ? labelToSlug(nextLabel) || variant.type
                                                  : variant.type,
                                            });
                                          }}
                                        />
                                      </Field>
                                      <Field label="Type Key" htmlFor={`var-type-${vIdx}`}>
                                        <Input
                                          id={`var-type-${vIdx}`}
                                          aria-label={`Variant ${vIdx + 1} Type`}
                                          value={variant.type}
                                          className="font-mono text-xs"
                                          onChange={(e) => updateVariant({ type: e.target.value })}
                                        />
                                      </Field>
                                    </div>

                                    <Field label="AI Writing Guideline" htmlFor={`var-ins-${vIdx}`}>
                                      <Input
                                        id={`var-ins-${vIdx}`}
                                        aria-label={`Variant ${vIdx + 1} Instruction`}
                                        placeholder="Describe when and how to use this section…"
                                        value={variant.instruction ?? ""}
                                        onChange={(e) => updateVariant({ instruction: e.target.value })}
                                      />
                                    </Field>

                                    <div role="group" aria-label={`Variant ${vIdx + 1} source`} className="flex gap-2">
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant={usesComponent ? "default" : "outline"}
                                        aria-pressed={usesComponent}
                                        onClick={() =>
                                          updateVariant({
                                            componentRef: availableComponents[0]?.slug || "",
                                            fields: undefined,
                                          })
                                        }
                                      >
                                        Use Component
                                      </Button>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant={!usesComponent ? "default" : "outline"}
                                        aria-pressed={!usesComponent}
                                        onClick={() =>
                                          updateVariant({
                                            componentRef: undefined,
                                            fields: variant.fields ?? [],
                                          })
                                        }
                                      >
                                        Inline Fields
                                      </Button>
                                    </div>

                                    {usesComponent ? (
                                      <SelectField
                                        id={`var-comp-${vIdx}`}
                                        label="Reusable Block"
                                        ariaLabel={`Variant ${vIdx + 1} Component`}
                                        placeholder="Select a block…"
                                        value={variant.componentRef || "__none__"}
                                        onValueChange={(v) =>
                                          updateVariant({ componentRef: v === "__none__" ? "" : v, fields: undefined })
                                        }
                                      >
                                        <SelectItem value="__none__">Select a block…</SelectItem>
                                        {availableComponents.map((comp) => (
                                          <SelectItem key={comp.slug} value={comp.slug}>
                                            {comp.label} ({comp.slug})
                                          </SelectItem>
                                        ))}
                                      </SelectField>
                                    ) : (
                                      <FieldBuilder
                                        fields={variant.fields ?? []}
                                        onChange={(nextFields) => updateVariant({ fields: nextFields, componentRef: undefined })}
                                        components={context.components}
                                        postTypes={context.postTypes}
                                        currentPostTypeSlug={context.currentPostTypeSlug}
                                        currentComponentSlug={context.currentComponentSlug}
                                        depth={context.depth + 1}
                                        maxDepth={context.maxDepth}
                                        compact
                                      />
                                    )}
                                  </div>
                                );
                              })}
                            </ListFrame>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* JSON */}
                  {draft.type === "json" && (
                    <div className="space-y-4">
                      <NumberField id="c-json-max-bytes" label="Max Bytes" min={1} value={c.maxBytes} onChange={(v) => updateConstraints({ maxBytes: v })} />
                      <Field label="Optional JSON Schema (object)" htmlFor="c-json-schema" error={jsonSchemaError}>
                        <Textarea
                          id="c-json-schema"
                          rows={5}
                          placeholder='{"type": "object", "properties": {}}'
                          className="font-mono text-xs"
                          value={jsonSchemaText}
                          onChange={(e) => {
                            setJsonSchemaText(e.target.value);
                            setJsonSchemaError(null);
                          }}
                        />
                      </Field>
                    </div>
                  )}
                </section>

                <section className="space-y-3">
                  <SectionTitle
                    title="Indexing & uniqueness"
                    description="How this field behaves in lists, filters and the content API."
                  />
                  <ToggleList>
                    <ToggleRow
                      id="f-unique"
                      label="Unique"
                      description="Prevent duplicate values across entries."
                      checked={draft.unique}
                      onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, unique: checked }))}
                    />
                    <ToggleRow
                      id="f-filterable"
                      label="Filterable"
                      description="Enable filtering by this field in lists and the API."
                      checked={draft.filterable}
                      onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, filterable: checked }))}
                    />
                    <ToggleRow
                      id="f-sortable"
                      label="Sortable"
                      description="Allow sorting entries by this field."
                      checked={draft.sortable}
                      onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, sortable: checked }))}
                    />
                    <ToggleRow
                      id="f-localized"
                      label="Localized"
                      description="Allow separate values per language."
                      checked={draft.localized}
                      onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, localized: checked }))}
                    />
                  </ToggleList>
                </section>
              </TabsContent>

              {/* TAB 3: AI & ADVANCED */}
              <TabsContent value="ai" className="mt-0 space-y-6">
                <Field
                  label={
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-muted-foreground" />
                      AI Writing Guidelines
                    </span>
                  }
                  htmlFor="field-instruction"
                  description="Tone, length, formatting rules and examples so agents and writers fill this field consistently."
                  trailing={
                    <span className="font-mono tabular-nums">
                      {(draft.instruction ?? "").length.toLocaleString()} / {MAX_FIELD_INSTRUCTION.toLocaleString()}
                    </span>
                  }
                >
                  <Textarea
                    id="field-instruction"
                    rows={4}
                    maxLength={MAX_FIELD_INSTRUCTION}
                    placeholder="e.g. Write a crisp, active headline under 70 characters. No clickbait."
                    value={draft.instruction ?? ""}
                    onChange={(e) => setDraft((prev) => ({ ...prev, instruction: e.target.value }))}
                  />
                </Field>

                <section className="space-y-3">
                  <SectionTitle title="Permissions & lifecycle" />
                  <ToggleList>
                    <ToggleRow
                      id="f-ai-writable"
                      label="AI can edit"
                      description="Allow agents to write to this field."
                      checked={draft.aiWritable ?? true}
                      onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, aiWritable: checked }))}
                    />
                    <ToggleRow
                      id="f-readonly"
                      label="Read-only"
                      description="Lock the field in the editor."
                      checked={draft.readOnly}
                      onCheckedChange={(checked) => setDraft((prev) => ({ ...prev, readOnly: checked }))}
                    />
                    <ToggleRow
                      id="f-deprecated"
                      label="Deprecated"
                      description="Mark as phasing out."
                      checked={draft.deprecated}
                      onCheckedChange={(checked) =>
                        setDraft((prev) => ({
                          ...prev,
                          deprecated: checked,
                          replacedBy: checked ? prev.replacedBy : undefined,
                        }))
                      }
                    />
                  </ToggleList>

                  {draft.deprecated && (
                    <SelectField
                      id="f-replaced-by"
                      label="Replaced By"
                      value={draft.replacedBy || "__none__"}
                      onValueChange={(v) => setDraft((prev) => ({ ...prev, replacedBy: v === "__none__" ? undefined : v }))}
                    >
                      <SelectItem value="__none__">None</SelectItem>
                      {context.siblingKeys.map((k) => (
                        <SelectItem key={k} value={k}>
                          {k}
                        </SelectItem>
                      ))}
                    </SelectField>
                  )}
                </section>

                <section className="space-y-3">
                  <SectionTitle
                    title="Editor appearance"
                    description="Visual hints for the entry editor. Changes here never trigger schema drift."
                  />
                  <div className="grid gap-4 sm:grid-cols-3">
                    <TextField
                      id="ui-group"
                      label="Section Group"
                      placeholder="e.g. SEO"
                      value={draft.ui?.group ?? ""}
                      onChange={(v) => setDraft((prev) => ({ ...prev, ui: { ...(prev.ui ?? {}), group: v } }))}
                    />
                    <TextField
                      id="ui-placeholder"
                      label="Placeholder"
                      placeholder="Placeholder text…"
                      value={draft.ui?.placeholder ?? ""}
                      onChange={(v) => setDraft((prev) => ({ ...prev, ui: { ...(prev.ui ?? {}), placeholder: v } }))}
                    />
                    <SelectField
                      id="ui-width"
                      label="Field Width"
                      value={draft.ui?.width || "__full__"}
                      onValueChange={(v) =>
                        setDraft((prev) => ({
                          ...prev,
                          ui: { ...(prev.ui ?? {}), width: v === "__full__" ? undefined : v },
                        }))
                      }
                    >
                      <SelectItem value="__full__">Full width</SelectItem>
                      <SelectItem value="half">Half (1/2)</SelectItem>
                      <SelectItem value="third">Third (1/3)</SelectItem>
                    </SelectField>
                  </div>
                </section>
              </TabsContent>
            </DialogBody>
          </Tabs>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">{isEditing ? "Save Field" : "Add Field"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
