import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, FileText } from "lucide-react";
import { entriesApi } from "@/api/endpoints";
import type { Entry, PostType } from "@/api/types";
import { EntryStatusPill } from "@/components/editor/EntryStatusPill";
import { EmptyState } from "@/components/EmptyState";
import { FormErrorBanner } from "@/components/FormErrorBanner";
import { ListFrame, ListSkeleton, SearchInput } from "@/components/patterns";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSite } from "@/contexts/SiteContext";
import { cn, formatTimeAgo } from "@/lib/utils";

const PREFERRED_AUTHOR_SLUGS = ["authors", "author", "people", "team"];

function pickDefaultCollectionSlug(collections: PostType[]): string {
  for (const preferred of PREFERRED_AUTHOR_SLUGS) {
    const match = collections.find((pt) => pt.slug.toLowerCase() === preferred);
    if (match) return match.slug;
  }
  return collections[0]?.slug ?? "";
}

export interface EntryPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (entry: Entry) => void;
  selectedEntryId?: string;
  title?: string;
  description?: string;
}

export function EntryPickerDialog({
  open,
  onOpenChange,
  onSelect,
  selectedEntryId,
  title = "Choose Entry",
  description = "Search and select an entry from one of your site collections.",
}: EntryPickerDialogProps) {
  const { siteSlug, schema } = useSite();

  const collections = useMemo(
    () => (schema?.postTypes ?? []).filter((pt) => pt.kind === "collection"),
    [schema],
  );

  const defaultSlug = useMemo(() => pickDefaultCollectionSlug(collections), [collections]);
  const [selectedPostType, setSelectedPostType] = useState<string>(defaultSlug);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  useEffect(() => {
    if (!selectedPostType || !collections.some((pt) => pt.slug === selectedPostType)) {
      setSelectedPostType(defaultSlug);
    }
  }, [collections, defaultSlug, selectedPostType]);

  useEffect(() => {
    if (!open) return;
    setSearchInput("");
    setDebouncedQuery("");
  }, [open]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 160);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const entriesQuery = useQuery({
    queryKey: ["entry-picker", siteSlug, selectedPostType, debouncedQuery],
    queryFn: () =>
      entriesApi.list(siteSlug, selectedPostType, {
        q: debouncedQuery || undefined,
        limit: 20,
      }),
    enabled: Boolean(open && siteSlug && selectedPostType),
  });

  const entries = entriesQuery.data?.entries ?? [];
  const activeCollection = collections.find((pt) => pt.slug === selectedPostType);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {collections.length > 0 && (
          <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
            <Select value={selectedPostType} onValueChange={setSelectedPostType}>
              <SelectTrigger className="w-full shrink-0 sm:w-44" aria-label="Collection">
                <SelectValue placeholder="Select collection" />
              </SelectTrigger>
              <SelectContent>
                {collections.map((pt) => (
                  <SelectItem key={pt.slug} value={pt.slug}>
                    {pt.pluralName || pt.slug}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <SearchInput
              aria-label="Search entries"
              placeholder={`Search ${(activeCollection?.pluralName || "entries").toLowerCase()}…`}
              className="sm:w-full sm:flex-1"
              value={searchInput}
              onValueChange={setSearchInput}
            />
          </div>
        )}

        <DialogBody className="min-h-[12rem] space-y-3">
          {collections.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No collections available"
              description="Create a collection content model first to link entries."
              className="py-8"
            />
          ) : (
            <>
              <FormErrorBanner error={entriesQuery.error} title="Unable to load entries" />

              {entriesQuery.isLoading ? (
                <ListSkeleton rows={4} />
              ) : entries.length === 0 ? (
                <EmptyState
                  icon={FileText}
                  title={debouncedQuery ? "No matching entries" : "No entries yet"}
                  description={
                    debouncedQuery
                      ? "Try a different search term or switch collections."
                      : `No entries exist in ${activeCollection?.pluralName || selectedPostType} yet.`
                  }
                  className="py-8"
                />
              ) : (
                <ListFrame role="radiogroup" aria-label="Entries">
                  {entries.map((entry) => {
                    const isSelected = Boolean(selectedEntryId && entry.id === selectedEntryId);
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => {
                          onSelect(entry);
                          onOpenChange(false);
                        }}
                        className={cn(
                          "flex w-full items-center gap-3 px-3 py-2.5 text-left outline-none transition-colors",
                          "focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60",
                          isSelected ? "bg-accent/70" : "hover:bg-accent/50",
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors",
                            isSelected
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border-strong bg-field",
                          )}
                        >
                          {isSelected ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : null}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-foreground">
                            {entry.displayLabel || entry.slug || "Untitled"}
                          </span>
                          <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                            <span className="truncate font-mono">{entry.slug || entry.id}</span>
                            <span aria-hidden="true">·</span>
                            <span className="shrink-0">Updated {formatTimeAgo(entry.updatedAt)}</span>
                          </span>
                        </span>
                        <EntryStatusPill status={entry.status} />
                      </button>
                    );
                  })}
                </ListFrame>
              )}
            </>
          )}
        </DialogBody>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
