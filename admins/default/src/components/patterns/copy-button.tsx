import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Copies `value` to the clipboard with a 1.5s check-mark confirmation.
 * Icon-only by default; pass `children` for a labelled button.
 */
export function CopyButton({
  value,
  label = "Copy to clipboard",
  toastMessage,
  className,
  size,
  variant = "ghost-muted",
  children,
  ...props
}: Omit<ButtonProps, "onClick" | "value"> & {
  value: string;
  /** Accessible label (icon-only) — e.g. "Copy API key". */
  label?: string;
  /** Optional toast on success. */
  toastMessage?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (toastMessage) toast.success(toastMessage);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't access the clipboard");
    }
  };

  const icon = copied ? <Check className="text-success" /> : <Copy />;

  return (
    <Button
      type="button"
      variant={variant}
      size={size ?? (children ? "sm" : "icon-sm")}
      aria-label={children ? undefined : label}
      title={children ? undefined : label}
      className={cn(className)}
      onClick={onCopy}
      {...props}
    >
      {icon}
      {children}
    </Button>
  );
}
