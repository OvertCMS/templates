import type { ComponentPropsWithRef } from "react";
import { cn } from "@/lib/utils";

/**
 * Card — a hairline-bordered surface. Flat by design; avoid nesting cards inside
 * cards (use dividers or `bg-muted/40` wells instead).
 *
 *   <Card>
 *     <CardHeader> <CardTitle/> <CardDescription/> </CardHeader>   (add `divided` for a rule below)
 *     <CardContent/>
 *     <CardFooter/>   full-width muted band with a top hairline (hint left, actions right)
 *   </Card>
 */
export function Card({ className, ...props }: ComponentPropsWithRef<"div">) {
  return (
    <div
      className={cn("rounded-lg border border-border bg-card text-card-foreground shadow-card", className)}
      {...props}
    />
  );
}

export function CardHeader({
  className,
  divided = false,
  ...props
}: ComponentPropsWithRef<"div"> & { divided?: boolean }) {
  return (
    <div
      className={cn("flex flex-col gap-1 p-6", divided && "border-b border-border pb-5", className)}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: ComponentPropsWithRef<"h3">) {
  return (
    <h3
      className={cn("text-base font-semibold leading-6 tracking-[-0.01em] text-foreground", className)}
      {...props}
    />
  );
}

export function CardDescription({ className, ...props }: ComponentPropsWithRef<"p">) {
  return <p className={cn("text-sm leading-relaxed text-muted-foreground", className)} {...props} />;
}

export function CardContent({ className, ...props }: ComponentPropsWithRef<"div">) {
  return <div className={cn("p-6 pt-0", className)} {...props} />;
}

export function CardFooter({ className, ...props }: ComponentPropsWithRef<"div">) {
  return (
    <div
      className={cn(
        "flex min-h-[60px] items-center gap-3 rounded-b-lg border-t border-border bg-muted/40 px-6 py-3 text-sm text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}
