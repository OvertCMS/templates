import type { ComponentPropsWithRef } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * Inline callout. Put a 16px lucide icon as the first child; title + description follow.
 * Variants map to semantic status tokens and look right in both themes.
 */
const alertVariants = cva(
  "relative grid w-full grid-cols-[0_1fr] items-start gap-y-0.5 rounded-lg border px-3.5 py-3 text-sm has-[>svg]:grid-cols-[16px_1fr] has-[>svg]:gap-x-2.5 [&>:not(svg)]:col-start-2 [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "border-border bg-card text-foreground [&>svg]:text-muted-foreground",
        info: "border-info/25 bg-info/[0.06] text-foreground [&>svg]:text-info",
        destructive: "border-destructive/30 bg-destructive/[0.06] text-foreground [&>svg]:text-destructive",
        warning: "border-warning/30 bg-warning/[0.07] text-foreground [&>svg]:text-warning",
        success: "border-success/25 bg-success/[0.06] text-foreground [&>svg]:text-success",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface AlertProps extends ComponentPropsWithRef<"div">, VariantProps<typeof alertVariants> {}

export function Alert({ className, variant, ...props }: AlertProps) {
  return <div role="alert" data-variant={variant ?? "default"} className={cn(alertVariants({ variant }), className)} {...props} />;
}

export function AlertTitle({ className, ...props }: ComponentPropsWithRef<"h5">) {
  return (
    <h5
      className={cn("col-start-2 font-medium leading-5 tracking-[-0.005em] text-foreground", className)}
      {...props}
    />
  );
}

export function AlertDescription({ className, ...props }: ComponentPropsWithRef<"div">) {
  return (
    <div
      className={cn("col-start-2 text-sm leading-relaxed text-muted-foreground [&_p]:leading-relaxed", className)}
      {...props}
    />
  );
}
