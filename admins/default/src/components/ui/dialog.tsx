import type { ComponentPropsWithRef } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogPortal = DialogPrimitive.Portal;
export const DialogClose = DialogPrimitive.Close;

/** Shared overlay styling for Dialog, AlertDialog and Sheet. */
export const overlayClasses =
  "fixed inset-0 z-50 bg-overlay/40 backdrop-blur-[2px] dark:bg-overlay/70 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=open]:duration-200 data-[state=closed]:duration-150";

/** Full-screen, click-through layer that centres modal surfaces. */
export const dialogLayerClasses =
  "pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6";

/** Scale/fade from the centre of the surface. */
export const dialogMotionClasses =
  "origin-center data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-[0.98] data-[state=open]:zoom-in-[0.96] data-[state=open]:duration-200 data-[state=closed]:duration-150 ease-snappy";

export function DialogOverlay({
  className,
  ...props
}: ComponentPropsWithRef<typeof DialogPrimitive.Overlay>) {
  return <DialogPrimitive.Overlay className={cn(overlayClasses, className)} {...props} />;
}

/**
 * Dialog surface. Layout contract:
 *   <DialogContent>            p-6, gap-4, max-h 88vh, flex column
 *     <DialogHeader/>          title + description (right padding clears the close button)
 *     <DialogBody/>            scrolls when content is tall (full-bleed scroll area)
 *     <DialogFooter/>          full-bleed band with a hairline top border
 *   </DialogContent>
 * Width: pass `sm:max-w-*` (default max-w-lg).
 */
export function DialogContent({
  className,
  containerClassName,
  children,
  hideClose = false,
  ...props
}: ComponentPropsWithRef<typeof DialogPrimitive.Content> & {
  hideClose?: boolean;
  /** Classes for the full-screen positioning layer (e.g. `items-start pt-[12vh]`). */
  containerClassName?: string;
}) {
  return (
    <DialogPortal>
      <DialogOverlay />
      {/*
        Centre with flexbox rather than translate(-50%,-50%): the enter/exit animations
        animate `transform`, which would otherwise override the centring translate and
        make the dialog fly in from the lower-right.
      */}
      <div className={cn(dialogLayerClasses, containerClassName)}>
        <DialogPrimitive.Content
          className={cn(
            "pointer-events-auto relative flex max-h-[88vh] w-full max-w-lg flex-col gap-4 overflow-hidden rounded-xl border border-border bg-popover p-6 text-popover-foreground shadow-dialog outline-none focus-visible:ring-0 focus-visible:ring-offset-0",
            dialogMotionClasses,
            className,
          )}
          {...props}
        >
          {children}
          {!hideClose ? (
            <DialogPrimitive.Close
              aria-label="Close"
              className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-md text-faint transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          ) : null}
        </DialogPrimitive.Content>
      </div>
    </DialogPortal>
  );
}

export function DialogHeader({ className, ...props }: ComponentPropsWithRef<"div">) {
  return <div className={cn("flex shrink-0 flex-col gap-1 pr-10 text-left", className)} {...props} />;
}

export function DialogBody({ className, ...props }: ComponentPropsWithRef<"div">) {
  return (
    <div
      className={cn("-mx-6 min-h-0 flex-1 overflow-y-auto px-6 py-0.5", className)}
      {...props}
    />
  );
}

export function DialogFooter({ className, ...props }: ComponentPropsWithRef<"div">) {
  return (
    <div
      className={cn(
        "-mx-6 -mb-6 mt-1 flex shrink-0 flex-col-reverse gap-2 border-t border-border bg-muted/50 px-6 py-3.5 sm:flex-row sm:items-center sm:justify-end",
        className,
      )}
      {...props}
    />
  );
}

export function DialogTitle({ className, ...props }: ComponentPropsWithRef<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      className={cn("text-md font-semibold leading-6 tracking-[-0.01em] text-foreground", className)}
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: ComponentPropsWithRef<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn("text-sm leading-relaxed text-muted-foreground", className)}
      {...props}
    />
  );
}
