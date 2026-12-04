import type { ComponentPropsWithRef } from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { cn } from "@/lib/utils";

export const Tabs = TabsPrimitive.Root;

/**
 * Two tab styles:
 *  - `segmented` (default): compact pill switcher for in-panel views (dialogs, inspectors, filters).
 *  - `underline`: page-level section navigation (Settings, Webhooks & Logs, Team…). Place it
 *    directly under the PageHeader; it draws its own hairline baseline.
 */
export function TabsList({
  className,
  variant = "segmented",
  ...props
}: ComponentPropsWithRef<typeof TabsPrimitive.List> & { variant?: "segmented" | "underline" }) {
  return (
    <TabsPrimitive.List
      data-variant={variant}
      className={cn(
        "group/tabs",
        variant === "segmented" &&
          "inline-flex h-9 max-w-full items-center gap-0.5 overflow-x-auto rounded-md bg-muted p-[3px] text-muted-foreground ring-1 ring-inset ring-border/60 [justify-content:safe_center] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        variant === "underline" &&
          "flex h-11 items-stretch justify-start gap-1 overflow-x-auto border-b border-border text-muted-foreground [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        className,
      )}
      {...props}
    />
  );
}

export function TabsTrigger({ className, ...props }: ComponentPropsWithRef<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        "inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap text-sm font-medium outline-none transition-[color,background-color,box-shadow] duration-150 ease-snappy",
        "disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
        "focus-visible:ring-2 focus-visible:ring-ring/60",
        // segmented
        "group-data-[variant=segmented]/tabs:h-[30px] group-data-[variant=segmented]/tabs:rounded-[5px] group-data-[variant=segmented]/tabs:px-3",
        "group-data-[variant=segmented]/tabs:hover:text-foreground",
        "group-data-[variant=segmented]/tabs:data-[state=active]:bg-segment-active group-data-[variant=segmented]/tabs:data-[state=active]:text-foreground group-data-[variant=segmented]/tabs:data-[state=active]:shadow-segment",
        // underline
        "group-data-[variant=underline]/tabs:relative group-data-[variant=underline]/tabs:-mb-px group-data-[variant=underline]/tabs:rounded-none group-data-[variant=underline]/tabs:px-3 group-data-[variant=underline]/tabs:focus-visible:ring-inset",
        "group-data-[variant=underline]/tabs:hover:text-foreground",
        "group-data-[variant=underline]/tabs:after:absolute group-data-[variant=underline]/tabs:after:inset-x-1.5 group-data-[variant=underline]/tabs:after:bottom-0 group-data-[variant=underline]/tabs:after:h-0.5 group-data-[variant=underline]/tabs:after:rounded-full group-data-[variant=underline]/tabs:after:bg-transparent group-data-[variant=underline]/tabs:after:transition-colors",
        "group-data-[variant=underline]/tabs:data-[state=active]:text-foreground group-data-[variant=underline]/tabs:data-[state=active]:after:bg-foreground",
        className,
      )}
      {...props}
    />
  );
}

/**
 * Tab panel. Panels here always contain their own focusable controls, so the panel itself
 * is not a tab stop (keyboard users land on the first field) and draws no focus ring.
 * Pass `tabIndex={0}` for a panel with no focusable content.
 */
export function TabsContent({
  className,
  tabIndex = -1,
  ...props
}: ComponentPropsWithRef<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      tabIndex={tabIndex}
      className={cn(
        "mt-4 outline-none data-[state=active]:animate-in data-[state=active]:fade-in-0 data-[state=active]:duration-150",
        tabIndex >= 0
          ? "focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          : "focus-visible:ring-0 focus-visible:ring-offset-0",
        className,
      )}
      {...props}
    />
  );
}

/** Small count chip inside a tab trigger (e.g. "Members 4"). */
export function TabsCount({ className, ...props }: ComponentPropsWithRef<"span">) {
  return (
    <span
      className={cn(
        "rounded-sm bg-foreground/[0.06] px-1.5 text-2xs font-medium tabular-nums text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}
