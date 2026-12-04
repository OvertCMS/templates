import type { ComponentPropsWithRef, ReactNode } from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Filter / action bar above lists and tables: search left, filters, actions right.
 * Wraps gracefully on narrow screens.
 */
export function Toolbar({ className, ...props }: ComponentPropsWithRef<"div">) {
  return (
    <div
      role="toolbar"
      className={cn("flex flex-wrap items-center gap-2", className)}
      {...props}
    />
  );
}

export function ToolbarSpacer() {
  return <div className="hidden flex-1 sm:block" />;
}

/** Search field with a leading icon and an inline clear button. */
export function SearchInput({
  value,
  onValueChange,
  placeholder = "Search…",
  className,
  inputClassName,
  "aria-label": ariaLabel,
  shortcut,
  ...props
}: Omit<ComponentPropsWithRef<"input">, "value" | "onChange"> & {
  value: string;
  onValueChange: (value: string) => void;
  inputClassName?: string;
  "aria-label": string;
  shortcut?: ReactNode;
}) {
  return (
    <div className={cn("relative flex w-full items-center sm:w-72", className)}>
      <Search className="pointer-events-none absolute left-3 h-4 w-4 text-faint" aria-hidden="true" />
      <Input
        type="search"
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={cn("pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden", inputClassName)}
        {...props}
      />
      {value ? (
        <button
          type="button"
          onClick={() => onValueChange("")}
          aria-label="Clear search"
          className="absolute right-2 inline-flex h-6 w-6 items-center justify-center rounded-[5px] text-faint transition-colors hover:bg-accent hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      ) : shortcut ? (
        <span className="pointer-events-none absolute right-2">{shortcut}</span>
      ) : null}
    </div>
  );
}
