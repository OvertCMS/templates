import type { ComponentPropsWithRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Data table. Wrap in <TableFrame> to get the standard bordered, rounded container
 * (Vercel/Linear list look). Rows are 44px tall with 13px text; header is a quiet
 * 36px band in sentence case.
 */
export function TableFrame({ className, ...props }: ComponentPropsWithRef<"div">) {
  return (
    <div
      className={cn("overflow-hidden rounded-lg border border-border bg-card shadow-card", className)}
      {...props}
    />
  );
}

export function Table({ className, containerClassName, ...props }: ComponentPropsWithRef<"table"> & { containerClassName?: string }) {
  return (
    <div className={cn("relative w-full overflow-x-auto", containerClassName)}>
      <table className={cn("w-full caption-bottom border-separate border-spacing-0 text-sm", className)} {...props} />
    </div>
  );
}

export function TableHeader({ className, ...props }: ComponentPropsWithRef<"thead">) {
  return <thead className={cn("[&_th]:border-b [&_th]:border-border", className)} {...props} />;
}

export function TableBody({ className, ...props }: ComponentPropsWithRef<"tbody">) {
  return <tbody className={cn("[&_tr:last-child_td]:border-b-0", className)} {...props} />;
}

export function TableFooter({ className, ...props }: ComponentPropsWithRef<"tfoot">) {
  return (
    <tfoot
      className={cn("bg-muted/40 font-medium [&_td]:border-t [&_td]:border-border", className)}
      {...props}
    />
  );
}

export function TableRow({ className, ...props }: ComponentPropsWithRef<"tr">) {
  return (
    <tr
      className={cn(
        "group/row transition-colors duration-100 hover:bg-muted/50 data-[state=selected]:bg-brand/[0.06]",
        className,
      )}
      {...props}
    />
  );
}

export function TableHead({ className, ...props }: ComponentPropsWithRef<"th">) {
  return (
    <th
      className={cn(
        "h-10 whitespace-nowrap bg-muted/40 px-3.5 text-left align-middle text-xs font-medium text-muted-foreground first:pl-5 last:pr-5 [&:has([role=checkbox])]:w-11 [&:has([role=checkbox])]:pr-0",
        className,
      )}
      {...props}
    />
  );
}

export function TableCell({ className, ...props }: ComponentPropsWithRef<"td">) {
  return (
    <td
      className={cn(
        "h-12 border-b border-border px-3.5 py-2.5 align-middle text-sm first:pl-5 last:pr-5 [&:has([role=checkbox])]:pr-0",
        className,
      )}
      {...props}
    />
  );
}

export function TableCaption({ className, ...props }: ComponentPropsWithRef<"caption">) {
  return <caption className={cn("mt-3 text-sm text-muted-foreground", className)} {...props} />;
}
