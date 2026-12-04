import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/** Inline loading indicator. Pair with visible text or an aria-label. */
export function Spinner({ className, label }: { className?: string; label?: string }) {
  return (
    <Loader2
      className={cn("h-4 w-4 shrink-0 animate-spin text-muted-foreground", className)}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "status" : undefined}
    />
  );
}
