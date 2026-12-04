import type { ComponentType, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral" | "brand";

const DOT_TONE: Record<StatusTone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
  info: "bg-info",
  brand: "bg-brand",
  neutral: "bg-faint",
};

const TEXT_TONE: Record<StatusTone, string> = {
  success: "text-success",
  warning: "text-warning",
  danger: "text-destructive",
  info: "text-info",
  brand: "text-brand",
  neutral: "text-muted-foreground",
};

/** 6px status dot; `pulse` for live/connected states. */
export function StatusDot({
  tone = "neutral",
  pulse = false,
  className,
  label,
}: {
  tone?: StatusTone;
  pulse?: boolean;
  className?: string;
  /** Accessible label — omit if adjacent text already states the status. */
  label?: string;
}) {
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("relative inline-flex h-1.5 w-1.5 shrink-0 rounded-full", DOT_TONE[tone], className)}
    >
      {pulse ? (
        <span className={cn("absolute inset-0 animate-ping rounded-full opacity-60", DOT_TONE[tone])} />
      ) : null}
    </span>
  );
}

/** Dot + label, e.g. "● Healthy". Use in tables and headers. */
export function StatusLabel({
  tone = "neutral",
  children,
  pulse,
  className,
}: {
  tone?: StatusTone;
  children: ReactNode;
  pulse?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm font-medium text-foreground", className)}>
      <StatusDot tone={tone} pulse={pulse} />
      {children}
    </span>
  );
}

/** Metric tile: quiet label, big tabular value, optional hint/icon. */
export function Stat({
  label,
  value,
  hint,
  icon: Icon,
  tone,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ComponentType<{ className?: string }>;
  tone?: StatusTone;
  className?: string;
}) {
  return (
    <div className={cn("rounded-lg border border-border bg-card p-4 shadow-card", className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{label}</p>
        {Icon ? <Icon className={cn("h-4 w-4 text-faint", tone && TEXT_TONE[tone])} /> : null}
      </div>
      <p className="mt-1.5 text-2xl font-semibold tabular-nums text-foreground">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** Key/value list for metadata panels (`<dl>`). */
export function KeyValueList({
  items,
  className,
  dense = false,
}: {
  items: Array<{ label: ReactNode; value: ReactNode; mono?: boolean; key?: string }>;
  className?: string;
  dense?: boolean;
}) {
  return (
    <dl className={cn("divide-y divide-border text-sm", className)}>
      {items.map((item, idx) => (
        <div
          key={item.key ?? idx}
          className={cn("flex items-start justify-between gap-4", dense ? "py-1.5" : "py-2.5", "first:pt-0 last:pb-0")}
        >
          <dt className="shrink-0 text-muted-foreground">{item.label}</dt>
          <dd
            className={cn(
              "min-w-0 text-right text-foreground",
              item.mono && "break-all font-mono text-xs leading-5",
            )}
          >
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
