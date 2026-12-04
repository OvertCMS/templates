import { TriangleAlert } from "lucide-react";
import { ApiError } from "@/api/client";
import type { DriftChange } from "@/api/types";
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
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/lib/errors";

export interface BreakingChangePayload {
  title: string;
  message: string;
  affectedEntriesCount: number;
  breakingChanges: DriftChange[];
  confirmLabel?: string;
}

export function parseBreakingChangeError(err: unknown): BreakingChangePayload | null {
  if (!(err instanceof ApiError)) return null;
  if (err.status !== 409 || err.code !== "breaking_schema_change_confirmation_required") {
    return null;
  }
  const details = err.details ?? {};
  const rawChanges = Array.isArray(details.breakingChanges) ? (details.breakingChanges as DriftChange[]) : [];
  const affectedCount =
    typeof details.affectedEntriesCount === "number" ? details.affectedEntriesCount : 0;

  return {
    title: "This change affects existing content",
    message: errorMessage(err),
    affectedEntriesCount: affectedCount,
    breakingChanges: rawChanges,
  };
}

export function parseInUseConflictError(err: unknown): {
  kind: "component" | "postType";
  slug: string;
  referencedBy: string[];
  message: string;
} | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  if (err.code === "component_in_use") {
    const details = err.details ?? {};
    return {
      kind: "component",
      slug: typeof details.component === "string" ? details.component : "",
      referencedBy: Array.isArray(details.referencedBy) ? (details.referencedBy as string[]) : [],
      message: errorMessage(err),
    };
  }
  if (err.code === "post_type_in_use") {
    const details = err.details ?? {};
    return {
      kind: "postType",
      slug: typeof details.postType === "string" ? details.postType : "",
      referencedBy: Array.isArray(details.referencedBy) ? (details.referencedBy as string[]) : [],
      message: errorMessage(err),
    };
  }
  return null;
}

interface BreakingChangeDialogProps {
  impact: BreakingChangePayload | null;
  pending?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/** `field_made_required` -> `Field made required` */
function humanizeChangeKind(kind: string): string {
  const spaced = kind.replace(/[_-]+/g, " ").trim();
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : "Change";
}

export function BreakingChangeDialog({
  impact,
  pending = false,
  onCancel,
  onConfirm,
}: BreakingChangeDialogProps) {
  const count = impact?.affectedEntriesCount ?? 0;
  return (
    <AlertDialog open={impact !== null} onOpenChange={(open) => !open && !pending && onCancel()}>
      <AlertDialogContent className="max-w-xl">
        <AlertDialogHeader>
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-warning/30 bg-warning/10 text-warning"
            >
              <TriangleAlert className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0 space-y-1">
              <AlertDialogTitle>{impact?.title ?? "Breaking Schema Change"}</AlertDialogTitle>
              <AlertDialogDescription>{impact?.message}</AlertDialogDescription>
            </div>
          </div>
        </AlertDialogHeader>

        {impact && (
          <div className="min-h-0 space-y-4 overflow-y-auto">
            <div className="flex items-center justify-between gap-3 rounded-lg border border-warning/30 bg-warning/[0.07] px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Existing content is affected</p>
                <p className="text-xs text-muted-foreground">
                  These entries may fail validation or lose data until they are updated.
                </p>
              </div>
              <Badge variant={count > 0 ? "warning" : "neutral"} size="lg" className="tabular-nums">
                {`${count} ${count === 1 ? "entry" : "entries"}`}
              </Badge>
            </div>

            {impact.breakingChanges.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">
                  What changes <span className="font-normal tabular-nums text-muted-foreground">({impact.breakingChanges.length})</span>
                </p>
                <ul className="max-h-60 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-muted/30">
                  {impact.breakingChanges.map((change, idx) => (
                    <li key={`${change.field}-${change.kind}-${idx}`} className="space-y-1 px-3.5 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <code className="code-chip">{change.field || "(root)"}</code>
                        <Badge variant="destructive" size="sm">
                          {humanizeChangeKind(change.kind)}
                        </Badge>
                      </div>
                      <p className="text-sm text-foreground">{change.message}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending}
            onClick={(e) => {
              e.preventDefault();
              onConfirm();
            }}
            className={cn(buttonVariants({ variant: "destructive" }))}
          >
            {pending ? "Applying…" : impact?.confirmLabel ?? "Confirm Breaking Change"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
