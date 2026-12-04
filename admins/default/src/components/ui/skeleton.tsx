import type { ComponentPropsWithRef } from "react";
import { cn } from "@/lib/utils";

export function Skeleton({ className, ...props }: ComponentPropsWithRef<"div">) {
  return (
    <div
      aria-hidden="true"
      className={cn("skeleton-shimmer animate-shimmer rounded-md", className)}
      {...props}
    />
  );
}
