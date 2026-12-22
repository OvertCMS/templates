import type { FormStatus, FormSubmissionStatus } from "@/api/types";
import { Badge, type BadgeProps } from "@/components/ui/badge";

export const FORM_STATUS_META: Record<
  FormStatus,
  { label: string; variant: NonNullable<BadgeProps["variant"]>; description: string }
> = {
  active: { label: "Active", variant: "success", description: "Accepts submissions." },
  paused: { label: "Paused", variant: "warning", description: "Temporarily turns submissions away." },
  closed: { label: "Closed", variant: "neutral", description: "No longer accepts submissions." },
};

export const SUBMISSION_STATUS_META: Record<
  FormSubmissionStatus,
  { label: string; variant: NonNullable<BadgeProps["variant"]> }
> = {
  new: { label: "New", variant: "brand" },
  read: { label: "Read", variant: "neutral" },
  archived: { label: "Archived", variant: "outline" },
  spam: { label: "Spam", variant: "warning" },
};

export function FormStatusBadge({ status }: { status: FormStatus }) {
  const meta = FORM_STATUS_META[status] ?? FORM_STATUS_META.closed;
  return (
    <Badge variant={meta.variant} dot>
      {meta.label}
    </Badge>
  );
}

export function SubmissionStatusBadge({ status }: { status: FormSubmissionStatus }) {
  const meta = SUBMISSION_STATUS_META[status] ?? SUBMISSION_STATUS_META.read;
  return (
    <Badge variant={meta.variant} dot={status === "new"}>
      {meta.label}
    </Badge>
  );
}
