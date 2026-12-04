import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Boxes, Check } from "lucide-react";
import type { Component, ValidationIssue } from "@/api/types";
import { DynamicFieldRenderer } from "@/components/editor/DynamicFieldRenderer";
import { Code, SearchInput } from "@/components/patterns";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface CmsBlockDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  components: Component[];
  allowedComponents?: string[];
  siteSlug: string;
  postTypeSlug: string;
  isEditing?: boolean;
  initialType?: string;
  initialProps?: Record<string, unknown>;
  onSave: (type: string, props: Record<string, unknown>) => void;
}

type DialogStep = "pick" | "edit";

export function CmsBlockDialog({
  open,
  onOpenChange,
  components,
  allowedComponents,
  siteSlug,
  postTypeSlug,
  isEditing = false,
  initialType,
  initialProps,
  onSave,
}: CmsBlockDialogProps) {
  const availableComponents = useMemo(() => {
    if (!allowedComponents || allowedComponents.length === 0) {
      return components;
    }
    const allowedSet = new Set(allowedComponents);
    return components.filter((c) => allowedSet.has(c.slug));
  }, [components, allowedComponents]);

  const [selectedSlug, setSelectedSlug] = useState<string>("");
  const [pendingSlug, setPendingSlug] = useState<string>("");
  const [propsData, setPropsData] = useState<Record<string, unknown>>({});
  const [step, setStep] = useState<DialogStep>("edit");
  const [pickerQuery, setPickerQuery] = useState("");

  useEffect(() => {
    if (!open) return;
    if (initialType) {
      setSelectedSlug(initialType);
      setPendingSlug(initialType);
      setPropsData(initialProps ? { ...initialProps } : {});
    } else {
      const first = availableComponents[0]?.slug ?? "";
      setSelectedSlug(first);
      setPendingSlug(first);
      setPropsData({});
    }
  }, [open, initialType, initialProps, availableComponents]);

  // Decide the starting step once per opening: jump straight to the form when the
  // caller already knows which block to edit/insert, otherwise start at the picker.
  useEffect(() => {
    if (!open) return;
    setStep(isEditing || initialType ? "edit" : "pick");
    setPickerQuery("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const activeComponent = useMemo(
    () =>
      availableComponents.find((c) => c.slug === selectedSlug) ??
      components.find((c) => c.slug === selectedSlug) ??
      null,
    [availableComponents, components, selectedSlug],
  );

  const filteredComponents = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return availableComponents;
    return availableComponents.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        (c.instruction ?? "").toLowerCase().includes(q),
    );
  }, [availableComponents, pickerQuery]);

  const handleComponentChange = (slug: string) => {
    setSelectedSlug(slug);
    setPropsData({});
  };

  const handleUseComponent = (slug: string) => {
    if (!slug) return;
    if (slug !== selectedSlug) {
      handleComponentChange(slug);
    }
    setStep("edit");
  };

  const handleFieldChange = (key: string, nextVal: unknown) => {
    setPropsData((prev) => {
      const copy = { ...prev };
      if (nextVal === undefined) {
        delete copy[key];
      } else {
        copy[key] = nextVal;
      }
      return copy;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlug) return;
    const cleaned: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(propsData)) {
      if (v !== undefined) {
        cleaned[k] = v;
      }
    }
    onSave(selectedSlug, cleaned);
    onOpenChange(false);
  };

  const emptyIssues: ValidationIssue[] = [];
  const showPicker = step === "pick" && !isEditing;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {isEditing
              ? `Edit block · ${activeComponent?.label || selectedSlug}`
              : showPicker
                ? "Insert block"
                : `Insert ${activeComponent?.label || "block"}`}
          </DialogTitle>
          <DialogDescription>
            {showPicker
              ? "Choose a reusable component to embed in your content."
              : "Fill out the block properties below to embed it in your content."}
          </DialogDescription>
        </DialogHeader>

        {showPicker ? (
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden">
            <SearchInput
              value={pickerQuery}
              onValueChange={setPickerQuery}
              placeholder="Search components…"
              aria-label="Search components"
              className="sm:w-full"
            />
            <DialogBody className="min-h-[8rem]">
              {availableComponents.length === 0 ? (
                <p className="rounded-md border border-dashed border-border-strong px-4 py-8 text-center text-sm text-muted-foreground">
                  No reusable blocks are allowed in this field.
                </p>
              ) : filteredComponents.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                  No components match “{pickerQuery.trim()}”.
                </p>
              ) : (
                <div
                  role="radiogroup"
                  aria-label="Component"
                  className="divide-y divide-border overflow-hidden rounded-lg border border-border"
                >
                  {filteredComponents.map((comp) => {
                    const isActive = comp.slug === pendingSlug;
                    return (
                      <button
                        key={comp.slug}
                        type="button"
                        role="radio"
                        aria-checked={isActive}
                        onClick={() => setPendingSlug(comp.slug)}
                        onDoubleClick={() => handleUseComponent(comp.slug)}
                        className={cn(
                          "flex w-full items-center gap-3 px-3 py-2.5 text-left outline-none transition-colors",
                          "focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60",
                          isActive ? "bg-accent" : "hover:bg-accent/60",
                        )}
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground">
                          <Boxes className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-sm font-medium text-foreground">{comp.label}</span>
                            <Code>{comp.slug}</Code>
                          </span>
                          {comp.instruction ? (
                            <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                              {comp.instruction}
                            </span>
                          ) : null}
                        </span>
                        {isActive ? <Check className="h-4 w-4 shrink-0 text-foreground" /> : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="button" disabled={!pendingSlug} onClick={() => handleUseComponent(pendingSlug)}>
                Use Component
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col gap-4">
            <DialogBody className="space-y-5">
              {activeComponent ? (
                <>
                  <div className="flex items-start justify-between gap-3 rounded-md bg-muted/50 px-3 py-2.5">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground">
                        <Boxes className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-foreground">{activeComponent.label}</span>
                          <Code>{activeComponent.slug}</Code>
                        </div>
                        {activeComponent.instruction ? (
                          <p className="text-xs text-muted-foreground">{activeComponent.instruction}</p>
                        ) : null}
                      </div>
                    </div>
                    {!isEditing && (
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost-muted"
                        className="shrink-0"
                        onClick={() => {
                          setPendingSlug(selectedSlug);
                          setStep("pick");
                        }}
                      >
                        <ArrowLeft />
                        Change
                      </Button>
                    )}
                  </div>

                  {activeComponent.fields.length === 0 ? (
                    <p className="text-sm text-muted-foreground">This block has no configurable fields.</p>
                  ) : (
                    <div className="space-y-5">
                      {activeComponent.fields.map((field) => (
                        <DynamicFieldRenderer
                          key={field.key}
                          field={field}
                          fieldPath={field.key}
                          value={propsData[field.key]}
                          onChange={(val) => handleFieldChange(field.key, val)}
                          components={components}
                          siteSlug={siteSlug}
                          postTypeSlug={postTypeSlug}
                          issues={emptyIssues}
                          formData={propsData}
                          isTopLevel={false}
                        />
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <p className="rounded-md border border-dashed border-border-strong px-4 py-8 text-center text-sm text-muted-foreground">
                  No reusable blocks are allowed in this field.
                </p>
              )}
            </DialogBody>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!selectedSlug}>
                {isEditing ? "Update Block" : "Insert Block"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
