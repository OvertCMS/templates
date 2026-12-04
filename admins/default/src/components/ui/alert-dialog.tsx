import type { ComponentPropsWithRef } from "react";
import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { dialogLayerClasses, dialogMotionClasses, overlayClasses } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export const AlertDialog = AlertDialogPrimitive.Root;
export const AlertDialogTrigger = AlertDialogPrimitive.Trigger;
export const AlertDialogPortal = AlertDialogPrimitive.Portal;

export function AlertDialogOverlay({
  className,
  ...props
}: ComponentPropsWithRef<typeof AlertDialogPrimitive.Overlay>) {
  return <AlertDialogPrimitive.Overlay className={cn(overlayClasses, className)} {...props} />;
}

/**
 * Confirmation surface. Same layout contract as DialogContent (p-6, full-bleed
 * footer band). Keep copy short: a title that names the action and a
 * description that names the consequence.
 */
export function AlertDialogContent({
  className,
  ...props
}: ComponentPropsWithRef<typeof AlertDialogPrimitive.Content>) {
  return (
    <AlertDialogPortal>
      <AlertDialogOverlay />
      <div className={dialogLayerClasses}>
        <AlertDialogPrimitive.Content
          className={cn(
            "pointer-events-auto relative flex max-h-[88vh] w-full max-w-md flex-col gap-4 overflow-hidden rounded-xl border border-border bg-popover p-6 text-popover-foreground shadow-dialog outline-none focus-visible:ring-0 focus-visible:ring-offset-0",
            dialogMotionClasses,
            className,
          )}
          {...props}
        />
      </div>
    </AlertDialogPortal>
  );
}

export function AlertDialogHeader({ className, ...props }: ComponentPropsWithRef<"div">) {
  return <div className={cn("flex flex-col gap-1.5 text-left", className)} {...props} />;
}

export function AlertDialogFooter({ className, ...props }: ComponentPropsWithRef<"div">) {
  return (
    <div
      className={cn(
        "-mx-6 -mb-6 mt-1 flex flex-col-reverse gap-2 border-t border-border bg-muted/50 px-6 py-3.5 sm:flex-row sm:items-center sm:justify-end",
        className,
      )}
      {...props}
    />
  );
}

export function AlertDialogTitle({
  className,
  ...props
}: ComponentPropsWithRef<typeof AlertDialogPrimitive.Title>) {
  return (
    <AlertDialogPrimitive.Title
      className={cn("text-md font-semibold leading-6 tracking-[-0.01em] text-foreground", className)}
      {...props}
    />
  );
}

export function AlertDialogDescription({
  className,
  ...props
}: ComponentPropsWithRef<typeof AlertDialogPrimitive.Description>) {
  return (
    <AlertDialogPrimitive.Description
      className={cn("text-sm leading-relaxed text-muted-foreground", className)}
      {...props}
    />
  );
}

export function AlertDialogAction({
  className,
  ...props
}: ComponentPropsWithRef<typeof AlertDialogPrimitive.Action>) {
  return <AlertDialogPrimitive.Action className={cn(buttonVariants(), className)} {...props} />;
}

export function AlertDialogCancel({
  className,
  ...props
}: ComponentPropsWithRef<typeof AlertDialogPrimitive.Cancel>) {
  return <AlertDialogPrimitive.Cancel className={cn(buttonVariants({ variant: "outline" }), className)} {...props} />;
}
