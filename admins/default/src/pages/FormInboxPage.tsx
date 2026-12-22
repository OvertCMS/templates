import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { keepPreviousData, useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  CalendarDays,
  Columns3,
  Download,
  Inbox,
  MailOpen,
  Mail,
  RotateCw,
  SearchX,
  Settings,
  ShieldAlert,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { MAX_BULK_SUBMISSIONS, formsApi } from "@/api/endpoints";
import type {
  FormExportFormat,
  FormSubmission,
  FormSubmissionBulkAction,
  FormSubmissionCounts,
  FormSubmissionFilters,
  FormSubmissionStatus,
} from "@/api/types";
import { EmptyState } from "@/components/EmptyState";
import { FormErrorBanner } from "@/components/FormErrorBanner";
import { FormEditorSheet } from "@/components/forms/FormEditorSheet";
import { FormStatusBadge, SubmissionStatusBadge } from "@/components/forms/FormStatusBadge";
import { FormsUnsupported } from "@/components/forms/FormsUnsupported";
import { SubmissionSheet } from "@/components/forms/SubmissionSheet";
import { useRetained } from "@/components/forms/use-retained";
import { ShellFloating, useShellLayout } from "@/components/layout/shell-context";
import { PageHeader } from "@/components/PageHeader";
import { CopyButton, ErrorState, ListSkeleton, SearchInput, Toolbar, ToolbarSpacer } from "@/components/patterns";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsCount, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { useSite } from "@/contexts/SiteContext";
import { errorMessage } from "@/lib/errors";
import {
  formSubmitUrl,
  formsKey,
  isFormNotFound,
  isFormsUnsupported,
  retryUnlessNotFound,
  saveBlob,
  submissionColumns,
  submissionsKey,
  valuePreview,
} from "@/lib/forms";
import { CAPABILITIES } from "@/lib/rbac";
import { cn, formatRelativeDate, formatTimeAgo } from "@/lib/utils";

const PAGE_SIZE = 50;
/** Columns shown before anyone opens the column picker; a schemaless form can have hundreds of keys. */
const DEFAULT_VISIBLE_COLUMNS = 6;

const STATUS_TABS: ReadonlyArray<{
  value: "all" | FormSubmissionStatus;
  label: string;
  count: keyof FormSubmissionCounts;
}> = [
  { value: "all", label: "All", count: "total" },
  { value: "new", label: "New", count: "new" },
  { value: "read", label: "Read", count: "read" },
  { value: "archived", label: "Archived", count: "archived" },
  { value: "spam", label: "Spam", count: "spam" },
];

const EXPORT_FORMATS: ReadonlyArray<{ value: FormExportFormat; label: string }> = [
  { value: "csv", label: "CSV" },
  { value: "json", label: "JSON" },
  { value: "ndjson", label: "NDJSON" },
];

const BULK_DONE: Record<FormSubmissionBulkAction, string> = {
  mark_read: "marked as read",
  mark_new: "marked as unread",
  mark_spam: "marked as spam",
  archive: "archived",
  star: "starred",
  unstar: "unstarred",
  delete: "deleted",
};

const plural = (n: number) => `${n.toLocaleString()} ${n === 1 ? "submission" : "submissions"}`;
const isDay = (v: string | null): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

const formatDay = (day: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

function rangeLabel(from?: string, to?: string): string {
  if (from && to) return from === to ? formatDay(from) : `${formatDay(from)} to ${formatDay(to)}`;
  if (from) return `Since ${formatDay(from)}`;
  if (to) return `Until ${formatDay(to)}`;
  return "Any date";
}

export function FormInboxPage() {
  const { formSlug = "" } = useParams();
  const { siteSlug } = useSite();
  // Selection, columns and open panels belong to one form on one site.
  return <FormInbox key={`${siteSlug}/${formSlug}`} formSlug={formSlug} />;
}

function FormInbox({ formSlug }: { formSlug: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { can } = useAuth();
  const { siteSlug, defaultSiteSlug } = useSite();
  const canManageForm = can(CAPABILITIES.FORM_MANAGE);
  const canTriage = can(CAPABILITIES.FORM_SUBMISSION_MANAGE);

  // Filters live in the URL so a filtered inbox can be bookmarked, shared and returned to.
  const [searchParams, setSearchParams] = useSearchParams();
  const statusParam = searchParams.get("status");
  const status = STATUS_TABS.find((t) => t.value === statusParam)?.value ?? "all";
  const starred = searchParams.get("starred") === "true";
  const q = searchParams.get("q") ?? "";
  const from = isDay(searchParams.get("from")) ? searchParams.get("from")! : undefined;
  const to = isDay(searchParams.get("to")) ? searchParams.get("to")! : undefined;
  const filters = useMemo<FormSubmissionFilters>(
    () => ({
      status: status === "all" ? undefined : status,
      starred: starred || undefined,
      q: q || undefined,
      from,
      to,
    }),
    [status, starred, q, from, to],
  );
  const hasFilters = status !== "all" || starred || Boolean(q || from || to);

  const [search, setSearch] = useState(q);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [columnChoices, setColumnChoices] = useState<Record<string, boolean>>({});
  const [openSubmission, setOpenSubmission] = useState<FormSubmission | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** How many submissions the open delete confirmation covers. */
  const [deleteCount, setDeleteCount] = useState<number | null>(null);
  const shownDeleteCount = useRetained(deleteCount) ?? 0;

  const setFilters = (changes: Record<string, string | undefined>) => {
    setSelected(new Set());
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: true },
    );
  };

  // Search as you type, without a request per keystroke.
  useEffect(() => {
    if (search.trim() === q) return;
    const timer = setTimeout(() => setFilters({ q: search.trim() || undefined }), 300);
    return () => clearTimeout(timer);
  }, [search, q]);

  const listQuery = useInfiniteQuery({
    queryKey: [...submissionsKey(siteSlug, formSlug), filters],
    queryFn: ({ pageParam, signal }) =>
      formsApi.listSubmissions(siteSlug, formSlug, { ...filters, limit: PAGE_SIZE, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.hasMore && last.nextCursor ? last.nextCursor : undefined),
    placeholderData: keepPreviousData,
    enabled: Boolean(siteSlug && formSlug),
    retry: retryUnlessNotFound,
  });

  const pages = listQuery.data?.pages;
  const latest = pages?.[pages.length - 1];
  const form = pages?.[0]?.form;
  const counts = latest?.counts;
  const submissions = useMemo(() => {
    // Rows can shift between pages while new submissions arrive; never list one twice.
    const byId = new Map<string, FormSubmission>();
    for (const page of pages ?? []) for (const s of page.submissions ?? []) byId.set(s.id, s);
    return [...byId.values()];
  }, [pages]);

  const columns = useMemo(
    () => submissionColumns(form?.fields, latest?.discoveredKeys ?? []),
    [form?.fields, latest?.discoveredKeys],
  );
  const defaultVisible = useMemo(
    () => new Set(columns.filter((c) => !c.hidden).slice(0, DEFAULT_VISIBLE_COLUMNS).map((c) => c.key)),
    [columns],
  );
  const isVisible = (key: string) => columnChoices[key] ?? defaultVisible.has(key);
  const visibleColumns = columns.filter((c) => isVisible(c.key));

  useShellLayout({ title: form?.name ?? null });

  // Drop anything from the selection that the list no longer shows.
  const selectedIds = submissions.filter((s) => selected.has(s.id)).map((s) => s.id);
  const selectable = submissions.slice(0, MAX_BULK_SUBMISSIONS);
  const allSelected = selectable.length > 0 && selectable.every((s) => selected.has(s.id));

  const toggleOne = (id: string, on: boolean) => {
    if (on && selectedIds.length >= MAX_BULK_SUBMISSIONS) {
      toast.info(`You can change up to ${MAX_BULK_SUBMISSIONS} submissions at a time.`);
      return;
    }
    const next = new Set(selectedIds);
    if (on) next.add(id);
    else next.delete(id);
    setSelected(next);
  };

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: submissionsKey(siteSlug, formSlug) });
    void queryClient.invalidateQueries({ queryKey: formsKey(siteSlug) });
  };

  const bulkMutation = useMutation({
    mutationFn: ({ action, ids }: { action: FormSubmissionBulkAction; ids: string[] }) =>
      formsApi.bulkSubmissions(siteSlug, formSlug, action, ids),
    onSuccess: ({ affected }, { action }) => {
      toast.success(`${plural(affected)} ${BULK_DONE[action]}`);
      setSelected(new Set());
      setDeleteCount(null);
      refresh();
    },
    onError: (err, { action }) => {
      if (action !== "delete") toast.error(errorMessage(err, "Unable to update submissions"));
    },
  });
  const runBulk = (action: FormSubmissionBulkAction) => bulkMutation.mutate({ action, ids: selectedIds });

  const starMutation = useMutation({
    mutationFn: (s: FormSubmission) => formsApi.updateSubmission(siteSlug, formSlug, s.id, { starred: !s.starred }),
    onSuccess: refresh,
    onError: (err) => toast.error(errorMessage(err, "Unable to update submission")),
  });

  const exportMutation = useMutation({
    mutationFn: async (format: FormExportFormat) => {
      const blob = await formsApi.exportBlob(siteSlug, formSlug, format, filters);
      const filename = `${formSlug}-submissions.${format}`;
      saveBlob(blob, filename);
      return filename;
    },
    onSuccess: (filename) => toast.success(`Exported ${filename}`),
    onError: (err) => toast.error(errorMessage(err, "Unable to export submissions")),
  });

  if (listQuery.isPending) {
    return (
      <div>
        <PageHeader title="Submissions" />
        <ListSkeleton rows={8} />
      </div>
    );
  }

  if (!form) {
    return (
      <div>
        <PageHeader title="Submissions" />
        {isFormsUnsupported(listQuery.error) ? (
          <FormsUnsupported />
        ) : isFormNotFound(listQuery.error) ? (
          <EmptyState
            icon={SearchX}
            title="Form not found"
            description="It may have been deleted, or its form ID may have changed."
            action={
              <Button asChild variant="outline">
                <Link to="/forms">All Forms</Link>
              </Button>
            }
          />
        ) : (
          <ErrorState
            title="Unable to load submissions"
            description={errorMessage(listQuery.error, "Something went wrong loading this inbox.")}
            onRetry={() => void listQuery.refetch()}
            retrying={listQuery.isFetching}
          />
        )}
      </div>
    );
  }

  const badRange = Boolean(from && to && from > to);

  return (
    <div>
      <PageHeader
        title={form.name}
        badge={<FormStatusBadge status={form.status} />}
        description={form.description}
        actions={
          <>
            <CopyButton
              value={formSubmitUrl({ slug: form.slug, siteSlug, defaultSiteSlug })}
              variant="outline"
              size="default"
              toastMessage="Submission URL copied"
            >
              Copy URL
            </CopyButton>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" loading={exportMutation.isPending}>
                  {!exportMutation.isPending ? <Download /> : null}
                  Export
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>{hasFilters ? "Matching submissions" : "All submissions"}</DropdownMenuLabel>
                {EXPORT_FORMATS.map((f) => (
                  <DropdownMenuItem key={f.value} onSelect={() => exportMutation.mutate(f.value)}>
                    {f.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            {canManageForm ? (
              <Button type="button" variant="outline" onClick={() => setSettingsOpen(true)}>
                <Settings />
                Settings
              </Button>
            ) : null}
          </>
        }
      >
        <Tabs value={status} onValueChange={(v) => setFilters({ status: v === "all" ? undefined : v })}>
          <TabsList variant="underline" aria-label="Filter by status">
            {STATUS_TABS.map((t) => (
              <TabsTrigger key={t.value} value={t.value}>
                {t.label}
                <TabsCount>{(counts?.[t.count] ?? 0).toLocaleString()}</TabsCount>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </PageHeader>

      <div className={cn("space-y-4", selectedIds.length > 0 && "pb-20")}>
        <Toolbar aria-label="Submission filters">
          <SearchInput
            aria-label="Search submissions"
            placeholder="Search submissions…"
            value={search}
            onValueChange={setSearch}
            className="sm:w-60"
          />
          <Button
            type="button"
            variant="outline"
            aria-pressed={starred}
            className={cn(starred && "bg-accent")}
            onClick={() => setFilters({ starred: starred ? undefined : "true" })}
          >
            <Star className={cn(starred && "fill-current text-warning")} />
            Starred
            <span className="tabular-nums text-muted-foreground">{(counts?.starred ?? 0).toLocaleString()}</span>
          </Button>
          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" variant="outline" className={cn((from || to) && "bg-accent")}>
                <CalendarDays />
                {rangeLabel(from, to)}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 space-y-4 p-4">
              <Field label="From" htmlFor="inbox-from">
                <Input
                  id="inbox-from"
                  type="date"
                  max={to}
                  value={from ?? ""}
                  onChange={(e) => setFilters({ from: e.target.value || undefined })}
                />
              </Field>
              <Field
                label="To"
                htmlFor="inbox-to"
                description="Includes the whole day. Days start and end in UTC."
                error={badRange ? "Choose a day on or after the From date." : undefined}
              >
                <Input
                  id="inbox-to"
                  type="date"
                  min={from}
                  value={to ?? ""}
                  onChange={(e) => setFilters({ to: e.target.value || undefined })}
                />
              </Field>
              {from || to ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={() => setFilters({ from: undefined, to: undefined })}
                >
                  Clear dates
                </Button>
              ) : null}
            </PopoverContent>
          </Popover>
          <ToolbarSpacer />
          <div className="flex items-center gap-2">
            {columns.length > 0 ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline">
                    <Columns3 />
                    Columns
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
                  {columns.map((col) => (
                    <DropdownMenuCheckboxItem
                      key={col.key}
                      checked={isVisible(col.key)}
                      onSelect={(e) => e.preventDefault()}
                      onCheckedChange={(on) => setColumnChoices((prev) => ({ ...prev, [col.key]: on === true }))}
                    >
                      <span className="max-w-56 truncate">{col.label}</span>
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Refresh submissions"
              title="Refresh"
              disabled={listQuery.isFetching}
              onClick={refresh}
            >
              <RotateCw className={cn(listQuery.isFetching && !listQuery.isFetchingNextPage && "animate-spin")} />
            </Button>
          </div>
        </Toolbar>

        {listQuery.error ? <FormErrorBanner error={listQuery.error} title="Unable to load submissions" /> : null}

        {submissions.length === 0 ? (
          hasFilters ? (
            <EmptyState
              icon={Inbox}
              title="No matching submissions"
              description="Try another status, a wider date range, or a different search."
              action={
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSearch("");
                    setFilters({ status: undefined, starred: undefined, q: undefined, from: undefined, to: undefined });
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Inbox}
              title="No submissions yet"
              description="Send this form's first submission from your site, and it will appear here."
              action={
                canManageForm ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => setSettingsOpen(true)}>
                    View Integration
                  </Button>
                ) : undefined
              }
            />
          )
        ) : (
          <>
            <TableFrame className={cn("transition-opacity", listQuery.isPlaceholderData && "opacity-60")}>
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    {canTriage ? (
                      <TableHead>
                        <Checkbox
                          aria-label="Select all loaded submissions"
                          checked={allSelected ? true : selectedIds.length > 0 ? "indeterminate" : false}
                          onCheckedChange={(on) =>
                            setSelected(on === true ? new Set(selectable.map((s) => s.id)) : new Set())
                          }
                        />
                      </TableHead>
                    ) : null}
                    <TableHead className="w-10 px-1">
                      <span className="sr-only">Starred</span>
                    </TableHead>
                    <TableHead>Received</TableHead>
                    <TableHead>Status</TableHead>
                    {visibleColumns.map((col) => (
                      <TableHead key={col.key} title={col.key}>
                        <span className="block max-w-56 truncate">{col.label}</span>
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {submissions.map((s) => {
                    const received = formatRelativeDate(s.createdAt);
                    const isSelected = selected.has(s.id);
                    return (
                      <TableRow
                        key={s.id}
                        data-state={isSelected ? "selected" : undefined}
                        className="cursor-pointer"
                        onClick={(e) => {
                          // Controls in the row handle their own clicks.
                          if ((e.target as HTMLElement).closest("button, [role=checkbox], a")) return;
                          setOpenSubmission(s);
                        }}
                      >
                        {canTriage ? (
                          <TableCell>
                            <Checkbox
                              aria-label={`Select submission from ${received}`}
                              checked={isSelected}
                              onCheckedChange={(on) => toggleOne(s.id, on === true)}
                            />
                          </TableCell>
                        ) : null}
                        <TableCell className="px-1">
                          {canTriage ? (
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost-muted"
                              aria-label={`${s.starred ? "Unstar" : "Star"} submission from ${received}`}
                              aria-pressed={s.starred}
                              disabled={starMutation.isPending && starMutation.variables?.id === s.id}
                              onClick={() => starMutation.mutate(s)}
                            >
                              <Star className={cn(s.starred ? "fill-current text-warning" : "text-faint")} />
                            </Button>
                          ) : s.starred ? (
                            <Star className="mx-2 h-4 w-4 fill-current text-warning" role="img" aria-label="Starred" />
                          ) : null}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <button
                            type="button"
                            title={received}
                            aria-label={`Open submission from ${received}`}
                            className={cn(
                              "rounded-sm text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/60",
                              s.status === "new" ? "font-medium text-foreground" : "text-muted-foreground",
                            )}
                            onClick={() => setOpenSubmission(s)}
                          >
                            {formatTimeAgo(s.createdAt)}
                          </button>
                        </TableCell>
                        <TableCell>
                          <SubmissionStatusBadge status={s.status} />
                        </TableCell>
                        {visibleColumns.map((col) => {
                          const text = valuePreview(s.data?.[col.key]);
                          return (
                            <TableCell key={col.key}>
                              <span
                                className={cn(
                                  "block max-w-56 truncate",
                                  s.status === "new" ? "text-foreground" : "text-muted-foreground",
                                )}
                              >
                                {text}
                              </span>
                            </TableCell>
                          );
                        })}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableFrame>

            <div className="flex items-center justify-between gap-3">
              <p className="text-sm tabular-nums text-muted-foreground">{plural(submissions.length)} loaded</p>
              {listQuery.hasNextPage ? (
                <Button
                  type="button"
                  variant="outline"
                  loading={listQuery.isFetchingNextPage}
                  onClick={() => void listQuery.fetchNextPage()}
                >
                  Load More
                </Button>
              ) : null}
            </div>
          </>
        )}
      </div>

      {canTriage && selectedIds.length > 0 ? (
        <ShellFloating>
          <div
            role="region"
            aria-label="Bulk actions"
            className="flex max-w-full flex-wrap items-center justify-center gap-2 rounded-lg border border-border bg-popover px-3 py-2 shadow-popover animate-in fade-in-0 slide-in-from-bottom-2 duration-200"
          >
            <span className="px-1 text-sm font-medium tabular-nums text-foreground">{selectedIds.length} selected</span>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost-muted"
              aria-label="Clear selection"
              onClick={() => setSelected(new Set())}
            >
              <X />
            </Button>
            <div className="hidden h-5 w-px bg-border sm:block" />
            {/* Icons go first when space is short, so the actions stay on one line. */}
            <div className="contents max-xl:[&_svg]:hidden">
              <Button type="button" size="sm" variant="outline" disabled={bulkMutation.isPending} onClick={() => runBulk("mark_read")}>
                <MailOpen />
                Mark read
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={bulkMutation.isPending} onClick={() => runBulk("mark_new")}>
                <Mail />
                Mark unread
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={bulkMutation.isPending} onClick={() => runBulk("archive")}>
                <Archive />
                Archive
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={bulkMutation.isPending} onClick={() => runBulk("mark_spam")}>
                <ShieldAlert />
                Mark spam
              </Button>
              <Button
                type="button"
                size="sm"
                variant="destructive-outline"
                disabled={bulkMutation.isPending}
                onClick={() => {
                  bulkMutation.reset();
                  setDeleteCount(selectedIds.length);
                }}
              >
                <Trash2 />
                Delete
              </Button>
            </div>
          </div>
        </ShellFloating>
      ) : null}

      <AlertDialog
        open={deleteCount !== null}
        onOpenChange={(open) => {
          if (!open && !bulkMutation.isPending) setDeleteCount(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {plural(shownDeleteCount)}?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes what the visitors sent, along with your notes. It can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <FormErrorBanner error={bulkMutation.error} title="Unable to delete submissions" />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkMutation.isPending}>Cancel</AlertDialogCancel>
            <Button type="button" variant="destructive" loading={bulkMutation.isPending} onClick={() => runBulk("delete")}>
              Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <SubmissionSheet
        siteSlug={siteSlug}
        form={form}
        submission={openSubmission}
        canManage={canTriage}
        onClose={() => setOpenSubmission(null)}
      />
      <FormEditorSheet
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        siteSlug={siteSlug}
        form={form}
        initialTab={submissions.length === 0 && !hasFilters ? "integration" : "basics"}
        canManage={canManageForm}
        onSaved={(saved) => {
          if (saved.slug !== form.slug) navigate(`/forms/${encodeURIComponent(saved.slug)}`, { replace: true });
        }}
      />
    </div>
  );
}
