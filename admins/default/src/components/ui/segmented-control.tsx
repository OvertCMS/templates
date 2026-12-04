import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  /** Accessible label when `label` is icon-only. */
  ariaLabel?: string;
  disabled?: boolean;
  title?: string;
}

/**
 * Radio-group style toggle for 2–5 mutually exclusive options that are *not* tabs
 * (view mode, editor mode, locale switcher). Arrow keys move selection.
 */
export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  size = "default",
  className,
  "aria-label": ariaLabel,
}: {
  value: T;
  onValueChange: (value: T) => void;
  options: SegmentedOption<T>[];
  size?: "sm" | "default";
  className?: string;
  "aria-label": string;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const enabled = options.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0);
    if (enabled.length === 0) return;
    const pos = enabled.indexOf(index);
    let nextPos = pos;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") nextPos = (pos - 1 + enabled.length) % enabled.length;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") nextPos = (pos + 1) % enabled.length;
    if (event.key === "Home") nextPos = 0;
    if (event.key === "End") nextPos = enabled.length - 1;
    const nextIndex = enabled[nextPos] ?? index;
    const next = options[nextIndex];
    if (next) {
      onValueChange(next.value);
      refs.current[nextIndex]?.focus();
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex items-center gap-0.5 rounded-md bg-muted p-[3px] ring-1 ring-inset ring-border/60",
        size === "sm" ? "h-8" : "h-9",
        className,
      )}
    >
      {options.map((option, index) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={option.ariaLabel}
            title={option.title}
            tabIndex={active ? 0 : -1}
            disabled={option.disabled}
            onClick={() => onValueChange(option.value)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={cn(
              "inline-flex h-full select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[5px] font-medium outline-none transition-[color,background-color,box-shadow] duration-150 ease-snappy",
              "focus-visible:ring-2 focus-visible:ring-ring/60 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
              size === "sm" ? "px-2.5 text-xs" : "px-3 text-sm",
              active
                ? "bg-segment-active text-foreground shadow-segment"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.icon}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
