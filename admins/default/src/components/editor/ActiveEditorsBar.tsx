import type { CSSProperties } from "react";
import { Eye, Users } from "lucide-react";
import type { EditorPresence } from "@/api/types";
import { StatusDot, type StatusTone } from "@/components/patterns/status";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SimpleTooltip, TooltipProvider } from "@/components/ui/tooltip";
import type { CollabConnectionStatus } from "@/lib/collab-provider";
import { cn } from "@/lib/utils";

export interface ActiveEditorsBarProps {
  editors: EditorPresence[];
  selfUserId?: string;
  status: CollabConnectionStatus;
  className?: string;
}

const MAX_VISIBLE_AVATARS = 3;

function getInitials(name: string, email?: string): string {
  const source = (name || email || "?").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

/** Collaborator colours are user-provided runtime values, applied via inline style only. */
function getSafeColor(color?: string): string {
  if (color && /^#[0-9a-fA-F]{6}$/.test(color)) {
    return color;
  }
  return "#2563EB";
}

function formatActivityLine(editor: EditorPresence): string {
  if (editor.activeField?.trim()) {
    return `Editing ${editor.activeField.trim()}`;
  }
  return "Viewing";
}

function PresenceAvatar({
  editor,
  className,
  style,
}: {
  editor: EditorPresence;
  className?: string;
  style?: CSSProperties;
}) {
  const color = getSafeColor(editor.color);
  return (
    <Avatar className={className} style={{ ["--tw-ring-color" as string]: color, ...style }}>
      {editor.avatarAssetId && (
        <AvatarImage src={`/delivery/v1/media/${encodeURIComponent(editor.avatarAssetId)}`} alt={editor.name} />
      )}
      <AvatarFallback className="text-2xs font-semibold leading-none tracking-tight text-white" style={{ backgroundColor: color }}>
        {getInitials(editor.name, editor.email)}
      </AvatarFallback>
    </Avatar>
  );
}

export function ActiveEditorsBar({ editors, selfUserId, status, className }: ActiveEditorsBarProps) {
  if (status === "disconnected" && editors.length === 0) {
    return null;
  }

  if (editors.length === 0 && status === "connecting") {
    return null;
  }

  // Place other collaborators ahead of self so teammates stay visible in the stack.
  const ordered = [...editors].sort((a, b) => {
    const aIsSelf = selfUserId && a.userId === selfUserId ? 1 : 0;
    const bIsSelf = selfUserId && b.userId === selfUserId ? 1 : 0;
    return aIsSelf - bIsSelf;
  });

  const visible = ordered.slice(0, MAX_VISIBLE_AVATARS);
  const overflowCount = Math.max(0, ordered.length - MAX_VISIBLE_AVATARS);

  const isLive = status === "connected";
  const isReconnecting = status === "reconnecting" || status === "connecting";
  const tone: StatusTone = isLive ? "success" : isReconnecting ? "warning" : "neutral";

  const statusLabel = isLive
    ? "Live"
    : status === "reconnecting"
      ? "Reconnecting…"
      : status === "connecting"
        ? "Connecting…"
        : "Offline";

  const ariaLabel =
    ordered.length > 0
      ? `${ordered.length} active collaborator${ordered.length === 1 ? "" : "s"} (${statusLabel})`
      : `Collaboration status: ${statusLabel}`;

  const tooltip =
    ordered.length > 0
      ? `${ordered.map((e) => (e.userId === selfUserId ? `${e.name} (You)` : e.name)).join(", ")} · ${statusLabel}`
      : statusLabel;

  return (
    <TooltipProvider>
      <Popover>
        <SimpleTooltip content={tooltip} side="bottom">
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={ariaLabel}
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-full px-1 text-xs font-medium text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60",
                className,
              )}
            >
              <StatusDot tone={tone} pulse={isReconnecting} />

              {visible.length > 0 && (
                <span className="flex items-center -space-x-2.5">
                  {visible.map((editor, idx) => (
                    <PresenceAvatar
                      key={editor.userId}
                      editor={editor}
                      className="h-8 w-8 border-2 border-background ring-1"
                      style={{ zIndex: visible.length - idx }}
                    />
                  ))}
                  {overflowCount > 0 && (
                    <span className="relative inline-flex h-8 min-w-8 items-center justify-center rounded-full border-2 border-background bg-muted px-1.5 text-2xs font-semibold text-muted-foreground">
                      +{overflowCount}
                    </span>
                  )}
                </span>
              )}

              {ordered.length >= 2 ? (
                <span className="hidden pr-0.5 xl:inline">{ordered.length} editing</span>
              ) : isReconnecting ? (
                <span className="hidden pr-0.5 xl:inline">{statusLabel}</span>
              ) : null}
            </button>
          </PopoverTrigger>
        </SimpleTooltip>

        <PopoverContent align="end" className="w-80 overflow-hidden p-0">
          <div className="flex items-center justify-between border-b border-border bg-muted/40 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <Users className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-xs font-medium text-foreground">Active collaborators ({ordered.length})</span>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <StatusDot tone={tone} pulse={isReconnecting} />
              {statusLabel}
            </span>
          </div>

          <div className="max-h-72 divide-y divide-border overflow-y-auto">
            {ordered.length === 0 ? (
              <div className="px-3.5 py-5 text-center text-xs text-muted-foreground">
                Connecting to live collaboration session…
              </div>
            ) : (
              ordered.map((editor) => {
                const color = getSafeColor(editor.color);
                const isSelf = Boolean(selfUserId && editor.userId === selfUserId);
                return (
                  <div key={editor.userId} className="flex items-start gap-2.5 px-3.5 py-2.5">
                    <PresenceAvatar editor={editor} className="mt-0.5 h-9 w-9 shrink-0 ring-1" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-foreground">
                          {editor.name || editor.email || "Collaborator"}
                        </span>
                        {isSelf && <span className="text-xs text-muted-foreground">(You)</span>}
                        {editor.role && (
                          <Badge variant="neutral" size="sm" className="capitalize">
                            {editor.role}
                          </Badge>
                        )}
                        {!editor.canEdit && (
                          <Badge variant="outline" size="sm">
                            <Eye />
                            Read-only
                          </Badge>
                        )}
                        {editor.tabs > 1 && (
                          <Badge variant="outline" size="sm" className="font-mono">
                            {editor.tabs} tabs
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: color }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{formatActivityLine(editor)}</span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </PopoverContent>
      </Popover>
    </TooltipProvider>
  );
}
