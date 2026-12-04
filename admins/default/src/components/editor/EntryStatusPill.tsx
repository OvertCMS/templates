import type { EntryStatus } from "@/api/types";
import { cn } from "@/lib/utils";

const STATUS_CONFIG: Record<EntryStatus, { label: string; dotClass: string; pillClass: string }> = {
  published: {
    label: "Published",
    dotClass: "bg-success",
    pillClass: "border-success/25 bg-success/10 text-success",
  },
  scheduled: {
    label: "Scheduled",
    dotClass: "bg-warning",
    pillClass: "border-warning/30 bg-warning/10 text-warning",
  },
  draft: {
    label: "Draft",
    dotClass: "bg-faint",
    pillClass: "border-border bg-muted text-muted-foreground",
  },
  archived: {
    label: "Archived",
    dotClass: "bg-faint",
    pillClass: "border-border bg-transparent text-faint",
  },
  trashed: {
    label: "Trash",
    dotClass: "bg-destructive",
    pillClass: "border-destructive/25 bg-destructive/10 text-destructive",
  },
};

/** Entry lifecycle status chip. Same tokens everywhere (list, editor, versions). */
export function EntryStatusPill({
  status,
  className,
}: {
  status: EntryStatus;
  className?: string;
}) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.draft;
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full border px-2 text-xs font-medium leading-none",
        cfg.pillClass,
        className,
      )}
    >
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", cfg.dotClass)} aria-hidden="true" />
      {cfg.label}
    </span>
  );
}
