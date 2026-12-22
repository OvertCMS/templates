import { useEffect, useState, type ComponentType } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Eye, PenLine, Send, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { issuesByField } from "@/api/client";
import { apiKeysApi, healthApi } from "@/api/endpoints";
import type { APIKeyPreset, APIKeyScope, CreateAPIKeyResult } from "@/api/types";
import { FieldError, FormErrorBanner } from "@/components/FormErrorBanner";
import { CodeBlock } from "@/components/patterns/code-block";
import { CopyButton } from "@/components/patterns/copy-button";
import { useStepUpMfa } from "@/components/StepUpMfaDialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSite } from "@/contexts/SiteContext";
import { API_KEY_PRESETS } from "@/lib/rbac";
import { cn } from "@/lib/utils";
import { errorMessage } from "@/lib/errors";

interface PostTypeAccessRule {
  slug: string;
  access: "read" | "write";
}

export interface PresetDisplayMeta {
  label: string;
  badgeLabel: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
  recommendation?: string;
  recommendationVariant?: NonNullable<BadgeProps["variant"]>;
  badgeVariant: NonNullable<BadgeProps["variant"]>;
}

export const API_KEY_PRESET_ORDER: readonly APIKeyPreset[] = [
  "public_read",
  "agent_drafter",
  "agent_publisher",
  "schema_admin",
];

export const API_KEY_PRESET_META: Record<APIKeyPreset, PresetDisplayMeta> = {
  public_read: {
    label: "Read Only",
    badgeLabel: "Read Only",
    description: "Fetch published content & media for websites, mobile apps, and Delivery API",
    icon: Eye,
    recommendation: "Recommended for Frontends",
    recommendationVariant: "info",
    badgeVariant: "info",
  },
  agent_drafter: {
    label: "Draft Only",
    badgeLabel: "Draft Only",
    description: "Create & edit drafts safely without publishing live",
    icon: PenLine,
    badgeVariant: "neutral",
  },
  agent_publisher: {
    label: "Draft & Publish",
    badgeLabel: "Draft & Publish",
    description: "Full content creation, editing & publishing lifecycle for AI agents",
    icon: Send,
    recommendation: "Recommended for Agents",
    recommendationVariant: "success",
    badgeVariant: "success",
  },
  schema_admin: {
    label: "Full Site & Schema Admin",
    badgeLabel: "Schema Admin",
    description: "Manage content models, site settings, SEO/AEO visibility, redirects & entries",
    icon: ShieldAlert,
    badgeVariant: "warning",
  },
};

const SCOPE_GROUPS: Array<{
  title: string;
  scopes: Array<{ scope: APIKeyScope; description: string }>;
}> = [
  {
    title: "Delivery",
    scopes: [{ scope: "delivery:read", description: "Read published content through the Delivery API" }],
  },
  {
    title: "Schema",
    scopes: [
      { scope: "schema:read", description: "Inspect content models and fields" },
      { scope: "schema:write", description: "Create and change content models" },
    ],
  },
  {
    title: "Site & Visibility",
    scopes: [
      { scope: "site:read", description: "Read site settings, SEO/AEO visibility, and redirects" },
      { scope: "site:write", description: "Edit AI brief, site metadata, SEO/AEO visibility, and redirects" },
    ],
  },
  {
    title: "Entries",
    scopes: [
      { scope: "entries:read", description: "Read drafts and published entries" },
      { scope: "entries:write", description: "Create and edit draft entries" },
      { scope: "entries:publish", description: "Publish and schedule entries" },
      { scope: "entries:delete", description: "Delete entries" },
    ],
  },
  {
    title: "Media",
    scopes: [
      { scope: "media:read", description: "Browse the media library" },
      { scope: "media:write", description: "Upload and edit media" },
      { scope: "media:delete", description: "Delete media" },
    ],
  },
  {
    // Core has no `form_submissions:write` scope and rejects a key that asks for it (422), so
    // triaging submissions stays with signed-in people.
    title: "Forms",
    scopes: [
      { scope: "forms:read", description: "Read form definitions and settings" },
      { scope: "forms:write", description: "Create, change, and delete forms" },
      { scope: "forms:submit", description: "Send submissions, including to forms that require an API key" },
      { scope: "form_submissions:read", description: "Read what visitors submitted, including personal details" },
    ],
  },
];

