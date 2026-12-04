import type { ComponentType, ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** Inline element after the title (status badge, count). */
  badge?: ReactNode;
  /** Right-aligned primary/secondary actions. Primary action goes last. */
  actions?: ReactNode;
  /** Optional 16px icon shown in a quiet tile left of the title. */
  icon?: ComponentType<{ className?: string }>;
  /** Small line above the title (parent section, model kind). */
  eyebrow?: ReactNode;
  /** Content rendered under the header row — typically the page's section `<TabsList>`. */
  children?: ReactNode;
  className?: string;
}

/**
 * Page header — title 22px/600, description 13px muted, actions right.
 * Every top-level page starts with exactly one PageHeader.
 */
export function PageHeader({
  title,
  description,
  badge,
  actions,
  icon: Icon,
  eyebrow,
  children,
  className,
}: PageHeaderProps) {
  return (
    <header className={cn("mb-8 space-y-5", className)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="flex min-w-0 items-start gap-3">
          {Icon ? (
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-card text-muted-foreground shadow-xs">
              <Icon className="h-4 w-4" />
            </div>
          ) : null}
          <div className="min-w-0 space-y-1">
            {eyebrow ? <div className="text-xs font-medium text-muted-foreground">{eyebrow}</div> : null}
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h1 className="truncate text-2xl font-semibold text-foreground">{title}</h1>
              {badge}
            </div>
            {description ? (
              <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{description}</p>
            ) : null}
          </div>
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">{actions}</div>
        ) : null}
      </div>
      {children}
    </header>
  );
}
