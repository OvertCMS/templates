import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bot,
  KeyRound,
  MoreHorizontal,
  PauseCircle,
  Play,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { apiKeysApi, healthApi, sitesApi } from "@/api/endpoints";
import type { APIKey, MCPToolDefinition } from "@/api/types";
import { API_KEY_PRESET_META, CreateApiKeyDialog } from "@/components/agents/CreateApiKeyDialog";
import { EmptyState } from "@/components/EmptyState";
import { FormErrorBanner } from "@/components/FormErrorBanner";
import { PageHeader } from "@/components/PageHeader";
import { CodeBlock } from "@/components/patterns/code-block";
import { SettingsSection } from "@/components/patterns/settings-section";
import { ListSkeleton } from "@/components/patterns/states";
import { StatusLabel } from "@/components/patterns/status";
import { useStepUpMfa } from "@/components/StepUpMfaDialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsCount, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useSite } from "@/contexts/SiteContext";
import { API_KEY_PRESETS, CAPABILITIES } from "@/lib/rbac";
import { cn, formatRelativeDate, formatTimeAgo } from "@/lib/utils";
import { errorMessage, isCancelled, plainText } from "@/lib/errors";

function formatQuotas(k: APIKey): string {
  const parts: string[] = [];
  if (k.rateLimitRpm > 0) parts.push(`${k.rateLimitRpm} req/min`);
  if (k.dailyWriteCap > 0) parts.push(`${k.dailyWriteCap} writes/day`);
  if (k.dailyMediaBytesCap > 0) {
    const mb = k.dailyMediaBytesCap / (1024 * 1024);
    parts.push(`${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB media/day`);
  }
  return parts.length > 0 ? parts.join(" · ") : "Default limits";
}

