import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { Boxes, Pencil, Trash2 } from "lucide-react";
import type { Component } from "@/api/types";
import { Button } from "@/components/ui/button";
import { SimpleTooltip, TooltipProvider } from "@/components/ui/tooltip";
import { Code } from "@/components/patterns";
import { cn } from "@/lib/utils";

export interface CmsBlockExtensionOptions {
  components: Component[];
  readOnly?: boolean;
  onEditBlock?: (pos: number, type: string, props: Record<string, unknown>) => void;
}

function summarizePropValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") {
    const clean = value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    return clean.length > 60 ? `${clean.slice(0, 60)}…` : clean;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    return `${value.length} item${value.length === 1 ? "" : "s"}`;
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if (typeof obj.assetId === "string") {
      return obj.alt ? `Image: ${String(obj.alt)}` : "Media asset";
    }
    const keys = Object.keys(obj);
    return keys.slice(0, 3).join(", ") + (keys.length > 3 ? "…" : "");
  }
  return "";
}

/**
 * `<cms-block>` embed rendered inside prose as a calm card:
 * header (icon tile · label · slug chip · actions) over a compact props preview.
 */
export function CmsBlockNodeView({ node, deleteNode, getPos, extension, selected }: NodeViewProps) {
  const options = extension.options as CmsBlockExtensionOptions;
  const blockType = String(node.attrs.type ?? "");
  const propsObj: Record<string, unknown> =
    node.attrs.props && typeof node.attrs.props === "object" && !Array.isArray(node.attrs.props)
      ? (node.attrs.props as Record<string, unknown>)
      : {};

  const component = options.components?.find((c) => c.slug === blockType);
  const propEntries = Object.entries(propsObj).filter(([, v]) => v !== undefined && v !== null && v !== "");
  const previewEntries = propEntries
    .map(([key, val]) => ({
      key,
      summary: summarizePropValue(val),
      label: component?.fields?.find((f) => f.key === key)?.label || key,
    }))
    .filter((entry) => entry.summary);
  const displayLabel = component?.label || blockType || "Block";

  const handleEdit = () => {
    if (options.readOnly || !options.onEditBlock) return;
    const pos = typeof getPos === "function" ? getPos() : undefined;
    if (typeof pos === "number") {
      options.onEditBlock(pos, blockType, propsObj);
    }
  };

  return (
    <NodeViewWrapper
      as="div"
      data-cms-block-card={blockType}
      contentEditable={false}
      className={cn(
        "group/block rounded-lg border bg-card shadow-card transition-[border-color,box-shadow] duration-150 ease-snappy",
        "border-border hover:border-border-strong",
        // Only show the selection ring while the editor itself has focus.
        selected &&
          "[.ProseMirror-focused_&]:border-brand/60 [.ProseMirror-focused_&]:ring-2 [.ProseMirror-focused_&]:ring-brand/25",
      )}
    >
      <TooltipProvider>
        <div className="flex items-center justify-between gap-3 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-muted/60 text-muted-foreground">
              <Boxes className="h-3.5 w-3.5" />
            </span>
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="truncate text-sm font-medium text-foreground">{displayLabel}</span>
              <Code>{blockType || "block"}</Code>
            </div>
          </div>

          {!options.readOnly && (
            <div
              className={cn(
                "flex shrink-0 items-center gap-0.5 transition-opacity duration-150",
                "sm:opacity-0 sm:group-hover/block:opacity-100 sm:focus-within:opacity-100",
                selected && "sm:opacity-100",
              )}
            >
              <SimpleTooltip content="Edit block">
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost-muted"
                  onClick={handleEdit}
                  aria-label={`Edit ${blockType} block`}
                >
                  <Pencil />
                </Button>
              </SimpleTooltip>
              <SimpleTooltip content="Remove block">
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost-muted"
                  className="hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => deleteNode()}
                  aria-label={`Remove ${blockType} block`}
                >
                  <Trash2 />
                </Button>
              </SimpleTooltip>
            </div>
          )}
        </div>
      </TooltipProvider>

      <div className="border-t border-border bg-muted/30 px-3 py-2">
        {previewEntries.length > 0 ? (
          <dl className="flex flex-wrap gap-x-4 gap-y-1">
            {previewEntries.slice(0, 6).map(({ key, label, summary }) => (
              <div key={key} className="flex min-w-0 max-w-full items-baseline gap-1.5 text-xs">
                <dt className="shrink-0 text-faint">{label}</dt>
                <dd className="min-w-0 max-w-[16rem] truncate text-muted-foreground">{summary}</dd>
              </div>
            ))}
            {previewEntries.length > 6 && (
              <span className="text-xs text-faint">+{previewEntries.length - 6} more</span>
            )}
          </dl>
        ) : (
          <p className="text-xs text-faint">No properties configured yet.</p>
        )}
      </div>
    </NodeViewWrapper>
  );
}
