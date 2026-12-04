import type { ComponentPropsWithRef, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Shared control surface for text-like inputs (Input, Textarea, SelectTrigger).
 * 32px tall, 6px radius, hairline border that firms on hover, brand focus halo,
 * destructive styling driven by `aria-invalid`.
 */
export const controlClasses = cn(
  "w-full min-w-0 rounded-md border border-input bg-field text-base text-foreground shadow-xs",
  "transition-[border-color,box-shadow,background-color] duration-150 ease-snappy",
  "placeholder:text-faint",
  "hover:border-border-strong",
  "focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/15 focus-visible:ring-offset-0",
  "aria-[invalid=true]:border-destructive/70 aria-[invalid=true]:focus-visible:ring-destructive/15",
  "disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:opacity-70 disabled:hover:border-input",
  "read-only:bg-muted/60 read-only:focus-visible:ring-0",
);

export function Input({ className, type = "text", ...props }: ComponentPropsWithRef<"input">) {
  return (
    <input
      type={type}
      className={cn(
        controlClasses,
        "flex h-9 px-3 py-1 text-sm [color-scheme:light] dark:[color-scheme:dark]",
        "file:mr-2 file:h-full file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

/**
 * Input with leading/trailing adornments (icons, units, kbd hints).
 * The adornments are decorative; keep the accessible name on the <Input>.
 */
export function InputGroup({
  leading,
  trailing,
  className,
  inputClassName,
  ...props
}: ComponentPropsWithRef<"input"> & {
  leading?: ReactNode;
  trailing?: ReactNode;
  inputClassName?: string;
}) {
  return (
    <div className={cn("relative flex w-full items-center", className)}>
      {leading ? (
        <span className="pointer-events-none absolute left-3 flex items-center text-faint [&_svg]:size-4">
          {leading}
        </span>
      ) : null}
      <Input
        className={cn(leading ? "pl-9" : undefined, trailing ? "pr-10" : undefined, inputClassName)}
        {...props}
      />
      {trailing ? (
        <span className="absolute right-2 flex items-center text-faint [&_svg]:size-4">{trailing}</span>
      ) : null}
    </div>
  );
}