export function AgentsPage() {
  const { can } = useAuth();
  const { site, siteSlug, refetchSites } = useSite();
  const { withStepUp } = useStepUpMfa();
  const queryClient = useQueryClient();

  const canManageSite = can(CAPABILITIES.SITE_MANAGE);

  // Kill-switch confirm
  const [confirmKillSwitch, setConfirmKillSwitch] = useState<"pause" | "resume" | null>(null);

  // Create Agent Key dialog
  const [createOpen, setCreateOpen] = useState(false);

  // Revoke confirm
  const [revokeTarget, setRevokeTarget] = useState<APIKey | null>(null);

  // MCP Tester & Prompt state
  const [mcpApiKey, setMcpApiKey] = useState("");
  const [mcpTools, setMcpTools] = useState<MCPToolDefinition[]>([]);
  const [selectedTool, setSelectedTool] = useState("");
  const [mcpArgsJson, setMcpArgsJson] = useState("{}");
  const [mcpResult, setMcpResult] = useState<string | null>(null);
  const [mcpError, setMcpError] = useState<string | null>(null);
  const [mcpBusy, setMcpBusy] = useState(false);

  const keysQuery = useQuery({
    queryKey: ["api-keys", siteSlug],
    queryFn: () => apiKeysApi.list(siteSlug),
    enabled: Boolean(siteSlug),
  });

  const discoveryQuery = useQuery({
    queryKey: ["discovery-doc"],
    queryFn: () => healthApi.discovery(),
    staleTime: 30_000,
  });

  const llmsQuery = useQuery({
    queryKey: ["llms-txt", mcpApiKey],
    queryFn: () => healthApi.llmsTxt(mcpApiKey.trim() || undefined),
    retry: false,
    staleTime: 30_000,
  });

  const agentPromptQuery = useQuery({
    queryKey: ["agent-prompt", mcpApiKey.trim()],
    queryFn: async () => {
      const res = await healthApi.agentPrompt(mcpApiKey.trim(), "markdown");
      return typeof res === "string" ? res : res.prompt;
    },
    enabled: Boolean(mcpApiKey.trim()),
    retry: false,
    staleTime: 30_000,
  });

  const killSwitchMutation = useMutation({
    mutationFn: (action: "pause" | "resume") =>
      action === "pause"
        ? sitesApi.pauseAgentWrites(siteSlug)
        : withStepUp(() => sitesApi.resumeAgentWrites(siteSlug)),
    onSuccess: async (_res, action) => {
      setConfirmKillSwitch(null);
      await refetchSites();
      toast.success(action === "pause" ? "AI agent writes paused" : "AI agent writes resumed");
    },
    onError: (err) => {
      setConfirmKillSwitch(null);
      if (isCancelled(err)) return;
      toast.error(errorMessage(err, "Failed to update agent access"));
    },
  });

  const revokeKeyMutation = useMutation({
    mutationFn: (id: string) => withStepUp(() => apiKeysApi.revoke(siteSlug, id)),
    onSuccess: async () => {
      setRevokeTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["api-keys", siteSlug] });
      toast.success("Agent key revoked");
    },
    onError: (err) => {
      setRevokeTarget(null);
      if (isCancelled(err)) return;
      toast.error(errorMessage(err, "Failed to revoke agent key"));
    },
  });

  const handleLoadMcpTools = async () => {
    if (!mcpApiKey.trim()) {
      setMcpError("Paste a valid API key (ocms_...) to authenticate with /mcp.");
      return;
    }
    setMcpError(null);
    setMcpBusy(true);
    try {
      const res = await healthApi.mcpRpc<{ tools: MCPToolDefinition[] }>(mcpApiKey.trim(), {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
      });
      if (res.error) {
        setMcpError(plainText(res.error.message) ?? "The MCP server returned an error. Check the key's scopes and the tool's arguments.");
        return;
      }
      const list = res.result?.tools ?? [];
      setMcpTools(list);
      if (list[0]) {
        setSelectedTool(list[0].name);
      }
      setMcpResult(JSON.stringify(res, null, 2));
      toast.success(`Loaded ${list.length} MCP tools`);
    } catch (err) {
      setMcpError(errorMessage(err, "MCP request failed"));
    } finally {
      setMcpBusy(false);
    }
  };

  const handleCallMcpTool = async (e: FormEvent) => {
    e.preventDefault();
    if (!mcpApiKey.trim() || !selectedTool) return;
    setMcpError(null);
    let parsedArgs: Record<string, unknown> = {};
    try {
      parsedArgs = mcpArgsJson.trim() ? (JSON.parse(mcpArgsJson) as Record<string, unknown>) : {};
    } catch {
      setMcpError("Arguments must be valid JSON.");
      return;
    }
    setMcpBusy(true);
    try {
      const res = await healthApi.mcpRpc(mcpApiKey.trim(), {
        jsonrpc: "2.0",
        id: Date.now(),
        method: "tools/call",
        params: {
          name: selectedTool,
          arguments: parsedArgs,
        },
      });
      setMcpResult(JSON.stringify(res, null, 2));
      if (res.error) {
        setMcpError(plainText(res.error.message) ?? "The MCP server returned an error. Check the key's scopes and the tool's arguments.");
      }
    } catch (err) {
      setMcpError(errorMessage(err, "MCP tool call failed"));
    } finally {
      setMcpBusy(false);
    }
  };

  const allKeys = keysQuery.data?.apiKeys ?? [];
  const agentKeys = useMemo(
    () => allKeys.filter((k) => k.preset !== "public_read"),
    [allKeys],
  );
  const readOnlyKeyCount = allKeys.length - agentKeys.length;
  const isPaused = Boolean(site?.agentWritesPaused);


  const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:8080";
  const mcpEndpoint = `${origin}/mcp`;
  const discoveryUrl = `${origin}/.well-known/agent-cms.json`;
  const llmsUrl = `${origin}/llms.txt`;

  const refreshButton = (label: string, onClick: () => void, disabled?: boolean) => (
    <Button variant="ghost-muted" size="icon-sm" onClick={onClick} disabled={disabled} aria-label={label}>
      <RefreshCw />
    </Button>
  );

  return (
    <Tabs defaultValue="keys">
      <PageHeader
        title="AI Agents"
        description="Agent identities for Claude, Cursor and MCP automations: scoped permissions, quotas and a global kill switch."
        badge={
          isPaused ? (
            <Badge variant="warning" dot>
              Writes paused
            </Badge>
          ) : undefined
        }
        actions={
          <>
            <Button asChild variant="outline">
              <Link to="/api-keys">
                <KeyRound />
                Frontend API Keys{readOnlyKeyCount > 0 ? ` (${readOnlyKeyCount})` : ""}
              </Link>
            </Button>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus />
              New Agent Key
            </Button>
          </>
        }
      >
        <TabsList aria-label="AI agent sections">
          <TabsTrigger value="keys" className="gap-1.5">
            Agents
            <TabsCount>{agentKeys.length}</TabsCount>
          </TabsTrigger>
          <TabsTrigger value="discovery">MCP Playground &amp; AI Instructions</TabsTrigger>
        </TabsList>
      </PageHeader>

      {/* ===================== TAB 1: AGENTS ===================== */}
      <TabsContent value="keys" className="mt-0 space-y-8">
        {isPaused && (
          <Alert variant="warning">
            <PauseCircle />
            <AlertTitle>Agent writes are paused</AlertTitle>
            <AlertDescription>
              Connected agents can still read content, but every write request is rejected. Your team can keep
              editing normally.
            </AlertDescription>
          </Alert>
        )}

        <section className="space-y-3">
          {keysQuery.isLoading ? (
            <ListSkeleton rows={3} />
          ) : agentKeys.length === 0 ? (
            <EmptyState
              icon={Bot}
              title="No AI agents yet"
              description="Create a Draft Only or Draft & Publish key to connect Claude Desktop, Cursor, or an MCP automation."
              action={
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus />
                  New Agent Key
                </Button>
              }
            />
          ) : (
            <TableFrame>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Agent</TableHead>
                    <TableHead>Preset</TableHead>
                    <TableHead>Model access</TableHead>
                    <TableHead>Quotas</TableHead>
                    <TableHead>Last activity</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-10">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {agentKeys.map((k) => {
                    const isRevoked = Boolean(k.revokedAt);
                    const isExpired =
                      !isRevoked && Boolean(k.expiresAt && new Date(k.expiresAt).getTime() < Date.now());
                    const ptEntries = Object.entries(k.allowedPostTypes ?? {});
                    const presetMeta = API_KEY_PRESET_META[k.preset];
                    const statusTone = isRevoked ? "danger" : isExpired ? "warning" : isPaused ? "warning" : "success";
                    const statusText = isRevoked ? "Revoked" : isExpired ? "Expired" : isPaused ? "Paused" : "Active";
                    return (
                      <TableRow key={k.id}>
                        <TableCell>
                          <div className="font-medium text-foreground">{k.name}</div>
                          <code className="code-chip mt-0.5">{k.keyPrefix}…</code>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1">
                            <Badge variant={presetMeta?.badgeVariant ?? "neutral"}>
                              {presetMeta?.badgeLabel || API_KEY_PRESETS[k.preset]?.label || k.preset}
                            </Badge>
                            {(k.scopes ?? []).length > 0 ? (
                              <p className="text-xs text-muted-foreground" title={(k.scopes ?? []).join(", ")}>
                                {(k.scopes ?? []).length} scopes
                              </p>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell>
                          {ptEntries.length === 0 ? (
                            <span className="text-xs text-muted-foreground">All models</span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {ptEntries.map(([slug, lvl]) => (
                                <Badge key={slug} variant="outline" size="sm" className="font-mono">
                                  {slug}: {lvl}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{formatQuotas(k)}</TableCell>
                        <TableCell
                          className="whitespace-nowrap text-xs text-muted-foreground"
                          title={formatRelativeDate(k.lastUsedAt)}
                        >
                          {formatTimeAgo(k.lastUsedAt)}
                        </TableCell>
                        <TableCell>
                          <StatusLabel tone={statusTone} className="text-xs">
                            {statusText}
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
          <p className="text-xs text-muted-foreground">
            Need a read-only key for a website or mobile app? Manage Delivery API credentials in{" "}
            <Link
              to="/api-keys"
              className="font-medium text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground"
            >
              API Keys
            </Link>
            .
          </p>
        </section>

        {/* Kill switch */}
        <SettingsSection
          tone="danger"
          title="Kill switch"
          description="Instantly pause every AI agent write across this site. Agents keep read access and your team keeps editing; resume when you're ready."
          footerHint={
            canManageSite
              ? isPaused
                ? "Resuming requires step-up verification."
                : "Takes effect immediately for all agent keys."
              : "Only users who can manage this site can change this."
          }
          footer={
            canManageSite ? (
              <Button
                variant={isPaused ? "outline" : "destructive-outline"}
                loading={killSwitchMutation.isPending}
                disabled={killSwitchMutation.isPending}
                onClick={() => setConfirmKillSwitch(isPaused ? "resume" : "pause")}
              >
                {!killSwitchMutation.isPending && (isPaused ? <PlayCircle /> : <PauseCircle />)}
                {isPaused ? "Resume Agent Writes" : "Pause Agent Writes"}
              </Button>
            ) : undefined
          }
        >
          <StatusLabel tone={isPaused ? "warning" : "success"} pulse={!isPaused}>
            {isPaused ? "Writes paused" : "Writes active"}
          </StatusLabel>
        </SettingsSection>
      </TabsContent>

      {/* ===================== TAB 2: CONNECT, PLAYGROUND & INSTRUCTIONS ===================== */}
      <TabsContent value="discovery" className="mt-0 space-y-8">
        <SettingsSection
          title="Connect an agent"
          description="Point your MCP client at the endpoint below with an agent key as a Bearer token. Agents can also discover the workspace automatically."
        >
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="min-w-0 space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">MCP endpoint</p>
              <CodeBlock code={mcpEndpoint} copyLabel="Copy MCP endpoint" maxHeight="5rem" />
            </div>
            <div className="min-w-0 space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Discovery manifest</p>
              <CodeBlock code={discoveryUrl} copyLabel="Copy discovery URL" maxHeight="5rem" />
            </div>
            <div className="min-w-0 space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">LLM summary</p>
              <CodeBlock code={llmsUrl} copyLabel="Copy llms.txt URL" maxHeight="5rem" />
            </div>
          </div>
        </SettingsSection>

        <SettingsSection
          title="MCP tool playground"
          description={
            <>
              Test live tools exposed on <code className="code-chip">POST /mcp</code> using any scoped agent key.
            </>
          }
        >
          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <Field label="Agent API Key" htmlFor="mcp-api-key" className="flex-1">
                <Input
                  id="mcp-api-key"
                  type="password"
                  placeholder="ocms_live_..."
                  value={mcpApiKey}
                  onChange={(e) => setMcpApiKey(e.target.value)}
                  className="font-mono text-xs"
                />
              </Field>
              <Button type="button" variant="outline" onClick={handleLoadMcpTools} loading={mcpBusy} disabled={mcpBusy}>
                {!mcpBusy && <RefreshCw />}
                List Tools
              </Button>
            </div>

            {mcpError && (
              <Alert variant="destructive">
                <ShieldAlert />
                <AlertTitle>MCP error</AlertTitle>
                <AlertDescription>{mcpError}</AlertDescription>
              </Alert>
            )}

            {mcpTools.length > 0 && (
              <form onSubmit={handleCallMcpTool} className="space-y-4 rounded-lg border border-border bg-muted/30 p-4">
                <Field
                  label={`Tool (${mcpTools.length} available)`}
                  htmlFor="mcp-tool-select"
                  description={mcpTools.find((t) => t.name === selectedTool)?.description}
                >
                  <Select value={selectedTool} onValueChange={setSelectedTool}>
                    <SelectTrigger id="mcp-tool-select">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {mcpTools.map((t) => (
                        <SelectItem key={t.name} value={t.name}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>

                <Field label="Arguments (JSON)" htmlFor="mcp-args-json">
                  <Textarea
                    id="mcp-args-json"
                    rows={4}
                    value={mcpArgsJson}
                    onChange={(e) => setMcpArgsJson(e.target.value)}
                    className="font-mono text-xs"
                  />
                </Field>

                <Button type="submit" disabled={mcpBusy || !selectedTool}>
                  <Play />
                  {mcpBusy ? "Calling…" : `Call ${selectedTool}`}
                </Button>
              </form>
            )}

            {mcpResult && (
              <div className="space-y-1.5">
                <Label>JSON-RPC Response</Label>
                <CodeBlock code={mcpResult} language="json" copyLabel="Copy response" maxHeight="20rem" />
              </div>
            )}
          </div>
        </SettingsSection>

        <SettingsSection
          title="Agent prompt"
          description={
            <>
              Schema-tailored <code className="code-chip">SKILL.md</code> system prompt served from{" "}
              <code className="code-chip">/agent/v1/prompt</code> for your agent key.
            </>
          }
          headerAction={refreshButton("Refresh agent prompt", () => agentPromptQuery.refetch(), !mcpApiKey.trim())}
        >
          {!mcpApiKey.trim() ? (
            <p className="rounded-lg border border-dashed border-border-strong/70 bg-muted/25 px-4 py-6 text-center text-sm text-muted-foreground">
              Paste an agent key in the MCP tool playground (or create a new agent key) to load the live{" "}
              <code className="code-chip">SKILL.md</code> prompt.
            </p>
          ) : agentPromptQuery.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : agentPromptQuery.error ? (
            <FormErrorBanner error={agentPromptQuery.error} title="Failed to load agent prompt" />
          ) : (
            <CodeBlock
              code={agentPromptQuery.data ?? ""}
              language="md"
              title="SKILL.md"
              copyLabel="Copy agent prompt"
              wrap
              maxHeight="18rem"
            />
          )}
        </SettingsSection>

        <div className="grid gap-6 lg:grid-cols-2">
          <SettingsSection
            title="/llms.txt"
            description="Compact Markdown summary for LLMs."
            headerAction={refreshButton("Refresh llms.txt", () => llmsQuery.refetch())}
          >
            {llmsQuery.isLoading ? (
              <Skeleton className="h-48 w-full" />
            ) : llmsQuery.error ? (
              <FormErrorBanner error={llmsQuery.error} title="Failed to load /llms.txt" />
            ) : (
              <CodeBlock code={llmsQuery.data ?? ""} copyLabel="Copy llms.txt" wrap maxHeight="18rem" />
            )}
          </SettingsSection>

          <SettingsSection
            title="/.well-known/agent-cms.json"
            description="Public protocol discovery manifest."
            headerAction={refreshButton("Refresh discovery document", () => discoveryQuery.refetch())}
          >
            {discoveryQuery.isLoading ? (
              <Skeleton className="h-48 w-full" />
            ) : discoveryQuery.error ? (
              <FormErrorBanner error={discoveryQuery.error} title="Failed to load discovery document" />
            ) : (
              <CodeBlock
                code={JSON.stringify(discoveryQuery.data, null, 2)}
                language="json"
                copyLabel="Copy discovery document"
                maxHeight="18rem"
              />
            )}
          </SettingsSection>
        </div>
      </TabsContent>

      {/* Shared Create API Key Dialog (Agent Mode) */}
      <CreateApiKeyDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        mode="agent"
        onCreated={(res) => setMcpApiKey(res.plaintextKey)}
      />

      {/* Revoke Key Confirm */}
      <AlertDialog open={revokeTarget !== null} onOpenChange={(o) => !o && setRevokeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke &ldquo;{revokeTarget?.name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              Any agent using <code className="code-chip">{revokeTarget?.keyPrefix}…</code> will lose access
              immediately. This cannot be undone.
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

      {/* Kill-Switch Confirm */}
      <AlertDialog open={confirmKillSwitch !== null} onOpenChange={(o) => !o && setConfirmKillSwitch(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmKillSwitch === "pause" ? "Pause AI agent writes?" : "Resume AI agent writes?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmKillSwitch === "pause"
                ? "Connected AI agents will still be able to read content, but all write actions will be paused until you turn them back on. Your team can keep editing normally."
                : "Connected AI agents and MCP tools will be able to write content again according to their key permissions."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => confirmKillSwitch && killSwitchMutation.mutate(confirmKillSwitch)}
              className={cn(
                confirmKillSwitch === "pause" && "bg-destructive-solid text-destructive-foreground hover:bg-destructive-solid/90",
              )}
            >
              {confirmKillSwitch === "pause" ? "Pause Agent Writes" : "Resume Agent Writes"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Tabs>
  );
}
