import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, Loader2 } from "lucide-react";
import { entriesApi } from "@/api/endpoints";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  MAX_IN_VALUES,
  defaultOperator,
  isFilterComplete,
  operatorsFor,
  type ActiveFilter,
  type FilterOp,
  type FilterTarget,
} from "./filter-model";

function useDebouncedValue<T>(value: T, delay = 200): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

export interface FilterEditorProps {
  target: FilterTarget;
  initial?: ActiveFilter;
  siteSlug: string;
  postTypeSlug: string;
  onApply: (filter: ActiveFilter) => void;
  /** When provided, shows a back arrow (returns to the field list). */
  onBack?: () => void;
}

function initialDraft(target: FilterTarget, initial?: ActiveFilter): ActiveFilter {
  if (initial) return { ...initial };
  const op = defaultOperator(target.kind);
  if (target.kind === "boolean") return { id: target.id, op, value: "true" };
  if (target.kind === "locale") return { id: target.id, op, value: target.locales?.[0] ?? "" };
  return { id: target.id, op, value: "" };
}

export function FilterEditor({ target, initial, siteSlug, postTypeSlug, onApply, onBack }: FilterEditorProps) {
  const [draft, setDraft] = useState<ActiveFilter>(() => initialDraft(target, initial));
  const operators = operatorsFor(target.kind);
  const complete = isFilterComplete(draft);
  const patch = (next: Partial<ActiveFilter>) => setDraft((prev) => ({ ...prev, ...next }));

  const changeOperator = (op: FilterOp) => {
    setDraft((prev) => {
      if (op === "any_of") {
        return { ...prev, op, values: prev.values ?? (prev.value ? [prev.value] : []) };
      }
      if (prev.op === "any_of") {
        return { ...prev, op, value: prev.values?.[0] ?? "" };
      }
      return { ...prev, op };
    });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!complete) return;
    const next: ActiveFilter = { id: draft.id, op: draft.op, value: draft.value.trim() };
    if (draft.op === "between") next.value2 = (draft.value2 ?? "").trim();
    if (draft.op === "any_of") next.values = draft.values ?? [];
    if (draft.labels) next.labels = draft.labels;
    onApply(next);
  };

  const label = target.label;

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 p-3" aria-label={`${label} filter`}>
      <div className="flex items-center gap-1.5">
        {onBack ? (
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            aria-label="Back to fields"
            onClick={onBack}
          >
            <ArrowLeft />
          </Button>
        ) : null}
        <span className="truncate text-sm font-medium text-foreground">{label}</span>
      </div>

      {operators.length === 2 ? (
        <SegmentedControl
          aria-label="Operator"
          size="sm"
          value={draft.op}
          onValueChange={changeOperator}
          options={operators.map((o) => ({ value: o.value, label: o.label }))}
        />
      ) : operators.length > 2 ? (
        <Select value={draft.op} onValueChange={(v) => changeOperator(v as FilterOp)}>
          <SelectTrigger aria-label="Operator">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {operators.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}

      <ValueEditor
        target={target}
        draft={draft}
        patch={patch}
        siteSlug={siteSlug}
        postTypeSlug={postTypeSlug}
      />

      <div className="flex items-center justify-end">
        <Button type="submit" size="sm" disabled={!complete}>
          Apply
        </Button>
      </div>
    </form>
  );
}

interface ValueEditorProps {
  target: FilterTarget;
  draft: ActiveFilter;
  patch: (next: Partial<ActiveFilter>) => void;
  siteSlug: string;
  postTypeSlug: string;
}

