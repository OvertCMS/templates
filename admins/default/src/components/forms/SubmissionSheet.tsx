import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { formsApi } from "@/api/endpoints";
import type { Form, FormSubmission, FormSubmissionStatus, UpdateFormSubmissionInput } from "@/api/types";
import { FormErrorBanner } from "@/components/FormErrorBanner";
import { SUBMISSION_STATUS_META, SubmissionStatusBadge } from "@/components/forms/FormStatusBadge";
import { useRetained } from "@/components/forms/use-retained";
import { CodeBlock, KeyValueList } from "@/components/patterns";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/lib/errors";
import {
  FORM_LIMITS,
  describeValue,
  formsKey,
  retryUnlessNotFound,
  submissionColumns,
} from "@/lib/forms";
import { cn, formatRelativeDate } from "@/lib/utils";

interface SubmissionSheetProps {
  siteSlug: string;
  form: Form;
  submission: FormSubmission | null;
  canManage: boolean;
  onClose: () => void;
}

const SPAM_REASONS: Record<string, string> = {
  honeypot: "The hidden honeypot field was filled in",
  missing_token: "Sent without the token that proves fill time",
  invalid_token: "Sent with an invalid or expired token",
  too_fast: "Sent faster than the minimum fill time",
};

export function SubmissionSheet(props: SubmissionSheetProps) {
  const guard = useRef<() => boolean>(() => true);
  const shown = useRetained(props.submission);
  return (
    <Sheet
      open={Boolean(props.submission)}
      onOpenChange={(open) => {
        if (!open && guard.current()) props.onClose();
      }}
    >
      <SheetContent className="sm:max-w-xl">
        {shown ? (
          <SubmissionDetail key={shown.id} {...props} submission={shown} guard={guard} />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function SubmittedValue({ value }: { value: unknown }) {
  const v = describeValue(value);
  if (v.kind === "empty") return <span className="text-faint">Empty</span>;
  if (v.kind === "json") return <CodeBlock code={v.text} wrap maxHeight="16rem" copyLabel="Copy JSON" />;
  if (v.kind === "list") {
    return (
      <span className="flex flex-wrap gap-1">
        {v.items.map((item, i) => (
          <Badge key={i} variant="neutral" className="h-auto min-h-[22px] whitespace-normal break-words py-0.5">
            {item}
          </Badge>
        ))}
      </span>
    );
  }
  // Submitted text comes from strangers, so addresses stay plain text rather than links.
  return <span className="whitespace-pre-wrap break-words">{v.text}</span>;
}

function SubmissionDetail({
  siteSlug,
  form,
  submission: initial,
  canManage,
  onClose,
  guard,
}: SubmissionSheetProps & { submission: FormSubmission; guard: React.RefObject<() => boolean> }) {
  const queryClient = useQueryClient();
  const detailKey = ["form-submission", siteSlug, initial.id];
  const detailQuery = useQuery({
    queryKey: detailKey,
    queryFn: async () => (await formsApi.getSubmission(siteSlug, form.id, initial.id)).submission,
    initialData: initial,
    initialDataUpdatedAt: 0,
    retry: retryUnlessNotFound,
  });
  const submission = detailQuery.data;
  const savedNotes = submission.notes ?? "";

  const [notes, setNotes] = useState(savedNotes);
  const [notesSaved, setNotesSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const notesDirty = canManage && notes !== savedNotes;

  // Pick up notes someone else saved, unless this person has started editing.
  const lastSavedNotes = useRef(savedNotes);
  useEffect(() => {
    const previous = lastSavedNotes.current;
    lastSavedNotes.current = savedNotes;
    setNotes((current) => (current === previous ? savedNotes : current));
  }, [savedNotes]);

  const refreshLists = () => {
    void queryClient.invalidateQueries({ queryKey: ["form-submissions", siteSlug] });
    void queryClient.invalidateQueries({ queryKey: formsKey(siteSlug) });
  };

  const updateMutation = useMutation({
    mutationFn: (input: UpdateFormSubmissionInput) =>
      formsApi.updateSubmission(siteSlug, form.id, submission.id, input),
    onSuccess: ({ submission: updated }, input) => {
      queryClient.setQueryData(detailKey, updated);
      if (input.notes !== undefined) {
        setNotes(updated.notes ?? "");
        setNotesSaved(true);
      } else if (input.status) {
        toast.success(`Marked as ${SUBMISSION_STATUS_META[input.status].label.toLowerCase()}`);
      }
      refreshLists();
    },
    onError: (err) => toast.error(errorMessage(err, "Unable to update submission")),
  });
  const deleteMutation = useMutation({
    mutationFn: () => formsApi.deleteSubmission(siteSlug, form.id, submission.id),
    onSuccess: () => {
      toast.success("Submission deleted");
      refreshLists();
      onClose();
    },
  });

  guard.current = () => {
    if (!notesDirty) return true;
    setConfirmDiscard(true);
    return false;
  };

  const columns = submissionColumns(form.fields, Object.keys(submission.data ?? {}).sort());
  const meta = submission.meta ?? {};
  const details: Array<{ label: string; value: string | undefined; mono?: boolean }> = [
    { label: "Received", value: formatRelativeDate(submission.createdAt) },
    { label: "Page", value: meta.pageUrl, mono: true },
    { label: "Origin", value: meta.origin, mono: true },
    { label: "Referrer", value: meta.referer, mono: true },
    { label: "Language", value: meta.locale },
    { label: "Source", value: meta.source },
    { label: "Content type", value: meta.contentType, mono: true },
    { label: "Browser", value: meta.userAgent },
    { label: "IP address", value: submission.rawIp, mono: true },
    { label: "Idempotency key", value: meta.idempotencyKey, mono: true },
    { label: "Submission ID", value: submission.id, mono: true },
  ];

  return (
    <>
      <SheetHeader>
        <SheetTitle>Submission</SheetTitle>
        <SheetDescription className="truncate">
          {form.name}, {formatRelativeDate(submission.createdAt)}
        </SheetDescription>
      </SheetHeader>

      <SheetBody className="relative space-y-8">
        <div className="flex flex-wrap items-center gap-2">
          {canManage ? (
            <Select
              value={submission.status}
              onValueChange={(v) => updateMutation.mutate({ status: v as FormSubmissionStatus })}
              disabled={updateMutation.isPending}
            >
              <SelectTrigger className="w-36" aria-label="Submission status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(SUBMISSION_STATUS_META) as FormSubmissionStatus[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {SUBMISSION_STATUS_META[s].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <SubmissionStatusBadge status={submission.status} />
          )}
          {canManage ? (
            <>
              <Button
                type="button"
                variant="outline"
                aria-pressed={submission.starred}
                disabled={updateMutation.isPending}
                onClick={() => updateMutation.mutate({ starred: !submission.starred })}
              >
                <Star className={cn(submission.starred && "fill-current text-warning")} />
                {submission.starred ? "Starred" : "Star"}
              </Button>
              <Button
                type="button"
                variant="destructive-outline"
                className="ml-auto"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 />
                Delete
              </Button>
            </>
          ) : submission.starred ? (
            <Badge variant="warning">
              <Star className="fill-current" />
              Starred
            </Badge>
          ) : null}
        </div>

        {detailQuery.error ? <FormErrorBanner error={detailQuery.error} title="Unable to refresh submission" /> : null}

        {submission.status === "spam" && meta.spamReason ? (
          <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2.5 text-sm text-foreground">
            Caught as spam: {SPAM_REASONS[meta.spamReason] ?? meta.spamReason.replace(/_/g, " ")}.
          </p>
        ) : null}

        <section aria-label="Submitted fields">
          <dl className="space-y-5">
            {columns.map((col) => (
              <div key={col.key} className="space-y-1">
                <dt className="flex flex-wrap items-baseline gap-x-2 text-xs font-medium text-muted-foreground">
                  {col.label}
                  {col.label !== col.key ? <span className="font-mono text-2xs text-faint">{col.key}</span> : null}
                </dt>
                <dd className="text-sm leading-relaxed text-foreground">
                  <SubmittedValue value={submission.data?.[col.key]} />
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="border-t border-border pt-6">
          <Field
            label="Notes"
            htmlFor="submission-notes"
            description="Only people in this workspace can see notes."
            trailing={canManage ? `${notes.length} / ${FORM_LIMITS.notes}` : undefined}
          >
            <Textarea
              id="submission-notes"
              readOnly={!canManage}
              maxLength={FORM_LIMITS.notes}
              placeholder={canManage ? "Add a note for your team…" : "No notes"}
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                setNotesSaved(false);
              }}
            />
          </Field>
          {canManage ? (
            <div className="mt-3 flex items-center justify-end gap-3">
              <span role="status" className="text-sm text-muted-foreground">
                {notesSaved && !notesDirty ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="h-4 w-4 text-success" />
                    Notes saved
                  </span>
                ) : null}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!notesDirty}
                loading={updateMutation.isPending && updateMutation.variables?.notes !== undefined}
                onClick={() => updateMutation.mutate({ notes })}
              >
                Save Notes
              </Button>
            </div>
          ) : null}
        </section>

        <section className="space-y-4 border-t border-border pt-6">
          <h3 className="text-sm font-medium text-foreground">Details</h3>
          <KeyValueList
            dense
            items={details
              .filter((d) => d.value)
              .map((d) => ({
                key: d.label,
                label: d.label,
                value: <span className="break-words">{d.value}</span>,
                mono: d.mono,
              }))}
          />
        </section>
      </SheetBody>

      <AlertDialog open={confirmDelete} onOpenChange={(open) => !deleteMutation.isPending && setConfirmDelete(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this submission?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes what the visitor sent, along with your notes. It can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <FormErrorBanner error={deleteMutation.error} title="Unable to delete submission" />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>Cancel</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              loading={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate()}
            >
              Delete Submission
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard your note?</AlertDialogTitle>
            <AlertDialogDescription>You have changes to the notes that aren't saved.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep Editing</AlertDialogCancel>
            <AlertDialogAction onClick={onClose}>Discard Note</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
