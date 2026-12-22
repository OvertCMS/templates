import { useState } from "react";
import { Bot, Check, FileText, Globe, Inbox, Layers, LayoutTemplate, Sparkles } from "lucide-react";
import { BLUEPRINT_SETUP, blueprintMeta, useBlueprintInstaller } from "@/components/schema/blueprint-ui";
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
import { STARTER_BLUEPRINTS, type StarterBlueprint } from "@/lib/blueprints";
import { cn } from "@/lib/utils";

interface StarterBlueprintsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  siteSlug: string;
}

export function StarterBlueprintsDialog({
  open,
  onOpenChange,
  siteSlug,
}: StarterBlueprintsDialogProps) {
  const { install, installingId: applyingId } = useBlueprintInstaller(siteSlug);
  const [selectedId, setSelectedId] = useState<string>(STARTER_BLUEPRINTS[0]?.id ?? "");
  const selected = STARTER_BLUEPRINTS.find((bp) => bp.id === selectedId) ?? STARTER_BLUEPRINTS[0];

  const handleApply = async (blueprint: StarterBlueprint) => {
    const { errors } = await install(blueprint);
    if (errors.length === 0) onOpenChange(false);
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
            Install content models, reusable blocks, forms, search settings and AI writing instructions in one step.
            Anything you already have is kept as is.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-5">
          <div role="radiogroup" aria-label="Starter template" className="grid gap-2.5 sm:grid-cols-3">
            {STARTER_BLUEPRINTS.map((bp) => {
              const meta = blueprintMeta(bp.id);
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
                  <ul className="space-y-1">
                    {selected.components.map((c) => (
                      <li key={c.slug} className="flex items-center gap-2 text-sm text-foreground">
                        <Layers className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate">{c.label}</span>
                        <code className="code-chip ml-auto shrink-0">{c.slug}</code>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">Forms ({selected.forms.length})</p>
                  <ul className="space-y-1">
                    {selected.forms.map((form) => (
                      <li key={form.slug} className="flex items-center gap-2 text-sm text-foreground">
                        <Inbox className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate">{form.name}</span>
                        <code className="code-chip ml-auto shrink-0">{form.slug}</code>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">Also set up</p>
                  <ul className="space-y-1.5">
                    {BLUEPRINT_SETUP.map((item) => {
                      const Icon = item.id === "visibility" ? Globe : Bot;
                      return (
                        <li key={item.id} className="flex gap-2 text-sm text-foreground">
                          <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          <span>
                            {item.label}
                            <span className="block text-xs leading-relaxed text-muted-foreground">{item.detail}</span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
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
