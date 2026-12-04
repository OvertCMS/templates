import type { ReactNode } from "react";
import { CopyButton } from "@/components/patterns/copy-button";
import { cn } from "@/lib/utils";

/**
 * Monospace block for payloads, curl commands, secrets and headers.
 * Header row is optional (title + language + copy).
 */
export function CodeBlock({
  code,
  title,
  language,
  actions,
  copyable = true,
  copyLabel = "Copy code",
  wrap = false,
  maxHeight = "24rem",
  className,
}: {
  code: string;
  title?: ReactNode;
  language?: string;
  actions?: ReactNode;
  copyable?: boolean;
  copyLabel?: string;
  wrap?: boolean;
  maxHeight?: string;
  className?: string;
}) {
  const hasHeader = Boolean(title || language || actions);
  return (
    <div className={cn("group/code relative overflow-hidden rounded-lg border border-border bg-muted/50", className)}>
      {hasHeader ? (
        <div className="flex h-10 items-center justify-between gap-2 border-b border-border bg-muted/60 pl-3.5 pr-2">
          <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-muted-foreground">
            {title ? <span className="truncate">{title}</span> : null}
            {language ? <span className="font-mono text-2xs uppercase tracking-wide text-faint">{language}</span> : null}
          </div>
          <div className="flex items-center gap-1">
            {actions}
            {copyable ? <CopyButton value={code} label={copyLabel} size="icon-xs" /> : null}
          </div>
        </div>
      ) : copyable ? (
        <div className="absolute right-2 top-2 z-10 opacity-0 transition-opacity group-hover/code:opacity-100 group-focus-within/code:opacity-100">
          <CopyButton value={code} label={copyLabel} size="icon-xs" className="bg-background/80 backdrop-blur" />
        </div>
      ) : null}
      <pre
        className={cn(
          "overflow-auto px-4 py-3.5 font-mono text-xs leading-relaxed text-foreground",
          wrap ? "whitespace-pre-wrap break-all" : "whitespace-pre",
        )}
        style={{ maxHeight }}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}

/** Inline monospace chip for ids, slugs, keys and paths. */
export function Code({ children, className }: { children: ReactNode; className?: string }) {
  return <code className={cn("code-chip", className)}>{children}</code>;
}
