import type { ComponentPropsWithRef } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Buttons — monochrome primary, quiet secondaries.
 *
 * Heights: xs 28 · sm 32 · default 36 · lg 40 · xl 44 (auth / hero CTAs).
 * Use `variant="outline"` for most secondary actions, `ghost` inside toolbars and
 * rows, `destructive` only for the final confirm of an irreversible action, and
 * `destructive-outline` for the button that *opens* that confirm.
 */
export const buttonVariants = cva(
  [
    "relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium",
    "transition-[color,background-color,border-color,box-shadow,opacity] duration-150 ease-snappy",
    "outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-1 focus-visible:ring-offset-background",
    "disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50",
    "[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  ].join(" "),
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-xs hover:bg-primary/90 active:bg-primary/80",
        brand: "bg-brand text-brand-foreground shadow-xs hover:bg-brand/90 active:bg-brand/85",
        destructive:
          "bg-destructive-solid text-destructive-foreground shadow-xs hover:bg-destructive-solid/90 active:bg-destructive-solid/85",
        "destructive-outline":
          "border border-border-strong bg-background text-destructive shadow-xs hover:border-destructive/40 hover:bg-destructive/[0.06] dark:bg-field",
        outline:
          "border border-border-strong bg-background text-foreground shadow-xs hover:bg-accent active:bg-accent/80 dark:bg-field dark:hover:bg-accent data-[state=open]:bg-accent",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-accent active:bg-accent/80 data-[state=open]:bg-accent",
        ghost:
          "text-foreground hover:bg-accent active:bg-accent/80 data-[state=open]:bg-accent",
        "ghost-muted":
          "text-muted-foreground hover:bg-accent hover:text-foreground active:bg-accent/80 data-[state=open]:bg-accent data-[state=open]:text-foreground",
        link: "h-auto px-0 text-brand underline-offset-4 hover:underline",
      },
      size: {
        xs: "h-7 gap-1.5 rounded-[5px] px-2.5 text-xs [&_svg]:size-3.5",
        sm: "h-8 gap-1.5 px-3 text-sm",
        default: "h-9 px-3.5 text-sm",
        lg: "h-10 px-4 text-base [&_svg]:size-[18px]",
        xl: "h-11 px-5 text-base [&_svg]:size-[18px]",
        icon: "h-9 w-9",
        "icon-xs": "h-7 w-7 rounded-[5px] [&_svg]:size-3.5",
        "icon-sm": "h-8 w-8",
        "icon-lg": "h-10 w-10 [&_svg]:size-[18px]",
      },
    },
    compoundVariants: [{ variant: "link", className: "h-auto px-0" }],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps extends ComponentPropsWithRef<"button">, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Shows a spinner, sets aria-busy and disables the button. Ignored with `asChild`. */
  loading?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  loading = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  if (asChild) {
    return (
      <Slot className={cn(buttonVariants({ variant, size, className }))} {...props}>
        {children}
      </Slot>
    );
  }
  return (
    <button
      className={cn(buttonVariants({ variant, size, className }))}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}
