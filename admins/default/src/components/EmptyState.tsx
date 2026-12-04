import type { ComponentType, ReactNode } from "react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon?: ComponentType<{ className?: string }>;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  /**
   * `dashed` — standalone empty area on a page (default).
   * `plain`  — inside an existing frame (table body, card, sheet) — no border.
   */
  variant?: "dashed" | "plain";
  size?: "default" | "sm";
  className?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  variant = "dashed",
  size = "default",
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center",
        variant === "dashed" && "rounded-lg border border-dashed border-border-strong/70 bg-muted/25",
        size === "sm" ? "px-4 py-8" : "px-6 py-14",
        className,
      )}
    >
      {Icon ? (
        <div
          className={cn(
            "mb-3.5 flex items-center justify-center rounded-lg border border-border bg-card text-muted-foreground shadow-xs",
            size === "sm" ? "h-8 w-8" : "h-10 w-10",
          )}
        >
          <Icon className={size === "sm" ? "h-4 w-4" : "h-[18px] w-[18px]"} />
        </div>
      ) : null}
      <h3 className="text-base font-medium text-foreground">{title}</h3>
      {description ? (
        <p className="mt-1 max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</p>
      ) : null}
      {action ? <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{action}</div> : null}
    </div>
  );
}
