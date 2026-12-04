import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Check, Link2, Search, Sparkles, X } from "lucide-react";
import { entriesApi } from "@/api/endpoints";
import type { FieldConstraints, ReferenceOption } from "@/api/types";
import { EntryStatusPill } from "@/components/editor/EntryStatusPill";
import { SearchInput, StatusDot, type StatusTone } from "@/components/patterns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/lib/errors";

interface ReferenceFieldInputProps {
  siteSlug: string;
  postTypeSlug: string;
  fieldKey: string;
  /** True when rendered at top-level of a post type so the Core `/fields/{fieldKey}/options` endpoint can be called directly. */
  isTopLevel?: boolean;
  constraints?: FieldConstraints;
  value: unknown;
  onChange: (next: unknown) => void;
  disabled?: boolean;
  label?: string;
}

function normalizeSelectedIds(value: unknown, multiple: boolean): string[] {
  if (multiple) {
    if (Array.isArray(value)) {
      return value.filter((v): v is string => typeof v === "string" && v.trim() !== "");
    }
    return [];
  }
  if (typeof value === "string" && value.trim() !== "") {
    return [value.trim()];
  }
  return [];
}

export function ReferenceFieldInput({
  siteSlug,
  postTypeSlug,
  fieldKey,
  isTopLevel = true,
  constraints,
  value,
  onChange,
  disabled,
  label,
}: ReferenceFieldInputProps) {
  const multiple = Boolean(constraints?.multiple);
  const targets = useMemo(() => constraints?.targets ?? [], [constraints?.targets]);
  const selectedIds = useMemo(() => normalizeSelectedIds(value, multiple), [value, multiple]);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeTarget, setActiveTarget] = useState<string>("");
  const [items, setItems] = useState<ReferenceOption[]>([]);
  const [suggestedOptions, setSuggestedOptions] = useState<ReferenceOption[]>([]);
  const [totalEligible, setTotalEligible] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [knownMap, setKnownMap] = useState<Record<string, ReferenceOption>>({});

  // Hydrate labels for already-selected IDs when component mounts or selectedIds change
  useEffect(() => {
    const missingIds = selectedIds.filter((id) => !knownMap[id]);
    if (missingIds.length === 0 || !siteSlug) return;

    let cancelled = false;
    const hydrate = async () => {
      const nextEntries: Record<string, ReferenceOption> = {};
      if (isTopLevel && postTypeSlug && fieldKey) {
        try {
          const res = await entriesApi.searchReferenceOptions(siteSlug, postTypeSlug, fieldKey, {
            limit: 50,
          });
          for (const opt of [...(res.items ?? []), ...(res.suggestedOptions ?? [])]) {
            nextEntries[opt.id] = opt;
          }
        } catch {
          // Fallback to direct lookup below
        }
      }

      // Look up any still-missing IDs directly against target post types
      for (const id of missingIds) {
        if (nextEntries[id]) continue;
        for (const targetPt of targets) {
          try {
            const res = await entriesApi.get(siteSlug, targetPt, id);
            if (res.entry) {
              nextEntries[id] = {
                id: res.entry.id,
                postType: res.entry.postTypeSlug,
                slug: res.entry.slug,
                displayLabel: res.entry.displayLabel || res.entry.slug || res.entry.id,
                status: res.entry.status,
              };
              break;
            }
          } catch {
            // Try next target
          }
        }
      }

      if (!cancelled && Object.keys(nextEntries).length > 0) {
        setKnownMap((prev) => ({ ...prev, ...nextEntries }));
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [selectedIds, knownMap, siteSlug, postTypeSlug, fieldKey, isTopLevel, targets]);

  // Debounced search when popover is open
  useEffect(() => {
    if (!open || !siteSlug) return;
    let cancelled = false;

    const timer = setTimeout(async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        if (isTopLevel && postTypeSlug && fieldKey) {
          const res = await entriesApi.searchReferenceOptions(siteSlug, postTypeSlug, fieldKey, {
            q: query.trim() || undefined,
            target: activeTarget || undefined,
            limit: 20,
          });
          if (cancelled) return;
          const nextItems = res.items ?? [];
          const nextSuggested = res.suggestedOptions ?? [];
          setItems(nextItems);
          setSuggestedOptions(nextSuggested);
          setTotalEligible(res.totalEligible ?? null);
          setKnownMap((prev) => {
            const copy = { ...prev };
            for (const opt of [...nextItems, ...nextSuggested]) {
              copy[opt.id] = opt;
            }
            return copy;
          });
        } else {
          // Nested object/list fallback: query target collections directly
          const searchTargets = activeTarget ? [activeTarget] : targets;
          const results = await Promise.all(
            searchTargets.map(async (targetPt) => {
              try {
                const res = await entriesApi.list(siteSlug, targetPt, {
                  q: query.trim() || undefined,
                  limit: 20,
                });
                return (res.entries ?? []).map<ReferenceOption>((e) => ({
                  id: e.id,
                  postType: e.postTypeSlug || targetPt,
                  slug: e.slug,
                  displayLabel: e.displayLabel || e.slug || e.id,
                  status: e.status,
                }));
              } catch {
                return [] as ReferenceOption[];
              }
            }),
          );
          if (cancelled) return;
          const combined = results.flat();
          setItems(combined);
          setSuggestedOptions([]);
          setTotalEligible(combined.length);
          setKnownMap((prev) => {
            const copy = { ...prev };
            for (const opt of combined) {
              copy[opt.id] = opt;
            }
            return copy;
          });
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(errorMessage(err, "Failed to load reference options"));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, siteSlug, postTypeSlug, fieldKey, isTopLevel, query, activeTarget, targets]);

  const handleSelectOption = (option: ReferenceOption) => {
    setKnownMap((prev) => ({ ...prev, [option.id]: option }));
    if (multiple) {
      if (selectedIds.includes(option.id)) {
        onChange(selectedIds.filter((id) => id !== option.id));
      } else {
        onChange([...selectedIds, option.id]);
      }
    } else {
      onChange(option.id);
      setOpen(false);
    }
  };

  const handleRemove = (id: string) => {
    if (multiple) {
      onChange(selectedIds.filter((item) => item !== id));
    } else {
      onChange("");
    }
  };

  const handleMove = (idx: number, delta: -1 | 1) => {
    if (!multiple) return;
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= selectedIds.length) return;
    const copy = [...selectedIds];
    const [moved] = copy.splice(idx, 1);
    if (moved !== undefined) {
      copy.splice(nextIdx, 0, moved);
      onChange(copy);
    }
  };

  const triggerLabel = multiple
    ? selectedIds.length > 0
      ? `Add or manage references (${selectedIds.length} selected)`
      : "Search and select entries…"
    : selectedIds.length > 0
      ? `Change selection (${knownMap[selectedIds[0] ?? ""]?.displayLabel || selectedIds[0]})`
      : "Search and select entry…";

  return (
    <div className="space-y-2">
      {selectedIds.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={label ? `${label} references` : "Selected references"}>
          {selectedIds.map((id, idx) => {
            const meta = knownMap[id];
            const title = meta?.displayLabel || id;
            return (
              <li
                key={`${id}-${idx}`}
                className={cn(
                  "inline-flex h-8 min-w-0 max-w-full items-center gap-2 rounded-md border border-border bg-card pl-2.5 pr-1 text-sm shadow-xs",
                  !multiple && "w-full",
                )}
              >
                {meta ? (
                  <StatusDot tone={STATUS_TONE[meta.status] ?? "neutral"} label={meta.status} />
                ) : (
                  <Link2 className="h-3.5 w-3.5 shrink-0 text-faint" aria-hidden="true" />
                )}
                <span className="min-w-0 truncate font-medium text-foreground">{title}</span>
                {meta?.postType && (
                  <Badge variant="outline" size="sm" className="shrink-0 font-mono">
                    {meta.postType}
                  </Badge>
                )}
                {!multiple ? <span className="flex-1" /> : null}
                {!disabled && (
                  <span className="ml-auto flex shrink-0 items-center">
                    {multiple && selectedIds.length > 1 && (
                      <>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost-muted"
                          onClick={() => handleMove(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Move ${title} up`}
                        >
                          <ArrowUp />
                        </Button>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost-muted"
                          onClick={() => handleMove(idx, 1)}
                          disabled={idx === selectedIds.length - 1}
                          aria-label={`Move ${title} down`}
                        >
                          <ArrowDown />
                        </Button>
                      </>
                    )}
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost-muted"
                      className="hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => handleRemove(id)}
                      aria-label={`Remove reference ${title}`}
                    >
                      <X />
                    </Button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            className="w-full justify-between font-normal text-muted-foreground"
            aria-label={label ? `Select ${label}` : `Select reference for ${fieldKey}`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <Search className="size-3.5 shrink-0 text-faint" />
              <span className="truncate">{triggerLabel}</span>
            </span>
            {targets.length > 0 && (
              <span className="flex shrink-0 items-center gap-1">
                {targets.slice(0, 2).map((t) => (
                  <Badge key={t} variant="neutral" size="sm" className="font-mono">
                    {t}
                  </Badge>
                ))}
                {targets.length > 2 && <span className="text-xs text-faint">+{targets.length - 2}</span>}
              </span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[400px] max-w-[calc(100vw-2rem)] p-0" align="start">
          <div className="space-y-2 border-b border-border p-2.5">
            <SearchInput
              aria-label={`Search ${label || fieldKey} options`}
              placeholder="Search by title or slug…"
              className="sm:w-full"
              value={query}
              onValueChange={setQuery}
            />
            {targets.length > 1 && (
              <Select
                value={activeTarget === "" ? ALL_TARGETS : activeTarget}
                onValueChange={(next) => setActiveTarget(next === ALL_TARGETS ? "" : next)}
              >
                <SelectTrigger aria-label="Filter by model">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_TARGETS}>All targets</SelectItem>
                  {targets.map((t) => (
                    <SelectItem key={t} value={t}>
                      <span className="font-mono">{t}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          {errorMsg && <p className="border-b border-border px-3 py-2 text-xs text-destructive">{errorMsg}</p>}

          <div className="max-h-64 overflow-y-auto p-1">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                <Spinner />
                Searching entries…
              </div>
            ) : items.length > 0 ? (
              <ul role="listbox" aria-label="Entries" aria-multiselectable={multiple || undefined}>
                {items.map((opt) => (
                  <ReferenceOptionRow
                    key={opt.id}
                    option={opt}
                    selected={selectedIds.includes(opt.id)}
                    multiple={multiple}
                    onSelect={handleSelectOption}
                  />
                ))}
              </ul>
            ) : (
              <div className="space-y-3 px-2 py-6 text-center">
                <p className="text-sm text-muted-foreground">
                  No matching entries found{query.trim() ? ` for "${query.trim()}"` : ""}.
                </p>
                {suggestedOptions.length > 0 && (
                  <div className="rounded-md bg-muted/50 p-1.5 text-left">
                    <p className="flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-foreground">
                      <Sparkles className="h-3.5 w-3.5 text-warning" />
                      Suggested ({totalEligible ?? suggestedOptions.length} eligible)
                    </p>
                    <ul role="listbox" aria-label="Suggested entries">
                      {suggestedOptions.map((opt) => (
                        <ReferenceOptionRow
                          key={opt.id}
                          option={opt}
                          selected={selectedIds.includes(opt.id)}
                          multiple={multiple}
                          onSelect={handleSelectOption}
                        />
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

const ALL_TARGETS = "__all__";

const STATUS_TONE: Record<string, StatusTone> = {
  published: "success",
  scheduled: "warning",
  draft: "neutral",
  archived: "neutral",
  trashed: "danger",
};

/** One selectable row in the reference picker (checkbox when multiple, radio when single). */
function ReferenceOptionRow({
  option,
  selected,
  multiple,
  onSelect,
}: {
  option: ReferenceOption;
  selected: boolean;
  multiple: boolean;
  onSelect: (option: ReferenceOption) => void;
}) {
  return (
    <li role="presentation">
      <button
        type="button"
        role="option"
        aria-selected={selected}
        onClick={() => onSelect(option)}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left outline-none transition-colors",
          "focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60",
          selected ? "bg-accent/70" : "hover:bg-accent/50",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "flex h-4 w-4 shrink-0 items-center justify-center border transition-colors",
            multiple ? "rounded-sm" : "rounded-full",
            selected ? "border-primary bg-primary text-primary-foreground" : "border-border-strong bg-field",
          )}
        >
          {selected ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-sm font-medium text-foreground">
              {option.displayLabel || option.slug || option.id}
            </span>
            <Badge variant="outline" size="sm" className="shrink-0 font-mono">
              {option.postType}
            </Badge>
          </span>
          <span className="mt-0.5 block truncate font-mono text-xs text-muted-foreground">
            {option.slug || option.id}
          </span>
        </span>
        <EntryStatusPill status={option.status} />
      </button>
    </li>
  );
}
