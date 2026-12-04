import type { ComponentPropsWithRef } from "react";
import { controlClasses } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: ComponentPropsWithRef<"textarea">) {
  return (
    <textarea
      className={cn(
        controlClasses,
        "flex min-h-[96px] px-3 py-2 text-sm leading-relaxed",
        className,
      )}
      {...props}
    />
  );
}
