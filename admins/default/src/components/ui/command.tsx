import type { ComponentPropsWithRef, ReactNode } from "react";
import { Command as CommandPrimitive } from "cmdk";
import { Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export function Command({ className, ...props }: ComponentPropsWithRef<typeof CommandPrimitive>) {
  return (
    <CommandPrimitive
      className={cn(
        "flex h-full w-full flex-col overflow-hidden rounded-[inherit] bg-popover text-popover-foreground",
        className,
      )}
      {...props}
    />
  );
}

export interface CommandDialogProps extends ComponentPropsWithRef<typeof Dialog> {
  title?: string;
  description?: string;
  footer?: ReactNode;
}

export function CommandDialog({
  title = "Command Palette",
  description = "Search content models, pages, and quick actions.",
  footer,
  children,
  ...props
}: CommandDialogProps) {
  return (
    <Dialog {...props}>
      <DialogContent
        hideClose
        containerClassName="items-start pt-[12vh] sm:pt-[14vh]"
        // Don't bounce focus back to the trigger (e.g. the sidebar Search row) on close —
        // after Esc that would paint a keyboard focus ring on it.
        onCloseAutoFocus={(event) => event.preventDefault()}
        className="max-h-[min(600px,74vh)] gap-0 overflow-hidden p-0 sm:max-w-[640px]"
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">{description}</DialogDescription>
        <Command loop className="[&_[cmdk-group]:not([hidden])_~[cmdk-group]]:pt-0">
          {children}
          {footer ? (
            <div className="flex h-11 shrink-0 items-center gap-4 border-t border-border bg-muted/40 px-4 text-xs text-muted-foreground">
              {footer}
            </div>
          ) : null}
        </Command>
      </DialogContent>
    </Dialog>
  );
}

export function CommandInput({ className, ...props }: ComponentPropsWithRef<typeof CommandPrimitive.Input>) {
  return (
    <div className="flex items-center gap-2.5 border-b border-border px-4" cmdk-input-wrapper="">
      <Search className="h-4 w-4 shrink-0 text-faint" />
      <CommandPrimitive.Input
        className={cn(
          "flex h-14 w-full bg-transparent py-3 text-md text-foreground outline-none placeholder:text-faint focus:ring-0 focus-visible:ring-0 focus-visible:ring-offset-0 disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
        {...props}
      />
    </div>
  );
}

export function CommandList({ className, ...props }: ComponentPropsWithRef<typeof CommandPrimitive.List>) {
  return (
    <CommandPrimitive.List
      className={cn("max-h-[400px] min-h-0 flex-1 scroll-py-2 overflow-y-auto overflow-x-hidden", className)}
      {...props}
    />
  );
}

export function CommandEmpty({ className, ...props }: ComponentPropsWithRef<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      className={cn("py-10 text-center text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export function CommandGroup({ className, ...props }: ComponentPropsWithRef<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      className={cn(
        "overflow-hidden p-1.5 text-foreground [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-faint",
        className,
      )}
      {...props}
    />
  );
}

export function CommandSeparator({ className, ...props }: ComponentPropsWithRef<typeof CommandPrimitive.Separator>) {
  return <CommandPrimitive.Separator className={cn("h-px bg-border", className)} {...props} />;
}

export function CommandItem({ className, ...props }: ComponentPropsWithRef<typeof CommandPrimitive.Item>) {
  return (
    <CommandPrimitive.Item
      className={cn(
        "relative flex h-10 cursor-pointer select-none items-center gap-3 rounded-md px-3 text-base text-foreground outline-none",
        "data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground",
        "[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground data-[selected=true]:[&_svg]:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function CommandShortcut({ className, ...props }: ComponentPropsWithRef<"span">) {
  return <span className={cn("ml-auto text-xs text-faint", className)} {...props} />;
}
