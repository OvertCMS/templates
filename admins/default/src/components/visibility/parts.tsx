import type { ReactNode } from "react";
import { Eye, ExternalLink } from "lucide-react";
import type { ModelVisibilityOverview, VisibilityArtifact } from "@/api/types";
import { FormErrorBanner } from "@/components/FormErrorBanner";
import { CopyButton } from "@/components/patterns/copy-button";
import { SaveChangesButton, SectionHeader, UnsavedChangesHint } from "@/components/patterns/settings-section";
import { StatusDot } from "@/components/patterns/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { TableFrame, Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export function modelDisplayName(model: ModelVisibilityOverview): string {
  return (model.kind === "collection" ? model.pluralName : model.singularName) || model.slug;
}

/** Model name + URL pattern, used as the first cell of every per-model table. */
export function ModelNameCell({ model }: { model: ModelVisibilityOverview }) {
  const url = model.urlTemplate.trim();
  return (
    <div className="min-w-0">
      <div className="truncate text-sm font-medium text-foreground">{modelDisplayName(model)}</div>
      <div className={cn("truncate text-2xs", url ? "font-mono text-faint" : "text-faint")}>
        {url || "No URL pattern"}
      </div>
    </div>
  );
}

/** Compact per-model table inside a settings section. */
export function ModelTable({
  label,
  columns,
  children,
}: {
  label: string;
  columns: Array<{ key: string; label: ReactNode; className?: string }>;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-medium text-muted-foreground">{label}</h3>
      <TableFrame className="shadow-none">
        <Table aria-label={label}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {columns.map((c) => (
                <TableHead key={c.key} className={c.className}>
                  {c.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>{children}</TableBody>
        </Table>
      </TableFrame>
    </div>
  );
}

export interface EndpointItem {
  label: string;
  url: string;
  description: string;
  /** `undefined` = always served (no on/off state). */
  enabled?: boolean;
  artifact?: VisibilityArtifact;
}

/** Public URLs served by Core, with copy / open / preview. */
export function EndpointList({
  title,
  description,
  items,
  onPreview,
}: {
  title: string;
  description: string;
  items: EndpointItem[];
  onPreview: (artifact: VisibilityArtifact) => void;
}) {
  return (
    <section className="space-y-3" aria-label={title}>
      <SectionHeader title={title} description={description} />
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card shadow-card">
        {items.map((item) => (
          <li key={item.url} className="flex items-center gap-3 px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate font-mono text-sm font-medium text-foreground">{item.label}</span>
                {item.enabled === false ? (
                  <Badge variant="neutral" size="sm">
                    Off
                  </Badge>
                ) : item.enabled === true ? (
                  <StatusDot tone="success" label="Served" />
                ) : null}
              </div>
              <p className="truncate text-xs text-muted-foreground">
                <span className="hidden sm:inline">{item.description} · </span>
                <span className="font-mono text-faint">{item.url.replace(/^https?:\/\//, "")}</span>
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              {item.artifact ? (
                <SimpleTooltip content="Preview">
                  <Button
                    type="button"
                    variant="ghost-muted"
                    size="icon-sm"
                    aria-label={`Preview ${item.label}`}
                    onClick={() => item.artifact && onPreview(item.artifact)}
                  >
                    <Eye />
                  </Button>
                </SimpleTooltip>
              ) : null}
              <CopyButton value={item.url} label={`Copy ${item.label} URL`} toastMessage="URL copied" size="icon-sm" />
              <SimpleTooltip content="Open in new tab">
                <Button asChild variant="ghost-muted" size="icon-sm">
                  <a href={item.url} target="_blank" rel="noreferrer" aria-label={`Open ${item.label} in a new tab`}>
                    <ExternalLink />
                  </a>
                </Button>
              </SimpleTooltip>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

// --- Per-card save footer ---------------------------------------------------------------------

export interface SectionSave {
  /** The card has edits that differ from what Core last saved. */
  dirty: boolean;
  saving: boolean;
  /** Another card is saving, or this card has a field over its limit. */
  blocked: boolean;
  /** Error from this card's last save attempt. */
  error: unknown;
  label: string;
  onSave: () => void;
}

/** `footer` / `footerHint` props for a `SettingsSection`, matching Site Settings' save pattern. */
export function saveFooter(save: SectionSave, hint?: ReactNode): { footer: ReactNode; footerHint: ReactNode } {
  return {
    footerHint: save.dirty ? <UnsavedChangesHint /> : hint,
    footer: (
      <SaveChangesButton dirty={save.dirty} saving={save.saving} disabled={save.blocked} onClick={save.onSave} />
    ),
  };
}

/** Error banner shown at the top of the card whose save failed. */
export function SaveError({ save }: { save: SectionSave }) {
  if (!save.error) return null;
  return <FormErrorBanner error={save.error} title={`Couldn't save ${save.label}`} />;
}
