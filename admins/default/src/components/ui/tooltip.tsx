import type { ComponentPropsWithRef, ReactNode } from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { cn } from "@/lib/utils";

export function TooltipProvider({
  delayDuration = 350,
  skipDelayDuration = 200,
  ...props
}: ComponentPropsWithRef<typeof TooltipPrimitive.Provider>) {
  return <TooltipPrimitive.Provider delayDuration={delayDuration} skipDelayDuration={skipDelayDuration} {...props} />;
}

export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export function TooltipContent({
  className,
  sideOffset = 6,
  ...props
}: ComponentPropsWithRef<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        sideOffset={sideOffset}
        className={cn(
          "z-[60] max-w-xs overflow-hidden rounded-md border border-transparent bg-foreground px-2.5 py-1.5 text-xs font-medium text-background shadow-popover",
          "dark:border-border dark:bg-popover dark:text-popover-foreground",
          "animate-in fade-in-0 zoom-in-[0.97] data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-[0.97]",
          className,
        )}
        {...props}
      />
    </TooltipPrimitive.Portal>
  );
}

/**
 * Convenience wrapper: `<SimpleTooltip content="Copy" shortcut="⌘C"><Button…/></SimpleTooltip>`.
 * The child must be a focusable element that accepts a ref. Safe to use without an
 * app-level <TooltipProvider>.
 */
export function SimpleTooltip({
  content,
  shortcut,
  side = "top",
  align = "center",
  children,
  disabled,
}: {
  content: ReactNode;
  shortcut?: string;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  children: ReactNode;
  disabled?: boolean;
}) {
  if (disabled || !content) return <>{children}</>;
  // Self-provided so it also works in isolated renders (tests, portals) without an app-level provider.
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent side={side} align={align} className="flex items-center gap-2">
          <span>{content}</span>
          {shortcut ? (
            <kbd className="font-mono text-2xs font-normal opacity-60">{shortcut}</kbd>
          ) : null}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
