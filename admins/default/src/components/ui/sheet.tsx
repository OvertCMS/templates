import type { ComponentPropsWithRef } from "react";
import * as SheetPrimitive from "@radix-ui/react-dialog";
import { cva, type VariantProps } from "class-variance-authority";
import { X } from "lucide-react";
import { overlayClasses } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export const Sheet = SheetPrimitive.Root;
export const SheetTrigger = SheetPrimitive.Trigger;
export const SheetClose = SheetPrimitive.Close;
export const SheetPortal = SheetPrimitive.Portal;

const sheetContentVariants = cva(
  [
    "fixed z-50 flex flex-col overflow-hidden bg-popover p-0 text-popover-foreground shadow-dialog outline-none focus-visible:ring-0 focus-visible:ring-offset-0",
    "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:duration-300 data-[state=closed]:duration-200 ease-drawer",
  ].join(" "),
  {
    variants: {
      side: {
        right:
          "inset-y-0 right-0 h-full w-full max-w-[30rem] border-l border-border data-[state=closed]:slide-out-to-right-[calc(100%+1rem)] data-[state=open]:slide-in-from-right-[calc(100%+1rem)] sm:inset-y-2 sm:right-2 sm:h-[calc(100%-1rem)] sm:w-[calc(100%-1rem)] sm:rounded-xl sm:border",
        left: "inset-y-0 left-0 h-full w-full max-w-xs border-r border-border data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left",
        top: "inset-x-0 top-0 border-b border-border data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top",
        bottom:
          "inset-x-0 bottom-0 max-h-[90vh] rounded-t-xl border-t border-border data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom",
      },
    },
    defaultVariants: {
      side: "right",
    },
  },
);

export interface SheetContentProps
  extends ComponentPropsWithRef<typeof SheetPrimitive.Content>,
    VariantProps<typeof sheetContentVariants> {
  hideClose?: boolean;
}

/**
 * Slide-over panel. Layout contract:
 *   <SheetHeader/>  48px+ header with title/description and a hairline bottom border
 *   <SheetBody/>    scrolls
 *   <SheetFooter/>  sticky action band
 * On ≥sm screens the right sheet floats 8px from the viewport edge (Linear-style).
 */
export function SheetContent({ side = "right", className, children, hideClose = false, ...props }: SheetContentProps) {
  return (
    <SheetPortal>
      <SheetPrimitive.Overlay className={overlayClasses} />
      <SheetPrimitive.Content className={cn(sheetContentVariants({ side }), className)} {...props}>
        {children}
        {!hideClose ? (
          <SheetPrimitive.Close
            aria-label="Close panel"
            className="absolute right-3.5 top-3.5 inline-flex h-8 w-8 items-center justify-center rounded-md text-faint transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            <X className="h-4 w-4" />
          </SheetPrimitive.Close>
        ) : null}
      </SheetPrimitive.Content>
    </SheetPortal>
  );
}

export function SheetHeader({ className, ...props }: ComponentPropsWithRef<"div">) {
  return (
    <div
      className={cn(
        "flex min-h-[60px] shrink-0 flex-col justify-center gap-0.5 border-b border-border px-6 py-3.5 pr-14 text-left",
        className,
      )}
      {...props}
    />
  );
}

export function SheetBody({ className, ...props }: ComponentPropsWithRef<"div">) {
  return <div className={cn("min-h-0 flex-1 overflow-y-auto px-6 py-6", className)} {...props} />;
}

export function SheetFooter({ className, ...props }: ComponentPropsWithRef<"div">) {
  return (
    <div
      className={cn(
        "flex shrink-0 flex-col-reverse gap-2 border-t border-border bg-muted/50 px-6 py-3.5 sm:flex-row sm:items-center sm:justify-end",
        className,
      )}
      {...props}
    />
  );
}

export function SheetTitle({ className, ...props }: ComponentPropsWithRef<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      className={cn("text-base font-semibold tracking-[-0.01em] text-foreground", className)}
      {...props}
    />
  );
}

export function SheetDescription({
  className,
  ...props
}: ComponentPropsWithRef<typeof SheetPrimitive.Description>) {
  return <SheetPrimitive.Description className={cn("text-sm text-muted-foreground", className)} {...props} />;
}
