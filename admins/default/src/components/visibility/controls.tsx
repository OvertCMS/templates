import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ImageIcon, Plus, X } from "lucide-react";
import { mediaApi } from "@/api/endpoints";
import { ApiError } from "@/api/client";
import { MediaPickerDialog } from "@/components/media/MediaPickerDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useSite } from "@/contexts/SiteContext";
import { getMediaDisplayUrl } from "@/lib/media-upload";
import { cn } from "@/lib/utils";

// --- Character / byte counter --------------------------------------------------------------

export function CharCount({ value, max, unit = "chars" }: { value: number; max: number; unit?: "chars" | "bytes" }) {
  const over = value > max;
  const label = unit === "bytes" ? `${formatKiB(value)} / ${formatKiB(max)}` : `${value.toLocaleString()} / ${max.toLocaleString()}`;
  return (
    <span className={cn("font-mono text-2xs tabular-nums", over ? "font-semibold text-destructive" : "text-faint")}>
      {label}
    </span>
  );
}

function formatKiB(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KiB`;
}

// --- Number input that only commits valid, in-range values ---------------------------------

export function NumberInput({
  id,
  value,
  onCommit,
  min,
  max,
  step = 1,
  integer = false,
  allowEmpty = false,
  placeholder,
  className,
  disabled,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedBy,
}: {
  id?: string;
  value: number | undefined;
  onCommit: (value: number | undefined) => void;
  min: number;
  max: number;
  step?: number;
  integer?: boolean;
  /** Empty input commits `undefined` (inherit). */
  allowEmpty?: boolean;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  "aria-label"?: string;
  "aria-describedby"?: string;
}) {
  const format = (v: number | undefined) => (v === undefined ? "" : integer ? String(Math.round(v)) : String(v));
  const [text, setText] = useState(format(value));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setText(format(value));
  }, [value]); // `format` only depends on the stable `integer` prop

  const parse = (raw: string): { ok: true; value: number | undefined } | { ok: false } => {
    const t = raw.trim();
    if (t === "") return allowEmpty ? { ok: true, value: undefined } : { ok: false };
    const n = Number(t);
    if (!Number.isFinite(n) || n < min || n > max) return { ok: false };
    if (integer && !Number.isInteger(n)) return { ok: false };
    return { ok: true, value: n };
  };

  const parsed = parse(text);
  const invalid = !parsed.ok;

  return (
    <Input
      id={id}
      type="number"
      inputMode={integer ? "numeric" : "decimal"}
      min={min}
      max={max}
      step={step}
      value={text}
      placeholder={placeholder}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-describedby={ariaDescribedBy}
      aria-invalid={invalid || undefined}
      title={invalid ? `Enter a value from ${min} to ${max}` : undefined}
      className={cn("tabular-nums", className)}
      onFocus={() => {
        focused.current = true;
      }}
      onChange={(e) => {
        setText(e.target.value);
        const next = parse(e.target.value);
        if (next.ok && next.value !== value) onCommit(next.value);
      }}
      onBlur={() => {
        focused.current = false;
        if (!parse(text).ok) setText(format(value));
      }}
    />
  );
}

// --- Editable list of strings (paths, URLs, user-agents) -----------------------------------

export function StringListEditor({
  items,
  onChange,
  inputId,
  placeholder,
  addLabel = "Add",
  validate,
  mono = true,
  emptyText,
  renderItem,
  disabled,
}: {
  items: string[];
  onChange: (items: string[]) => void;
  inputId: string;
  placeholder: string;
  addLabel?: string;
  /** Returns an error message, or null when the value is acceptable. */
  validate?: (value: string) => string | null;
  mono?: boolean;
  emptyText?: ReactNode;
  renderItem?: (value: string) => ReactNode;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();

  const add = (raw: string) => {
    const values = raw
      .split(/[\n,]+/)
      .map((v) => v.trim())
      .filter(Boolean);
    if (values.length === 0) return;
    const next = [...items];
    for (const v of values) {
      const problem = validate?.(v) ?? null;
      if (problem) {
        setError(problem);
        return;
      }
      if (!next.includes(v)) next.push(v);
    }
    onChange(next);
    setDraft("");
    setError(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      add(draft);
    }
  };

  return (
    <div className="space-y-2">
      {items.length > 0 ? (
        <ul className="divide-y divide-border overflow-hidden rounded-md border border-border bg-card">
          {items.map((item) => (
            <li key={item} className="flex min-h-10 items-center gap-2 py-1 pl-3.5 pr-1.5">
              <span className={cn("min-w-0 flex-1 truncate text-sm text-foreground", mono && "font-mono text-xs")}>
                {renderItem ? renderItem(item) : item}
              </span>
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-xs"
                aria-label={`Remove ${item}`}
                disabled={disabled}
                onClick={() => onChange(items.filter((i) => i !== item))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      ) : emptyText ? (
        <p className="text-sm text-faint">{emptyText}</p>
      ) : null}
      <div className="flex gap-2">
        <Input
          id={inputId}
          value={draft}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={cn(mono && "font-mono text-xs")}
          onChange={(e) => {
            setDraft(e.target.value);
            if (error) setError(null);
          }}
          onKeyDown={onKeyDown}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text");
            if (/[\n,]/.test(text)) {
              e.preventDefault();
              add(text);
            }
          }}
        />
        <Button type="button" variant="outline" className="shrink-0" disabled={disabled || !draft.trim()} onClick={() => add(draft)}>
          <Plus />
          {addLabel}
        </Button>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

// --- Media asset picker field ---------------------------------------------------------------

export function MediaAssetField({
  assetId,
  onChange,
  pickerTitle,
  emptyHint,
  disabled,
}: {
  assetId: string;
  onChange: (assetId: string) => void;
  pickerTitle: string;
  emptyHint: string;
  disabled?: boolean;
}) {
  const { siteSlug } = useSite();
  const [open, setOpen] = useState(false);
  const assetQuery = useQuery({
    queryKey: ["media-asset", siteSlug, assetId],
    queryFn: () => mediaApi.get(siteSlug, assetId),
    enabled: Boolean(siteSlug && assetId),
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 2,
    staleTime: 60_000,
  });
  const asset = assetQuery.data?.asset;
  const missing = assetQuery.error instanceof ApiError && assetQuery.error.status === 404;
  const previewUrl = asset && asset.kind === "image" ? getMediaDisplayUrl(asset) : undefined;

  return (
    <div className="flex items-center gap-3">
      <div className="flex h-14 w-24 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted/50">
        {assetId && assetQuery.isLoading ? (
          <Skeleton className="h-full w-full rounded-none" />
        ) : previewUrl ? (
          <img src={previewUrl} alt={asset?.defaultAlt || ""} className="h-full w-full object-cover" />
        ) : (
          <ImageIcon className="h-4 w-4 text-faint" aria-hidden />
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="truncate text-sm text-muted-foreground">
          {!assetId ? (
            emptyHint
          ) : missing ? (
            <span className="text-destructive">This asset no longer exists. Choose another.</span>
          ) : asset ? (
            <>
              <span className="text-foreground">{asset.filename}</span>
              {asset.width && asset.height ? (
                <span className="ml-1.5 font-mono text-2xs tabular-nums text-faint">
                  {asset.width}×{asset.height}
                </span>
              ) : null}
            </>
          ) : (
            <span className="font-mono text-xs text-faint">{assetId}</span>
          )}
        </p>
        <div className="flex flex-wrap gap-1.5">
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => setOpen(true)}>
            <ImageIcon />
            {assetId ? "Replace" : "Choose image"}
          </Button>
          {assetId ? (
            <Button type="button" variant="ghost-muted" size="sm" disabled={disabled} onClick={() => onChange("")}>
              <X />
              Remove
            </Button>
          ) : null}
        </div>
      </div>
      <MediaPickerDialog
        open={open}
        onOpenChange={setOpen}
        acceptKinds={["image"]}
        title={pickerTitle}
        onSelect={(picked) => {
          onChange(picked.id);
          setOpen(false);
        }}
      />
    </div>
  );
}

// --- Radio cards -----------------------------------------------------------------------------

export function ChoiceCards<T extends string>({
  value,
  onValueChange,
  options,
  "aria-label": ariaLabel,
  className,
  disabled,
}: {
  value: T;
  onValueChange: (value: T) => void;
  options: Array<{ value: T; label: string; description: string }>;
  "aria-label": string;
  className?: string;
  disabled?: boolean;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const baseId = useId();
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    let next = index;
    if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (index - 1 + options.length) % options.length;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (index + 1) % options.length;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = options.length - 1;
    const option = options[next];
    if (option) {
      onValueChange(option.value);
      refs.current[next]?.focus();
    }
  };

  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn("grid gap-2 sm:grid-cols-2 xl:grid-cols-4", className)}>
      {options.map((option, index) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={option.label}
            aria-describedby={`${baseId}-${index}-desc`}
            tabIndex={active ? 0 : -1}
            disabled={disabled}
            onClick={() => onValueChange(option.value)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={cn(
              "group relative flex min-h-[72px] flex-col items-start gap-1 rounded-lg border px-3 py-2.5 text-left outline-none",
              "transition-[border-color,background-color,box-shadow] duration-150 ease-snappy",
              "focus-visible:ring-2 focus-visible:ring-ring/60 disabled:pointer-events-none disabled:opacity-50",
              active
                ? "border-foreground/70 bg-card shadow-xs ring-1 ring-foreground/70"
                : "border-border bg-card hover:border-border-strong hover:bg-accent/40",
            )}
          >
            <span className="flex w-full items-center justify-between gap-2">
              <span className="text-sm font-medium text-foreground">{option.label}</span>
              <span
                aria-hidden
                className={cn(
                  "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors",
                  active ? "border-primary bg-primary text-primary-foreground" : "border-border-strong bg-field",
                )}
              >
                {active ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : null}
              </span>
            </span>
            <span id={`${baseId}-${index}-desc`} className="text-xs leading-snug text-muted-foreground">
              {option.description}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// --- Section "off" placeholder ------------------------------------------------------------

/** One quiet line shown in place of a section's settings while the feature is turned off. */
export function OffNote({ children }: { children: ReactNode }) {
  return <p className="rounded-md bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground">{children}</p>;
}
