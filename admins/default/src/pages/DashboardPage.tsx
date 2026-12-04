import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BookOpen,
  Bot,
  Boxes,
  FilePlus2,
  FileText,
  Globe,
  ChevronDown,
  Layers,
  LayoutTemplate,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import { ApiError } from "@/api/client";
import { auditApi, healthApi, mediaApi, schemaApi } from "@/api/endpoints";
import type { AuditLog } from "@/api/types";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { ErrorState, ListFrame, SectionHeader, StatusDot, StatusLabel } from "@/components/patterns";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { useSite } from "@/contexts/SiteContext";
import { CAPABILITIES } from "@/lib/rbac";
import { STARTER_BLUEPRINTS, type StarterBlueprint } from "@/lib/schema-meta";
import { describeAuditAction, formatTimeAgo, getInitials } from "@/lib/utils";
import { errorMessage } from "@/lib/errors";

const BLUEPRINT_META: Record<string, { icon: typeof BookOpen; badge: string }> = {
  "editorial-blog": { icon: FileText, badge: "Blog & Articles" },
  "docs-hub": { icon: BookOpen, badge: "Documentation" },
  "company-marketing": { icon: Globe, badge: "Landing Pages" },
};

export function DashboardPage() {
  const { user, can } = useAuth();
  const { site, siteSlug, schema, isLoadingSites, isLoadingSchema, refetchSchema, refetchSites } = useSite();
  const [applyingBlueprintId, setApplyingBlueprintId] = useState<string | null>(null);

  const canManageSchema = can(CAPABILITIES.SCHEMA_MANAGE);
  const canManageAgents = can(CAPABILITIES.API_KEY_MANAGE);
  const canReadMedia = can(CAPABILITIES.MEDIA_READ);
  const canCreateEntry = can(CAPABILITIES.ENTRY_CREATE);
  const canReadAudit = can(CAPABILITIES.AUDIT_READ);

  const healthQuery = useQuery({
    queryKey: ["healthz"],
    queryFn: () => healthApi.healthz(),
    staleTime: 15_000,
    retry: false,
  });

  const mediaQuery = useQuery({
    queryKey: ["dashboard-media-count", siteSlug],
    queryFn: () => mediaApi.list(siteSlug, { limit: 100 }),
    enabled: Boolean(siteSlug) && canReadMedia,
    staleTime: 30_000,
  });

  const recentAuditQuery = useQuery({
    queryKey: ["dashboard-recent-audit", site?.id],
    queryFn: () => auditApi.list({ siteId: site?.id || undefined, limit: 8 }),
    enabled: canReadAudit && Boolean(site?.id),
    staleTime: 30_000,
  });

  const handleApplyBlueprint = async (blueprint: StarterBlueprint) => {
    setApplyingBlueprintId(blueprint.id);
    let created = 0;
    let skipped = 0;
    const errors: string[] = [];

    try {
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

      await Promise.all([refetchSchema(), refetchSites()]);

      if (errors.length > 0) {
        toast.error(`Installed with ${errors.length} issue(s): ${errors[0]}`);
      } else if (created === 0 && skipped > 0) {
        toast.info(`${blueprint.name} is already set up`);
      } else {
        toast.success(`${blueprint.name} installed — your workspace is ready!`);
      }
    } finally {
      setApplyingBlueprintId(null);
    }
  };

  const postTypes = schema?.postTypes ?? [];
  const collections = postTypes.filter((pt) => pt.kind !== "singleton");
  const singletons = postTypes.filter((pt) => pt.kind === "singleton");
  const coverage = schema?.instructionCoverage;
  const coveragePct = Math.round(coverage?.coveragePercent ?? 0);
  const isHealthy = healthQuery.data?.status === "ok" && healthQuery.data?.database === "ok";
  const isPaused = Boolean(site?.agentWritesPaused);
  const mediaCount = mediaQuery.data?.assets?.length ?? 0;
  const mediaHasMore = Boolean(mediaQuery.data?.hasMore);
  const recentLogs = recentAuditQuery.data?.logs ?? [];

  const firstName = (user?.displayName || user?.email?.split("@")[0] || "there").split(/\s+/)[0];
  const isInitialLoading = isLoadingSites || isLoadingSchema;

  // --- Zero-schema onboarding for admins ---
  if (!isInitialLoading && postTypes.length === 0 && canManageSchema) {
    return (
      <>
        <PageHeader
          eyebrow="Get started"
          title={`Set up ${site?.name || "your workspace"}`}
          description="Pick a starter blueprint to create content models, reusable blocks and AI authoring instructions in one step. Every field stays editable."
        />
        <div className="space-y-6">
          <div className="grid gap-3 md:grid-cols-3">
            {STARTER_BLUEPRINTS.map((bp) => {
              const meta = BLUEPRINT_META[bp.id] ?? { icon: Boxes, badge: "Starter" };
              const Icon = meta.icon;
              const isApplying = applyingBlueprintId === bp.id;
              return (
                <section
                  key={bp.id}
                  aria-label={bp.name}
                  className="flex flex-col rounded-lg border border-border bg-card p-5 shadow-card transition-colors hover:border-border-strong"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-muted/40 text-muted-foreground">
                      <Icon className="h-4 w-4" />
                    </div>
                    <Badge variant="neutral">{meta.badge}</Badge>
                  </div>
                  <h2 className="mt-4 text-base font-semibold text-foreground">{bp.name}</h2>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{bp.tagline}</p>

                  <div className="mt-4 flex-1 space-y-2">
                    <p className="text-xs font-medium text-muted-foreground">Includes</p>
                    <div className="flex flex-wrap gap-1.5">
                      {bp.postTypes.map((pt) => (
                        <Badge key={pt.slug} variant="outline">
                          {pt.kind === "singleton" ? pt.singularName : pt.pluralName}
                        </Badge>
                      ))}
                      {bp.components.map((comp) => (
                        <Badge key={comp.slug} variant="neutral">
                          <Layers />
                          {comp.label}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  <Button
                    type="button"
                    className="mt-5 w-full"
                    loading={isApplying}
                    disabled={applyingBlueprintId !== null}
                    onClick={() => handleApplyBlueprint(bp)}
                  >
                    {isApplying ? "Installing…" : "Use this blueprint"}
                  </Button>
                </section>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-border-strong/70 bg-muted/25 px-5 py-4">
            <p className="text-sm text-muted-foreground">
              Prefer a custom structure? Design your own collections and fields from scratch.
            </p>
            <Button variant="outline" asChild>
              <Link to="/schema">
                Build from scratch
                <ArrowRight />
              </Link>
            </Button>
          </div>
        </div>
      </>
    );
  }

  const creatableCollections = canCreateEntry ? collections : [];
  const healthText = healthQuery.isLoading
    ? "Checking API…"
    : isHealthy
      ? "All systems operational"
      : "API connecting";

  return (
    <>
      <PageHeader
        title={`Welcome back, ${firstName}`}
        description={
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              Here&apos;s what&apos;s happening across{" "}
              <span className="font-medium text-foreground">{site?.name || "your site"}</span>.
            </span>
            <StatusLabel
              tone={healthQuery.isLoading ? "neutral" : isHealthy ? "success" : "warning"}
              className="font-normal text-muted-foreground"
            >
              {healthText}
            </StatusLabel>
          </span>
        }
        actions={
          creatableCollections.length === 1 && creatableCollections[0] ? (
            <Button asChild>
              <Link to={`/content/${encodeURIComponent(creatableCollections[0].slug)}/new`}>
                <Plus />
                New {creatableCollections[0].singularName || "Entry"}
              </Link>
            </Button>
          ) : creatableCollections.length > 1 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button>
                  <Plus />
                  New entry
                  <ChevronDown className="-mr-0.5 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-52">
                <DropdownMenuLabel>Create in…</DropdownMenuLabel>
                {creatableCollections.map((pt) => (
                  <DropdownMenuItem key={pt.slug} asChild>
                    <Link to={`/content/${encodeURIComponent(pt.slug)}/new`}>
                      <FileText />
                      {pt.singularName || pt.slug}
                    </Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : undefined
        }
      />

      <div className="space-y-8">
        {/* Status strip */}
        {/* 1px gaps over the border colour draw identical hairlines between every cell at 1, 2 or 4 columns. */}
        <section
          aria-label="Site overview"
          className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border bg-border shadow-card sm:grid-cols-2 lg:grid-cols-4 [&>*]:bg-card"
        >
          <div className="space-y-1.5 p-4">
            <p className="text-sm text-muted-foreground">Content models</p>
            {isInitialLoading ? (
              <Skeleton className="h-7 w-12" />
            ) : (
              <p className="text-2xl font-semibold tabular-nums text-foreground">{postTypes.length}</p>
            )}
            <p className="text-xs text-muted-foreground">
              {collections.length} {collections.length === 1 ? "collection" : "collections"} · {singletons.length}{" "}
              {singletons.length === 1 ? "page" : "pages"}
            </p>
          </div>

          <div className="space-y-1.5 p-4">
            <p className="text-sm text-muted-foreground">Media library</p>
            {!canReadMedia ? (
              <>
                <p className="text-2xl font-semibold text-foreground">—</p>
                <p className="text-xs text-muted-foreground">No media access</p>
              </>
            ) : mediaQuery.isLoading ? (
              <>
                <Skeleton className="h-7 w-12" />
                <Skeleton className="h-3 w-24" />
              </>
            ) : mediaQuery.isError ? (
              <>
                <p className="text-2xl font-semibold text-foreground">—</p>
                <button
                  type="button"
                  onClick={() => void mediaQuery.refetch()}
                  className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  Couldn&apos;t load · Retry
                </button>
              </>
            ) : (
              <>
                <p className="text-2xl font-semibold tabular-nums text-foreground">
                  {mediaHasMore ? `${mediaCount}+` : mediaCount}
                </p>
                <p className="text-xs text-muted-foreground">
                  <Link to="/media" className="underline-offset-4 hover:text-foreground hover:underline">
                    Browse uploaded assets
                  </Link>
                </p>
              </>
            )}
          </div>

          <div className="space-y-1.5 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">AI readiness</p>
              {canManageSchema ? (
                <Link
                  to="/schema"
                  className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  Improve
                </Link>
              ) : null}
            </div>
            {isInitialLoading ? (
              <>
                <Skeleton className="h-7 w-16" />
                <Skeleton className="h-1.5 w-full" />
              </>
            ) : (
              <>
                <p className="text-2xl font-semibold tabular-nums text-foreground">{coveragePct}%</p>
                <Progress value={coveragePct} className="h-1.5" aria-label="Instruction coverage" />
              </>
            )}
          </div>

          <div className="space-y-1.5 p-4">
            <p className="text-sm text-muted-foreground">Agent access</p>
            {isInitialLoading ? (
              <>
                <Skeleton className="h-7 w-20" />
                <Skeleton className="h-3 w-28" />
              </>
            ) : (
              <>
                <p className="flex items-center gap-2 text-2xl font-semibold text-foreground">
                  <StatusDot tone={isPaused ? "warning" : "success"} className="h-2 w-2" />
                  {isPaused ? "Paused" : "Active"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {canManageAgents ? (
                    <Link to="/agents" className="underline-offset-4 hover:text-foreground hover:underline">
                      Manage keys &amp; access
                    </Link>
                  ) : isPaused ? (
                    "Agent writes temporarily paused"
                  ) : (
                    "Connected agents can write"
                  )}
                </p>
              </>
            )}
          </div>
        </section>

        {/* Content models */}
        <section className="space-y-3">
          <SectionHeader
            title="Your content"
            description="Jump into a collection to browse entries or edit a single page."
            actions={
              canManageSchema ? (
                <Button variant="ghost-muted" size="sm" asChild>
                  <Link to="/schema">
                    Manage models
                    <ArrowRight />
                  </Link>
                </Button>
              ) : undefined
            }
          />

          {isInitialLoading ? (
            <ListFrame aria-busy="true" aria-label="Loading content models">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex h-14 items-center gap-3 px-4">
                  <Skeleton className="h-8 w-8 rounded-md" />
                  <div className="space-y-1.5">
                    <Skeleton className="h-3.5 w-32" />
                    <Skeleton className="h-3 w-56 max-w-full" />
                  </div>
                </div>
              ))}
            </ListFrame>
          ) : postTypes.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No content models yet"
              description="An administrator hasn't set up any content collections for this site yet."
            />
          ) : (
            <ListFrame>
              {postTypes.map((pt) => {
                const isSingleton = pt.kind === "singleton";
                const listPath = `/content/${encodeURIComponent(pt.slug)}`;
                const createPath = `/content/${encodeURIComponent(pt.slug)}/new`;
                const Icon = isSingleton ? LayoutTemplate : FileText;
                const name = isSingleton ? pt.singularName || pt.slug : pt.pluralName || pt.slug;
                return (
                  <div
                    key={pt.slug}
                    className="group/row flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/50"
                  >
                    <Link
                      to={listPath}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40 text-muted-foreground">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                          <span className="truncate">{name}</span>
                          <Badge variant="neutral" size="sm" className="hidden sm:inline-flex">
                            {isSingleton ? "Single page" : "Collection"}
                          </Badge>
                        </p>
                        <p className="line-clamp-1 text-xs text-muted-foreground">
                          {pt.instruction || `Manage ${pt.pluralName || pt.slug} for ${site?.name || "this site"}.`}
                        </p>
                      </div>
                    </Link>
                    {!isSingleton && canCreateEntry ? (
                      <Button variant="outline" size="sm" asChild className="shrink-0">
                        <Link to={createPath} aria-label={`New ${pt.singularName || pt.slug}`}>
                          <FilePlus2 />
                          <span className="hidden sm:inline">New</span>
                        </Link>
                      </Button>
                    ) : null}
                    <Link
                      to={listPath}
                      aria-label={isSingleton ? `Edit ${name}` : `Open ${name}`}
                      tabIndex={-1}
                      className="hidden shrink-0 text-faint transition-colors group-hover/row:text-foreground sm:block"
                    >
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                );
              })}
            </ListFrame>
          )}
        </section>

        {/* Recent activity */}
        {canReadAudit ? (
          <section className="space-y-3">
            <SectionHeader
              title="Recent activity"
              description="Latest updates from your team and connected AI agents."
              actions={
                <Button variant="ghost-muted" size="sm" asChild>
                  <Link to="/operations">
                    View full log
                    <ArrowRight />
                  </Link>
                </Button>
              }
            />

            {recentAuditQuery.isLoading ? (
              <ListFrame aria-busy="true" aria-label="Loading activity">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex h-12 items-center gap-3 px-4">
                    <Skeleton className="h-7 w-7 rounded-full" />
                    <Skeleton className="h-3.5 w-64 max-w-[60%]" />
                    <Skeleton className="ml-auto h-3 w-12" />
                  </div>
                ))}
              </ListFrame>
            ) : recentAuditQuery.isError ? (
              <ErrorState
                title="Couldn't load activity"
                description="The audit log is temporarily unavailable."
                onRetry={() => void recentAuditQuery.refetch()}
                retrying={recentAuditQuery.isFetching}
              />
            ) : recentLogs.length === 0 ? (
              <EmptyState size="sm" title="No recent activity" description="Changes made by your team and agents will show up here." />
            ) : (
              <ListFrame>
                {recentLogs.map((log: AuditLog) => {
                  const actorLabel = log.actorName || (log.actorKind === "system" ? "System" : log.actorId);
                  const sentence = describeAuditAction(log.action, log.resourceType);
                  const isAgent = log.actorKind === "api_key" || log.actorKind === "mcp";
                  return (
                    <div key={log.id} className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm">
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar className="h-7 w-7">
                          <AvatarFallback className="text-2xs">
                            {isAgent ? <Bot className="h-3.5 w-3.5" /> : getInitials(actorLabel)}
                          </AvatarFallback>
                        </Avatar>
                        <p className="truncate text-sm text-muted-foreground">
                          <span className="font-medium text-foreground">{actorLabel}</span> {sentence}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground" title={log.createdAt}>
                        {formatTimeAgo(log.createdAt)}
                      </span>
                    </div>
                  );
                })}
              </ListFrame>
            )}
          </section>
        ) : null}
      </div>
    </>
  );
}