export function inferKeyEnv(keyPrefix: string): "live" | "test" {
  return keyPrefix.includes("_test_") ? "test" : "live";
}

function getOrigin(): string {
  return typeof window !== "undefined" ? window.location.origin : "http://localhost:8080";
}

function buildMcpConfigSnippet(plaintextKey: string): string {
  return JSON.stringify(
    {
      mcpServers: {
        overtcms: {
          url: `${getOrigin()}/mcp`,
          headers: {
            Authorization: `Bearer ${plaintextKey}`,
          },
        },
      },
    },
    null,
    2,
  );
}

function buildDeliveryFetchSnippet(plaintextKey: string, collectionSlug: string): string {
  return `const response = await fetch("${getOrigin()}/delivery/v1/${collectionSlug}", {
  headers: {
    Authorization: "Bearer ${plaintextKey}",
  },
});

const { entries } = await response.json();`;
}

function buildDeliveryCurlSnippet(plaintextKey: string, collectionSlug: string): string {
  return `curl -s "${getOrigin()}/delivery/v1/${collectionSlug}" \\
  -H "Authorization: Bearer ${plaintextKey}"`;
}

export interface CreateApiKeyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "api" | "agent";
  onCreated?: (result: CreateAPIKeyResult) => void;
}

export function CreateApiKeyDialog({ open, onOpenChange, mode, onCreated }: CreateApiKeyDialogProps) {
  const { siteSlug, schema } = useSite();
  const { withStepUp } = useStepUpMfa();
  const queryClient = useQueryClient();

  const postTypes = schema?.postTypes ?? [];
  const sampleCollection =
    postTypes.find((pt) => pt.kind !== "singleton")?.slug || postTypes[0]?.slug || "posts";

  const defaultPreset: APIKeyPreset = mode === "api" ? "public_read" : "agent_publisher";

  // Form state
  const [keyName, setKeyName] = useState("");
  const [keyPreset, setKeyPreset] = useState<APIKeyPreset>(defaultPreset);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [modelsOpen, setModelsOpen] = useState(false);
  const [keyEnv, setKeyEnv] = useState<"live" | "test">("live");
  const [ptRules, setPtRules] = useState<PostTypeAccessRule[]>([]);
  const [newRuleSlug, setNewRuleSlug] = useState("");
  const [newRuleAccess, setNewRuleAccess] = useState<"read" | "write">(mode === "api" ? "read" : "write");
  const [allowedIpsRaw, setAllowedIpsRaw] = useState("");
  const [rateLimitRpm, setRateLimitRpm] = useState("");
  const [dailyWriteCap, setDailyWriteCap] = useState("");
  const [dailyMediaMbCap, setDailyMediaMbCap] = useState("");
  const [expiresAtDate, setExpiresAtDate] = useState("");

  // Revealed state (shown once after creation)
  const [revealedKey, setRevealedKey] = useState<CreateAPIKeyResult | null>(null);
  const [livePromptText, setLivePromptText] = useState<string | null>(null);
  const [loadingPrompt, setLoadingPrompt] = useState(false);
  const [promptError, setPromptError] = useState<string | null>(null);

  const createKeyMutation = useMutation({
    mutationFn: () => {
      const allowedPostTypes: Record<string, "read" | "write"> = {};
      for (const r of ptRules) {
        if (r.slug.trim()) {
          allowedPostTypes[r.slug.trim()] = r.access;
        }
      }
      const allowedIps = allowedIpsRaw
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean);

      const rpm = rateLimitRpm.trim() ? Number.parseInt(rateLimitRpm, 10) : undefined;
      const writeCap = dailyWriteCap.trim() ? Number.parseInt(dailyWriteCap, 10) : undefined;
      const mediaBytesCap = dailyMediaMbCap.trim()
        ? Math.round(Number.parseFloat(dailyMediaMbCap) * 1024 * 1024)
        : undefined;
      const expiresAt = expiresAtDate ? new Date(`${expiresAtDate}T23:59:59Z`).toISOString() : undefined;

      return withStepUp(() =>
        apiKeysApi.create(siteSlug, {
          name: keyName.trim(),
          env: keyEnv,
          preset: keyPreset,
          allowedPostTypes: Object.keys(allowedPostTypes).length > 0 ? allowedPostTypes : undefined,
          allowedIps: allowedIps.length > 0 ? allowedIps : undefined,
          rateLimitRpm: rpm,
          dailyWriteCap: writeCap,
          dailyMediaBytesCap: mediaBytesCap,
          expiresAt,
        }),
      );
    },
    onSuccess: async (res) => {
      setRevealedKey(res);
      await queryClient.invalidateQueries({ queryKey: ["api-keys", siteSlug] });
      onCreated?.(res);
      toast.success(mode === "api" ? "API key created" : "Agent key created");
    },
  });

  // Reset form whenever dialog opens
  useEffect(() => {
    if (!open) return;
    setKeyName("");
    setKeyPreset(mode === "api" ? "public_read" : "agent_publisher");
    setAdvancedOpen(false);
    setModelsOpen(false);
    setKeyEnv("live");
    setPtRules([]);
    setNewRuleSlug("");
    setNewRuleAccess(mode === "api" ? "read" : "write");
    setAllowedIpsRaw("");
    setRateLimitRpm("");
    setDailyWriteCap("");
    setDailyMediaMbCap("");
    setExpiresAtDate("");
    setRevealedKey(null);
    setLivePromptText(null);
    setPromptError(null);
    createKeyMutation.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode]);

  // Fetch tailored SKILL.md prompt in agent mode after creation
  useEffect(() => {
    let active = true;
    if (mode !== "agent" || !revealedKey?.plaintextKey) {
      setLivePromptText(null);
      setPromptError(null);
      setLoadingPrompt(false);
      return;
    }
    setLoadingPrompt(true);
    setPromptError(null);
    healthApi
      .agentPrompt(revealedKey.plaintextKey, "markdown")
      .then((res) => {
        if (active) setLivePromptText(typeof res === "string" ? res : res.prompt);
      })
      .catch((err) => {
        if (active) setPromptError(errorMessage(err, "Could not load agent prompt"));
      })
      .finally(() => {
        if (active) setLoadingPrompt(false);
      });
    return () => {
      active = false;
    };
  }, [mode, revealedKey?.plaintextKey]);

  const handleAddPtRule = () => {
    const slug = newRuleSlug.trim();
    if (!slug) return;
    setPtRules((prev) => {
      const filtered = prev.filter((r) => r.slug !== slug);
      return [...filtered, { slug, access: newRuleAccess }];
    });
    setNewRuleSlug("");
  };

  const setModelAccess = (slug: string, access: "inherit" | "read" | "write") => {
    setPtRules((prev) => {
      const filtered = prev.filter((r) => r.slug !== slug);
      return access === "inherit" ? filtered : [...filtered, { slug, access }];
    });
  };

  const createIssues = issuesByField(createKeyMutation.error);
  const advancedCustomCount =
    (keyEnv === "test" ? 1 : 0) +
    (ptRules.length > 0 ? 1 : 0) +
    (allowedIpsRaw.trim() ? 1 : 0) +
    (rateLimitRpm.trim() ? 1 : 0) +
    (dailyWriteCap.trim() ? 1 : 0) +
    (dailyMediaMbCap.trim() ? 1 : 0) +
    (expiresAtDate ? 1 : 0);

  const selectedMeta = API_KEY_PRESET_META[keyPreset];
  const presetScopes = new Set<string>(API_KEY_PRESETS[keyPreset]?.scopes ?? []);
  const ruleFor = (slug: string): "inherit" | "read" | "write" =>
    ptRules.find((r) => r.slug === slug)?.access ?? "inherit";
  const manualRules = ptRules.filter((r) => !postTypes.some((pt) => pt.slug === r.slug) && r.slug !== "*");
  const modelRows = [
    ...postTypes.map((pt) => ({ slug: pt.slug, label: pt.pluralName || pt.slug })),
    { slug: "*", label: "All remaining models" },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={revealedKey ? "sm:max-w-xl" : "sm:max-w-2xl"}>
        {!revealedKey ? (
          <>
            <DialogHeader>
              <DialogTitle>{mode === "api" ? "Create API Key" : "Connect AI Agent"}</DialogTitle>
              <DialogDescription>
                {mode === "api"
                  ? "Create a scoped key for your website, mobile app, or backend integration."
                  : "Create a scoped key for Claude, Cursor, or an autonomous MCP workflow."}
              </DialogDescription>
            </DialogHeader>

            <DialogBody>
              <form
                id="create-api-key-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  createKeyMutation.mutate();
                }}
                className="space-y-6"
              >
                <FormErrorBanner
                  error={createKeyMutation.error}
                  title="Unable to create key"
                  hideMatchedFieldIssues
                />

                <Field label="Key Name" htmlFor="apikey-name">
                  <Input
                    id="apikey-name"
                    placeholder={
                      mode === "api" ? "e.g. Next.js Production Frontend" : "e.g. Claude Content Assistant"
                    }
                    value={keyName}
                    onChange={(e) => setKeyName(e.target.value)}
                    aria-invalid={Boolean(createIssues.name?.length)}
                    required
                  />
                  <FieldError issues={createIssues.name} />
                </Field>

                {/* 1. Preset */}
                <div className="space-y-2">
                  <Label id="apikey-preset-label">Permissions</Label>
                  <div
                    className="grid gap-2 sm:grid-cols-2"
                    role="radiogroup"
                    aria-labelledby="apikey-preset-label"
                  >
                    {API_KEY_PRESET_ORDER.map((preset) => {
                      const selected = keyPreset === preset;
                      const meta = API_KEY_PRESET_META[preset];
                      const Icon = meta.icon;
                      return (
                        <button
                          key={preset}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setKeyPreset(preset)}
                          className={cn(
                            "flex flex-col items-start gap-2 rounded-lg border p-3.5 text-left outline-none transition-[border-color,background-color,box-shadow] duration-150 ease-snappy",
                            "focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-1 focus-visible:ring-offset-popover",
                            selected
                              ? "border-brand bg-brand/[0.04] ring-1 ring-brand"
                              : "border-border bg-card hover:border-border-strong hover:bg-accent/40",
                          )}
                        >
                          <span className="flex w-full items-center justify-between gap-2">
                            <span
                              className={cn(
                                "flex h-7 w-7 items-center justify-center rounded-md border",
                                selected
                                  ? "border-brand/30 bg-brand/10 text-brand"
                                  : "border-border bg-muted/50 text-muted-foreground",
                              )}
                            >
                              <Icon className="h-4 w-4" />
                            </span>
                            {meta.recommendation ? (
                              <Badge variant={meta.recommendationVariant ?? "neutral"} size="sm">
                                {meta.recommendation}
                              </Badge>
                            ) : null}
                          </span>
                          <span className="space-y-0.5">
                            <span className="block text-sm font-medium text-foreground">{meta.label}</span>
                            <span className="block text-xs leading-relaxed text-muted-foreground">
                              {meta.description}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <FieldError issues={createIssues.preset} />
                </div>

                {/* 2. Scopes granted by the preset */}
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <Label>Scopes included in &ldquo;{selectedMeta.label}&rdquo;</Label>
                    <span className="text-xs text-faint">Defined by the preset</span>
                  </div>
                  <div className="grid gap-x-6 gap-y-4 rounded-lg border border-border bg-muted/40 p-3.5 sm:grid-cols-2">
                    {SCOPE_GROUPS.map((group) => (
                      <div key={group.title} className="space-y-2">
                        <p className="text-xs font-medium text-muted-foreground">{group.title}</p>
                        <ul className="space-y-1.5">
                          {group.scopes.map(({ scope, description }) => {
                            const granted = presetScopes.has(scope);
                            return (
                              <li key={scope} className="flex items-start gap-2">
                                <Checkbox
                                  checked={granted}
                                  disabled
                                  aria-label={`${scope} ${granted ? "granted" : "not granted"}`}
                                  className="mt-0.5 disabled:opacity-100"
                                />
                                <div className={cn("min-w-0", !granted && "opacity-60")}>
                                  <p className="font-mono text-xs text-foreground">{scope}</p>
                                  <p className="text-xs leading-snug text-muted-foreground">{description}</p>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 3. Per-model access */}
                <Collapsible open={modelsOpen} onOpenChange={setModelsOpen}>
                  <CollapsibleTrigger asChild>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between rounded-lg border border-border bg-card px-3.5 py-2.5 text-sm font-medium text-foreground outline-none transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring/60"
                    >
                      <span className="flex items-center gap-2">
                        Content model access
                        {ptRules.length > 0 ? (
                          <Badge variant="neutral" size="sm" className="tabular-nums">
                            {ptRules.length}
                          </Badge>
                        ) : (
                          <span className="text-xs font-normal text-muted-foreground">All models</span>
                        )}
                      </span>
                      <ChevronDown
                        className={cn("h-4 w-4 text-muted-foreground transition-transform", modelsOpen && "rotate-180")}
                      />
                    </button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="mt-2 space-y-2">
                    <p className="text-xs text-muted-foreground">
                      Narrow this key to specific content models. Models set to &ldquo;Preset&rdquo; follow the
                      scopes above.
                    </p>
                    {postTypes.length > 0 ? (
                      <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                        {modelRows.map((row) => (
                          <div key={row.slug} className="flex items-center justify-between gap-3 px-3.5 py-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-foreground">{row.label}</p>
                              <p className="font-mono text-xs text-faint">{row.slug}</p>
                            </div>
                            <SegmentedControl
                              size="sm"
                              aria-label={`Access for ${row.slug}`}
                              value={ruleFor(row.slug)}
                              onValueChange={(v) => setModelAccess(row.slug, v)}
                              options={[
                                { value: "inherit", label: "Preset" },
                                { value: "read", label: "Read" },
                                { value: "write", label: "Write" },
                              ]}
                            />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <Input
                            aria-label="Content model slug"
                            placeholder="model slug (e.g. posts)"
                            value={newRuleSlug}
                            onChange={(e) => setNewRuleSlug(e.target.value)}
                            className="flex-1 font-mono text-xs"
                          />
                          <Select
                            value={newRuleAccess}
                            onValueChange={(v) => setNewRuleAccess(v as "read" | "write")}
                          >
                            <SelectTrigger aria-label="Access level" className="sm:w-28">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="read">read</SelectItem>
                              <SelectItem value="write">write</SelectItem>
                            </SelectContent>
                          </Select>
                          <Button type="button" variant="outline" onClick={handleAddPtRule}>
                            Add
                          </Button>
                        </div>
                      </div>
                    )}
                    {manualRules.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {manualRules.map((rule) => (
                          <Badge key={rule.slug} variant="neutral" className="gap-1.5 font-mono">
                            {rule.slug}: {rule.access}
                            <button
                              type="button"
                              onClick={() => setPtRules((prev) => prev.filter((r) => r.slug !== rule.slug))}
                              aria-label={`Remove rule ${rule.slug}`}
                              className="ml-0.5 hover:text-destructive"
                            >
                              ×
                            </button>
                          </Badge>
                        ))}
                      </div>
                    )}
                    <FieldError issues={createIssues.allowedPostTypes} />
                  </CollapsibleContent>
                </Collapsible>

                {/* 4. Quotas, expiry, restrictions */}
                <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
                  <CollapsibleTrigger asChild>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between rounded-lg border border-border bg-card px-3.5 py-2.5 text-sm font-medium text-foreground outline-none transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring/60"
                    >
                      <span className="flex items-center gap-2">
                        <span>Quotas &amp; expiry</span>
                        {advancedCustomCount - (ptRules.length > 0 ? 1 : 0) > 0 && (
                          <Badge variant="neutral" size="sm" className="tabular-nums">
                            {advancedCustomCount - (ptRules.length > 0 ? 1 : 0)}
                          </Badge>
                        )}
                      </span>
                      <ChevronDown
                        className={cn("h-4 w-4 text-muted-foreground transition-transform", advancedOpen && "rotate-180")}
                      />
                    </button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="mt-2 space-y-4 rounded-lg border border-border bg-muted/30 p-3.5">
                    <div className="space-y-1.5">
                      <Label>Environment</Label>
                      <SegmentedControl
                        aria-label="Key environment"
                        value={keyEnv}
                        onValueChange={setKeyEnv}
                        options={[
                          { value: "live", label: "Live (ocms_live_…)" },
                          { value: "test", label: "Test (ocms_test_…)" },
                        ]}
                      />
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <Field label="Rate Limit (RPM)" htmlFor="apikey-rpm">
                        <Input
                          id="apikey-rpm"
                          type="number"
                          min={0}
                          placeholder="60"
                          value={rateLimitRpm}
                          onChange={(e) => setRateLimitRpm(e.target.value)}
                        />
                      </Field>
                      <Field label="Daily Writes" htmlFor="apikey-write-cap">
                        <Input
                          id="apikey-write-cap"
                          type="number"
                          min={0}
                          placeholder="200"
                          value={dailyWriteCap}
                          onChange={(e) => setDailyWriteCap(e.target.value)}
                        />
                      </Field>
                      <Field label="Daily Media (MB)" htmlFor="apikey-media-mb">
                        <Input
                          id="apikey-media-mb"
                          type="number"
                          min={0}
                          step="0.5"
                          placeholder="100"
                          value={dailyMediaMbCap}
                          onChange={(e) => setDailyMediaMbCap(e.target.value)}
                        />
                      </Field>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="IP / CIDR Allowlist" htmlFor="apikey-ips">
                        <Input
                          id="apikey-ips"
                          placeholder="10.0.0.0/8"
                          value={allowedIpsRaw}
                          onChange={(e) => setAllowedIpsRaw(e.target.value)}
                          className="font-mono text-xs"
                        />
                      </Field>
                      <Field label="Expires On (UTC)" htmlFor="apikey-expires">
                        <Input
                          id="apikey-expires"
                          type="date"
                          value={expiresAtDate}
                          onChange={(e) => setExpiresAtDate(e.target.value)}
                        />
                      </Field>
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              </form>
            </DialogBody>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                form="create-api-key-form"
                loading={createKeyMutation.isPending}
                disabled={createKeyMutation.isPending}
              >
                {createKeyMutation.isPending
                  ? "Creating…"
                  : mode === "api"
                    ? "Create API Key"
                    : "Create Agent Key"}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{mode === "api" ? "API Key Created" : "Connect Your AI Agent"}</DialogTitle>
              <DialogDescription>
                {mode === "api"
                  ? "Pass it as a Bearer token from your frontend, mobile app, or backend service."
                  : "Paste the MCP Server JSON config or tailored prompt into Claude or Cursor."}
              </DialogDescription>
            </DialogHeader>

            <DialogBody className="space-y-5">
              <Alert variant="warning">
                <ShieldAlert />
                <AlertTitle>Copy your key now</AlertTitle>
                <AlertDescription>
                  It is shown <strong>once</strong>. We only store a hash, so it can&apos;t be retrieved later.
                </AlertDescription>
              </Alert>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium text-foreground">{revealedKey.apiKey.name}</span>
                  <Badge variant={API_KEY_PRESET_META[revealedKey.apiKey.preset]?.badgeVariant ?? "neutral"}>
                    {API_KEY_PRESET_META[revealedKey.apiKey.preset]?.badgeLabel ?? revealedKey.apiKey.preset}
                  </Badge>
                </div>
                <CodeBlock
                  code={revealedKey.plaintextKey}
                  title="Secret key"
                  copyable={false}
                  wrap
                  actions={
                    <CopyButton value={revealedKey.plaintextKey} label="Copy API key" toastMessage="API key copied" size="xs">
                      Copy
                    </CopyButton>
                  }
                />
                <p className="text-xs text-muted-foreground">
                  Header: <code className="font-mono">Authorization: Bearer &lt;key&gt;</code>
                </p>
              </div>

              {mode === "api" ? (
                <Tabs defaultValue="fetch" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label>Delivery API quickstart</Label>
                    <TabsList>
                      <TabsTrigger value="fetch">fetch</TabsTrigger>
                      <TabsTrigger value="curl">curl</TabsTrigger>
                    </TabsList>
                  </div>

                  <TabsContent value="fetch" className="mt-0 space-y-2">
                    <p className="text-xs text-muted-foreground">
                      Fetch published entries from <code className="font-mono">/delivery/v1/{sampleCollection}</code>.
                    </p>
                    <CodeBlock
                      code={buildDeliveryFetchSnippet(revealedKey.plaintextKey, sampleCollection)}
                      language="js"
                      title="fetch"
                      copyLabel="Copy fetch snippet"
                      maxHeight="13rem"
                    />
                  </TabsContent>

                  <TabsContent value="curl" className="mt-0 space-y-2">
                    <p className="text-xs text-muted-foreground">
                      Test directly from your terminal with <code className="font-mono">curl</code>.
                    </p>
                    <CodeBlock
                      code={buildDeliveryCurlSnippet(revealedKey.plaintextKey, sampleCollection)}
                      language="sh"
                      title="curl"
                      copyLabel="Copy curl snippet"
                      maxHeight="13rem"
                    />
                  </TabsContent>
                </Tabs>
              ) : (
                <Tabs defaultValue="mcp" className="space-y-3">
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="mcp">MCP Server JSON</TabsTrigger>
                    <TabsTrigger value="prompt">Agent Prompt (SKILL.md)</TabsTrigger>
                  </TabsList>

                  <TabsContent value="mcp" className="mt-0 space-y-2">
                    <p className="text-xs text-muted-foreground">
                      Paste into your Claude Desktop, Cursor, or MCP client config file.
                    </p>
                    <CodeBlock
                      code={buildMcpConfigSnippet(revealedKey.plaintextKey)}
                      language="json"
                      title="MCP config"
                      copyLabel="Copy MCP config"
                      maxHeight="14rem"
                    />
                  </TabsContent>

                  <TabsContent value="prompt" className="mt-0 space-y-2">
                    <p className="text-xs text-muted-foreground">
                      Tailored <code className="font-mono">SKILL.md</code> instructions generated from your schema.
                    </p>
                    {loadingPrompt ? (
                      <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3.5" aria-busy="true">
                        <Skeleton className="h-3.5 w-2/3" />
                        <Skeleton className="h-3.5 w-full" />
                        <Skeleton className="h-3.5 w-5/6" />
                        <p className="pt-1 text-xs text-muted-foreground">Generating prompt from your content models…</p>
                      </div>
                    ) : promptError ? (
                      <Alert variant="destructive">
                        <AlertDescription>{promptError}</AlertDescription>
                      </Alert>
                    ) : livePromptText ? (
                      <CodeBlock
                        code={livePromptText}
                        language="md"
                        title="Agent prompt"
                        copyLabel="Copy agent prompt"
                        wrap
                        maxHeight="14rem"
                      />
                    ) : null}
                  </TabsContent>
                </Tabs>
              )}
            </DialogBody>

            <DialogFooter>
              <Button onClick={() => onOpenChange(false)}>I&apos;ve stored it</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
