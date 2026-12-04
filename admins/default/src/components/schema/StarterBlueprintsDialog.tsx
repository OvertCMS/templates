import { useState } from "react";
import { BookOpen, Boxes, Check, FileText, Globe, Layers, LayoutTemplate, Sparkles, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { ApiError } from "@/api/client";
import { schemaApi } from "@/api/endpoints";
import { Badge } from "@/components/ui/badge";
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
import { STARTER_BLUEPRINTS, type StarterBlueprint } from "@/lib/schema-meta";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/lib/errors";

interface StarterBlueprintsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  siteSlug: string;
  onApplied: () => Promise<void>;
}

const TEMPLATE_META: Record<string, { icon: LucideIcon; badge: string }> = {
  "editorial-blog": { icon: FileText, badge: "Blog & Articles" },
  "docs-hub": { icon: BookOpen, badge: "Documentation" },
  "company-marketing": { icon: Globe, badge: "Landing Pages" },
};

export function StarterBlueprintsDialog({
  open,
  onOpenChange,
  siteSlug,
  onApplied,
}: StarterBlueprintsDialogProps) {
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string>(STARTER_BLUEPRINTS[0]?.id ?? "");
  const selected = STARTER_BLUEPRINTS.find((bp) => bp.id === selectedId) ?? STARTER_BLUEPRINTS[0];

  const handleApply = async (blueprint: StarterBlueprint) => {
    setApplyingId(blueprint.id);
    let created = 0;
    let skipped = 0;
    const errors: string[] = [];

    try {
      // 1. Create components first so PostTypes can reference them.
      for (const comp of blueprint.components) {
        try {
          await schemaApi.createComponent(siteSlug, comp);
          created++;
        } catch (err) {
          if (err instanceof ApiError && err.status === 409) {
            skipped++;
          } else {
            errors.push(`${comp.label}: ${errorMessage(err, "failed")}`);
          }
        }
      }

      // 2. Create post types in order (e.g. authors before posts).
      for (const pt of blueprint.postTypes) {
        try {
          await schemaApi.createPostType(siteSlug, pt);
          created++;
        } catch (err) {
          if (err instanceof ApiError && err.status === 409) {
            skipped++;
          } else {
            errors.push(`${pt.pluralName}: ${errorMessage(err, "failed")}`);
          }
        }
      }

      await onApplied();

      if (errors.length > 0) {
        toast.error(`Installed with ${errors.length} error(s): ${errors[0]}`);
      } else if (created === 0 && skipped > 0) {
        toast.info(`${blueprint.name} is already installed (${skipped} existing item${skipped === 1 ? "" : "s"} kept)`);
      } else {
        const skipMsg = skipped > 0 ? `, ${skipped} already existed` : "";
        toast.success(`${blueprint.name} installed (${created} created${skipMsg})`);
        onOpenChange(false);
      }
    } finally {
      setApplyingId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !applyingId && onOpenChange(o)}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-muted-foreground" />
            Starter Templates
          </DialogTitle>
          <DialogDescription>
            Install ready-made content models, reusable blocks and AI writing guidelines in one step. Anything you
            already have is kept as is.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-5">
          <div role="radiogroup" aria-label="Starter template" className="grid gap-2.5 sm:grid-cols-3">
            {STARTER_BLUEPRINTS.map((bp) => {
              const meta = TEMPLATE_META[bp.id] ?? { icon: Boxes, badge: "Starter" };
              const Icon = meta.icon;
              const isSelected = selected?.id === bp.id;
              return (
                <button
                  key={bp.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={applyingId !== null}
                  onClick={() => setSelectedId(bp.id)}
                  className={cn(
                    "relative flex flex-col items-start gap-3 rounded-lg border p-3.5 text-left outline-none transition-colors",
                    "focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-not-allowed disabled:opacity-60",
                    isSelected
                      ? "border-foreground bg-accent/60 shadow-card"
                      : "border-border bg-card hover:border-border-strong hover:bg-accent/40",
                  )}
                >
                  <span className="flex w-full items-center justify-between gap-2">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex h-8 w-8 items-center justify-center rounded-md border",
                        isSelected
                          ? "border-foreground bg-foreground text-background"
                          : "border-border bg-muted/60 text-muted-foreground",
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    {isSelected ? (
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-foreground text-background">
                        <Check className="h-3 w-3" />
                      </span>
                    ) : (
                      <Badge variant="neutral" size="sm">
                        {meta.badge}
                      </Badge>
                    )}
                  </span>
                  <span className="space-y-1">
                    <span className="block text-base font-medium text-foreground">{bp.name}</span>
                    <span className="block text-xs leading-relaxed text-muted-foreground">{bp.description}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {selected ? (
            <section aria-label={`${selected.name} contents`} className="rounded-lg bg-muted/40 p-4">
              <p className="text-sm font-medium text-foreground">What gets installed</p>
              <div className="mt-3 grid gap-x-6 gap-y-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Content models ({selected.postTypes.length})
                  </p>
                  <ul className="space-y-1">
                    {selected.postTypes.map((pt) => {
                      const fieldCount = pt.fields?.length ?? 0;
                      return (
                        <li key={pt.slug} className="flex items-center gap-2 text-sm text-foreground">
                          {pt.kind === "singleton" ? (
                            <LayoutTemplate className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          ) : (
                            <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          )}
                          <span className="truncate">{pt.kind === "singleton" ? pt.singularName : pt.pluralName}</span>
                          <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">
                            {fieldCount} {fieldCount === 1 ? "field" : "fields"}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Reusable blocks ({selected.components.length})
                  </p>
                  {selected.components.length === 0 ? (
                    <p className="text-sm text-muted-foreground">None</p>
                  ) : (
                    <ul className="space-y-1">
                      {selected.components.map((c) => (
                        <li key={c.slug} className="flex items-center gap-2 text-sm text-foreground">
                          <Layers className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          <span className="truncate">{c.label}</span>
                          <code className="code-chip ml-auto shrink-0">{c.slug}</code>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>
          ) : null}
        </DialogBody>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={applyingId !== null} onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button
            type="button"
            loading={applyingId !== null}
            disabled={!selected || applyingId !== null}
            onClick={() => selected && handleApply(selected)}
          >
            {applyingId !== null ? "Installing…" : selected ? `Install ${selected.name}` : "Install"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