function ValueEditor({ target, draft, patch, siteSlug, postTypeSlug }: ValueEditorProps) {
  const label = target.label;

  switch (target.kind) {
    case "boolean":
      return (
        <SegmentedControl
          aria-label={`${label} value`}
          value={(draft.value || "true") as "true" | "false"}
          onValueChange={(v) => patch({ value: v })}
          options={[
            { value: "true", label: "Yes" },
            { value: "false", label: "No" },
          ]}
        />
      );

    case "locale":
      return (
        <Select value={draft.value} onValueChange={(v) => patch({ value: v })}>
          <SelectTrigger aria-label={`${label} value`}>
            <SelectValue placeholder="Choose a locale" />
          </SelectTrigger>
          <SelectContent>
            {(target.locales ?? []).map((loc) => (
              <SelectItem key={loc} value={loc}>
                {loc.toUpperCase()}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );

    case "select":
      return (
        <OptionList
          label={label}
          options={target.options ?? []}
          multiple={draft.op === "any_of"}
          selected={draft.op === "any_of" ? (draft.values ?? []) : draft.value ? [draft.value] : []}
          onChange={(next) => (draft.op === "any_of" ? patch({ values: next }) : patch({ value: next[0] ?? "" }))}
        />
      );

    case "reference":
      return (
        <ReferencePicker
          target={target}
          siteSlug={siteSlug}
          postTypeSlug={postTypeSlug}
          multiple={draft.op === "any_of"}
          selected={draft.op === "any_of" ? (draft.values ?? []) : draft.value ? [draft.value] : []}
          labels={draft.labels ?? {}}
          onChange={(next, labels) =>
            draft.op === "any_of"
              ? patch({ values: next, labels })
              : patch({ value: next[0] ?? "", labels })
          }
        />
      );

    default: {
      const inputType =
        target.kind === "number"
          ? "number"
          : target.kind === "date" || target.kind === "datetime"
            ? "date"
            : target.kind === "time"
              ? "time"
              : "text";
      const placeholder = target.kind === "text" ? `Enter ${label.toLowerCase()}…` : undefined;
      if (draft.op === "between") {
        return (
          <div className="grid grid-cols-2 gap-2">
            <Input
              autoFocus
              type={inputType}
              aria-label={`${label} from`}
              value={draft.value}
              onChange={(e) => patch({ value: e.target.value })}
            />
            <Input
              type={inputType}
              aria-label={`${label} to`}
              value={draft.value2 ?? ""}
              onChange={(e) => patch({ value2: e.target.value })}
            />
          </div>
        );
      }
      return (
        <Input
          autoFocus
          type={inputType}
          aria-label={`${label} value`}
          placeholder={placeholder}
          value={draft.value}
          onChange={(e) => patch({ value: e.target.value })}
        />
      );
    }
  }
}

function OptionList({
  label,
  options,
  multiple,
  selected,
  onChange,
}: {
  label: string;
  options: Array<{ value: string; label: string }>;
  multiple: boolean;
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  if (multiple) {
    return (
      <div
        role="group"
        aria-label={`${label} options`}
        className="-mx-1 max-h-48 overflow-y-auto"
      >
        {options.map((opt) => {
          const checked = selected.includes(opt.value);
          return (
            <label
              key={opt.value}
              className="flex h-9 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-sm text-foreground hover:bg-accent"
            >
              <Checkbox
                checked={checked}
                onCheckedChange={(v) =>
                  onChange(v ? [...selected, opt.value].slice(0, MAX_IN_VALUES) : selected.filter((s) => s !== opt.value))
                }
              />
              <span className="truncate">{opt.label}</span>
            </label>
          );
        })}
      </div>
    );
  }
  return (
    <div role="radiogroup" aria-label={`${label} options`} className="-mx-1 max-h-48 overflow-y-auto">
      {options.map((opt) => {
        const active = selected[0] === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange([opt.value])}
            className={cn(
              "flex h-8 w-full items-center justify-between gap-2 rounded-md px-2 text-left text-sm text-foreground outline-none",
              "hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/60",
              active && "bg-accent",
            )}
          >
            <span className="truncate">{opt.label}</span>
            {active ? <Check className="size-4 shrink-0" /> : null}
          </button>
        );
      })}
    </div>
  );
}

function ReferencePicker({
  target,
  siteSlug,
  postTypeSlug,
  multiple,
  selected,
  labels,
  onChange,
}: {
  target: FilterTarget;
  siteSlug: string;
  postTypeSlug: string;
  multiple: boolean;
  selected: string[];
  labels: Record<string, string>;
  onChange: (next: string[], labels: Record<string, string>) => void;
}) {
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q.trim());
  const query = useQuery({
    queryKey: ["content-filter-ref-options", siteSlug, postTypeSlug, target.key, debouncedQ],
    queryFn: () => entriesApi.searchReferenceOptions(siteSlug, postTypeSlug, target.key, { q: debouncedQ || undefined, limit: 20 }),
    enabled: Boolean(siteSlug && postTypeSlug),
  });
  const items = query.data?.items ?? [];

  const toggle = (id: string, optionLabel: string) => {
    const nextLabels = { ...labels, [id]: optionLabel };
    if (!multiple) {
      onChange([id], nextLabels);
      return;
    }
    onChange(
      selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id].slice(0, MAX_IN_VALUES),
      nextLabels,
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <Input
        autoFocus
        type="search"
        aria-label={`Search ${target.label}`}
        placeholder="Search entries…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="[&::-webkit-search-cancel-button]:hidden"
      />
      <div
        role="listbox"
        aria-label={`${target.label} entries`}
        aria-multiselectable={multiple || undefined}
        className="-mx-1 max-h-56 min-h-9 overflow-y-auto"
      >
        {query.isLoading ? (
          <div className="flex h-9 items-center gap-2 px-2.5 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            Loading…
          </div>
        ) : query.isError ? (
          <p className="px-2 py-1.5 text-xs text-destructive">Couldn’t load entries.</p>
        ) : items.length === 0 ? (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">No matching entries.</p>
        ) : (
          items.map((item) => {
            const itemLabel = item.displayLabel || item.slug || item.id;
            const active = selected.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => toggle(item.id, itemLabel)}
                className={cn(
                  "flex h-8 w-full items-center justify-between gap-2 rounded-md px-2 text-left text-sm text-foreground outline-none",
                  "hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/60",
                  active && "bg-accent",
                )}
              >
                <span className="truncate">{itemLabel}</span>
                {active ? <Check className="size-4 shrink-0" /> : null}
              </button>
            );
          })
        )}
      </div>
      {multiple && selected.length > 0 ? (
        <p className="text-xs tabular-nums text-muted-foreground">{selected.length} selected</p>
      ) : null}
    </div>
  );
}
