import { useId, useMemo, useState, type ReactNode } from "react";
import type { Awareness } from "y-protocols/awareness";
import type * as Y from "yjs";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BotOff,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Info,
  Lock,
  Music,
  Plus,
  RefreshCw,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import type {
  BodyPatch,
  Component,
  FieldDefinition,
  FieldType,
  ListVariant,
  MediaAsset,
  MediaKind,
  ValidationIssue,
} from "@/api/types";
import { ReferenceFieldInput } from "@/components/editor/ReferenceFieldInput";
import { RichHtmlEditor } from "@/components/editor/RichHtmlEditor";
import { FieldError } from "@/components/FormErrorBanner";
import { MediaPickerDialog } from "@/components/media/MediaPickerDialog";
import { Code } from "@/components/patterns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn, slugifyText } from "@/lib/utils";
import { jsonErrorMessage } from "@/lib/errors";

export interface FieldCollabContext {
  ydoc: Y.Doc;
  awareness: Awareness;
  user: { name: string; color: string };
  canEdit: boolean;
  synced: boolean;
}

export interface DynamicFieldRendererProps {
  field: FieldDefinition;
  fieldPath: string;
  value: unknown;
  onChange: (nextValue: unknown) => void;
  components: Component[];
  siteSlug: string;
  postTypeSlug: string;
  issues: ValidationIssue[];
  formData?: Record<string, unknown>;
  slugSourceField?: string;
  urlPrefix?: string;
  richHtmlVariant?: "document" | "card";
  /** Content rendered between the toolbar and the writing surface (document variant only). */
  richHtmlDocumentBanner?: ReactNode;
  hideLabel?: boolean;
  disabled?: boolean;
  isTopLevel?: boolean;
  isExistingEntry?: boolean;
  isCleared?: boolean;
  onToggleClearField?: (fieldKey: string) => void;
  bodyPatches?: BodyPatch[];
  onBodyPatchesChange?: (patches: BodyPatch[]) => void;
  collab?: FieldCollabContext;
  onFocusField?: (fieldLabel: string) => void;
}

function getIssuesForPath(issues: ValidationIssue[], path: string, includeNested = false): ValidationIssue[] {
  if (!issues || issues.length === 0) return [];
  return issues.filter((issue) => {
    const f = issue.field?.trim();
    if (!f) return false;
    if (f === path) return true;
    if (includeNested) {
      return f.startsWith(`${path}.`) || f.startsWith(`${path}[`);
    }
    return false;
  });
}

