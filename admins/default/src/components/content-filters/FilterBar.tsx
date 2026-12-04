import { useState } from "react";
import { Command as CommandPrimitive } from "cmdk";
import { Calendar, CircleDot, Globe, Hash, Link2, ListFilter, Plus, Search, Type, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { FilterEditor } from "./FilterEditor";
import { describeFilter, type ActiveFilter, type FilterKind, type FilterTarget } from "./filter-model";

const KIND_ICON: Record<FilterKind, LucideIcon> = {
  text: Type,
  number: Hash,
  boolean: CircleDot,
  date: Calendar,
  time: Calendar,
  datetime: Calendar,
  select: ListFilter,
  reference: Link2,
  locale: Globe,
};

const POPOVER_CLASS = "w-72 max-w-[calc(100vw-2rem)] p-0";

interface EditorContext {
  siteSlug: string;
  postTypeSlug: string;
}

/** `+ Filter` button → searchable field list → operator/value editor, all in one popover. */
export function AddFilterPopover({
  targets,
  filters,
  onApply,
  siteSlug,
  postTypeSlug,
}: EditorContext & {
  targets: FilterTarget[];
  filters: ActiveFilter[];
  onApply: (filter: ActiveFilter) => void;
}) {
  const [open, setOpen] = useState(false);
  const [targetId, setTargetId] = useState<string | null>(null);
  const target = targets.find((t) => t.id === targetId) ?? null;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setTargetId(null);
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline">
          <Plus />
          Filter
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className={POPOVER_CLASS}>
        {target ? (
          <FilterEditor
            key={target.id}
            target={target}
            initial={filters.find((f) => f.id === target.id)}
            siteSlug={siteSlug}
            postTypeSlug={postTypeSlug}
            onBack={() => setTargetId(null)}
            onApply={(filter) => {
              onApply(filter);
              handleOpenChange(false);
            }}
          />
        ) : (
          <Command className="bg-transparent">
            <div className="flex items-center gap-2 border-b border-border px-3" cmdk-input-wrapper="">
              <Search className="size-3.5 shrink-0 text-faint" aria-hidden="true" />
              <CommandPrimitive.Input
                autoFocus
                aria-label="Search fields"
                placeholder="Filter by…"
                className="flex h-10 w-full bg-transparent text-sm text-foreground outline-none placeholder:text-faint focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0"
              />
            </div>
            <CommandList className="max-h-64">
              <CommandEmpty className="py-6 text-xs">No filterable fields.</CommandEmpty>
              <CommandGroup>
                {targets.map((t) => {
                  const Icon = KIND_ICON[t.kind];
                  const active = filters.some((f) => f.id === t.id);
                  return (
                    <CommandItem
                      key={t.id}
                      value={`${t.label} ${t.key}`}
                      onSelect={() => setTargetId(t.id)}
                      className="h-9 text-sm"
                    >
                      <Icon />
                      <span className="truncate">{t.label}</span>
                      {active ? <span className="ml-auto text-xs text-faint">Active</span> : null}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** Removable chips for every active filter, plus a quiet "Clear" action. */
export function FilterChips({
  targets,
  filters,
  onChange,
  onRemove,
  onClear,
  siteSlug,
  postTypeSlug,
}: EditorContext & {
  targets: FilterTarget[];
  filters: ActiveFilter[];
  onChange: (filter: ActiveFilter) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);

  const visible = filters.filter((f) => targets.some((t) => t.id === f.id));
  if (visible.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5" role="list" aria-label="Active filters">
      {visible.map((filter) => {
        const target = targets.find((t) => t.id === filter.id)!;
        const { operator, value } = describeFilter(target, filter);
        return (
          <FilterChip
            key={filter.id}
            target={target}
            filter={filter}
            operator={operator}
            value={value}
            open={editingId === filter.id}
            onOpenChange={(next) => setEditingId(next ? filter.id : null)}
            onChange={(next) => {
              onChange(next);
              setEditingId(null);
            }}
            onRemove={() => onRemove(filter.id)}
            siteSlug={siteSlug}
            postTypeSlug={postTypeSlug}
          />
        );
      })}
      <Button type="button" size="xs" variant="ghost-muted" onClick={onClear}>
        Clear
      </Button>
    </div>
  );
}

function FilterChip({
  target,
  filter,
  operator,
  value,
  open,
  onOpenChange,
  onChange,
  onRemove,
  siteSlug,
  postTypeSlug,
}: EditorContext & {
  target: FilterTarget;
  filter: ActiveFilter;
  operator: string;
  value: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (filter: ActiveFilter) => void;
  onRemove: () => void;
}) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverAnchor asChild>
        <div
          role="listitem"
          className="inline-flex h-8 max-w-full items-center rounded-md border border-border bg-card text-xs"
        >
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={`Edit ${target.label} filter`}
              className={cn(
                "inline-flex h-full min-w-0 items-center gap-1.5 rounded-l-md pl-2 pr-1.5 outline-none transition-colors",
                "hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/60",
              )}
            >
              <span className="shrink-0 text-muted-foreground">{target.label}</span>
              <span className="shrink-0 text-faint">{operator}</span>
              <span className="min-w-0 max-w-[16rem] truncate font-medium text-foreground">{value}</span>
            </button>
          </PopoverTrigger>
          <button
            type="button"
            aria-label={`Remove ${target.label} filter`}
            onClick={onRemove}
            className="inline-flex h-full w-6 shrink-0 items-center justify-center rounded-r-md text-faint outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            <X className="size-3" />
          </button>
        </div>
      </PopoverAnchor>
      <PopoverContent align="start" className={POPOVER_CLASS}>
        <FilterEditor
          target={target}
          initial={filter}
          siteSlug={siteSlug}
          postTypeSlug={postTypeSlug}
          onApply={onChange}
        />
      </PopoverContent>
    </Popover>
  );
}
