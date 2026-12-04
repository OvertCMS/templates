import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Compass, KeyRound, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiKeysApi } from "@/api/endpoints";
import type { APIKey } from "@/api/types";
import {
  API_KEY_PRESET_META,
  CreateApiKeyDialog,
  inferKeyEnv,
} from "@/components/agents/CreateApiKeyDialog";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { CodeBlock } from "@/components/patterns/code-block";
import { SettingsSection } from "@/components/patterns/settings-section";
import { StatusLabel } from "@/components/patterns/status";
import { ErrorState, ListSkeleton } from "@/components/patterns/states";
import { Toolbar } from "@/components/patterns/toolbar";
import { useStepUpMfa } from "@/components/StepUpMfaDialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsCount, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSite } from "@/contexts/SiteContext";
import { API_KEY_PRESETS } from "@/lib/rbac";
import { formatRelativeDate, formatTimeAgo } from "@/lib/utils";
import { errorMessage, isCancelled } from "@/lib/errors";

type KeyFilter = "all" | "read_only" | "write";

export function ApiKeysPage() {
  const { siteSlug, schema } = useSite();
  const { withStepUp } = useStepUpMfa();
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [filter, setFilter] = useState<KeyFilter>("all");
  const [revokeTarget, setRevokeTarget] = useState<APIKey | null>(null);

  const keysQuery = useQuery({
    queryKey: ["api-keys", siteSlug],
    queryFn: () => apiKeysApi.list(siteSlug),
    enabled: Boolean(siteSlug),
  });

  const revokeKeyMutation = useMutation({
    mutationFn: (id: string) => withStepUp(() => apiKeysApi.revoke(siteSlug, id)),
    onSuccess: async () => {
      setRevokeTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["api-keys", siteSlug] });
      toast.success("API key revoked");
    },
    onError: (err) => {
      setRevokeTarget(null);
      if (isCancelled(err)) return;
      toast.error(errorMessage(err, "Failed to revoke API key"));
    },
  });

  const allKeys = keysQuery.data?.apiKeys ?? [];
  const readOnlyCount = useMemo(
    () => allKeys.filter((k) => k.preset === "public_read").length,
    [allKeys],
  );
  const writeCount = allKeys.length - readOnlyCount;

  const filteredKeys = useMemo(() => {
    if (filter === "read_only") return allKeys.filter((k) => k.preset === "public_read");
    if (filter === "write") return allKeys.filter((k) => k.preset !== "public_read");
    return allKeys;
  }, [allKeys, filter]);


  const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:8080";
  const postTypes = schema?.postTypes ?? [];
  const sampleCollection =
    postTypes.find((pt) => pt.kind !== "singleton")?.slug || postTypes[0]?.slug || "posts";
  const deliveryBaseUrl = `${origin}/delivery/v1/${sampleCollection}`;
  const authHeaderExample = "Authorization: Bearer <your-api-key>";

  const countBadge = (n: number) => <TabsCount>{n}</TabsCount>;

  return (
    <>
      <PageHeader
        title="API Keys"
        description="Scoped keys for your website, mobile app and external integrations to read content from the Delivery API."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus />
            New API Key
          </Button>
        }
      />

      <div className="space-y-8">
        <Alert>
          <Bot />
          <AlertDescription>
            These are frontend Delivery API keys. Connecting Claude, Cursor or an autonomous writer? Create an agent
            identity under{" "}
            <Link
              to="/agents"
              className="font-medium text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground"
            >
              AI Agents
            </Link>
            .
          </AlertDescription>
        </Alert>

        <section className="space-y-3">
          <Tabs value={filter} onValueChange={(v) => setFilter(v as KeyFilter)}>
            <Toolbar>
              <TabsList aria-label="Filter API keys">
                <TabsTrigger value="all" className="gap-1.5">
                  All Keys
                  {countBadge(allKeys.length)}
                </TabsTrigger>
                <TabsTrigger value="read_only" className="gap-1.5">
                  Frontend / Read Only
                  {countBadge(readOnlyCount)}
                </TabsTrigger>
                <TabsTrigger value="write" className="gap-1.5">
                  Write / Automation
                  {countBadge(writeCount)}
                </TabsTrigger>
              </TabsList>
            </Toolbar>
          </Tabs>

          {keysQuery.isLoading ? (
            <ListSkeleton rows={3} />
          ) : keysQuery.isError ? (
            <ErrorState
              title="Couldn't load API keys"
              description={errorMessage(keysQuery.error)}
              onRetry={() => keysQuery.refetch()}
              retrying={keysQuery.isFetching}
            />
          ) : allKeys.length === 0 ? (
            <EmptyState
              icon={KeyRound}
              title="No API keys yet"
              description="Create a read-only key for your website or mobile app, or a scoped key for external integrations."
              action={
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus />
                  New API Key
                </Button>
              }
            />
          ) : filteredKeys.length === 0 ? (
            <EmptyState
              icon={KeyRound}
              title={filter === "read_only" ? "No frontend read-only keys" : "No write or automation keys"}
              description={
                filter === "read_only"
                  ? "Create a Read Only key to safely fetch published content from your frontend or mobile app."
                  : "Write keys can be created here or from the AI Agents workspace."
              }
              action={
                <>
                  <Button size="sm" variant="outline" onClick={() => setFilter("all")}>
                    Show All Keys
                  </Button>
                  <Button size="sm" onClick={() => setCreateOpen(true)}>
                    <Plus />
                    New API Key
                  </Button>
                </>
              }
            />
          ) : (
            <TableFrame>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Key</TableHead>
                    <TableHead>Scopes</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead>Last used</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-10">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredKeys.map((k) => {
                    const isRevoked = Boolean(k.revokedAt);
                    const isExpired =
                      !isRevoked && Boolean(k.expiresAt && new Date(k.expiresAt).getTime() < Date.now());
                    const env = inferKeyEnv(k.keyPrefix);
                    const presetMeta = API_KEY_PRESET_META[k.preset];
                    const ptEntries = Object.entries(k.allowedPostTypes ?? {});
                    const scopes = k.scopes ?? [];
                    return (
                      <TableRow key={k.id}>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-foreground">{k.name}</span>
                            {env === "test" ? (
                              <Badge variant="neutral" size="sm">
                                test
                              </Badge>
                            ) : null}
                          </div>
                          {ptEntries.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {ptEntries.map(([slug, lvl]) => (
                                <Badge key={slug} variant="outline" size="sm" className="font-mono">
                                  {slug}: {lvl}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <code className="code-chip">{k.keyPrefix}…</code>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1">
                            <Badge variant={presetMeta?.badgeVariant ?? "neutral"}>
                              {presetMeta?.badgeLabel || API_KEY_PRESETS[k.preset]?.label || k.preset}
                            </Badge>
                            {scopes.length > 0 ? (
                              <span
                                className="text-xs text-muted-foreground"
                                title={scopes.join(", ")}
                              >
                                {scopes.length} scopes
                              </span>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell
                          className="whitespace-nowrap text-xs text-muted-foreground"
                          title={formatRelativeDate(k.createdAt)}
                        >
                          {formatTimeAgo(k.createdAt)}
                        </TableCell>
                        <TableCell
                          className="whitespace-nowrap text-xs text-muted-foreground"
                          title={formatRelativeDate(k.lastUsedAt)}
                        >
                          {formatTimeAgo(k.lastUsedAt)}
                        </TableCell>
                        <TableCell>
                          <StatusLabel
                            tone={isRevoked ? "danger" : isExpired ? "warning" : "success"}
                            className="text-xs"
                          >
                            {isRevoked ? "Revoked" : isExpired ? "Expired" : "Active"}
                          </StatusLabel>
                        </TableCell>
                        <TableCell className="text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost-muted" size="icon-sm" aria-label={`Actions for ${k.name}`}>
                                <MoreHorizontal />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                variant="destructive"
                                disabled={isRevoked}
                                onSelect={() => setRevokeTarget(k)}
                              >
                                <Trash2 />
                                Revoke key
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableFrame>
          )}
        </section>

        <SettingsSection
          title="Delivery API quickstart"
          description="Read published content and media from your frontend, mobile app, or edge runtime."
          footerHint={
            <>
              Use a <strong className="font-medium text-foreground">Read Only</strong> key for public apps and
              client-side builds.
            </>
          }
          footer={
            <Button asChild variant="outline" size="sm">
              <Link to="/operations">
                <Compass />
                Open API Explorer
              </Link>
            </Button>
          }
        >
          <div className="grid gap-4 md:grid-cols-2">
            <div className="min-w-0 space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Base endpoint</p>
              <CodeBlock
                code={`GET ${deliveryBaseUrl}`}
                copyLabel="Copy endpoint URL"
                maxHeight="6rem"
              />
            </div>
            <div className="min-w-0 space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Authentication header</p>
              <CodeBlock code={authHeaderExample} copyLabel="Copy authorization header" maxHeight="6rem" />
            </div>
          </div>
        </SettingsSection>
      </div>

      {/* Shared Create API Key Dialog (API Mode) */}
      <CreateApiKeyDialog open={createOpen} onOpenChange={setCreateOpen} mode="api" />

      {/* Revoke Key Confirm */}
      <AlertDialog open={revokeTarget !== null} onOpenChange={(o) => !o && setRevokeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke &ldquo;{revokeTarget?.name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              Any application or integration using{" "}
              <code className="code-chip">{revokeTarget?.keyPrefix}…</code> will lose access immediately. This
              cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => revokeTarget && revokeKeyMutation.mutate(revokeTarget.id)}
              className="bg-destructive-solid text-destructive-foreground hover:bg-destructive-solid/90"
            >
              Revoke Key
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
