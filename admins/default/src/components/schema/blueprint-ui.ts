import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BookOpen, Boxes, FileText, Globe, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { applyStarterBlueprint, type BlueprintInstallResult, type StarterBlueprint } from "@/lib/blueprints";
import { formsKey } from "@/lib/forms";

const META: Record<string, { icon: LucideIcon; badge: string }> = {
  "editorial-blog": { icon: FileText, badge: "Blog & Articles" },
  "docs-hub": { icon: BookOpen, badge: "Documentation" },
  "company-marketing": { icon: Globe, badge: "Landing Pages" },
};

export const blueprintMeta = (id: string) => META[id] ?? { icon: Boxes, badge: "Starter" };

/** What every blueprint sets up besides models, blocks and forms, in the words both cards use. */
export const BLUEPRINT_SETUP = [
  {
    id: "visibility",
    label: "SEO & AI visibility",
    detail: "Sitemap, llms.txt and per-model rules. Your own settings are kept.",
  },
  {
    id: "instructions",
    label: "AI instructions",
    detail: "Writing guidance for the site, every model, block and field.",
  },
] as const;

function reportInstall(blueprint: StarterBlueprint, result: BlueprintInstallResult) {
  const { created, existing, errors, notes } = result;
  const description = notes.length > 0 ? notes.join(" ") : undefined;
  if (errors.length > 0) {
    toast.error(`${blueprint.name}: ${errors.length} ${errors.length === 1 ? "item" : "items"} couldn't be installed`, {
      description: [errors[0], ...notes].join(" "),
    });
  } else if (created.length === 0 && !result.instructionSet && !result.visibilityUpdated) {
    toast.info(`${blueprint.name} is already installed`, { description });
  } else {
    const kept = existing.length > 0 ? `${existing.length} existing ${existing.length === 1 ? "item" : "items"} kept.` : "";
    toast.success(`${blueprint.name} installed`, {
      description: [kept, description].filter(Boolean).join(" ") || undefined,
    });
  }
}

/** Installs a blueprint, refreshes everything it can touch and says what happened. */
export function useBlueprintInstaller(siteSlug: string) {
  const queryClient = useQueryClient();
  const [installingId, setInstallingId] = useState<string | null>(null);

  const install = async (blueprint: StarterBlueprint): Promise<BlueprintInstallResult> => {
    setInstallingId(blueprint.id);
    try {
      const result = await applyStarterBlueprint(siteSlug, blueprint);
      await Promise.all(
        [["sites"], ["site-schema", siteSlug], formsKey(siteSlug), ["visibility", siteSlug], ["visibility-preview", siteSlug]].map(
          (queryKey) => queryClient.invalidateQueries({ queryKey }),
        ),
      );
      reportInstall(blueprint, result);
      return result;
    } finally {
      setInstallingId(null);
    }
  };

  return { install, installingId };
}
