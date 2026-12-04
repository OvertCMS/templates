import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  History,
  ListTree,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  Table2,
  Trash2,
  Undo2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { ApiError } from "@/api/client";
import { entriesApi } from "@/api/endpoints";
import type { BatchEntryItem, BatchItemResult, Entry, EntryStatus } from "@/api/types";
import { hasDraftVsPublishedDiff } from "@/components/editor/DraftPublishedDiffDialog";
import { EntryStatusPill } from "@/components/editor/EntryStatusPill";
import { EntryVersionsSheet } from "@/components/editor/EntryVersionsSheet";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { ErrorState, ListSkeleton, Toolbar, ToolbarSpacer, SearchInput } from "@/components/patterns";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableFrame,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { useSite } from "@/contexts/SiteContext";
import { CAPABILITIES } from "@/lib/rbac";
import { createIdempotencyKey, formatRelativeDate, formatTimeAgo, getInitials } from "@/lib/utils";
import {
  AddFilterPopover,
  DEFAULT_SORT,
  FilterChips,
  SortMenu,
  buildFilterTargets,
  serializeFilters,
  type ActiveFilter,
} from "@/components/content-filters";
import { ShellFloating } from "@/components/layout/shell-context";
import { EntryEditorPage } from "@/pages/EntryEditorPage";
import { errorMessage, plainText } from "@/lib/errors";

type StatusTab = "all" | EntryStatus;

interface EntryTreeNode {
  entry: Entry;
  children: EntryTreeNode[];
}

function extractReferenceId(raw: unknown): string | null {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed || null;
  }
  if (raw && typeof raw === "object" && "id" in raw) {
    const id = (raw as { id?: unknown }).id;
    if (typeof id === "string" && id.trim()) {
      return id.trim();
    }
  }
  return null;
}

function buildEntryTree(
  entries: Entry[],
  refFieldKey: string,
): { roots: EntryTreeNode[]; parentIds: string[] } {
  const byId = new Map<string, Entry>();
  for (const entry of entries) {
    byId.set(entry.id, entry);
  }

  // Build acyclic parent map
  const parentOf = new Map<string, string>();
  for (const entry of entries) {
    const rawParentId = extractReferenceId(entry.draftData?.[refFieldKey]);
    if (!rawParentId || rawParentId === entry.id || !byId.has(rawParentId)) continue;

    let cursor: string | undefined = rawParentId;
    let createsCycle = false;
    const seen = new Set<string>([entry.id]);
    while (cursor) {
      if (seen.has(cursor)) {
        createsCycle = true;
        break;
      }
      seen.add(cursor);
      cursor = parentOf.get(cursor);
    }
    if (!createsCycle) {
      parentOf.set(entry.id, rawParentId);
    }
  }

  const childrenByParent = new Map<string, Entry[]>();
  const rootEntries: Entry[] = [];
  for (const entry of entries) {
    const parentId = parentOf.get(entry.id);
    if (parentId) {
      const list = childrenByParent.get(parentId) ?? [];
      list.push(entry);
      childrenByParent.set(parentId, list);
    } else {
      rootEntries.push(entry);
    }
  }

  const parentIds: string[] = [];
  const buildNode = (entry: Entry, ancestors: Set<string>): EntryTreeNode => {
    const nextAncestors = new Set(ancestors);
    nextAncestors.add(entry.id);
    const childEntries = (childrenByParent.get(entry.id) ?? []).filter(
      (child) => !nextAncestors.has(child.id),
    );
    if (childEntries.length > 0) {
      parentIds.push(entry.id);
    }
    return {
      entry,
      children: childEntries.map((child) => buildNode(child, nextAncestors)),
    };
  };

  return {
    roots: rootEntries.map((root) => buildNode(root, new Set())),
    parentIds,
  };
}

function formatPermalink(entry: Entry, urlTemplate?: string): string {
  if (entry.publicUrl) {
    try {
      const parsed = new URL(entry.publicUrl);
      return parsed.pathname || entry.publicUrl;
    } catch {
      return entry.publicUrl;
    }
  }
  if (urlTemplate && entry.slug) {
    return urlTemplate.replace("{slug}", entry.slug);
  }
  return entry.slug ? `/${entry.slug}` : entry.id;
}