function isoToDateTimeLocal(iso: unknown): string {
  if (typeof iso !== "string" || !iso.trim()) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function dateTimeLocalToIso(local: string): string {
  if (!local.trim()) return "";
  const d = new Date(local);
  if (Number.isNaN(d.getTime())) return local;
  return d.toISOString();
}

function defaultValueForType(type: FieldType): unknown {
  switch (type) {
    case "boolean":
      return false;
    case "number":
      return 0;
    case "object":
      return {};
    case "list":
      return [];
    case "json":
      return {};
    case "image":
    case "audio":
    case "video":
    case "file":
      return undefined;
    default:
      return "";
  }
}

const MEDIA_ICON = {
  image: ImageIcon,
  audio: Music,
  video: Film,
  file: FileText,
} as const;

/** Shared hairline control surface for composite inputs (media, JSON). */
const compositeSurface =
  "overflow-hidden rounded-md border border-input bg-field shadow-xs transition-[border-color,box-shadow] duration-150 ease-snappy focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/15";

function MediaObjectInput({
  kind,
  value,
  onChange,
  requireAlt,
  disabled,
  issues,
  fieldPath,
  label,
}: {
  kind: "image" | "audio" | "video" | "file";
  value: unknown;
  onChange: (next: unknown) => void;
  requireAlt?: boolean;
  disabled?: boolean;
  issues: ValidationIssue[];
  fieldPath: string;
  label: string;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [posterPickerOpen, setPosterPickerOpen] = useState(false);

  const obj: Record<string, unknown> =
    value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const assetId = typeof obj.assetId === "string" ? obj.assetId : "";
  const KindIcon = MEDIA_ICON[kind];

  const acceptKinds: MediaKind[] = kind === "file" ? ["document"] : [kind];

  const handleSelectAsset = (asset: MediaAsset) => {
    const next: Record<string, unknown> = {
      ...obj,
      assetId: asset.id,
    };
    if (kind === "image" && !next.alt && asset.defaultAlt) {
      next.alt = asset.defaultAlt;
    }
    if (!next.title && asset.defaultTitle) {
      next.title = asset.defaultTitle;
    }
    if ((kind === "image" || kind === "audio" || kind === "video") && !next.caption && asset.defaultCaption) {
      next.caption = asset.defaultCaption;
    }
    onChange(next);
  };

  const updateKey = (key: string, val: unknown) => {
    const next = { ...obj };
    if (val === "" || val === undefined || val === null) {
      delete next[key];
    } else {
      next[key] = val;
    }
    onChange(next);
  };

  const focalPoint =
    obj.focalPoint && typeof obj.focalPoint === "object"
      ? (obj.focalPoint as { x?: number; y?: number })
      : null;

  const altIssues = getIssuesForPath(issues, `${fieldPath}.alt`);
  const posterIssues = getIssuesForPath(issues, `${fieldPath}.posterAssetId`);
  const posterAssetId = typeof obj.posterAssetId === "string" ? obj.posterAssetId : "";

  const textInput = (key: string, id: string, placeholder: string) => (
    <Input
      id={id}
      placeholder={placeholder}
      value={typeof obj[key] === "string" ? (obj[key] as string) : ""}
      onChange={(e) => updateKey(key, e.target.value)}
      disabled={disabled}
    />
  );

  return (
    <div className={cn(compositeSurface, "divide-y divide-border")}>
      {/* Thumbnail tile + actions */}
      <div className="flex flex-wrap items-center gap-3 p-2.5">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted text-faint">
          {assetId && kind === "image" ? (
            <img
              src={`/delivery/v1/media/${encodeURIComponent(assetId)}`}
              alt={typeof obj.alt === "string" ? obj.alt : label}
              className="h-full w-full object-cover"
            />
          ) : (
            <KindIcon className="h-5 w-5" />
          )}
        </div>

        <div className="min-w-0 flex-1 basis-32">
          {assetId ? (
            <>
              <p className="text-sm font-medium text-foreground">Selected {kind}</p>
              <p className="truncate font-mono text-xs text-faint">{assetId}</p>
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">No {kind} selected</p>
              <p className="text-xs text-faint">Pick one from the media library.</p>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => setPickerOpen(true)}
          >
            {assetId ? "Replace" : `Choose ${kind}`}
          </Button>
          {assetId ? (
            <Button
              type="button"
              size="sm"
              variant="ghost-muted"
              className="hover:bg-destructive/10 hover:text-destructive"
              disabled={disabled}
              onClick={() => onChange(undefined)}
              aria-label={`Remove ${kind}`}
            >
              <Trash2 />
              Remove
            </Button>
          ) : null}
        </div>
      </div>

      {assetId && kind === "image" && (
        <div className="space-y-3 p-3">
          <Field label="Alt text" htmlFor={`${fieldPath}-alt`} required={requireAlt}>
            {textInput("alt", `${fieldPath}-alt`, "Describe the image for accessibility…")}
            <FieldError issues={altIssues} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Caption" htmlFor={`${fieldPath}-caption`}>
              {textInput("caption", `${fieldPath}-caption`, "Optional caption")}
            </Field>
            <Field label="Title" htmlFor={`${fieldPath}-title`}>
              {textInput("title", `${fieldPath}-title`, "Optional title")}
            </Field>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-md bg-muted/50 px-3 py-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
              <Switch
                size="sm"
                checked={Boolean(focalPoint)}
                onCheckedChange={(checked) => {
                  if (checked) {
                    onChange({ ...obj, focalPoint: { x: 0.5, y: 0.5 } });
                  } else {
                    const next = { ...obj };
                    delete next.focalPoint;
                    onChange(next);
                  }
                }}
                disabled={disabled}
              />
              Focal point
            </label>
            {focalPoint && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground" aria-hidden="true">
                  X
                </span>
                <Input
                  type="number"
                  step="0.05"
                  min={0}
                  max={1}
                  aria-label="Focal point X"
                  className="h-8 w-20 font-mono text-xs"
                  value={focalPoint.x ?? 0.5}
                  onChange={(e) =>
                    onChange({
                      ...obj,
                      focalPoint: {
                        x: Math.min(1, Math.max(0, Number(e.target.value) || 0)),
                        y: focalPoint.y ?? 0.5,
                      },
                    })
                  }
                  disabled={disabled}
                />
                <span className="text-xs text-muted-foreground" aria-hidden="true">
                  Y
                </span>
                <Input
                  type="number"
                  step="0.05"
                  min={0}
                  max={1}
                  aria-label="Focal point Y"
                  className="h-8 w-20 font-mono text-xs"
                  value={focalPoint.y ?? 0.5}
                  onChange={(e) =>
                    onChange({
                      ...obj,
                      focalPoint: {
                        x: focalPoint.x ?? 0.5,
                        y: Math.min(1, Math.max(0, Number(e.target.value) || 0)),
                      },
                    })
                  }
                  disabled={disabled}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {assetId && kind === "audio" && (
        <div className="space-y-3 p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Title" htmlFor={`${fieldPath}-title`}>
              {textInput("title", `${fieldPath}-title`, "Optional title")}
            </Field>
            <Field label="Caption" htmlFor={`${fieldPath}-caption`}>
              {textInput("caption", `${fieldPath}-caption`, "Optional caption")}
            </Field>
          </div>
          <Field label="Transcript" htmlFor={`${fieldPath}-transcript`}>
            <Textarea
              id={`${fieldPath}-transcript`}
              rows={3}
              placeholder="Optional audio transcript…"
              value={typeof obj.transcript === "string" ? obj.transcript : ""}
              onChange={(e) => updateKey("transcript", e.target.value)}
              disabled={disabled}
            />
          </Field>
        </div>
      )}

      {assetId && kind === "video" && (
        <div className="space-y-3 p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Title" htmlFor={`${fieldPath}-title`}>
              {textInput("title", `${fieldPath}-title`, "Optional title")}
            </Field>
            <Field label="Caption" htmlFor={`${fieldPath}-caption`}>
              {textInput("caption", `${fieldPath}-caption`, "Optional caption")}
            </Field>
          </div>
          <Field label="Poster image" optional>
            <div className="flex flex-wrap items-center gap-2">
              {posterAssetId ? (
                <>
                  <img
                    src={`/delivery/v1/media/${encodeURIComponent(posterAssetId)}`}
                    alt="Video poster"
                    className="h-8 w-12 shrink-0 rounded-md border border-border object-cover"
                  />
                  <span className="min-w-0 flex-1 basis-24 truncate font-mono text-xs text-faint">
                    {posterAssetId}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={disabled}
                    onClick={() => setPosterPickerOpen(true)}
                  >
                    Replace poster
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost-muted"
                    className="hover:bg-destructive/10 hover:text-destructive"
                    disabled={disabled}
                    onClick={() => updateKey("posterAssetId", undefined)}
                    aria-label="Remove poster image"
                  >
                    <X />
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={disabled}
                  onClick={() => setPosterPickerOpen(true)}
                >
                  <ImageIcon />
                  Pick Poster Image
                </Button>
              )}
            </div>
            <FieldError issues={posterIssues} />
          </Field>
        </div>
      )}

      {assetId && kind === "file" && (
        <div className="space-y-3 p-3">
          <Field label="Title" htmlFor={`${fieldPath}-title`}>
            {textInput("title", `${fieldPath}-title`, "Optional display title")}
          </Field>
          <Field label="Description" htmlFor={`${fieldPath}-desc`}>
            <Textarea
              id={`${fieldPath}-desc`}
              rows={2}
              placeholder="Optional file description…"
              value={typeof obj.description === "string" ? obj.description : ""}
              onChange={(e) => updateKey("description", e.target.value)}
              disabled={disabled}
            />
          </Field>
        </div>
      )}

      {pickerOpen && (
        <MediaPickerDialog
          open={pickerOpen}
          onOpenChange={setPickerOpen}
          acceptKinds={acceptKinds}
          title={`Select ${label}`}
          onSelect={handleSelectAsset}
        />
      )}

      {kind === "video" && posterPickerOpen && (
        <MediaPickerDialog
          open={posterPickerOpen}
          onOpenChange={setPosterPickerOpen}
          acceptKinds={["image"]}
          title="Select Video Poster Image"
          onSelect={(asset) => updateKey("posterAssetId", asset.id)}
        />
      )}
    </div>
  );
}

function JsonFieldInput({
  id,
  value,
  onChange,
  disabled,
  ariaLabel,
}: {
  id: string;
  value: unknown;
  onChange: (next: unknown) => void;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const serialized = useMemo(() => {
    if (value === undefined) return "";
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  }, [value]);

  const [rawText, setRawText] = useState(serialized);
  const [parseError, setParseError] = useState<string | null>(null);
  const [lastSynced, setLastSynced] = useState(serialized);

  if (serialized !== lastSynced) {
    setLastSynced(serialized);
    if (!parseError) {
      setRawText(serialized);
    }
  }

  const handleChange = (text: string) => {
    setRawText(text);
    if (!text.trim()) {
      setParseError(null);
      onChange(undefined);
      return;
    }
    try {
      const parsed = JSON.parse(text) as unknown;
      setParseError(null);
      setLastSynced(JSON.stringify(parsed, null, 2));
      onChange(parsed);
    } catch (err) {
      setParseError(jsonErrorMessage(err));
    }
  };

  const handleFormat = () => {
    if (!rawText.trim()) return;
    try {
      const parsed = JSON.parse(rawText) as unknown;
      const pretty = JSON.stringify(parsed, null, 2);
      setRawText(pretty);
      setLastSynced(pretty);
      setParseError(null);
      onChange(parsed);
    } catch {
      // Keep error shown
    }
  };

  return (
    <div className={compositeSurface}>
      <div className="flex h-9 items-center justify-between gap-2 border-b border-border bg-muted/40 pl-3 pr-1.5">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium">
          <span
            className={cn("h-1.5 w-1.5 rounded-full", parseError ? "bg-destructive" : "bg-success")}
            aria-hidden="true"
          />
          <span className={parseError ? "text-destructive" : "text-muted-foreground"}>
            {parseError ? "Invalid JSON" : "Valid JSON"}
          </span>
        </span>
        <Button
          type="button"
          size="xs"
          variant="ghost-muted"
          disabled={disabled || Boolean(parseError) || !rawText.trim()}
          onClick={handleFormat}
        >
          Format JSON
        </Button>
      </div>
      <Textarea
        id={id}
        rows={6}
        aria-label={ariaLabel}
        aria-invalid={parseError ? true : undefined}
        spellCheck={false}
        className="rounded-none border-0 bg-transparent font-mono text-xs shadow-none hover:border-0 focus-visible:ring-0"
        placeholder='{"key": "value"}'
        value={rawText}
        onChange={(e) => handleChange(e.target.value)}
        disabled={disabled}
      />
      {parseError && (
        <p className="border-t border-destructive/20 bg-destructive/[0.04] px-2.5 py-1.5 font-mono text-xs text-destructive">
          {parseError}
        </p>
      )}
    </div>
  );
}

/** First short, human-readable value of a list item — shown when the row is collapsed. */
function summarizeListItem(item: unknown): string {
  const clip = (text: string) => (text.length > 48 ? `${text.slice(0, 48)}…` : text);
  if (typeof item === "string") return clip(item.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
  if (typeof item === "number" || typeof item === "boolean") return String(item);
  if (item && typeof item === "object" && !Array.isArray(item)) {
    for (const [key, v] of Object.entries(item as Record<string, unknown>)) {
      if (key === "type") continue;
      if (typeof v === "string" && v.trim()) return clip(v.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
      if (typeof v === "number") return String(v);
    }
  }
  return "";
}

/**
 * One row of a list/repeater: collapsible header (index · title · badge · summary)
 * with move/remove actions, and a body that carries a subtle left guide.
 * The body is hidden (not unmounted) when collapsed so nested inputs keep state.
 */
function ListItemRow({
  index,
  total,
  title,
  badge,
  summary,
  disabled,
  onMove,
  onRemove,
  children,
}: {
  index: number;
  total: number;
  title: ReactNode;
  badge?: ReactNode;
  summary?: string;
  disabled?: boolean;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const bodyId = useId();
  const n = index + 1;

  return (
    <div>
      <div className="flex min-h-10 items-center gap-1 pl-1 pr-1.5">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((prev) => !prev)}
          className="group/row flex min-w-0 flex-1 items-center gap-2 rounded-[5px] py-1.5 pl-1.5 pr-2 text-left outline-none transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          <ChevronRight
            className={cn("h-3.5 w-3.5 shrink-0 text-faint transition-transform duration-150", open && "rotate-90")}
          />
          <span className="shrink-0 font-mono text-xs tabular-nums text-faint">{n}</span>
          <span className="min-w-0 truncate text-sm font-medium text-foreground">{title}</span>
          {badge}
          {!open && summary ? (
            <span className="min-w-0 truncate text-xs text-muted-foreground">{summary}</span>
          ) : null}
        </button>
        <div className="flex shrink-0 items-center">
          <Button
            type="button"
            size="icon-xs"
            variant="ghost-muted"
            disabled={disabled || index === 0}
            onClick={() => onMove(-1)}
            aria-label={`Move item ${n} up`}
          >
            <ArrowUp />
          </Button>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost-muted"
            disabled={disabled || index === total - 1}
            onClick={() => onMove(1)}
            aria-label={`Move item ${n} down`}
          >
            <ArrowDown />
          </Button>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost-muted"
            className="hover:bg-destructive/10 hover:text-destructive"
            disabled={disabled}
            onClick={onRemove}
            aria-label={`Remove item ${n}`}
          >
            <Trash2 />
          </Button>
        </div>
      </div>
      <div id={bodyId} className={cn(!open && "hidden")}>
        <div className="mb-3.5 ml-[18px] mr-3 mt-1 space-y-4 border-l border-border pl-4">{children}</div>
      </div>
    </div>
  );
}

export function DynamicFieldRenderer({
  field,
  fieldPath,
  value,
  onChange,
  components,
  siteSlug,
  postTypeSlug,
  issues,
  formData,
  slugSourceField,
  urlPrefix,
  richHtmlVariant = "card",
  richHtmlDocumentBanner,
  hideLabel = false,
  disabled = false,
  isTopLevel = true,
  isExistingEntry = false,
  isCleared = false,
  onToggleClearField,
  bodyPatches,
  onBodyPatchesChange,
  collab,
  onFocusField,
}: DynamicFieldRendererProps) {
  const [customSelectVal, setCustomSelectVal] = useState("");

  const constraints = field.constraints ?? {};
  const isDisabled = disabled || field.readOnly || isCleared;
  const inputId = `field-${fieldPath.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
  // When the visible label is hidden, controls still need a programmatic name.
  const a11yName = hideLabel ? { "aria-label": field.label || field.key } : {};

  // For leaf fields (and rich_html which has nested cmsBlock/bodyPatches issues), show nested errors here;
  // for object/list containers, show direct errors on the container and pass all issues down to children!
  const isContainerType = field.type === "object" || field.type === "list";
  const fieldIssues = useMemo(
    () => getIssuesForPath(issues, fieldPath, !isContainerType),
    [issues, fieldPath, isContainerType],
  );

  // Quiet counter / range hint shown on the right of the label row.
  const counter = ((): { text: string; over: boolean } | null => {
    if (field.type === "string" && (constraints.format ?? "plain") !== "color") {
      const hasBounds =
        typeof constraints.minLength === "number" || typeof constraints.maxLength === "number";
      if (!hasBounds) return null;
      const n = [...(typeof value === "string" ? value : "")].length;
      const max = constraints.maxLength;
      return {
        text: `${n}${typeof max === "number" ? ` / ${max}` : ""} chars${
          typeof constraints.minLength === "number" ? ` (min ${constraints.minLength})` : ""
        }`,
        over: typeof max === "number" && n > max,
      };
    }
    if (field.type === "text") {
      const str = typeof value === "string" ? value : "";
      const n = [...str].length;
      const lines = str ? str.split(/\r?\n/).length : 0;
      const hasLengthConstraint =
        typeof constraints.maxLength === "number" || typeof constraints.maxLines === "number";
      if (!hasLengthConstraint && n === 0) return null;
      const max = constraints.maxLength;
      return {
        text: `${n}${typeof max === "number" ? ` / ${max}` : ""} chars · ${lines} ${
          lines === 1 ? "line" : "lines"
        }${typeof constraints.maxLines === "number" ? ` (max ${constraints.maxLines})` : ""}`,
        over: typeof max === "number" && n > max,
      };
    }
    if (field.type === "number" && (typeof constraints.min === "number" || typeof constraints.max === "number")) {
      return { text: `${constraints.min ?? "−∞"} – ${constraints.max ?? "∞"}`, over: false };
    }
    return null;
  })();

  const renderControl = () => {
    switch (field.type) {
      case "string": {
        const strVal = typeof value === "string" ? value : "";
        const format = constraints.format ?? "plain";

        if (format === "color") {
          const swatchVal = /^#[0-9a-fA-F]{6}$/.test(strVal) ? strVal : "#000000";
          return (
            <div className="flex items-center gap-2">
              <div className="h-8 w-9 shrink-0 overflow-hidden rounded-md border border-input bg-field p-1 shadow-xs">
                <input
                  type="color"
                  aria-label={`${field.label} color picker`}
                  value={swatchVal}
                  onChange={(e) => onChange(e.target.value)}
                  disabled={isDisabled}
                  className="h-full w-full cursor-pointer rounded-[3px] border-0 bg-transparent p-0 disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
              <Input
                id={inputId}
                value={strVal}
                onChange={(e) => onChange(e.target.value)}
                placeholder={field.ui?.placeholder || "#000000"}
                disabled={isDisabled}
                className="font-mono"
                {...a11yName}
              />
            </div>
          );
        }

        return (
          <Input
            id={inputId}
            type={format === "email" ? "email" : "text"}
            value={strVal}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.ui?.placeholder}
            disabled={isDisabled}
            {...a11yName}
          />
        );
      }

      case "text": {
        const strVal = typeof value === "string" ? value : "";
        return (
          <Textarea
            id={inputId}
            rows={4}
            value={strVal}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.ui?.placeholder}
            disabled={isDisabled}
            {...a11yName}
          />
        );
      }

      case "slug": {
        const strVal = typeof value === "string" ? value : "";
        const sourceRaw = slugSourceField && formData ? formData[slugSourceField] : undefined;
        const canGenerate = typeof sourceRaw === "string" && sourceRaw.trim().length > 0;
        return (
          <div
            className={cn(
              "flex h-8 w-full items-center overflow-hidden rounded-md border border-input bg-field shadow-xs transition-[border-color,box-shadow] duration-150 ease-snappy",
              "hover:border-border-strong focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/15",
              isDisabled && "bg-muted opacity-70",
            )}
          >
            {urlPrefix && (
              <span className="flex h-full shrink-0 select-none items-center border-r border-border bg-muted/50 px-2.5 font-mono text-xs text-muted-foreground">
                {urlPrefix}
              </span>
            )}
            <input
              id={inputId}
              type="text"
              data-no-focus-ring=""
              value={strVal}
              onChange={(e) => onChange(e.target.value)}
              placeholder={field.ui?.placeholder || "my-url-slug"}
              disabled={isDisabled}
              className="h-full min-w-0 flex-1 appearance-none border-0 bg-transparent px-2.5 font-mono text-sm text-foreground outline-none placeholder:text-faint focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 disabled:cursor-not-allowed"
              {...a11yName}
            />
            {slugSourceField && (
              <Button
                type="button"
                variant="ghost-muted"
                size="xs"
                className="mr-1 shrink-0"
                disabled={isDisabled || !canGenerate}
                onClick={() => {
                  if (typeof sourceRaw === "string") {
                    onChange(slugifyText(sourceRaw));
                  }
                }}
                title={`Auto-generate from ${slugSourceField}`}
              >
                <RefreshCw />
                Auto-generate
              </Button>
            )}
          </div>
        );
      }

      case "rich_html": {
        return (
          <RichHtmlEditor
            value={typeof value === "string" ? value : ""}
            onChange={(html) => onChange(html)}
            constraints={constraints}
            components={components}
            siteSlug={siteSlug}
            postTypeSlug={postTypeSlug}
            disabled={isDisabled}
            isExistingEntry={isExistingEntry && isTopLevel}
            bodyPatches={bodyPatches}
            onBodyPatchesChange={onBodyPatchesChange}
            label={field.label}
            variant={richHtmlVariant}
            documentBanner={richHtmlVariant === "document" ? richHtmlDocumentBanner : undefined}
            collab={
              collab && isTopLevel
                ? {
                    ydoc: collab.ydoc,
                    awareness: collab.awareness,
                    fieldKey: field.key,
                    user: collab.user,
                    canEdit: collab.canEdit,
                    synced: collab.synced,
                  }
                : undefined
            }
            onFocusField={
              onFocusField ? () => onFocusField(field.label || field.key) : undefined
            }
          />
        );
      }

      case "number": {
        const numDisplay = typeof value === "number" && !Number.isNaN(value) ? String(value) : "";
        const stepAttr =
          typeof constraints.step === "number"
            ? constraints.step
            : constraints.integer
              ? 1
              : typeof constraints.precision === "number" && constraints.precision > 0
                ? Number((1 / 10 ** constraints.precision).toFixed(constraints.precision))
                : "any";
        return (
          <Input
            id={inputId}
            type="number"
            min={constraints.min}
            max={constraints.max}
            step={stepAttr}
            value={numDisplay}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === "") {
                onChange(undefined);
                return;
              }
              const parsed = constraints.integer ? Number.parseInt(raw, 10) : Number(raw);
              if (!Number.isNaN(parsed)) {
                onChange(parsed);
              }
            }}
            placeholder={field.ui?.placeholder}
            disabled={isDisabled}
            className="tabular-nums"
            {...a11yName}
          />
        );
      }

      case "boolean": {
        return (
          <Switch
            id={inputId}
            checked={Boolean(value)}
            onCheckedChange={(next) => onChange(next)}
            disabled={isDisabled}
            {...a11yName}
          />
        );
      }

      case "date": {
        return (
          <Input
            id={inputId}
            type="date"
            min={constraints.minDate}
            max={constraints.maxDate}
            value={typeof value === "string" ? value : ""}
            onChange={(e) => onChange(e.target.value || undefined)}
            disabled={isDisabled}
            className="tabular-nums sm:max-w-[13rem]"
            {...a11yName}
          />
        );
      }

      case "datetime": {
        const localVal = isoToDateTimeLocal(value);
        return (
          <div className="space-y-1.5">
            <Input
              id={inputId}
              type="datetime-local"
              value={localVal}
              onChange={(e) => onChange(e.target.value ? dateTimeLocalToIso(e.target.value) : undefined)}
              disabled={isDisabled}
              className="tabular-nums sm:max-w-[16rem]"
              {...a11yName}
            />
            {typeof value === "string" && value && (
              <p className="font-mono text-xs text-faint">UTC {value}</p>
            )}
          </div>
        );
      }

      case "time": {
        return (
          <Input
            id={inputId}
            type="time"
            step="1"
            min={constraints.minTime}
            max={constraints.maxTime}
            value={typeof value === "string" ? value : ""}
            onChange={(e) => onChange(e.target.value || undefined)}
            disabled={isDisabled}
            className="tabular-nums sm:max-w-[13rem]"
            {...a11yName}
          />
        );
      }

      case "url": {
        const strVal = typeof value === "string" ? value : "";
        const safeHref = (() => {
          const trimmed = strVal.trim();
          if (!trimmed) return null;
          const sanitizeHref = (href: string) => href.replace(/[<>"']/g, encodeURIComponent);
          if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
            try {
              const parsed = new URL(trimmed, "https://overtcms.invalid");
              if (parsed.origin !== "https://overtcms.invalid") return null;
              const rest = `${parsed.pathname}${parsed.search}${parsed.hash}`.replace(/^\/+/, "");
              return sanitizeHref(`/${rest}`);
            } catch {
              return null;
            }
          }
          try {
            const parsed = new URL(trimmed);
            if (parsed.protocol === "https:") {
              return sanitizeHref(`https://${parsed.href.slice("https://".length)}`);
            }
            if (parsed.protocol === "http:") {
              return sanitizeHref(`http://${parsed.href.slice("http://".length)}`);
            }
          } catch {
            return null;
          }
          return null;
        })();
        return (
          <div className="flex items-center gap-1.5">
            <Input
              id={inputId}
              type="url"
              value={strVal}
              onChange={(e) => onChange(e.target.value)}
              placeholder={field.ui?.placeholder || "https://…"}
              disabled={isDisabled}
              {...a11yName}
            />
            {safeHref && (
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="shrink-0"
                asChild
                title="Open URL in new tab"
              >
                <a
                  href={safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open ${field.label} URL`}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </Button>
            )}
          </div>
        );
      }

      case "select": {
        const options = constraints.options ?? [];
        const isMulti = Boolean(constraints.multiple);
        const allowCustom = Boolean(constraints.allowCustom);

        if (isMulti) {
          const selected = Array.isArray(value)
            ? value.filter((v): v is string => typeof v === "string")
            : [];
          const unselectedOptions = options.filter((o) => !selected.includes(o.value));
          const toggleOption = (optVal: string) => {
            if (selected.includes(optVal)) {
              onChange(selected.filter((v) => v !== optVal));
            } else {
              onChange([...selected, optVal]);
            }
          };
          const handleAddCustom = () => {
            const trimmed = customSelectVal.trim();
            if (!trimmed || selected.includes(trimmed)) return;
            onChange([...selected, trimmed]);
            setCustomSelectVal("");
          };

          const selectedInstructions = selected
            .map((val) => options.find((o) => o.value === val))
            .filter((o): o is NonNullable<typeof o> => Boolean(o?.instruction));

          return (
            <div className="space-y-2">
              {selected.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selected.map((val) => {
                    const opt = options.find((o) => o.value === val);
                    return (
                      <span
                        key={val}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-muted pl-2.5 pr-1 text-xs font-medium text-foreground"
                      >
                        <span>{opt?.label || val}</span>
                        {!isDisabled && (
                          <button
                            type="button"
                            onClick={() => toggleOption(val)}
                            className="inline-flex h-4 w-4 items-center justify-center rounded-[3px] text-faint transition-colors hover:bg-accent hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                            aria-label={`Remove ${opt?.label || val}`}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </span>
                    );
                  })}
                </div>
              )}

              {options.length > 0 && (
                <Select
                  value=""
                  onValueChange={(next) => {
                    if (next) toggleOption(next);
                  }}
                  disabled={isDisabled || unselectedOptions.length === 0}
                >
                  <SelectTrigger id={inputId} {...a11yName}>
                    <SelectValue
                      placeholder={
                        unselectedOptions.length === 0
                          ? "All options selected"
                          : field.ui?.placeholder || "Add an option…"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {unselectedOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {selectedInstructions.length > 0 && (
                <div className="space-y-1">
                  {selectedInstructions.map((opt) => (
                    <p key={opt.value} className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">{opt.label}:</span> {opt.instruction}
                    </p>
                  ))}
                </div>
              )}

              {allowCustom && (
                <div className="flex items-center gap-1.5">
                  <Input
                    placeholder="Add custom value…"
                    aria-label={`Custom value for ${field.label || field.key}`}
                    value={customSelectVal}
                    onChange={(e) => setCustomSelectVal(e.target.value)}
                    disabled={isDisabled}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddCustom();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isDisabled || !customSelectVal.trim()}
                    onClick={handleAddCustom}
                  >
                    <Plus />
                    Add
                  </Button>
                </div>
              )}
            </div>
          );
        }

        const currentVal = typeof value === "string" ? value : "";
        const activeOption = options.find((o) => o.value === currentVal);
        const isCustomValue = Boolean(currentVal) && !activeOption;

        return (
          <div className="space-y-2">
            <Select
              value={isCustomValue ? "__custom__" : currentVal || "__empty__"}
              onValueChange={(next) => {
                if (next === "__empty__") {
                  onChange(undefined);
                } else if (next !== "__custom__") {
                  onChange(next);
                }
              }}
              disabled={isDisabled}
            >
              <SelectTrigger id={inputId} {...a11yName}>
                <SelectValue placeholder={field.ui?.placeholder || "Select an option…"} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__empty__">— None —</SelectItem>
                {options.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
                {isCustomValue && <SelectItem value="__custom__">Custom: {currentVal}</SelectItem>}
              </SelectContent>
            </Select>

            {activeOption?.instruction && (
              <p className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{activeOption.label}:</span>{" "}
                {activeOption.instruction}
              </p>
            )}

            {allowCustom && (
              <div className="flex items-center gap-1.5">
                <Input
                  placeholder="Or enter a custom value…"
                  aria-label={`Custom value for ${field.label || field.key}`}
                  value={isCustomValue ? currentVal : customSelectVal}
                  onChange={(e) => {
                    if (isCustomValue) {
                      onChange(e.target.value);
                    } else {
                      setCustomSelectVal(e.target.value);
                    }
                  }}
                  disabled={isDisabled}
                />
                {!isCustomValue && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isDisabled || !customSelectVal.trim()}
                    onClick={() => {
                      onChange(customSelectVal.trim());
                      setCustomSelectVal("");
                    }}
                  >
                    Use Custom
                  </Button>
                )}
              </div>
            )}
          </div>
        );
      }

      case "reference": {
        return (
          <ReferenceFieldInput
            siteSlug={siteSlug}
            postTypeSlug={postTypeSlug}
            fieldKey={field.key}
            isTopLevel={isTopLevel}
            constraints={constraints}
            value={value}
            onChange={onChange}
            disabled={isDisabled}
            label={field.label}
          />
        );
      }

      case "image":
        return (
          <MediaObjectInput
            kind="image"
            value={value}
            onChange={onChange}
            requireAlt={constraints.requireAlt !== false}
            disabled={isDisabled}
            issues={issues}
            fieldPath={fieldPath}
            label={field.label}
          />
        );

      case "audio":
        return (
          <MediaObjectInput
            kind="audio"
            value={value}
            onChange={onChange}
            disabled={isDisabled}
            issues={issues}
            fieldPath={fieldPath}
            label={field.label}
          />
        );

      case "video":
        return (
          <MediaObjectInput
            kind="video"
            value={value}
            onChange={onChange}
            disabled={isDisabled}
            issues={issues}
            fieldPath={fieldPath}
            label={field.label}
          />
        );

      case "file":
        return (
          <MediaObjectInput
            kind="file"
            value={value}
            onChange={onChange}
            disabled={isDisabled}
            issues={issues}
            fieldPath={fieldPath}
            label={field.label}
          />
        );

      case "object": {
        const comp = constraints.componentRef
          ? components.find((c) => c.slug === constraints.componentRef)
          : undefined;
        const subFields = comp ? comp.fields : (constraints.fields ?? []);
        const objVal: Record<string, unknown> =
          value && typeof value === "object" && !Array.isArray(value)
            ? (value as Record<string, unknown>)
            : {};

        return (
          <div className="space-y-4 border-l border-border pl-4">
            {comp && (
              <div className="flex flex-wrap items-center gap-2">
                <Code>{comp.slug}</Code>
                {comp.instruction && <span className="text-xs text-muted-foreground">{comp.instruction}</span>}
              </div>
            )}
            {subFields.length === 0 ? (
              <p className="text-sm text-muted-foreground">No sub-fields defined on this object.</p>
            ) : (
              subFields.map((sf) => (
                <DynamicFieldRenderer
                  key={sf.key}
                  field={sf}
                  fieldPath={`${fieldPath}.${sf.key}`}
                  value={objVal[sf.key]}
                  onChange={(nextSub) => {
                    const nextObj = { ...objVal };
                    if (nextSub === undefined) {
                      delete nextObj[sf.key];
                    } else {
                      nextObj[sf.key] = nextSub;
                    }
                    onChange(nextObj);
                  }}
                  components={components}
                  siteSlug={siteSlug}
                  postTypeSlug={postTypeSlug}
                  issues={issues}
                  formData={objVal}
                  disabled={isDisabled}
                  isTopLevel={false}
                />
              ))
            )}
          </div>
        );
      }

      case "list": {
        const items = Array.isArray(value) ? value : [];
        const spec = constraints.of;
        const variants = spec?.variants ?? [];
        const hasVariants = variants.length > 0;
        const compRef = spec?.componentRef || spec?.constraints?.componentRef;
        const inlineFields = spec?.fields?.length ? spec.fields : (spec?.constraints?.fields ?? []);
        const primitiveType: FieldType = spec?.type || "string";

        const moveItem = (idx: number, delta: -1 | 1) => {
          const targetIdx = idx + delta;
          if (targetIdx < 0 || targetIdx >= items.length) return;
          const copy = [...items];
          const [moved] = copy.splice(idx, 1);
          copy.splice(targetIdx, 0, moved);
          onChange(copy);
        };

        const removeItem = (idx: number) => {
          onChange(items.filter((_, i) => i !== idx));
        };

        const updateItem = (idx: number, nextItem: unknown) => {
          const copy = [...items];
          copy[idx] = nextItem;
          onChange(copy);
        };

        const addDefaultItem = () => {
          if (compRef || inlineFields.length > 0) {
            onChange([...items, {}]);
          } else {
            onChange([...items, defaultValueForType(primitiveType)]);
          }
        };

        const addVariantItem = (variant: ListVariant) => {
          onChange([...items, { type: variant.type }]);
        };

        const renderItem = (item: unknown, idx: number) => {
          const itemPath = `${fieldPath}[${idx}]`;
          const rowProps = {
            index: idx,
            total: items.length,
            disabled: isDisabled,
            onMove: (delta: -1 | 1) => moveItem(idx, delta),
            onRemove: () => removeItem(idx),
          };

          // Variant union item
          if (hasVariants) {
            const obj =
              item && typeof item === "object" && !Array.isArray(item)
                ? (item as Record<string, unknown>)
                : {};
            const variantType = typeof obj.type === "string" ? obj.type : "";
            const variant = variants.find((v) => v.type === variantType);
            const variantComp = variant?.componentRef
              ? components.find((c) => c.slug === variant.componentRef)
              : undefined;
            const vFields = variantComp ? variantComp.fields : (variant?.fields ?? []);

            return (
              <ListItemRow
                key={idx}
                {...rowProps}
                title={variant?.label || variantComp?.label || variantType || "Block"}
                badge={<Code>{variantType || "unknown"}</Code>}
                summary={summarizeListItem(obj)}
              >
                {(variant?.instruction || variantComp?.instruction) && (
                  <p className="text-xs text-muted-foreground">
                    {variant?.instruction || variantComp?.instruction}
                  </p>
                )}
                {vFields.map((vf) => (
                  <DynamicFieldRenderer
                    key={vf.key}
                    field={vf}
                    fieldPath={`${itemPath}.${vf.key}`}
                    value={obj[vf.key]}
                    onChange={(nextVal) => {
                      const nextObj: Record<string, unknown> = { ...obj, type: variantType };
                      if (nextVal === undefined) {
                        delete nextObj[vf.key];
                      } else {
                        nextObj[vf.key] = nextVal;
                      }
                      updateItem(idx, nextObj);
                    }}
                    components={components}
                    siteSlug={siteSlug}
                    postTypeSlug={postTypeSlug}
                    issues={issues}
                    formData={obj}
                    disabled={isDisabled}
                    isTopLevel={false}
                  />
                ))}
              </ListItemRow>
            );
          }

          // ComponentRef or inline object list item
          if (compRef || inlineFields.length > 0) {
            const comp = compRef ? components.find((c) => c.slug === compRef) : undefined;
            const objFields = comp ? comp.fields : inlineFields;
            const obj =
              item && typeof item === "object" && !Array.isArray(item)
                ? (item as Record<string, unknown>)
                : {};

            return (
              <ListItemRow
                key={idx}
                {...rowProps}
                title={comp?.label || field.label}
                summary={summarizeListItem(obj)}
              >
                {objFields.map((sf) => (
                  <DynamicFieldRenderer
                    key={sf.key}
                    field={sf}
                    fieldPath={`${itemPath}.${sf.key}`}
                    value={obj[sf.key]}
                    onChange={(nextVal) => {
                      const nextObj = { ...obj };
                      if (nextVal === undefined) {
                        delete nextObj[sf.key];
                      } else {
                        nextObj[sf.key] = nextVal;
                      }
                      updateItem(idx, nextObj);
                    }}
                    components={components}
                    siteSlug={siteSlug}
                    postTypeSlug={postTypeSlug}
                    issues={issues}
                    formData={obj}
                    disabled={isDisabled}
                    isTopLevel={false}
                  />
                ))}
              </ListItemRow>
            );
          }

          // Primitive / media / reference item
          const syntheticField: FieldDefinition = {
            fieldId: `${field.fieldId}-${idx}`,
            key: `${field.key}_${idx}`,
            label: `Item #${idx + 1}`,
            type: primitiveType,
            required: false,
            requiredOn: "publish",
            readOnly: field.readOnly,
            filterable: false,
            sortable: false,
            unique: false,
            localized: false,
            deprecated: false,
            constraints: spec?.constraints,
          };

          return (
            <ListItemRow
              key={idx}
              {...rowProps}
              title={<span className="font-normal text-muted-foreground">Item</span>}
              summary={summarizeListItem(item)}
            >
              <DynamicFieldRenderer
                field={syntheticField}
                fieldPath={itemPath}
                value={item}
                onChange={(nextVal) => updateItem(idx, nextVal)}
                components={components}
                siteSlug={siteSlug}
                postTypeSlug={postTypeSlug}
                issues={issues}
                hideLabel
                disabled={isDisabled}
                isTopLevel={false}
              />
            </ListItemRow>
          );
        };

        const atMax = typeof constraints.maxItems === "number" && items.length >= constraints.maxItems;

        return (
          <div
            className={cn(
              "divide-y divide-border overflow-hidden rounded-md border border-border",
              isTopLevel ? "bg-card shadow-card" : "bg-transparent",
            )}
          >
            {items.length === 0 ? (
              <p className="px-3 py-5 text-center text-sm text-muted-foreground">No items yet.</p>
            ) : (
              items.map((item, idx) => renderItem(item, idx))
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/40 px-2.5 py-2">
              {hasVariants ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" size="sm" variant="outline" disabled={isDisabled || atMax}>
                      <Plus />
                      Add Block
                      <ChevronDown />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-72">
                    <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                      Choose block type
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {variants.map((variant) => {
                      const comp = variant.componentRef
                        ? components.find((c) => c.slug === variant.componentRef)
                        : undefined;
                      return (
                        <DropdownMenuItem
                          key={variant.type}
                          className="h-auto items-start py-1.5"
                          onSelect={() => addVariantItem(variant)}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-medium text-foreground">
                                {variant.label || comp?.label || variant.type}
                              </span>
                              <Code>{variant.type}</Code>
                            </div>
                            {(variant.instruction || comp?.instruction) && (
                              <p className="truncate text-xs text-muted-foreground">
                                {variant.instruction || comp?.instruction}
                              </p>
                            )}
                          </div>
                        </DropdownMenuItem>
                      );
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isDisabled || atMax}
                  onClick={addDefaultItem}
                >
                  <Plus />
                  Add Item
                </Button>
              )}

              {(typeof constraints.minItems === "number" || typeof constraints.maxItems === "number") && (
                <span className="text-xs tabular-nums text-faint">
                  {items.length} item{items.length === 1 ? "" : "s"}
                  {typeof constraints.minItems === "number" ? ` · min ${constraints.minItems}` : ""}
                  {typeof constraints.maxItems === "number" ? ` · max ${constraints.maxItems}` : ""}
                </span>
              )}
            </div>
          </div>
        );
      }

      case "json":
        return (
          <JsonFieldInput
            id={inputId}
            value={value}
            onChange={onChange}
            disabled={isDisabled}
            ariaLabel={hideLabel ? field.label || field.key : undefined}
          />
        );

      default:
        return (
          <Input
            id={inputId}
            value={value === undefined || value === null ? "" : String(value)}
            onChange={(e) => onChange(e.target.value)}
            disabled={isDisabled}
            {...a11yName}
          />
        );
    }
  };

  const hasValue =
    value !== undefined &&
    value !== null &&
    value !== "" &&
    !(Array.isArray(value) && value.length === 0);
  const showClearAction =
    isTopLevel &&
    isExistingEntry &&
    Boolean(onToggleClearField) &&
    !field.readOnly &&
    !disabled &&
    !isCleared &&
    !field.required &&
    hasValue;

  const labelText = field.label || field.key;
  const isSwitchRow = field.type === "boolean" && !isCleared && !hideLabel;

  const labelNode = (
    <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
      <Label htmlFor={inputId}>
        {labelText}
        {field.required && (
          <span className="text-destructive" aria-hidden="true" title={`Required on ${field.requiredOn}`}>
            *
          </span>
        )}
      </Label>

      {field.instruction && (
        <TooltipProvider delayDuration={150}>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={`Writing guidelines for ${labelText}`}
                className="inline-flex h-5 w-5 items-center justify-center rounded-full text-faint transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
              >
                <Info className="h-3.5 w-3.5" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="top" align="start" className="max-w-xs py-1.5 text-xs leading-relaxed">
              <p className="font-medium">Writing guidelines</p>
              <p className="font-normal opacity-80">{field.instruction}</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}

      {field.readOnly && (
        <Badge variant="neutral" size="sm">
          <Lock />
          Read-only
        </Badge>
      )}
      {field.aiWritable === false && (
        <Badge variant="neutral" size="sm">
          <BotOff />
          Human-only
        </Badge>
      )}
      {field.deprecated && (
        <Badge variant="warning" size="sm">
          <AlertTriangle />
          Deprecated{field.replacedBy ? ` → ${field.replacedBy}` : ""}
        </Badge>
      )}
    </div>
  );

  const clearButton =
    showClearAction && onToggleClearField ? (
      <Button
        type="button"
        size="xs"
        variant="ghost-muted"
        onClick={() => onToggleClearField(field.key)}
        aria-label={`Clear ${labelText}`}
      >
        Clear
      </Button>
    ) : null;

  const counterNode = counter ? (
    <span
      className={cn("text-xs tabular-nums", counter.over ? "font-medium text-destructive" : "text-faint")}
    >
      {counter.text}
    </span>
  ) : null;

  const descriptionNode =
    !hideLabel && field.description ? (
      <p className="text-xs leading-relaxed text-muted-foreground">{field.description}</p>
    ) : null;

  return (
    <div
      data-field-key={field.key}
      className="grid min-w-0 grid-cols-1 gap-1.5"
      onFocusCapture={
        isTopLevel && onFocusField
          ? () => onFocusField(field.label || field.key)
          : undefined
      }
    >
      {isSwitchRow ? (
        <div className="flex items-start justify-between gap-6">
          <div className="min-w-0 space-y-0.5 pt-px">
            {labelNode}
            {descriptionNode}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {clearButton}
            {renderControl()}
          </div>
        </div>
      ) : (
        <>
          {!hideLabel && (
            <div className="flex min-h-6 flex-wrap items-center justify-between gap-x-3 gap-y-1">
              {labelNode}
              <div className="flex items-center gap-2">
                {counterNode}
                {clearButton}
              </div>
            </div>
          )}

          {isCleared ? (
            <div className="flex items-center justify-between gap-3 rounded-md border border-warning/30 bg-warning/10 py-1.5 pl-3 pr-1.5 text-sm text-warning">
              <span>Will be cleared on save</span>
              {onToggleClearField && (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  className="text-warning hover:bg-warning/10"
                  onClick={() => onToggleClearField(field.key)}
                >
                  <Undo2 />
                  Undo
                </Button>
              )}
            </div>
          ) : (
            renderControl()
          )}

          {hideLabel && counterNode ? <div className="text-right">{counterNode}</div> : null}
          {descriptionNode}
        </>
      )}

      <FieldError issues={fieldIssues} />
    </div>
  );
}
