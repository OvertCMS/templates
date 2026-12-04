import type { ComponentPropsWithRef, ReactNode } from "react";
import { Save } from "lucide-react";
import { StatusDot } from "@/components/patterns/status";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Vercel-style settings card:
 *
 *   ┌──────────────────────────────────────────────┐
 *   │ Title                                [action]│
 *   │ Description                                  │
 *   │                                              │
 *   │ …content…                                    │
 *   ├──────────────────────────────────────────────┤
 *   │ footer hint                     [Save]       │  ← muted band
 *   └──────────────────────────────────────────────┘
 *
 * `tone="danger"` gives a destructive outline for irreversible zones.
 */
export function SettingsSection({
  title,
  description,
  headerAction,
  footer,
  footerHint,
  tone = "default",
  className,
  contentClassName,
  children,
  id,
}: {
  title: ReactNode;
  description?: ReactNode;
  headerAction?: ReactNode;
  /** Right-aligned footer actions (Save, Test…). */
  footer?: ReactNode;
  /** Left-aligned footer helper text. */
  footerHint?: ReactNode;
  tone?: "default" | "danger";
  className?: string;
  contentClassName?: string;
  children?: ReactNode;
  id?: string;
}) {
  return (
    <section
      id={id}
      className={cn(
        "overflow-hidden rounded-lg border bg-card shadow-card",
        tone === "danger" ? "border-destructive/30" : "border-border",
        className,
      )}
    >
      <div className={cn("space-y-5 p-6", contentClassName)}>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-semibold tracking-[-0.01em] text-foreground">{title}</h2>
            {description ? (
              <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{description}</p>
            ) : null}
          </div>
          {headerAction ? <div className="flex shrink-0 items-center gap-2">{headerAction}</div> : null}
        </div>
        {children}
      </div>
      {footer || footerHint ? (
        <div
          className={cn(
            "flex min-h-[60px] flex-col gap-2 border-t px-6 py-3 sm:flex-row sm:items-center sm:justify-between",
            tone === "danger" ? "border-destructive/20 bg-destructive/[0.04]" : "border-border bg-muted/40",
          )}
        >
          <div className="text-sm text-muted-foreground">{footerHint}</div>
          {footer ? <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">{footer}</div> : null}
        </div>
      ) : null}
    </section>
  );
}

/** Heading for a group of content on a page (not a card). */
export function SectionHeader({
  title,
  description,
  actions,
  className,
  as: Heading = "h2",
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  as?: "h2" | "h3";
}) {
  return (
    <div className={cn("flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between sm:gap-4", className)}>
      <div className="min-w-0 space-y-0.5">
        <Heading className="text-base font-semibold tracking-[-0.01em] text-foreground">{title}</Heading>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/**
 * Row inside a settings card / list frame: label + description on the left,
 * control on the right. Stack rows inside a `divide-y` container.
 */
export function SettingRow({
  title,
  description,
  control,
  className,
  htmlFor,
}: {
  title: ReactNode;
  description?: ReactNode;
  control: ReactNode;
  className?: string;
  htmlFor?: string;
}) {
  const TitleTag = htmlFor ? "label" : "div";
  return (
    <div className={cn("flex items-start justify-between gap-6 py-3.5 first:pt-0 last:pb-0", className)}>
      <div className="min-w-0 space-y-0.5">
        <TitleTag htmlFor={htmlFor} className="block text-sm font-medium text-foreground">
          {title}
        </TitleTag>
        {description ? <div className="text-sm leading-relaxed text-muted-foreground">{description}</div> : null}
      </div>
      <div className="flex shrink-0 items-center gap-2 pt-0.5">{control}</div>
    </div>
  );
}

/** Bordered list container with hairline dividers — for item lists that aren't tables. */
export function ListFrame({ className, ...props }: ComponentPropsWithRef<"div">) {
  return (
    <div
      className={cn(
        "divide-y divide-border overflow-hidden rounded-lg border border-border bg-card shadow-card",
        className,
      )}
      {...props}
    />
  );
}

/**
 * Footer save action for a settings card. Disabled until the card has unsaved edits
 * (`dirty`), shows a spinner while saving. Every settings card uses this, so Save behaves
 * the same on Site Settings, Account and Visibility.
 */
export function SaveChangesButton({
  dirty,
  saving,
  disabled,
  onClick,
  type = "button",
  children = "Save Changes",
}: {
  dirty: boolean;
  saving: boolean;
  /** Extra reasons to block saving (another save in flight, invalid fields). */
  disabled?: boolean;
  onClick?: () => void;
  type?: "button" | "submit";
  children?: ReactNode;
}) {
  return (
    <Button type={type} onClick={onClick} loading={saving} disabled={!dirty || disabled}>
      {!saving ? <Save /> : null}
      {saving ? "Saving…" : children}
    </Button>
  );
}

/** Footer hint while a settings card has unsaved edits. */
export function UnsavedChangesHint() {
  return (
    <span className="inline-flex items-center gap-2">
      <StatusDot tone="warning" />
      Unsaved changes
    </span>
  );
}
