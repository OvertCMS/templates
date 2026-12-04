import { useId, type ComponentPropsWithRef, type ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/**
 * Form field scaffolding. Keeps label → control → hint/error spacing identical
 * everywhere and wires `htmlFor` / `aria-describedby` for accessibility.
 *
 *   <Field label="Slug" htmlFor="slug" description="Used in URLs." error={err}>
 *     <Input id="slug" … />
 *   </Field>
 *
 * Pass `orientation="horizontal"` for switch/checkbox rows (label left, control right).
 */
export function Field({
  label,
  htmlFor,
  description,
  error,
  required,
  optional,
  trailing,
  orientation = "vertical",
  className,
  children,
}: {
  label?: ReactNode;
  htmlFor?: string;
  description?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  optional?: boolean;
  /** Extra content aligned to the right of the label (char counters, links). */
  trailing?: ReactNode;
  orientation?: "vertical" | "horizontal";
  className?: string;
  children: ReactNode;
}) {
  const autoId = useId();
  const descId = description ? `${htmlFor ?? autoId}-description` : undefined;
  const errId = error ? `${htmlFor ?? autoId}-error` : undefined;

  if (orientation === "horizontal") {
    return (
      <div className={cn("flex items-start justify-between gap-6", className)}>
        <div className="min-w-0 space-y-0.5">
          {label ? (
            <Label htmlFor={htmlFor} className="leading-5">
              {label}
              {required ? <span className="text-destructive">*</span> : null}
            </Label>
          ) : null}
          {description ? (
            <p id={descId} className="text-sm text-muted-foreground">
              {description}
            </p>
          ) : null}
          {error ? (
            <p id={errId} role="alert" className="text-xs font-medium text-destructive">
              {error}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center pt-0.5">{children}</div>
      </div>
    );
  }

  return (
    <div className={cn("grid min-w-0 grid-cols-1 content-start gap-1.5", className)}>
      {label || trailing ? (
        <div className="flex min-h-5 items-center justify-between gap-2">
          {label ? (
            <Label htmlFor={htmlFor}>
              {label}
              {required ? (
                <span className="text-destructive" aria-hidden="true">
                  *
                </span>
              ) : null}
              {optional ? <span className="font-normal text-faint">Optional</span> : null}
            </Label>
          ) : (
            <span />
          )}
          {trailing ? <div className="text-xs text-faint">{trailing}</div> : null}
        </div>
      ) : null}
      {children}
      {description && !error ? (
        <p id={descId} className="text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      ) : null}
      {error ? (
        <p id={errId} role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Vertical stack of fields with consistent rhythm. */
export function FieldGroup({ className, ...props }: ComponentPropsWithRef<"div">) {
  return <div className={cn("grid min-w-0 grid-cols-1 gap-5", className)} {...props} />;
}

/** Helper text under a control when not using <Field>. */
export function FieldDescription({ className, ...props }: ComponentPropsWithRef<"p">) {
  return <p className={cn("text-xs leading-relaxed text-muted-foreground", className)} {...props} />;
}

/** Semantic fieldset with a quiet legend — groups related fields inside a form. */
export function FieldSet({
  legend,
  description,
  className,
  children,
  ...props
}: ComponentPropsWithRef<"fieldset"> & { legend?: ReactNode; description?: ReactNode }) {
  return (
    <fieldset className={cn("grid min-w-0 grid-cols-1 gap-4", className)} {...props}>
      {legend ? (
        <div className="space-y-0.5">
          <legend className="text-base font-semibold text-foreground">{legend}</legend>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        </div>
      ) : null}
      {children}
    </fieldset>
  );
}
