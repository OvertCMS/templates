import type { ComponentPropsWithRef } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * Badges are quiet by default. Use status variants for state, `outline` for
 * metadata chips (type, slug, scope), `solid` only for counts on dark chrome.
 */
export const badgeVariants = cva(
  "inline-flex h-[22px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[5px] border px-2 text-xs font-medium leading-none transition-colors [&_svg]:size-3.5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "border-border bg-muted text-foreground/80",
        secondary: "border-transparent bg-secondary text-secondary-foreground/80",
        neutral: "border-border bg-muted text-muted-foreground",
        outline: "border-border-strong/80 bg-transparent text-muted-foreground",
        solid: "border-transparent bg-primary text-primary-foreground",
        brand: "border-brand/25 bg-brand/10 text-brand",
        info: "border-info/25 bg-info/10 text-info",
        success: "border-success/25 bg-success/10 text-success",
        warning: "border-warning/30 bg-warning/10 text-warning",
        destructive: "border-destructive/25 bg-destructive/10 text-destructive",
      },
      size: {
        default: "",
        sm: "h-5 px-1.5 text-2xs",
        lg: "h-7 px-2.5 text-sm",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface BadgeProps extends ComponentPropsWithRef<"span">, VariantProps<typeof badgeVariants> {
  /** Prefix with a coloured status dot. */
  dot?: boolean;
}

export function Badge({ className, variant, size, dot, children, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant, size }), className)} {...props}>
      {dot ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}
