import type { ComponentPropsWithRef } from "react";
import { cn } from "@/lib/utils";

/** Keyboard hint chip: <Kbd>⌘K</Kbd> */
export function Kbd({ className, ...props }: ComponentPropsWithRef<"kbd">) {
  return (
    <kbd
      className={cn(
        "pointer-events-none inline-flex h-5 min-w-5 select-none items-center justify-center gap-0.5 rounded-[4px] border border-border bg-muted px-1.5 font-mono text-2xs font-medium leading-none text-muted-foreground shadow-[inset_0_-1px_0_hsl(var(--border))]",
        className,
      )}
      {...props}
    />
  );
}
