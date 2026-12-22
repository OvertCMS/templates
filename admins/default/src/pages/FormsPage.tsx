import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Code2, Inbox, MoreHorizontal, Plus, Settings, Trash2 } from "lucide-react";
import { formsApi } from "@/api/endpoints";
import type { Form } from "@/api/types";
import { EmptyState } from "@/components/EmptyState";
import { FormErrorBanner } from "@/components/FormErrorBanner";
import { DeleteFormDialog } from "@/components/forms/DeleteFormDialog";
import { FormEditorSheet } from "@/components/forms/FormEditorSheet";
import { FormStatusBadge } from "@/components/forms/FormStatusBadge";
import { FormsUnsupported } from "@/components/forms/FormsUnsupported";
import { useRetained } from "@/components/forms/use-retained";
import { PageHeader } from "@/components/PageHeader";
import { CopyButton, ErrorState, ListSkeleton } from "@/components/patterns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/contexts/AuthContext";
import { useSite } from "@/contexts/SiteContext";
import { errorMessage } from "@/lib/errors";
import {
  formSubmitUrl,
  formsKey,
  isFormsUnsupported,
  retryUnlessNotFound,
  type FormEditorTab,
} from "@/lib/forms";
import { CAPABILITIES } from "@/lib/rbac";
import { formatRelativeDate, formatTimeAgo } from "@/lib/utils";

export function FormsPage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const { siteSlug, defaultSiteSlug } = useSite();
  const canManage = can(CAPABILITIES.FORM_MANAGE);
  const canReadSubmissions = can(CAPABILITIES.FORM_SUBMISSION_READ);

  const [editor, setEditor] = useState<{ form: Form | null; tab: FormEditorTab } | null>(null);
  const shownEditor = useRetained(editor);
  const [deleting, setDeleting] = useState<Form | null>(null);

  const formsQuery = useQuery({
    queryKey: formsKey(siteSlug),
    queryFn: () => formsApi.list(siteSlug),
    enabled: Boolean(siteSlug),
    retry: retryUnlessNotFound,
  });
  const forms = formsQuery.data?.forms ?? [];
  const unsupported = isFormsUnsupported(formsQuery.error);

  const newFormButton = (
    <Button type="button" onClick={() => setEditor({ form: null, tab: "basics" })}>
      <Plus />
      New Form
    </Button>
  );

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Forms"
        description="Collect submissions from any website or app, and review them here."
        actions={canManage && formsQuery.isSuccess ? newFormButton : undefined}
      />

      {formsQuery.isPending ? (
        <ListSkeleton rows={4} />
      ) : unsupported ? (
        <FormsUnsupported />
      ) : formsQuery.isError && !formsQuery.data ? (
        <ErrorState
          title="Unable to load forms"
          description={errorMessage(formsQuery.error, "Something went wrong loading your forms.")}
          onRetry={() => void formsQuery.refetch()}
          retrying={formsQuery.isFetching}
        />
      ) : forms.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="No forms yet"
          description={
            canManage
              ? "Create a form, then point any HTML form or fetch request at its URL. There are no fields to set up first."
              : "Forms created for this site will appear here."
          }
          action={canManage ? newFormButton : undefined}
        />
      ) : (
        <div className="space-y-4">
          {formsQuery.error ? <FormErrorBanner error={formsQuery.error} title="Unable to refresh forms" /> : null}
          <TableFrame>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Form</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">New</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Last submission</TableHead>
                  <TableHead className="w-24">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {forms.map((form) => {
                  const inboxPath = `/forms/${encodeURIComponent(form.slug)}`;
                  const fresh = form.submissionCounts?.new ?? 0;
                  return (
                    <TableRow key={form.id}>
                      <TableCell className="w-full min-w-48 max-w-0">
                        <div className="space-y-0.5">
                          {canReadSubmissions ? (
                            <Link
                              to={inboxPath}
                              className="block truncate rounded-sm font-medium text-foreground hover:underline"
                              title={form.name}
                            >
                              {form.name}
                            </Link>
                          ) : (
                            <span className="block truncate font-medium text-foreground" title={form.name}>
                              {form.name}
                            </span>
                          )}
                          <span className="block truncate font-mono text-xs text-muted-foreground">{form.slug}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <FormStatusBadge status={form.status} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {fresh > 0 ? (
                          <Badge variant="brand" className="tabular-nums">
                            {fresh.toLocaleString()}
                          </Badge>
                        ) : (
                          <span className="text-faint">0</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {(form.submissionCounts?.total ?? 0).toLocaleString()}
                      </TableCell>
                      <TableCell
                        className="whitespace-nowrap text-muted-foreground"
                        title={form.lastSubmissionAt ? formatRelativeDate(form.lastSubmissionAt) : undefined}
                      >
                        {formatTimeAgo(form.lastSubmissionAt)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-0.5">
                          <CopyButton
                            value={formSubmitUrl({ slug: form.slug, siteSlug, defaultSiteSlug })}
                            label={`Copy submission URL for ${form.name}`}
                            toastMessage="Submission URL copied"
                          />
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost-muted"
                                aria-label={`More actions for ${form.name}`}
                              >
                                <MoreHorizontal />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              {canReadSubmissions ? (
                                <DropdownMenuItem onSelect={() => navigate(inboxPath)}>
                                  <Inbox />
                                  Open Inbox
                                </DropdownMenuItem>
                              ) : null}
                              <DropdownMenuItem onSelect={() => setEditor({ form, tab: "integration" })}>
                                <Code2 />
                                Integration
                              </DropdownMenuItem>
                              {canManage ? (
                                <>
                                  <DropdownMenuItem onSelect={() => setEditor({ form, tab: "basics" })}>
                                    <Settings />
                                    Settings
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    className="text-destructive focus:text-destructive"
                                    onSelect={() => setDeleting(form)}
                                  >
                                    <Trash2 />
                                    Delete
                                  </DropdownMenuItem>
                                </>
                              ) : null}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableFrame>
        </div>
      )}

      <FormEditorSheet
        open={editor !== null}
        onOpenChange={(open) => {
          if (!open) setEditor(null);
        }}
        siteSlug={siteSlug}
        form={shownEditor?.form}
        initialTab={shownEditor?.tab}
        canManage={canManage}
      />
      <DeleteFormDialog form={deleting} siteSlug={siteSlug} onClose={() => setDeleting(null)} />
    </div>
  );
}