export function ContentListPage() {
  const { postType: postTypeSlug = "" } = useParams<{ postType: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { can } = useAuth();
  const { site, siteSlug, schema, isLoadingSchema } = useSite();

  const postType = useMemo(
    () => schema?.postTypes.find((pt) => pt.slug === postTypeSlug) ?? null,
    [schema, postTypeSlug],
  );

  const hasMultipleLocales = (site?.locales?.length ?? 1) > 1;

  // Filters, search, sort & keyset cursor stack
  const [statusTab, setStatusTab] = useState<StatusTab>("all");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [sort, setSort] = useState(DEFAULT_SORT);
  const [activeFilters, setActiveFilters] = useState<ActiveFilter[]>([]);
  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([undefined]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<"table" | "tree">("table");
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());

  const selfRefField = useMemo(() => {
    if (!postType || postType.kind === "singleton") return null;
    return (
      postType.fields.find(
        (f) =>
          f.type === "reference" &&
          !f.constraints?.multiple &&
          Boolean(f.constraints?.targets?.includes(postType.slug)),
      ) ?? null
    );
  }, [postType]);

  const effectiveViewMode: "table" | "tree" = selfRefField ? viewMode : "table";

  // Row quick actions state
  const [historyEntry, setHistoryEntry] = useState<Entry | null>(null);
  const [rowTakedown, setRowTakedown] = useState<{
    entry: Entry;
    action: "unpublish" | "trash";
    message: string;
  } | null>(null);

  // Batch confirmation & receipts
  const [batchModal, setBatchModal] = useState<{
    open: boolean;
    op: "publish" | "archive" | "trash";
    confirmUnpublish: boolean;
  }>({ open: false, op: "publish", confirmUnpublish: false });
  const [batchReceipts, setBatchReceipts] = useState<BatchItemResult[] | null>(null);

  // Reset pagination & selections when postType changes
  useEffect(() => {
    setStatusTab("all");
    setSearchInput("");
    setDebouncedQuery("");
    setSort(DEFAULT_SORT);
    setActiveFilters([]);
    setCursorStack([undefined]);
    setSelectedIds([]);
    setViewMode("table");
    setCollapsedIds(new Set());
    setHistoryEntry(null);
    setRowTakedown(null);
  }, [postTypeSlug]);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setCursorStack([undefined]);
    }, 200);
    return () => clearTimeout(t);
  }, [searchInput]);

  const activeCursor = cursorStack[cursorStack.length - 1];

  const filterTargets = useMemo(
    () => buildFilterTargets(postType?.fields ?? [], site),
    [postType, site],
  );

  const wireFilters = useMemo(
    () => serializeFilters(filterTargets, activeFilters),
    [filterTargets, activeFilters],
  );
  const serializedFilters = wireFilters.filters;
  const localeFilter = wireFilters.locale ?? "";

  const entriesQuery = useQuery({
    queryKey: [
      "entries",
      siteSlug,
      postTypeSlug,
      statusTab,
      localeFilter,
      debouncedQuery,
      sort,
      serializedFilters,
      activeCursor,
      effectiveViewMode,
    ],
    queryFn: () =>
      entriesApi.list(siteSlug, postTypeSlug, {
        status: statusTab === "all" ? undefined : statusTab,
        includeTrashed: statusTab === "trashed" ? true : undefined,
        locale: localeFilter || undefined,
        q: debouncedQuery || undefined,
        sort,
        filters: serializedFilters,
        limit: effectiveViewMode === "tree" ? 100 : 20,
        cursor: activeCursor,
      }),
    enabled: Boolean(siteSlug && postTypeSlug && postType && postType.kind !== "singleton"),
  });

  const entries = useMemo(() => entriesQuery.data?.entries ?? [], [entriesQuery.data]);
  const nextCursor = entriesQuery.data?.nextCursor;
  const hasMore = Boolean(entriesQuery.data?.hasMore && nextCursor);

  const treeData = useMemo(() => {
    if (!selfRefField || effectiveViewMode !== "tree") {
      return { roots: [] as EntryTreeNode[], parentIds: [] as string[] };
    }
    return buildEntryTree(entries, selfRefField.key);
  }, [entries, selfRefField, effectiveViewMode]);

  const sortableFields = useMemo(
    () => (postType?.fields ?? []).filter((f) => f.sortable),
    [postType],
  );

  const activeFilterCount = activeFilters.filter((f) => filterTargets.some((t) => t.id === f.id)).length;

  const invalidateEntries = () =>
    queryClient.invalidateQueries({ queryKey: ["entries", siteSlug, postTypeSlug] });

  // Single-row quick actions
  const rowPublishMutation = useMutation({
    mutationFn: (entry: Entry) =>
      entriesApi.publish(
        siteSlug,
        postTypeSlug,
        entry.id,
        { expectedVersion: entry.version },
        { idempotencyKey: createIdempotencyKey("pub") },
      ),
    onSuccess: (res) => {
      toast.success(`Published "${res.entry.displayLabel || res.entry.slug}"`);
      void invalidateEntries();
    },
    onError: (err) => {
      toast.error(errorMessage(err, "Unable to publish entry"));
    },
  });

  const rowUnpublishMutation = useMutation({
    mutationFn: ({ entry, confirmUnpublish }: { entry: Entry; confirmUnpublish: boolean }) =>
      entriesApi.unpublish(
        siteSlug,
        postTypeSlug,
        entry.id,
        { expectedVersion: entry.version, confirmUnpublish },
        { idempotencyKey: createIdempotencyKey("unpub") },
      ),
    onSuccess: (res) => {
      setRowTakedown(null);
      toast.success(`Unpublished "${res.entry.displayLabel || res.entry.slug}"`);
      void invalidateEntries();
    },
    onError: (err, vars) => {
      if (err instanceof ApiError && err.status === 409 && err.code === "live_takedown_confirmation_required") {
        setRowTakedown({ entry: vars.entry, action: "unpublish", message: errorMessage(err) });
        return;
      }
      toast.error(errorMessage(err, "Unable to unpublish entry"));
    },
  });

  const rowTrashMutation = useMutation({
    mutationFn: ({ entry, confirmUnpublish }: { entry: Entry; confirmUnpublish: boolean }) =>
      entriesApi.delete(siteSlug, postTypeSlug, entry.id, {
        expectedVersion: entry.version,
        confirmUnpublish,
        idempotencyKey: createIdempotencyKey("trash"),
      }),
    onSuccess: (_, vars) => {
      setRowTakedown(null);
      setSelectedIds((prev) => prev.filter((id) => id !== vars.entry.id));
      toast.success(`Moved "${vars.entry.displayLabel || vars.entry.slug}" to Trash`);
      void invalidateEntries();
    },
    onError: (err, vars) => {
      if (err instanceof ApiError && err.status === 409 && err.code === "live_takedown_confirmation_required") {
        setRowTakedown({ entry: vars.entry, action: "trash", message: errorMessage(err) });
        return;
      }
      toast.error(errorMessage(err, "Unable to move entry to Trash"));
    },
  });

  const rowRestoreMutation = useMutation({
    mutationFn: (entry: Entry) =>
      entriesApi.restore(
        siteSlug,
        postTypeSlug,
        entry.id,
        { expectedVersion: entry.version },
        { idempotencyKey: createIdempotencyKey("restore") },
      ),
    onSuccess: (res) => {
      toast.success(`Restored "${res.entry.displayLabel || res.entry.slug}" to Draft`);
      void invalidateEntries();
    },
    onError: (err) => {
      toast.error(errorMessage(err, "Unable to restore entry"));
    },
  });

  const batchMutation = useMutation({
    mutationFn: async (opts: { op: "publish" | "archive" | "trash"; confirmUnpublish: boolean }) => {
      const selectedEntries = entries.filter((e) => selectedIds.includes(e.id));
      const items: BatchEntryItem[] = selectedEntries.map((entry) => ({
        op: opts.op,
        id: entry.id,
        expectedVersion: entry.version,
        confirmUnpublish: opts.op === "publish" ? undefined : opts.confirmUnpublish,
      }));
      return entriesApi.batch(siteSlug, postTypeSlug, items, createIdempotencyKey(`batch_${opts.op}`));
    },
    onSuccess: (res) => {
      setBatchModal((prev) => ({ ...prev, open: false }));
      setBatchReceipts(res.results);
      setSelectedIds([]);
      const okCount = res.results.filter((r) => !r.error).length;
      const failCount = res.results.length - okCount;
      if (failCount === 0) {
        toast.success(`Updated ${okCount} ${okCount === 1 ? "entry" : "entries"}`);
      } else {
        toast.warning(`${okCount} updated, ${failCount} could not be updated`);
      }
      void invalidateEntries();
    },
    onError: (err) => {
      toast.error(errorMessage(err, "Bulk action failed"));
    },
  });

  // Render Singleton Editor inline if postType.kind === "singleton"
  if (!isLoadingSchema && postType?.kind === "singleton") {
    return <EntryEditorPage singletonSlug={postType.slug} />;
  }

  if (isLoadingSchema) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading">
        <div className="space-y-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-8 w-full max-w-md" />
        <ListSkeleton rows={6} />
      </div>
    );
  }

  if (!postType) {
    return (
      <EmptyState
        icon={FileText}
        title="Collection not found"
        description={
          <>
            No content model with key <code className="font-mono">{postTypeSlug}</code> exists in this site.
          </>
        }
        action={
          <Button asChild variant="outline">
            <Link to="/schema">Open Content Models</Link>
          </Button>
        }
      />
    );
  }

  const allSelected = entries.length > 0 && entries.every((e) => selectedIds.includes(e.id));
  const toggleAll = (checked: boolean) => {
    setSelectedIds(checked ? entries.map((e) => e.id) : []);
  };
  const toggleRow = (id: string, checked: boolean) => {
    setSelectedIds((prev) => (checked ? [...prev, id] : prev.filter((item) => item !== id)));
  };

  const resetPagination = () => {
    setCursorStack([undefined]);
    setSelectedIds([]);
  };

  const applyFilter = (filter: ActiveFilter) => {
    setActiveFilters((prev) =>
      prev.some((f) => f.id === filter.id)
        ? prev.map((f) => (f.id === filter.id ? filter : f))
        : [...prev, filter],
    );
    resetPagination();
  };
  const removeFilter = (id: string) => {
    setActiveFilters((prev) => prev.filter((f) => f.id !== id));
    resetPagination();
  };
  const clearFilters = () => {
    setActiveFilters([]);
    resetPagination();
  };

  const canCreate = can(CAPABILITIES.ENTRY_CREATE);
  const canEditAny = can(CAPABILITIES.ENTRY_EDIT_ALL) || can(CAPABILITIES.ENTRY_EDIT_OWN);
  const canPublish = can(CAPABILITIES.ENTRY_PUBLISH) && postType.capabilities.publish;
  const canDelete = can(CAPABILITIES.ENTRY_DELETE) && postType.capabilities.delete;

  const selectedHasPublished = entries.some((e) => selectedIds.includes(e.id) && e.status === "published");
  const hasActiveFilters = Boolean(debouncedQuery || activeFilterCount > 0 || statusTab !== "all");

  const toggleTreeNode = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const renderEntryActionsMenu = (entry: Entry) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-sm"
          aria-label={`Actions for ${entry.displayLabel || entry.slug || entry.id}`}
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem
          onSelect={() =>
            navigate(`/content/${encodeURIComponent(postType.slug)}/${encodeURIComponent(entry.id)}`)
          }
        >
          <Pencil className="h-4 w-4" />
          Edit
        </DropdownMenuItem>

        {canPublish && entry.status !== "trashed" && entry.status !== "published" && (
          <DropdownMenuItem onSelect={() => rowPublishMutation.mutate(entry)}>
            <Send className="h-4 w-4" />
            Publish
          </DropdownMenuItem>
        )}

        {canPublish && (entry.status === "published" || entry.status === "scheduled") && (
          <DropdownMenuItem
            onSelect={() => rowUnpublishMutation.mutate({ entry, confirmUnpublish: false })}
          >
            <Undo2 className="h-4 w-4" />
            Unpublish
          </DropdownMenuItem>
        )}

        {canEditAny && (entry.status === "trashed" || entry.status === "archived") && (
          <DropdownMenuItem onSelect={() => rowRestoreMutation.mutate(entry)}>
            <RotateCcw className="h-4 w-4" />
            Restore to Draft
          </DropdownMenuItem>
        )}

        <DropdownMenuItem onSelect={() => setHistoryEntry(entry)}>
          <History className="h-4 w-4" />
          View History
        </DropdownMenuItem>

        {canDelete && entry.status !== "trashed" && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={() => rowTrashMutation.mutate({ entry, confirmUnpublish: false })}
            >
              <Trash2 className="h-4 w-4" />
              Move to Trash
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const entryPath = (entry: Entry) =>
    `/content/${encodeURIComponent(postType.slug)}/${encodeURIComponent(entry.id)}`;

  const renderTreeNodes = (nodes: EntryTreeNode[], depth: number): ReactNode =>
    nodes.map((node) => {
      const { entry, children } = node;
      const hasChildren = children.length > 0;
      const isExpanded = !collapsedIds.has(entry.id);
      const hasUnpublishedEdits = entry.status === "published" && hasDraftVsPublishedDiff(entry);
      const permalink = formatPermalink(entry, postType.urlTemplate);

      return (
        <Fragment key={entry.id}>
          <div
            className="group/row flex min-h-11 cursor-pointer items-stretch pl-3 pr-3 transition-colors hover:bg-muted/50"
            onClick={(e) => {
              const target = e.target as HTMLElement;
              if (target.closest("button, a, input, [role='menuitem']")) return;
              navigate(entryPath(entry));
            }}
          >
            {Array.from({ length: depth }).map((_, i) => (
              <span key={i} aria-hidden="true" className="ml-2.5 w-3.5 shrink-0 border-l border-border" />
            ))}

            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1.5">
              <div className="flex min-w-0 flex-1 items-center gap-1.5">
                {hasChildren ? (
                  <button
                    type="button"
                    onClick={() => toggleTreeNode(entry.id)}
                    aria-label={isExpanded ? "Collapse children" : "Expand children"}
                    aria-expanded={isExpanded}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  </button>
                ) : (
                  <span className="inline-block h-6 w-6 shrink-0" aria-hidden="true" />
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Link
                      to={entryPath(entry)}
                      className="truncate text-sm font-medium text-foreground underline-offset-4 hover:underline"
                    >
                      {entry.displayLabel || entry.slug || "Untitled"}
                    </Link>
                    {hasChildren && (
                      <Badge variant="neutral" size="sm" className="tabular-nums">
                        {children.length}
                      </Badge>
                    )}
                  </div>
                  <p className="truncate font-mono text-xs text-muted-foreground">{permalink}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pl-7 sm:pl-0">
                <EntryStatusPill status={entry.status} />
                {hasUnpublishedEdits && (
                  <Badge variant="warning" size="sm">
                    Unpublished edits
                  </Badge>
                )}
                {hasMultipleLocales && (
                  <Badge variant="outline" className="font-mono uppercase">
                    {entry.locale}
                  </Badge>
                )}

                <span
                  className="hidden text-xs tabular-nums text-muted-foreground md:inline-block md:min-w-16 md:text-right"
                  title={formatRelativeDate(entry.updatedAt)}
                >
                  {formatTimeAgo(entry.updatedAt)}
                </span>

                {canCreate && selfRefField && (
                  <Button asChild type="button" size="xs" variant="outline">
                    <Link
                      to={`/content/${encodeURIComponent(postType.slug)}/new?prefillField=${encodeURIComponent(selfRefField.key)}&prefillValue=${encodeURIComponent(entry.id)}`}
                    >
                      <Plus />
                      Add child
                    </Link>
                  </Button>
                )}

                {renderEntryActionsMenu(entry)}
              </div>
            </div>
          </div>

          {hasChildren && isExpanded && renderTreeNodes(children, depth + 1)}
        </Fragment>
      );
    });

  const STATUS_EMPTY: Record<Exclude<StatusTab, "all">, string> = {
    draft: "drafts",
    published: "published entries",
    scheduled: "scheduled entries",
    archived: "archived entries",
    trashed: "entries in Trash",
  };
  const onlyStatusFilter = statusTab !== "all" && !debouncedQuery && activeFilterCount === 0;

  const clearAllFilters = () => {
    setStatusTab("all");
    setSearchInput("");
    setActiveFilters([]);
    resetPagination();
  };

  return (
    <>
      <PageHeader
        title={postType.pluralName}
        description={postType.instruction || undefined}
        badge={
          !entriesQuery.isLoading && !entriesQuery.isError ? (
            <Badge variant="neutral" className="tabular-nums" aria-label={`${entries.length}${hasMore ? " or more" : ""} entries`}>
              {hasMore ? `${entries.length}+` : entries.length}
            </Badge>
          ) : null
        }
        actions={
          canCreate ? (
            <Button asChild>
              <Link to={`/content/${encodeURIComponent(postType.slug)}/new`}>
                <Plus />
                New {postType.singularName}
              </Link>
            </Button>
          ) : undefined
        }
      >
        <div>
          <Tabs
            value={statusTab}
            onValueChange={(val) => {
              setStatusTab(val as StatusTab);
              resetPagination();
            }}
          >
            <TabsList variant="underline">
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="published">Published</TabsTrigger>
              <TabsTrigger value="draft">Draft</TabsTrigger>
              <TabsTrigger value="scheduled">Scheduled</TabsTrigger>
              <TabsTrigger value="archived">Archived</TabsTrigger>
              <TabsTrigger value="trashed">Trash</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </PageHeader>

      <div className="space-y-4 pb-20">
        <div className="space-y-3">
          <Toolbar>
            <SearchInput
              aria-label={`Search ${postType.pluralName}`}
              placeholder={`Search ${postType.pluralName.toLowerCase()}…`}
              value={searchInput}
              onValueChange={setSearchInput}
              className="sm:w-72"
            />
            <AddFilterPopover
              targets={filterTargets}
              filters={activeFilters}
              onApply={applyFilter}
              siteSlug={siteSlug}
              postTypeSlug={postTypeSlug}
            />
            <ToolbarSpacer />
            <SortMenu
              sort={sort}
              onSortChange={(next) => {
                setSort(next);
                resetPagination();
              }}
              sortableFields={sortableFields}
            />
            {selfRefField && (
              <SegmentedControl
                aria-label="View mode"
                value={effectiveViewMode}
                onValueChange={(mode) => {
                  setViewMode(mode);
                  if (mode === "tree") setCollapsedIds(new Set());
                  resetPagination();
                }}
                options={[
                  { value: "table", label: "Table", icon: <Table2 /> },
                  { value: "tree", label: "Tree", icon: <ListTree /> },
                ]}
              />
            )}
          </Toolbar>

          <FilterChips
            targets={filterTargets}
            filters={activeFilters}
            onChange={applyFilter}
            onRemove={removeFilter}
            onClear={clearFilters}
            siteSlug={siteSlug}
            postTypeSlug={postTypeSlug}
          />
        </div>

        {entriesQuery.isLoading ? (
          <ListSkeleton rows={8} />
        ) : entriesQuery.isError ? (
          <ErrorState
            title="Unable to load entries"
            description={errorMessage(entriesQuery.error)}
            onRetry={() => void entriesQuery.refetch()}
            retrying={entriesQuery.isFetching}
          />
        ) : entries.length === 0 ? (
          <EmptyState
            icon={FileText}
            title={
              onlyStatusFilter
                ? `No ${STATUS_EMPTY[statusTab]}`
                : hasActiveFilters
                  ? `No matching ${postType.pluralName.toLowerCase()}`
                  : `No ${postType.pluralName.toLowerCase()} yet`
            }
            description={
              onlyStatusFilter
                ? `Nothing in ${statusTab === "trashed" ? "Trash" : statusTab} for ${postType.pluralName.toLowerCase()} right now.`
                : hasActiveFilters
                  ? "Try adjusting your search query or clearing active filters."
                  : `Start writing by creating your first ${postType.singularName.toLowerCase()}.`
            }
            action={
              hasActiveFilters ? (
                <Button type="button" variant="outline" size="sm" onClick={clearAllFilters}>
                  {onlyStatusFilter ? "Show all" : "Clear filters"}
                </Button>
              ) : canCreate ? (
                <Button asChild>
                  <Link to={`/content/${encodeURIComponent(postType.slug)}/new`}>
                    <Plus />
                    Create your first {postType.singularName}
                  </Link>
                </Button>
              ) : undefined
            }
          />
        ) : effectiveViewMode === "tree" && selfRefField ? (
          <TableFrame>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <ListTree className="h-3.5 w-3.5" />
                <span>
                  Hierarchy via <span className="font-medium text-foreground">{selfRefField.label || selfRefField.key}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {treeData.roots.length} {treeData.roots.length === 1 ? "root" : "roots"}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="xs"
                  variant="ghost-muted"
                  disabled={treeData.parentIds.length === 0 || collapsedIds.size === 0}
                  onClick={() => setCollapsedIds(new Set())}
                >
                  Expand all
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost-muted"
                  disabled={
                    treeData.parentIds.length === 0 ||
                    treeData.parentIds.every((id) => collapsedIds.has(id))
                  }
                  onClick={() => setCollapsedIds(new Set(treeData.parentIds))}
                >
                  Collapse all
                </Button>
              </div>
            </div>
            <div className="divide-y divide-border">{renderTreeNodes(treeData.roots, 0)}</div>
          </TableFrame>
        ) : (
          <TableFrame>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-11 pl-4">
                    <Checkbox
                      checked={allSelected}
                      onCheckedChange={(checked) => toggleAll(Boolean(checked))}
                      aria-label="Select all entries on this page"
                    />
                  </TableHead>
                  <TableHead>Title</TableHead>
                  <TableHead>Status</TableHead>
                  {hasMultipleLocales && <TableHead className="hidden sm:table-cell">Language</TableHead>}
                  <TableHead className="hidden md:table-cell">Updated</TableHead>
                  <TableHead className="w-12 pr-4 text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((entry: Entry) => {
                  const checked = selectedIds.includes(entry.id);
                  const hasUnpublishedEdits = entry.status === "published" && hasDraftVsPublishedDiff(entry);
                  const permalink = formatPermalink(entry, postType.urlTemplate);
                  const authorName = entry.updatedBy?.name || entry.updatedBy?.id || "System";

                  return (
                    <TableRow
                      key={entry.id}
                      data-state={checked ? "selected" : undefined}
                      className="group cursor-pointer"
                      onClick={(e) => {
                        const target = e.target as HTMLElement;
                        if (target.closest("button, a, input, [role='checkbox'], [role='menuitem']")) return;
                        navigate(entryPath(entry));
                      }}
                    >
                      <TableCell className="pl-4">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(v) => toggleRow(entry.id, Boolean(v))}
                          aria-label={`Select ${entry.displayLabel || entry.slug || entry.id}`}
                        />
                      </TableCell>
                      <TableCell>
                        <div className="min-w-0 max-w-[16rem] sm:max-w-md">
                          <Link
                            to={entryPath(entry)}
                            className="block truncate font-medium text-foreground underline-offset-4 hover:underline"
                          >
                            {entry.displayLabel || entry.slug || "Untitled"}
                          </Link>
                          <p className="truncate font-mono text-xs text-muted-foreground">{permalink}</p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <EntryStatusPill status={entry.status} />
                          {hasUnpublishedEdits && (
                            <Badge variant="warning" size="sm">
                              Unpublished edits
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      {hasMultipleLocales && (
                        <TableCell className="hidden sm:table-cell">
                          <Badge variant="outline" className="font-mono uppercase">
                            {entry.locale}
                          </Badge>
                        </TableCell>
                      )}
                      <TableCell className="hidden md:table-cell">
                        <div className="flex items-center gap-2.5">
                          <Avatar className="h-6 w-6">
                            <AvatarFallback className="text-2xs">{getInitials(authorName)}</AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 leading-tight">
                            <p
                              className="text-xs font-medium tabular-nums text-foreground"
                              title={formatRelativeDate(entry.updatedAt)}
                            >
                              {formatTimeAgo(entry.updatedAt)}
                            </p>
                            <p className="max-w-[10rem] truncate text-xs text-muted-foreground">{authorName}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="pr-4 text-right">{renderEntryActionsMenu(entry)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableFrame>
        )}

        {/* Keyset cursor pagination */}
        {entries.length > 0 && (cursorStack.length > 1 || hasMore) && (
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              Page {cursorStack.length} · Showing {entries.length}{" "}
              {entries.length === 1 ? postType.singularName.toLowerCase() : postType.pluralName.toLowerCase()}
            </p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={cursorStack.length <= 1 || entriesQuery.isFetching}
                onClick={() => {
                  setCursorStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
                  setSelectedIds([]);
                }}
              >
                <ChevronLeft />
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!hasMore || entriesQuery.isFetching}
                onClick={() => {
                  if (!nextCursor) return;
                  setCursorStack((prev) => [...prev, nextCursor]);
                  setSelectedIds([]);
                }}
              >
                Next
                <ChevronRight />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Floating bulk actions bar */}
      {selectedIds.length > 0 && (
        <ShellFloating>
          <div
            role="region"
            aria-label="Bulk actions"
            className="flex max-w-full flex-wrap items-center justify-center gap-2 rounded-lg border border-border bg-popover px-3 py-2 shadow-popover animate-in fade-in-0 slide-in-from-bottom-2 duration-200"
          >
            <span className="px-1 text-sm font-medium tabular-nums text-foreground">
              {selectedIds.length} selected
            </span>
            <div className="h-5 w-px bg-border" />
            {canPublish && (
              <>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setBatchModal({ open: true, op: "publish", confirmUnpublish: false })}
                >
                  <Send />
                  Publish
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setBatchModal({
                      open: true,
                      op: "archive",
                      confirmUnpublish: selectedHasPublished,
                    })
                  }
                >
                  <Archive />
                  Archive
                </Button>
              </>
            )}
            {canDelete && (
              <Button
                type="button"
                size="sm"
                variant="destructive-outline"
                onClick={() =>
                  setBatchModal({
                    open: true,
                    op: "trash",
                    confirmUnpublish: selectedHasPublished,
                  })
                }
              >
                <Trash2 />
                Move to Trash
              </Button>
            )}
            <Button type="button" size="sm" variant="ghost-muted" onClick={() => setSelectedIds([])}>
              Clear selection
            </Button>
          </div>
        </ShellFloating>
      )}

      {/* Entry Versions Sheet (triggered from Row Menu) */}
      {historyEntry && (
        <EntryVersionsSheet
          open={Boolean(historyEntry)}
          onOpenChange={(open) => {
            if (!open) setHistoryEntry(null);
          }}
          siteSlug={siteSlug}
          postTypeSlug={postType.slug}
          entry={historyEntry}
          canRestore={canEditAny && historyEntry.status !== "trashed"}
          onRestored={() => {
            void invalidateEntries();
          }}
        />
      )}

      {/* Single-Row Live Takedown Confirmation Dialog */}
      <AlertDialog
        open={Boolean(rowTakedown)}
        onOpenChange={(open) => {
          if (!open) setRowTakedown(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Live Takedown</AlertDialogTitle>
            <AlertDialogDescription>
              {rowTakedown?.message ||
                "This entry is currently published live. Confirming will immediately remove it from your public site."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={() => {
                if (!rowTakedown) return;
                if (rowTakedown.action === "unpublish") {
                  rowUnpublishMutation.mutate({ entry: rowTakedown.entry, confirmUnpublish: true });
                } else {
                  rowTrashMutation.mutate({ entry: rowTakedown.entry, confirmUnpublish: true });
                }
              }}
            >
              Confirm Live Takedown
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk Confirmation Dialog */}
      <Dialog
        open={batchModal.open}
        onOpenChange={(open) => setBatchModal((prev) => ({ ...prev, open }))}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="capitalize">
              {batchModal.op === "trash" ? "Move to Trash" : batchModal.op} ({selectedIds.length}{" "}
              {selectedIds.length === 1 ? "entry" : "entries"})
            </DialogTitle>
            <DialogDescription>
              Each selected item will be validated individually and you&apos;ll see a summary of the results.
            </DialogDescription>
          </DialogHeader>

          <DialogBody>
            {(batchModal.op === "archive" || batchModal.op === "trash") && selectedHasPublished ? (
              <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/40 p-3.5">
                <Checkbox
                  id="batch-confirm-unpublish"
                  checked={batchModal.confirmUnpublish}
                  onCheckedChange={(checked) =>
                    setBatchModal((prev) => ({ ...prev, confirmUnpublish: Boolean(checked) }))
                  }
                />
                <div className="space-y-0.5">
                  <Label htmlFor="batch-confirm-unpublish" className="text-sm font-medium">
                    Take down currently published entries
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Required to {batchModal.op === "trash" ? "move to trash" : "archive"} entries that are currently live.
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Ready to {batchModal.op === "trash" ? "move to trash" : batchModal.op} {selectedIds.length}{" "}
                selected {selectedIds.length === 1 ? "entry" : "entries"}.
              </p>
            )}
          </DialogBody>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setBatchModal((prev) => ({ ...prev, open: false }))}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={batchModal.op === "trash" ? "destructive" : "default"}
              disabled={batchMutation.isPending}
              onClick={() =>
                batchMutation.mutate({
                  op: batchModal.op,
                  confirmUnpublish: batchModal.confirmUnpublish,
                })
              }
            >
              {batchMutation.isPending
                ? "Updating…"
                : batchModal.op === "trash"
                  ? "Move to Trash"
                  : batchModal.op === "archive"
                    ? "Archive Selected"
                    : "Publish Selected"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Receipts Summary Dialog */}
      <Dialog
        open={Boolean(batchReceipts)}
        onOpenChange={(open) => {
          if (!open) setBatchReceipts(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Bulk Update Results</DialogTitle>
            <DialogDescription>Outcome for each selected item.</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-2">
            {(batchReceipts ?? []).map((item) => (
              <div
                key={`${item.index}-${item.id}`}
                className="flex items-start justify-between gap-3 rounded-lg border border-border p-3 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    {item.error ? (
                      <XCircle className="h-4 w-4 shrink-0 text-destructive" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                    )}
                    <span className="truncate font-mono font-medium">
                      {item.id || `Item #${item.index + 1}`}
                    </span>
                    <Badge variant="outline" size="sm" className="capitalize">
                      {item.op}
                    </Badge>
                  </div>
                  {item.error ? (
                    <p className="pl-6 text-destructive">{plainText(item.error.message) ?? "This item couldn't be updated."}</p>
                  ) : (
                    <p className="pl-6 text-muted-foreground">
                      Status: <strong className="capitalize">{item.status}</strong>
                    </p>
                  )}
                </div>
              </div>
            ))}
          </DialogBody>
          <DialogFooter>
            <Button type="button" onClick={() => setBatchReceipts(null)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
