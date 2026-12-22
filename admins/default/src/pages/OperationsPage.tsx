import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSearch,
  KeyRound,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Trash2,
  Webhook as WebhookIcon,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ApiError } from "@/api/client";
import { auditApi, deliveryApi, entriesApi, redirectsApi, webhooksApi } from "@/api/endpoints";
import type { AuditLog, Operation, Webhook, WebhookDelivery, WebhookDeliveryStatus } from "@/api/types";
import { EmptyState } from "@/components/EmptyState";
import { FormErrorBanner } from "@/components/FormErrorBanner";
import { PageHeader } from "@/components/PageHeader";
import {
  CodeBlock,
  Code,
  CopyButton,
  KeyValueList,
  ListFrame,
  ListSkeleton,
  SettingsSection,
  StatusLabel,
  Toolbar,
  ToolbarSpacer,
  SearchInput,
  type StatusTone,
} from "@/components/patterns";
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
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import {
  WebhookPayloadEditor,
  validatePayloadTemplate,
} from "@/components/webhooks/WebhookPayloadEditor";
import {
  WEBHOOK_PRESETS,
  WebhookPresetPicker,
  hasDraftWebhookEvents,
  hasFormSubmissionEvents,
  isDeployWebhookTarget,
  isPresetDefaultName,
  isPresetUrlTemplate,
  stripDraftWebhookEvents,
  stripFormSubmissionEvents,
  type WebhookPreset,
} from "@/components/webhooks/webhookPresets";
import {
  Table,
  TableBody,
  TableCell,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { useSite } from "@/contexts/SiteContext";
import { CAPABILITIES } from "@/lib/rbac";
import {
  cn,
  describeAuditAction,
  formatBytes,
  formatRelativeDate,
  formatTimeAgo,
  getInitials,
} from "@/lib/utils";
import { deliveryProblem, errorMessage, isCancelled } from "@/lib/errors";

const WEBHOOK_EVENTS: ReadonlyArray<{ value: string; label: string; note?: string }> = [
  { value: "*", label: "All Events (*)", note: "includes drafts and form submissions" },
  { value: "entry.created", label: "entry.created", note: "new drafts" },
  { value: "entry.updated", label: "entry.updated", note: "draft saves" },
  { value: "entry.published", label: "entry.published" },
  { value: "entry.unpublished", label: "entry.unpublished" },
  { value: "entry.scheduled", label: "entry.scheduled" },
  { value: "entry.archived", label: "entry.archived" },
  { value: "entry.trashed", label: "entry.trashed" },
  { value: "entry.purged", label: "entry.purged" },
  { value: "media.created", label: "media.created" },
  { value: "media.deleted", label: "media.deleted" },
  { value: "form.created", label: "form.created" },
  { value: "form.updated", label: "form.updated" },
  { value: "form.deleted", label: "form.deleted" },
  { value: "form.submitted", label: "form.submitted", note: "every visitor submission" },
  { value: "schema.updated", label: "schema.updated" },
  { value: "site.updated", label: "site.updated" },
  { value: "site.visibility.updated", label: "site.visibility.updated" },
  { value: "redirect.updated", label: "redirect.updated" },
  { value: "redirect.deleted", label: "redirect.deleted" },
];

const DELIVERY_STATUS_META: Record<
  WebhookDeliveryStatus,
  { label: string; tone: StatusTone; rowClass: string }
> = {
  delivered: { label: "Delivered", tone: "success", rowClass: "border-l-success/60" },
  pending: { label: "Pending", tone: "warning", rowClass: "border-l-warning/60" },
  failed: { label: "Retrying", tone: "warning", rowClass: "border-l-warning/60" },
  dead_letter: {
    label: "Dead Letter",
    tone: "danger",
    rowClass: "border-l-destructive bg-destructive/[0.04]",
  },
};

const INCLUDE_PROJECTIONS = [
  { key: "plainText", label: "plainText" },
  { key: "headings", label: "headings" },
  { key: "readingTime", label: "readingTime" },
  { key: "wordCount", label: "wordCount" },
] as const;

const HIGHLIGHTED_DELIVERY_HEADERS = [
  "x-overtcms-cache",
  "etag",
  "cache-control",
  "surrogate-key",
  "content-type",
] as const;

type ExplorerMode = "list" | "single" | "singleton" | "discovery";
type ExpandDepth = "1" | "2";

function loadRecentOpKeys(siteSlug: string): string[] {
  if (!siteSlug) return [];
  try {
    const raw = localStorage.getItem(`overtcms:recent-op-keys:${siteSlug}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === "string" && v.trim().length > 0).slice(0, 8);
  } catch {
    return [];
  }
}

function saveRecentOpKeys(siteSlug: string, keys: string[]): void {
  if (!siteSlug) return;
  try {
    localStorage.setItem(`overtcms:recent-op-keys:${siteSlug}`, JSON.stringify(keys.slice(0, 8)));
  } catch {
    // Ignore storage quota errors
  }
}

function httpStatusTone(status: number): StatusTone {
  if (status >= 200 && status < 300) return "success";
  if (status >= 300 && status < 400) return "info";
  if (status >= 400 && status < 500) return "warning";
  if (status >= 500) return "danger";
  return "neutral";
}

function httpStatusBadgeVariant(status: number): "success" | "info" | "warning" | "destructive" | "neutral" {
  const tone = httpStatusTone(status);
  if (tone === "danger") return "destructive";
  if (tone === "success" || tone === "warning" || tone === "info") return tone;
  return "neutral";
}

function operationStatusMeta(status: Operation["status"]): { label: string; tone: StatusTone } {
  switch (status) {
    case "completed":
      return { label: "Completed", tone: "success" };
    case "in_progress":
      return { label: "In Progress", tone: "warning" };
    case "failed":
      return { label: "Failed", tone: "danger" };
  }
}

/** Sentence-case micro heading used inside panels. */
function PanelLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-sm font-medium text-foreground">{children}</h3>
      {action}
    </div>
  );
}

function OperationReceiptsTab({ siteSlug }: { siteSlug: string }) {
  const [keyInput, setKeyInput] = useState("");
  const [recentKeys, setRecentKeys] = useState<string[]>(() => loadRecentOpKeys(siteSlug));
  const [lastSearchedKey, setLastSearchedKey] = useState<string | null>(null);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [notFoundKey, setNotFoundKey] = useState<string | null>(null);

  useEffect(() => {
    setRecentKeys(loadRecentOpKeys(siteSlug));
    setOperation(null);
    setNotFoundKey(null);
    setLastSearchedKey(null);
  }, [siteSlug]);

  const recordRecentKey = (key: string) => {
    setRecentKeys((prev) => {
      const next = [key, ...prev.filter((item) => item !== key)].slice(0, 8);
      saveRecentOpKeys(siteSlug, next);
      return next;
    });
  };

  const lookupMutation = useMutation({
    mutationFn: (key: string) => entriesApi.getOperation(siteSlug, key),
    onMutate: (key) => {
      setLastSearchedKey(key);
      setNotFoundKey(null);
    },
    onSuccess: (res, key) => {
      setOperation(res.operation);
      setNotFoundKey(null);
      recordRecentKey(key);
    },
    onError: (err, key) => {
      setOperation(null);
      recordRecentKey(key);
      if (err instanceof ApiError && err.status === 404) {
        setNotFoundKey(key);
      }
    },
  });

  const runLookup = (rawKey: string) => {
    const trimmed = rawKey.trim();
    if (!trimmed || !siteSlug) return;
    setKeyInput(trimmed);
    lookupMutation.mutate(trimmed);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    runLookup(keyInput);
  };

  const prettyBody = useMemo(() => {
    if (!operation) return "";
    if (operation.responseBody === undefined || operation.responseBody === null) return "null";
    if (typeof operation.responseBody === "string") return operation.responseBody;
    try {
      return JSON.stringify(operation.responseBody, null, 2);
    } catch {
      return String(operation.responseBody);
    }
  }, [operation]);

  const completedAt =
    operation && typeof (operation as Operation & { completedAt?: unknown }).completedAt === "string"
      ? (operation as Operation & { completedAt: string }).completedAt
      : undefined;

  const unexpectedError =
    lookupMutation.error && !(lookupMutation.error instanceof ApiError && lookupMutation.error.status === 404)
      ? lookupMutation.error
      : null;

  const statusMeta = operation ? operationStatusMeta(operation.status) : null;

  return (
    <div className="space-y-6">
      <SettingsSection
        title="Idempotency Inspector"
        description={
          <>
            Look up idempotent write receipts by their <Code>Idempotency-Key</Code> to inspect execution status,
            request fingerprint, and the cached response body.
          </>
        }
        footerHint="Receipts expire automatically. Recent lookups are remembered in this browser."
        footer={
          <Button
            type="submit"
            form="operation-lookup-form"
            disabled={!keyInput.trim()}
            loading={lookupMutation.isPending}
          >
            {!lookupMutation.isPending ? <FileSearch /> : null}
            {lookupMutation.isPending ? "Looking up…" : "Inspect Operation"}
          </Button>
        }
      >
        <form id="operation-lookup-form" onSubmit={handleSubmit} className="space-y-3">
          <Input
            aria-label="Idempotency-Key"
            placeholder="Enter Idempotency-Key (e.g. pub_2026_abc123)…"
            className="font-mono text-xs"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
          />

          {recentKeys.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs text-muted-foreground">Recent</span>
              {recentKeys.map((recent) => (
                <button
                  key={recent}
                  type="button"
                  onClick={() => runLookup(recent)}
                  className={cn(
                    "inline-flex h-6 max-w-[220px] items-center rounded-md border px-2 font-mono text-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                    lastSearchedKey === recent
                      ? "border-border-strong bg-muted text-foreground"
                      : "border-border bg-transparent text-muted-foreground hover:bg-accent hover:text-foreground",
                  )}
                  title={recent}
                >
                  <span className="truncate">{recent}</span>
                </button>
              ))}
              <Button
                type="button"
                variant="ghost-muted"
                size="xs"
                onClick={() => {
                  setRecentKeys([]);
                  saveRecentOpKeys(siteSlug, []);
                }}
              >
                <X />
                Clear
              </Button>
            </div>
          )}
        </form>
      </SettingsSection>

      <FormErrorBanner error={unexpectedError} title="Operation lookup failed" />

      {notFoundKey && (
        <EmptyState
          icon={FileSearch}
          size="sm"
          title="No operation found for that Idempotency-Key"
          description={
            <>
              Key <Code>{notFoundKey}</Code> was not found for this site, or its receipt has already expired.
            </>
          }
        />
      )}

      {operation && statusMeta && (
        <section className="overflow-hidden rounded-lg border border-border bg-card shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <StatusLabel tone={statusMeta.tone}>{statusMeta.label}</StatusLabel>
              {operation.responseStatus > 0 && (
                <Badge variant={httpStatusBadgeVariant(operation.responseStatus)} className="font-mono">
                  HTTP {operation.responseStatus}
                </Badge>
              )}
              <Badge variant="outline" className="font-mono">
                {operation.method}
              </Badge>
              <code className="min-w-0 break-all font-mono text-xs text-foreground">{operation.path}</code>
            </div>
          </div>

          <div className="grid gap-x-10 gap-y-5 p-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <KeyValueList
              items={[
                { label: "Idempotency key", value: operation.idempotencyKey, mono: true },
                {
                  label: "Actor",
                  value: operation.actorId || "System / Anonymous",
                  mono: Boolean(operation.actorId),
                },
                {
                  label: "Created",
                  value: <span title={operation.createdAt}>{formatRelativeDate(operation.createdAt)}</span>,
                },
                {
                  label: completedAt ? "Completed" : "Expires",
                  value: (
                    <span title={completedAt || operation.expiresAt}>
                      {formatRelativeDate(completedAt || operation.expiresAt)}
                      <span className="ml-1.5 text-muted-foreground">
                        {formatTimeAgo(completedAt || operation.expiresAt)}
                      </span>
                    </span>
                  ),
                },
                {
                  label: "Request fingerprint",
                  value: operation.requestHash ? (
                    <span className="inline-flex items-start gap-1">
                      <span className="break-all font-mono text-xs leading-5">{operation.requestHash}</span>
                      <CopyButton
                        value={operation.requestHash}
                        label="Copy request fingerprint"
                        toastMessage="Fingerprint copied"
                        size="icon-xs"
                      />
                    </span>
                  ) : (
                    "—"
                  ),
                },
              ]}
            />
            <div className="min-w-0 space-y-2">
              <PanelLabel>Response body</PanelLabel>
              <CodeBlock
                code={prettyBody}
                language="json"
                copyLabel="Copy response JSON"
                maxHeight="24rem"
              />
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

interface DeliveryInspectResponse {
  url: string;
  status: number;
  statusText: string;
  durationMs: number;
  headers: Record<string, string>;
  body: unknown;
  rawText: string;
}

function DeliveryApiExplorerTab() {
  const { site, schema } = useSite();

  const collections = useMemo(
    () => (schema?.postTypes ?? []).filter((pt) => pt.kind === "collection"),
    [schema],
  );
  const singletons = useMemo(
    () => (schema?.postTypes ?? []).filter((pt) => pt.kind === "singleton"),
    [schema],
  );

  const [mode, setMode] = useState<ExplorerMode>("list");
  const [selectedPostType, setSelectedPostType] = useState<string>("");
  const [selectedSingleton, setSelectedSingleton] = useState<string>("");
  const [discoveryPath, setDiscoveryPath] = useState<"/.well-known/agent-cms.json" | "/llms.txt">(
    "/.well-known/agent-cms.json",
  );
  const [entryIdOrSlug, setEntryIdOrSlug] = useState("");
  const [locale, setLocale] = useState<string>("__default__");
  const [sortParam, setSortParam] = useState("");
  const [limit, setLimit] = useState("");
  const [expandFields, setExpandFields] = useState("");
  const [expandDepth, setExpandDepth] = useState<ExpandDepth>("1");
  const [includes, setIncludes] = useState<string[]>([]);
  const [treeMode, setTreeMode] = useState(false);

  // Optional auth headers
  const [authOpen, setAuthOpen] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [previewToken, setPreviewToken] = useState("");

  // Response UI state
  const [response, setResponse] = useState<DeliveryInspectResponse | null>(null);
  const [allHeadersOpen, setAllHeadersOpen] = useState(false);

  useEffect(() => {
    if (collections.length > 0 && !collections.some((pt) => pt.slug === selectedPostType)) {
      setSelectedPostType(collections[0]!.slug);
    }
  }, [collections, selectedPostType]);

  useEffect(() => {
    if (singletons.length > 0 && !singletons.some((pt) => pt.slug === selectedSingleton)) {
      setSelectedSingleton(singletons[0]!.slug);
    }
  }, [singletons, selectedSingleton]);

  const activeCollection = collections.find((pt) => pt.slug === selectedPostType);
  const activeCollectionHasHierarchy = useMemo(() => {
    if (!activeCollection) return false;
    return activeCollection.fields.some(
      (f) =>
        f.type === "reference" &&
        !f.constraints?.multiple &&
        Boolean(f.constraints?.targets?.includes(activeCollection.slug)),
    );
  }, [activeCollection]);

  const constructedPath = useMemo(() => {
    if (mode === "discovery") {
      return discoveryPath;
    }

    let basePath = "/delivery/v1";
    if (mode === "list") {
      basePath = `/delivery/v1/${encodeURIComponent(selectedPostType || "{postType}")}`;
    } else if (mode === "single") {
      basePath = `/delivery/v1/${encodeURIComponent(selectedPostType || "{postType}")}/${encodeURIComponent(
        entryIdOrSlug.trim() || "{idOrSlug}",
      )}`;
    } else if (mode === "singleton") {
      basePath = `/delivery/v1/singletons/${encodeURIComponent(selectedSingleton || "{slug}")}`;
    }

    const sp = new URLSearchParams();
    if (locale && locale !== "__default__") {
      sp.set("locale", locale);
    }
    if (mode === "list") {
      if (sortParam.trim()) sp.set("sort", sortParam.trim());
      if (limit.trim()) sp.set("limit", limit.trim());
      if (treeMode) sp.set("tree", "true");
    }
    if (expandFields.trim()) {
      sp.set("expand", expandFields.trim());
      if (expandDepth === "2") {
        sp.set("depth", "2");
      }
    }
    if (includes.length > 0) {
      sp.set("include", includes.join(","));
    }

    const qs = sp.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  }, [
    mode,
    discoveryPath,
    selectedPostType,
    selectedSingleton,
    entryIdOrSlug,
    locale,
    sortParam,
    limit,
    treeMode,
    expandFields,
    expandDepth,
    includes,
  ]);

  const canRun = useMemo(() => {
    if (mode === "discovery") return true;
    if (mode === "list") return Boolean(selectedPostType);
    if (mode === "single") return Boolean(selectedPostType && entryIdOrSlug.trim());
    if (mode === "singleton") return Boolean(selectedSingleton);
    return false;
  }, [mode, selectedPostType, selectedSingleton, entryIdOrSlug]);

  const inspectMutation = useMutation({
    mutationFn: () =>
      deliveryApi.inspect(constructedPath, {
        apiKey: apiKey.trim() || undefined,
        previewToken: previewToken.trim() || undefined,
      }),
    onSuccess: (res) => {
      setResponse(res);
    },
    onError: (err) => {
      toast.error(errorMessage(err, "Request failed"));
    },
  });

  const toggleInclude = (key: string) => {
    setIncludes((prev) => (prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]));
  };

  const curlCommand = useMemo(() => {
    const fullUrl = `${window.location.origin}${constructedPath}`;
    const parts = [`curl -sS -i '${fullUrl.replace(/'/g, "'\\''")}'`];
    if (apiKey.trim()) {
      parts.push(`  -H 'Authorization: Bearer ${apiKey.trim().replace(/'/g, "'\\''")}'`);
    }
    if (previewToken.trim()) {
      parts.push(`  -H 'X-Preview-Token: ${previewToken.trim().replace(/'/g, "'\\''")}'`);
    }
    return parts.join(" \\\n");
  }, [constructedPath, apiKey, previewToken]);

  const formattedResponseBody = useMemo(() => {
    if (!response) return "";
    if (typeof response.body === "string") return response.body;
    try {
      return JSON.stringify(response.body, null, 2);
    } catch {
      return response.rawText;
    }
  }, [response]);

  const normalizedHeaders = useMemo(() => {
    const map: Record<string, string> = {};
    if (!response) return map;
    for (const [k, v] of Object.entries(response.headers)) {
      map[k.toLowerCase()] = v;
    }
    return map;
  }, [response]);

  const allHeadersText = useMemo(
    () =>
      response
        ? Object.entries(response.headers)
            .map(([k, v]) => `${k}: ${v}`)
            .join("\n")
        : "",
    [response],
  );

  const activeAuthHeaderCount = Number(Boolean(apiKey.trim())) + Number(Boolean(previewToken.trim()));
  const siteLocales = site?.locales ?? [];

  return (
    <div className="space-y-6">
      <SettingsSection
        title="Delivery API Explorer"
        description={
          <>
            Build and run live <Code>GET</Code> requests against the Delivery Plane to test projections, reference
            resolution, cache headers, and draft previews.
          </>
        }
        footerHint={
          <span className="inline-flex min-w-0 items-center gap-2">
            <Badge variant="neutral" className="font-mono">
              GET
            </Badge>
            <code className="min-w-0 truncate font-mono text-xs text-foreground" title={constructedPath}>
              {constructedPath}
            </code>
          </span>
        }
        footer={
          <Button
            type="button"
            disabled={!canRun}
            loading={inspectMutation.isPending}
            onClick={() => inspectMutation.mutate()}
          >
            {!inspectMutation.isPending ? <Play /> : null}
            {inspectMutation.isPending ? "Running…" : "Run Request"}
          </Button>
        }
      >
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Endpoint Mode" htmlFor="explorer-mode">
              <Select
                value={mode}
                onValueChange={(v) => {
                  setMode(v as ExplorerMode);
                  setResponse(null);
                }}
              >
                <SelectTrigger id="explorer-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="list">List Collection Entries</SelectItem>
                  <SelectItem value="single">Single Entry</SelectItem>
                  <SelectItem value="singleton">Singleton</SelectItem>
                  <SelectItem value="discovery">Discovery</SelectItem>
                </SelectContent>
              </Select>
            </Field>

            {(mode === "list" || mode === "single") && (
              <Field label="Collection Model" htmlFor="explorer-model">
                <Select value={selectedPostType} onValueChange={setSelectedPostType}>
                  <SelectTrigger id="explorer-model">
                    <SelectValue placeholder="Select collection…" />
                  </SelectTrigger>
                  <SelectContent>
                    {collections.length === 0 ? (
                      <SelectItem value="__none__" disabled>
                        No collections available
                      </SelectItem>
                    ) : (
                      collections.map((pt) => (
                        <SelectItem key={pt.slug} value={pt.slug}>
                          {pt.pluralName} ({pt.slug})
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </Field>
            )}

            {mode === "single" && (
              <Field label="Entry ID or Slug" htmlFor="explorer-entry-id">
                <Input
                  id="explorer-entry-id"
                  placeholder="my-entry-slug or UUID"
                  className="font-mono text-xs"
                  value={entryIdOrSlug}
                  onChange={(e) => setEntryIdOrSlug(e.target.value)}
                />
              </Field>
            )}

            {mode === "singleton" && (
              <Field label="Singleton Model" htmlFor="explorer-singleton">
                <Select value={selectedSingleton} onValueChange={setSelectedSingleton}>
                  <SelectTrigger id="explorer-singleton">
                    <SelectValue placeholder="Select singleton…" />
                  </SelectTrigger>
                  <SelectContent>
                    {singletons.length === 0 ? (
                      <SelectItem value="__none__" disabled>
                        No singletons available
                      </SelectItem>
                    ) : (
                      singletons.map((pt) => (
                        <SelectItem key={pt.slug} value={pt.slug}>
                          {pt.singularName} ({pt.slug})
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </Field>
            )}

            {mode === "discovery" && (
              <Field label="Discovery Endpoint" htmlFor="explorer-discovery">
                <Select
                  value={discoveryPath}
                  onValueChange={(v) => setDiscoveryPath(v as "/.well-known/agent-cms.json" | "/llms.txt")}
                >
                  <SelectTrigger id="explorer-discovery">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="/.well-known/agent-cms.json">/.well-known/agent-cms.json</SelectItem>
                    <SelectItem value="/llms.txt">/llms.txt</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            )}
          </div>

          {mode !== "discovery" && (
            <div className="space-y-4 rounded-lg border border-border bg-muted/40 p-4">
              <p className="text-xs font-medium text-muted-foreground">Query parameters</p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Locale" htmlFor="explorer-locale">
                  {siteLocales.length > 0 ? (
                    <Select value={locale} onValueChange={setLocale}>
                      <SelectTrigger id="explorer-locale">
                        <SelectValue placeholder="Default" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__default__">Default ({site?.defaultLocale || "site"})</SelectItem>
                        {siteLocales.map((loc) => (
                          <SelectItem key={loc} value={loc}>
                            {loc}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id="explorer-locale"
                      placeholder="e.g. en"
                      value={locale === "__default__" ? "" : locale}
                      onChange={(e) => setLocale(e.target.value || "__default__")}
                    />
                  )}
                </Field>

                <Field label="Expand References (expand)" htmlFor="explorer-expand">
                  <Input
                    id="explorer-expand"
                    placeholder="e.g. author,category"
                    className="font-mono text-xs"
                    value={expandFields}
                    onChange={(e) => setExpandFields(e.target.value)}
                  />
                </Field>

                {expandFields.trim() && (
                  <Field label="Expand Depth" htmlFor="explorer-depth">
                    <Select value={expandDepth} onValueChange={(v) => setExpandDepth(v as ExpandDepth)}>
                      <SelectTrigger id="explorer-depth">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">1 (Direct references)</SelectItem>
                        <SelectItem value="2">2 (Nested references)</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                )}

                {mode === "list" && (
                  <>
                    <Field label="Sort" htmlFor="explorer-sort">
                      <Input
                        id="explorer-sort"
                        placeholder="-publishedAt"
                        className="font-mono text-xs"
                        value={sortParam}
                        onChange={(e) => setSortParam(e.target.value)}
                      />
                    </Field>
                    <Field label="Limit" htmlFor="explorer-limit">
                      <Input
                        id="explorer-limit"
                        type="number"
                        min={1}
                        max={100}
                        placeholder="20"
                        value={limit}
                        onChange={(e) => setLimit(e.target.value)}
                      />
                    </Field>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-t border-border pt-4">
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium text-foreground">Include projections</legend>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    {INCLUDE_PROJECTIONS.map((proj) => (
                      <label key={proj.key} className="flex cursor-pointer items-center gap-2 text-sm">
                        <Checkbox
                          checked={includes.includes(proj.key)}
                          onCheckedChange={() => toggleInclude(proj.key)}
                        />
                        <span className="font-mono text-xs">{proj.label}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                {mode === "list" && (
                  <div className="flex items-center gap-2.5">
                    <Switch id="explorer-tree" checked={treeMode} onCheckedChange={setTreeMode} />
                    <div>
                      <Label htmlFor="explorer-tree" className="cursor-pointer font-mono text-xs">
                        tree=true
                      </Label>
                      {activeCollectionHasHierarchy && (
                        <p className="text-xs text-muted-foreground">Hierarchical collection detected</p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          <Collapsible open={authOpen} onOpenChange={setAuthOpen}>
            <CollapsibleTrigger asChild>
              <Button type="button" variant="ghost-muted" size="sm" className="-ml-2">
                {authOpen ? <ChevronDown /> : <ChevronRight />}
                <KeyRound />
                Optional Auth &amp; Preview Headers
                {activeAuthHeaderCount > 0 && (
                  <Badge variant="brand" size="sm">
                    {activeAuthHeaderCount} active
                  </Badge>
                )}
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-3">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label={<span className="font-mono text-xs">Authorization: Bearer &lt;API Key&gt;</span>}
                  htmlFor="explorer-api-key"
                  description={
                    <>
                      Required when <Code>deliveryRequireApiKey</Code> is enabled.
                    </>
                  }
                >
                  <Input
                    id="explorer-api-key"
                    type="password"
                    autoComplete="off"
                    placeholder="ovt_live_…"
                    className="font-mono text-xs"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                  />
                </Field>
                <Field
                  label={<span className="font-mono text-xs">X-Preview-Token</span>}
                  htmlFor="explorer-preview-token"
                  description="Inspect unpublished draft entries using a short-lived preview token."
                >
                  <Input
                    id="explorer-preview-token"
                    autoComplete="off"
                    placeholder="Paste draft preview token…"
                    className="font-mono text-xs"
                    value={previewToken}
                    onChange={(e) => setPreviewToken(e.target.value)}
                  />
                </Field>
              </div>
            </CollapsibleContent>
          </Collapsible>

          <CodeBlock code={curlCommand} title="cURL" language="sh" copyLabel="Copy curl command" wrap />
        </div>
      </SettingsSection>

      {response && (
        <section className="overflow-hidden rounded-lg border border-border bg-card shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <StatusLabel tone={httpStatusTone(response.status)} className="font-mono">
                {response.status} {response.statusText}
              </StatusLabel>
              <span className="font-mono text-xs tabular-nums text-muted-foreground">{response.durationMs} ms</span>
              <span className="font-mono text-xs tabular-nums text-muted-foreground">
                {formatBytes(new Blob([response.rawText]).size)}
              </span>
            </div>
            <code className="max-w-full truncate font-mono text-xs text-muted-foreground" title={response.url}>
              {response.url}
            </code>
          </div>

          <div className="space-y-6 p-5">
            <div className="space-y-2.5">
              <PanelLabel
                action={
                  <Button
                    type="button"
                    variant="ghost-muted"
                    size="xs"
                    onClick={() => setAllHeadersOpen((prev) => !prev)}
                    aria-expanded={allHeadersOpen}
                  >
                    {allHeadersOpen ? "Hide all headers" : `All headers (${Object.keys(response.headers).length})`}
                  </Button>
                }
              >
                Response headers
              </PanelLabel>

              <KeyValueList
                dense
                items={HIGHLIGHTED_DELIVERY_HEADERS.map((hdr) => ({
                  key: hdr,
                  label: <span className="font-mono text-xs">{hdr}</span>,
                  value: normalizedHeaders[hdr] ? (
                    <span className="break-all font-mono text-xs leading-5">{normalizedHeaders[hdr]}</span>
                  ) : (
                    <span className="text-faint">—</span>
                  ),
                }))}
              />

              {allHeadersOpen && (
                <CodeBlock code={allHeadersText} title="All headers" copyLabel="Copy headers" maxHeight="14rem" />
              )}
            </div>

            <div className="space-y-2.5">
              <PanelLabel>Response body</PanelLabel>
              <CodeBlock
                code={formattedResponseBody || "(empty response body)"}
                copyLabel="Copy response body"
                maxHeight="28rem"
              />
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function WebhookDeliveriesSheet({
  webhook,
  siteSlug,
  onClose,
  onSendTest,
  sendingTest,
}: {
  webhook: Webhook | null;
  siteSlug: string;
  onClose: () => void;
  onSendTest: (wh: Webhook) => void;
  sendingTest: boolean;
}) {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([undefined]);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const activeCursor = cursorStack[cursorStack.length - 1];

  const deliveriesQuery = useQuery({
    queryKey: ["webhook-deliveries", siteSlug, webhook?.id, statusFilter, activeCursor],
    queryFn: () =>
      webhooksApi.listDeliveries(siteSlug, webhook!.id, {
        status: statusFilter === "all" ? undefined : statusFilter,
        limit: 20,
        cursor: activeCursor,
      }),
    enabled: Boolean(webhook && siteSlug),
  });

  const replayMutation = useMutation({
    mutationFn: (deliveryId: string) => webhooksApi.replayDelivery(siteSlug, webhook!.id, deliveryId),
    onSuccess: () => {
      toast.success("Delivery re-queued for replay");
      void queryClient.invalidateQueries({ queryKey: ["webhook-deliveries", siteSlug, webhook?.id] });
    },
    onError: (err) => {
      toast.error(errorMessage(err, "Failed to replay delivery"));
    },
  });

  const deliveries = deliveriesQuery.data?.deliveries ?? [];
  const nextCursor = deliveriesQuery.data?.nextCursor;
  const hasMore = Boolean(deliveriesQuery.data?.hasMore && nextCursor);

  return (
    <Sheet
      open={Boolean(webhook)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent className="w-full sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>Deliveries · {webhook?.name}</SheetTitle>
          <SheetDescription className="truncate font-mono text-xs">{webhook?.url}</SheetDescription>
        </SheetHeader>

        <SheetBody className="space-y-4">
          <Toolbar>
            <Select
              value={statusFilter}
              onValueChange={(v) => {
                setStatusFilter(v);
                setCursorStack([undefined]);
              }}
            >
              <SelectTrigger className="w-44" aria-label="Filter deliveries by status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="delivered">Delivered</SelectItem>
                <SelectItem value="failed">Retrying</SelectItem>
                <SelectItem value="dead_letter">Dead Letter</SelectItem>
              </SelectContent>
            </Select>
            <ToolbarSpacer />
            {webhook ? (
              <Button
                type="button"
                variant="outline"
                loading={sendingTest}
                disabled={sendingTest}
                onClick={() => onSendTest(webhook)}
              >
                <Play />
                Send test
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              onClick={() => void deliveriesQuery.refetch()}
              disabled={deliveriesQuery.isFetching}
            >
              <RefreshCw className={cn(deliveriesQuery.isFetching && "animate-spin")} />
              Refresh
            </Button>
          </Toolbar>

          <FormErrorBanner error={deliveriesQuery.error} title="Unable to load deliveries" />

          {deliveriesQuery.isLoading ? (
            <ListSkeleton rows={4} />
          ) : deliveries.length === 0 ? (
            <EmptyState
              icon={Activity}
              title="No deliveries yet"
              description="Webhook delivery attempts will appear here as events fire."
            />
          ) : (
            <ListFrame>
              {deliveries.map((d: WebhookDelivery) => {
                const canReplay = d.status === "failed" || d.status === "dead_letter";
                const isExpanded = expandedId === d.id;
                const statusInfo = DELIVERY_STATUS_META[d.status] ?? {
                  label: d.status,
                  tone: "neutral" as StatusTone,
                  rowClass: "border-l-transparent",
                };
                return (
                  <div key={d.id} className={cn("space-y-3 border-l-2 px-4 py-3", statusInfo.rowClass)}>
                    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <StatusLabel tone={statusInfo.tone} className="text-xs">
                            {statusInfo.label}
                          </StatusLabel>
                          <Badge variant="outline" className="font-mono">
                            {d.eventType}
                          </Badge>
                          {d.httpStatus ? (
                            <Badge variant={httpStatusBadgeVariant(d.httpStatus)} className="font-mono">
                              HTTP {d.httpStatus}
                            </Badge>
                          ) : null}
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {d.attempts}/{d.maxAttempts} attempts
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground" title={formatRelativeDate(d.createdAt)}>
                          Sent {formatTimeAgo(d.createdAt)}
                          {d.deliveredAt ? ` · Delivered ${formatTimeAgo(d.deliveredAt)}` : ""}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost-muted"
                          aria-expanded={isExpanded}
                          onClick={() => setExpandedId(isExpanded ? null : d.id)}
                        >
                          {isExpanded ? <ChevronDown /> : <ChevronRight />}
                          Payload
                        </Button>
                        {canReplay && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={replayMutation.isPending}
                            onClick={() => replayMutation.mutate(d.id)}
                          >
                            <RotateCcw />
                            Replay
                          </Button>
                        )}
                      </div>
                    </div>

                    {d.lastError && (
                      <div className="rounded-md border border-destructive/20 bg-destructive/[0.06] px-3 py-2 text-xs text-destructive">
                        <p>{deliveryProblem(d.lastError)}</p>
                        <details className="mt-1">
                          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Endpoint response</summary>
                          <p className="mt-1 break-all font-mono">{d.lastError}</p>
                        </details>
                      </div>
                    )}

                    {isExpanded && (
                      <div className="space-y-3">
                        <KeyValueList
                          dense
                          items={[
                            { label: "Request URL", value: d.requestUrl, mono: true },
                            { label: "Delivery ID", value: d.id, mono: true },
                            {
                              label: d.status === "delivered" ? "Delivered" : "Next attempt",
                              value: formatRelativeDate(d.deliveredAt || d.nextAttemptAt),
                            },
                          ]}
                        />
                        <CodeBlock
                          code={JSON.stringify(d.payload ?? {}, null, 2)}
                          title="Payload"
                          language="json"
                          copyLabel="Copy payload"
                          maxHeight="14rem"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </ListFrame>
          )}
        </SheetBody>

        <SheetFooter className="sm:items-center sm:justify-between">
          <span className="text-xs tabular-nums text-muted-foreground">Page {cursorStack.length}</span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={cursorStack.length <= 1}
              onClick={() => setCursorStack((prev) => prev.slice(0, -1))}
            >
              <ChevronLeft />
              Previous
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!hasMore}
              onClick={() => {
                if (nextCursor) setCursorStack((prev) => [...prev, nextCursor]);
              }}
            >
              Next
              <ChevronRight />
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

export function OperationsPage() {
  const { can } = useAuth();
  const { site, siteSlug } = useSite();
  const { withStepUp } = useStepUpMfa();
  const queryClient = useQueryClient();

  const canManageWebhooks = can(CAPABILITIES.SITE_MANAGE);
  const canReadAudit = can(CAPABILITIES.AUDIT_READ);

  const defaultTab = canManageWebhooks ? "webhooks" : canReadAudit ? "audit" : "redirects";
  const [searchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const [selectedTab, setSelectedTab] = useState<string | null>(() => {
    // Deep links such as /operations?tab=redirects (from Visibility → SEO).
    const allowed = ["redirects", "operations", "api-explorer"];
    if (canManageWebhooks) allowed.push("webhooks");
    if (canReadAudit) allowed.push("audit");
    return requestedTab && allowed.includes(requestedTab) ? requestedTab : null;
  });
  const activeTab = selectedTab ?? defaultTab;

  // --- Webhooks State ---
  const [webhookDialogOpen, setWebhookDialogOpen] = useState(false);
  const [editingWebhook, setEditingWebhook] = useState<Webhook | null>(null);
  const [whName, setWhName] = useState("");
  const [whUrl, setWhUrl] = useState("");
  const [whEvents, setWhEvents] = useState<string[]>(["entry.published", "entry.unpublished"]);
  const [whHeaderRows, setWhHeaderRows] = useState<Array<{ key: string; value: string }>>([]);
  const [whReplaceHeaders, setWhReplaceHeaders] = useState(false);
  const [whPayloadTemplate, setWhPayloadTemplate] = useState("");
  const [whPayloadMode, setWhPayloadMode] = useState<"default" | "custom">("default");
  const [whSelectedPresetId, setWhSelectedPresetId] = useState<string | null>(null);
  const [whEnabled, setWhEnabled] = useState(true);
  const [whRotateSecret, setWhRotateSecret] = useState(false);
  const [whError, setWhError] = useState<unknown>(null);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [deletingWebhook, setDeletingWebhook] = useState<Webhook | null>(null);
  const [deliveriesWebhook, setDeliveriesWebhook] = useState<Webhook | null>(null);

  // --- Redirects State ---
  const [redirectSearch, setRedirectSearch] = useState("");

  // --- Audit Logs State ---
  const [auditAction, setAuditAction] = useState("");
  const [auditActorId, setAuditActorId] = useState("");
  const [auditResourceType, setAuditResourceType] = useState("");
  const [auditResourceId, setAuditResourceId] = useState("");
  const [auditCursorStack, setAuditCursorStack] = useState<Array<string | undefined>>([undefined]);
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);

  const webhooksQuery = useQuery({
    queryKey: ["webhooks", siteSlug],
    queryFn: () => webhooksApi.list(siteSlug),
    enabled: Boolean(siteSlug && canManageWebhooks),
  });

  const redirectsQuery = useQuery({
    queryKey: ["redirects", siteSlug],
    queryFn: () => redirectsApi.list(siteSlug),
    enabled: Boolean(siteSlug),
  });

  const activeAuditCursor = auditCursorStack[auditCursorStack.length - 1];
  const auditQuery = useQuery({
    queryKey: [
      "audit-logs",
      site?.id,
      auditAction,
      auditActorId,
      auditResourceType,
      auditResourceId,
      activeAuditCursor,
    ],
    queryFn: () =>
      auditApi.list({
        siteId: site?.id || undefined,
        action: auditAction.trim() || undefined,
        actorId: auditActorId.trim() || undefined,
        resourceType: auditResourceType.trim() || undefined,
        resourceId: auditResourceId.trim() || undefined,
        limit: 25,
        cursor: activeAuditCursor,
      }),
    enabled: canReadAudit,
  });

  const buildWebhookHeadersPayload = (): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const row of whHeaderRows) {
      const k = row.key.trim();
      const v = row.value.trim();
      if (!k && !v) continue;
      out[k] = v;
    }
    return out;
  };

  const saveWebhookMutation = useMutation({
    mutationFn: async () => {
      const effectiveTemplate = whPayloadMode === "custom" ? whPayloadTemplate.trim() : "";
      if (editingWebhook) {
        return withStepUp(() =>
          webhooksApi.update(siteSlug, editingWebhook.id, {
            name: whName.trim(),
            url: whUrl.trim(),
            events: whEvents,
            ...(whReplaceHeaders ? { headers: buildWebhookHeadersPayload() } : {}),
            payloadTemplate: effectiveTemplate,
            enabled: whEnabled,
            rotateSecret: whRotateSecret || undefined,
          }),
        );
      }
      const headers = buildWebhookHeadersPayload();
      return withStepUp(() =>
        webhooksApi.create(siteSlug, {
          name: whName.trim(),
          url: whUrl.trim(),
          events: whEvents,
          ...(Object.keys(headers).length > 0 ? { headers } : {}),
          ...(effectiveTemplate ? { payloadTemplate: effectiveTemplate } : {}),
          enabled: whEnabled,
        }),
      );
    },
    onSuccess: (res) => {
      setWhError(null);
      setWebhookDialogOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["webhooks", siteSlug] });
      toast.success(editingWebhook ? "Webhook updated" : "Webhook created");
      if (res.signingSecret) {
        setRevealedSecret(res.signingSecret);
      }
    },
    onError: (err) => {
      if (isCancelled(err)) return;
      setWhError(err);
    },
  });

  const toggleWebhookMutation = useMutation({
    mutationFn: (wh: Webhook) =>
      withStepUp(() => webhooksApi.update(siteSlug, wh.id, { enabled: !wh.enabled })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["webhooks", siteSlug] });
      toast.success("Webhook updated");
    },
    onError: (err) => {
      if (isCancelled(err)) return;
      toast.error(errorMessage(err, "Failed to update webhook"));
    },
  });

  const deleteWebhookMutation = useMutation({
    mutationFn: (id: string) => withStepUp(() => webhooksApi.delete(siteSlug, id)),
    onSuccess: () => {
      setDeletingWebhook(null);
      void queryClient.invalidateQueries({ queryKey: ["webhooks", siteSlug] });
      toast.success("Webhook deleted");
    },
    onError: (err) => {
      if (isCancelled(err)) return;
      toast.error(errorMessage(err, "Failed to delete webhook"));
    },
  });

  const testWebhookMutation = useMutation({
    mutationFn: (wh: Webhook) => webhooksApi.test(siteSlug, wh.id),
    onSuccess: (res, wh) => {
      void queryClient.invalidateQueries({ queryKey: ["webhook-deliveries", siteSlug, wh.id] });
      const d = res.delivery;
      if (d.status === "delivered") {
        toast.success(`Test delivered (HTTP ${d.httpStatus || 200})`, {
          description: `${wh.name} accepted the test payload.`,
        });
      } else {
        toast.error(`Test failed${d.httpStatus ? ` (HTTP ${d.httpStatus})` : ""}`, {
          description: d.lastError || "Check endpoint URL, headers, and custom JSON body.",
        });
      }
    },
    onError: (err) => {
      toast.error(errorMessage(err, "Failed to send test webhook"));
    },
  });

  const applyWebhookPreset = (preset: WebhookPreset) => {
    setWhSelectedPresetId(preset.id);

    if (!editingWebhook) {
      if (isPresetDefaultName(whName)) {
        setWhName(preset.defaultName);
      }
      if (isPresetUrlTemplate(whUrl)) {
        setWhUrl(preset.urlTemplate ?? "");
      }
      setWhEvents([...preset.events]);
    }

    if (preset.headers && preset.headers.length > 0) {
      setWhReplaceHeaders(true);
      setWhHeaderRows(preset.headers.map((h) => ({ ...h })));
    } else if (!editingWebhook) {
      setWhHeaderRows([]);
    }

    if (preset.payloadTemplate) {
      setWhPayloadTemplate(preset.payloadTemplate);
      setWhPayloadMode("custom");
    } else {
      setWhPayloadTemplate("");
      setWhPayloadMode("default");
    }
  };

  const selectedWebhookPreset = useMemo(
    () => WEBHOOK_PRESETS.find((p) => p.id === whSelectedPresetId) ?? null,
    [whSelectedPresetId],
  );

  const payloadValidation = useMemo(
    () => (whPayloadMode === "custom" ? validatePayloadTemplate(whPayloadTemplate) : { valid: true }),
    [whPayloadMode, whPayloadTemplate],
  );

  const openCreateWebhook = () => {
    setEditingWebhook(null);
    setWhName("");
    setWhUrl("");
    setWhEvents(["entry.published", "entry.unpublished"]);
    setWhHeaderRows([]);
    setWhReplaceHeaders(true);
    setWhPayloadTemplate("");
    setWhPayloadMode("default");
    setWhSelectedPresetId(null);
    setWhEnabled(true);
    setWhRotateSecret(false);
    setWhError(null);
    setWebhookDialogOpen(true);
  };

  const openEditWebhook = (wh: Webhook) => {
    setEditingWebhook(wh);
    setWhName(wh.name);
    setWhUrl(wh.url);
    setWhEvents(wh.events.length > 0 ? [...wh.events] : []);
    setWhHeaderRows([]);
    setWhReplaceHeaders(false);
    const tpl = wh.payloadTemplate ?? "";
    setWhPayloadTemplate(tpl);
    setWhPayloadMode(tpl.trim() ? "custom" : "default");
    setWhSelectedPresetId(null);
    setWhEnabled(wh.enabled);
    setWhRotateSecret(false);
    setWhError(null);
    setWebhookDialogOpen(true);
  };

  const toggleEventSelection = (ev: string) => {
    setWhEvents((prev) => (prev.includes(ev) ? prev.filter((item) => item !== ev) : [...prev, ev]));
  };

  const webhooks = webhooksQuery.data?.webhooks ?? [];
  const allRedirects = useMemo(() => redirectsQuery.data?.redirects ?? [], [redirectsQuery.data]);
  const filteredRedirects = useMemo(() => {
    const q = redirectSearch.trim().toLowerCase();
    if (!q) return allRedirects;
    return allRedirects.filter(
      (r) => r.fromPath.toLowerCase().includes(q) || r.toPath.toLowerCase().includes(q),
    );
  }, [allRedirects, redirectSearch]);

  const auditLogs = auditQuery.data?.logs ?? [];
  const auditNextCursor = auditQuery.data?.nextCursor;
  const auditHasMore = Boolean(auditQuery.data?.hasMore && auditNextCursor);

  const exportUrl = auditApi.exportUrl({
    siteId: site?.id || undefined,
    action: auditAction.trim() || undefined,
    actorId: auditActorId.trim() || undefined,
    resourceType: auditResourceType.trim() || undefined,
    resourceId: auditResourceId.trim() || undefined,
  });

  const updateAuditFilter = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setAuditCursorStack([undefined]);
  };

  return (
    <Tabs value={activeTab} onValueChange={setSelectedTab}>
      <PageHeader
        title="Webhooks & Logs"
        description="Configure outbound webhooks, review redirects, audit logs, idempotency receipts, and test the Delivery API."
        actions={
          activeTab === "webhooks" && canManageWebhooks ? (
            <Button type="button" onClick={openCreateWebhook}>
              <Plus />
              Add Webhook
            </Button>
          ) : null
        }
      >
        <TabsList aria-label="Webhooks and logs sections">
          {canManageWebhooks && <TabsTrigger value="webhooks">Webhooks</TabsTrigger>}
          <TabsTrigger value="redirects">Redirects</TabsTrigger>
          {canReadAudit && <TabsTrigger value="audit">Audit Log</TabsTrigger>}
          <TabsTrigger value="operations">Operations</TabsTrigger>
          <TabsTrigger value="api-explorer">API Explorer</TabsTrigger>
        </TabsList>
      </PageHeader>

      {/* ===================== WEBHOOKS TAB ===================== */}
      {canManageWebhooks && (
        <TabsContent value="webhooks" className="mt-0 space-y-5">
          {revealedSecret && (
            <Alert variant="warning">
              <AlertTriangle />
              <AlertTitle>Signing secret (shown once)</AlertTitle>
              <AlertDescription className="space-y-3">
                <p>
                  Copy this secret now to verify <Code>X-OvertCMS-Signature</Code> headers. It will not be shown
                  again.
                </p>
                <CodeBlock code={revealedSecret} copyLabel="Copy signing secret" wrap maxHeight="6rem" />
                <Button type="button" size="sm" variant="outline" onClick={() => setRevealedSecret(null)}>
                  Dismiss
                </Button>
              </AlertDescription>
            </Alert>
          )}

          <FormErrorBanner error={webhooksQuery.error} title="Unable to load webhooks" />

          {webhooksQuery.isLoading ? (
            <ListSkeleton rows={3} />
          ) : webhooks.length === 0 ? (
            <EmptyState
              icon={WebhookIcon}
              title="No webhooks configured"
              description="Add a webhook endpoint to trigger builds or sync content automatically."
              action={
                <Button size="sm" variant="outline" onClick={openCreateWebhook}>
                  <Plus />
                  Add Webhook
                </Button>
              }
            />
          ) : (
            <TableFrame>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Endpoint</TableHead>
                    <TableHead>Events</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {webhooks.map((wh) => (
                    <TableRow key={wh.id}>
                      <TableCell className="max-w-[22rem]">
                        <p className="truncate font-medium text-foreground">{wh.name}</p>
                        <p className="truncate font-mono text-xs text-muted-foreground" title={wh.url}>
                          {wh.url}
                        </p>
                        {wh.headerKeys && wh.headerKeys.length > 0 && (
                          <p
                            className="mt-0.5 truncate text-xs text-muted-foreground"
                            title={`Custom headers: ${wh.headerKeys.join(", ")}`}
                          >
                            Headers: <span className="font-mono">{wh.headerKeys.join(", ")}</span>
                          </p>
                        )}
                        {wh.payloadTemplate ? (
                          <p className="mt-0.5 truncate text-xs text-muted-foreground">
                            Body: <span className="font-mono">Custom JSON template</span>
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap gap-1">
                            {wh.events.slice(0, 3).map((ev) => (
                              <Badge key={ev} variant="neutral" className="font-mono">
                                {ev}
                              </Badge>
                            ))}
                            {wh.events.length > 3 && <Badge variant="outline">+{wh.events.length - 3}</Badge>}
                          </div>
                          {isDeployWebhookTarget(wh.url) && hasDraftWebhookEvents(wh.events) && (
                            <Badge
                              variant="warning"
                              size="sm"
                              title="This deploy hook is subscribed to draft-save events (entry.updated / entry.created / *), which triggers rebuilds on every draft save."
                            >
                              <AlertTriangle />
                              Fires on draft saves
                            </Badge>
                          )}
                          {isDeployWebhookTarget(wh.url) && hasFormSubmissionEvents(wh.events) && (
                            <Badge
                              variant="warning"
                              size="sm"
                              title="This deploy hook is subscribed to form.submitted (or *), so every visitor submission starts a build."
                            >
                              <AlertTriangle />
                              Fires on form submissions
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          <Switch
                            size="sm"
                            checked={wh.enabled}
                            disabled={toggleWebhookMutation.isPending}
                            onCheckedChange={() => toggleWebhookMutation.mutate(wh)}
                            aria-label={`Toggle webhook ${wh.name}`}
                          />
                          <StatusLabel tone={wh.enabled ? "success" : "neutral"} className="text-xs font-normal">
                            {wh.enabled ? "Active" : "Paused"}
                          </StatusLabel>
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setDeliveriesWebhook(wh)}
                          >
                            <Activity />
                            Deliveries
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost-muted"
                                aria-label={`More actions for ${wh.name}`}
                              >
                                <MoreHorizontal />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                disabled={testWebhookMutation.isPending}
                                onSelect={() => testWebhookMutation.mutate(wh)}
                              >
                                <Play />
                                Send test
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => openEditWebhook(wh)}>
                                <Pencil />
                                Edit webhook
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem variant="destructive" onSelect={() => setDeletingWebhook(wh)}>
                                <Trash2 />
                                Delete webhook
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableFrame>
          )}
        </TabsContent>
      )}

      {/* ===================== REDIRECTS TAB ===================== */}
      <TabsContent value="redirects" className="mt-0 space-y-5">
        {allRedirects.length > 0 || redirectSearch ? (
          <Toolbar>
            <SearchInput
              aria-label="Search redirects"
              placeholder="Filter by source or target path…"
              value={redirectSearch}
              onValueChange={setRedirectSearch}
              className="sm:w-72"
            />
          </Toolbar>
        ) : null}

        <FormErrorBanner error={redirectsQuery.error} title="Unable to load redirects" />

        {redirectsQuery.isLoading ? (
          <ListSkeleton rows={4} />
        ) : filteredRedirects.length === 0 ? (
          <EmptyState
            icon={ArrowRight}
            title={redirectSearch.trim() ? "No matching redirects" : "No redirects yet"}
            description={
              redirectSearch.trim()
                ? "Try a different source or target path."
                : "Automatic 301 redirects are created whenever a published entry's URL slug changes."
            }
          />
        ) : (
          <TableFrame>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Redirect</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead className="text-right">Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRedirects.map((redir) => (
                  <TableRow key={redir.id}>
                    <TableCell>
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-xs">
                        <span className="break-all text-muted-foreground">{redir.fromPath}</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-faint" aria-label="redirects to" />
                        <span className="break-all text-foreground">{redir.toPath}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="font-mono">
                        {redir.statusCode || 301}
                      </Badge>
                    </TableCell>
                    <TableCell
                      className="whitespace-nowrap text-right text-xs text-muted-foreground"
                      title={formatRelativeDate(redir.createdAt)}
                    >
                      {formatTimeAgo(redir.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableFrame>
        )}
      </TabsContent>

      {/* ===================== AUDIT LOG TAB ===================== */}
      {canReadAudit && (
        <TabsContent value="audit" className="mt-0 space-y-4">
          <Toolbar>
            <Input
              aria-label="Filter audit logs by action"
              placeholder="Action (e.g. entry.published)"
              className="w-full sm:w-56"
              value={auditAction}
              onChange={(e) => updateAuditFilter(setAuditAction)(e.target.value)}
            />
            <Input
              aria-label="Filter audit logs by actor ID"
              placeholder="Actor ID"
              className="w-full sm:w-40"
              value={auditActorId}
              onChange={(e) => updateAuditFilter(setAuditActorId)(e.target.value)}
            />
            <Input
              aria-label="Filter audit logs by resource type"
              placeholder="Resource type (entry, webhook…)"
              className="w-full sm:w-52"
              value={auditResourceType}
              onChange={(e) => updateAuditFilter(setAuditResourceType)(e.target.value)}
            />
            <Input
              aria-label="Filter audit logs by resource ID"
              placeholder="Resource ID"
              className="w-full sm:w-40"
              value={auditResourceId}
              onChange={(e) => updateAuditFilter(setAuditResourceId)(e.target.value)}
            />
            <ToolbarSpacer />
            <Button asChild variant="outline">
              <a href={exportUrl} download="audit-logs.ndjson">
                <Download />
                Export NDJSON
              </a>
            </Button>
          </Toolbar>

          <FormErrorBanner error={auditQuery.error} title="Unable to load audit logs" />

          {auditQuery.isLoading ? (
            <ListSkeleton rows={6} />
          ) : auditLogs.length === 0 ? (
            <EmptyState
              icon={ScrollText}
              title="No audit entries found"
              description="Try clearing or adjusting your filters to see more activity."
            />
          ) : (
            <ListFrame>
              {auditLogs.map((log: AuditLog) => {
                const isExpanded = expandedAuditId === log.id;
                const actor = log.actorName || log.actorId;
                return (
                  <div key={log.id}>
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      aria-label={`Toggle details for audit entry ${log.id}`}
                      onClick={() => setExpandedAuditId(isExpanded ? null : log.id)}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60"
                    >
                      <Avatar className="h-7 w-7">
                        <AvatarFallback className="text-2xs">{getInitials(actor)}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-foreground">
                          <span className="font-medium">{actor}</span>{" "}
                          <span className="text-muted-foreground">
                            {describeAuditAction(log.action, log.resourceType)}
                          </span>
                        </p>
                        <p className="truncate text-xs capitalize text-muted-foreground">
                          {log.actorKind.replace("_", " ")}
                        </p>
                      </div>
                      <Badge variant="neutral" className="hidden font-mono sm:inline-flex">
                        {log.action}
                      </Badge>
                      <div className="hidden w-40 min-w-0 shrink-0 font-mono text-xs md:block">
                        <p className="truncate text-foreground">{log.resourceType}</p>
                        {log.resourceId ? (
                          <p className="truncate text-muted-foreground">{log.resourceId}</p>
                        ) : null}
                      </div>
                      <span
                        className="w-20 shrink-0 text-right text-xs tabular-nums text-muted-foreground"
                        title={formatRelativeDate(log.createdAt)}
                      >
                        {formatTimeAgo(log.createdAt)}
                      </span>
                      <ChevronRight
                        className={cn(
                          "h-3.5 w-3.5 shrink-0 text-faint transition-transform",
                          isExpanded && "rotate-90",
                        )}
                      />
                    </button>
                    {isExpanded && (
                      <div className="border-t border-border bg-muted/30 px-4 py-3">
                        <CodeBlock
                          code={JSON.stringify(
                            {
                              diffSummary: log.diffSummary,
                              ipAddress: log.ipAddress,
                              idempotencyKey: log.idempotencyKey,
                            },
                            null,
                            2,
                          )}
                          title="Details"
                          language="json"
                          copyLabel="Copy audit details"
                          maxHeight="14rem"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </ListFrame>
          )}

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs tabular-nums text-muted-foreground">
              Page {auditCursorStack.length} · {auditLogs.length} events
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={auditCursorStack.length <= 1 || auditQuery.isFetching}
                onClick={() => setAuditCursorStack((prev) => prev.slice(0, -1))}
              >
                <ChevronLeft />
                Previous
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!auditHasMore || auditQuery.isFetching}
                onClick={() => {
                  if (auditNextCursor) setAuditCursorStack((prev) => [...prev, auditNextCursor]);
                }}
              >
                Next
                <ChevronRight />
              </Button>
            </div>
          </div>
        </TabsContent>
      )}

      {/* ===================== OPERATIONS TAB ===================== */}
      <TabsContent value="operations" className="mt-0">
        <OperationReceiptsTab siteSlug={siteSlug} />
      </TabsContent>

      {/* ===================== API EXPLORER TAB ===================== */}
      <TabsContent value="api-explorer" className="mt-0">
        <DeliveryApiExplorerTab />
      </TabsContent>

      {/* Create / Edit Webhook Dialog */}
      <Dialog open={webhookDialogOpen} onOpenChange={setWebhookDialogOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingWebhook ? "Edit Webhook" : "Add Webhook"}</DialogTitle>
            <DialogDescription>
              Configure an HTTPS endpoint to receive event notifications. Payloads are signed with{" "}
              <Code>X-OvertCMS-Signature</Code>.
            </DialogDescription>
          </DialogHeader>

          <DialogBody>
            <form
              id="webhook-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!payloadValidation.valid) return;
                saveWebhookMutation.mutate();
              }}
            >
              <FieldGroup>
                <FormErrorBanner error={whError} title="Webhook validation failed" />

                <WebhookPresetPicker
                  selectedPresetId={whSelectedPresetId}
                  onSelect={applyWebhookPreset}
                />

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Name" htmlFor="webhook-name">
                    <Input
                      id="webhook-name"
                      placeholder={selectedWebhookPreset?.defaultName || "Production Deploy Hook"}
                      value={whName}
                      onChange={(e) => setWhName(e.target.value)}
                      required
                    />
                  </Field>

                  <Field label="Endpoint URL" htmlFor="webhook-url">
                    <Input
                      id="webhook-url"
                      type="url"
                      placeholder={selectedWebhookPreset?.urlPlaceholder || "https://hooks.example.com/cms"}
                      className="font-mono text-xs"
                      value={whUrl}
                      onChange={(e) => setWhUrl(e.target.value)}
                      required
                    />
                  </Field>
                </div>

                <fieldset className="grid gap-2">
                  <legend className="text-sm font-medium text-foreground">Subscribed events</legend>
                  <div className="grid grid-cols-1 gap-x-4 gap-y-2.5 rounded-lg border border-border bg-muted/40 p-3.5 sm:grid-cols-2">
                    {WEBHOOK_EVENTS.map((ev) => {
                      const checked = whEvents.includes(ev.value);
                      return (
                        <label key={ev.value} className="flex cursor-pointer items-center gap-2.5 text-sm">
                          <Checkbox checked={checked} onCheckedChange={() => toggleEventSelection(ev.value)} />
                          <span className="font-mono text-xs">{ev.label}</span>
                          {ev.note ? (
                            <span className="text-2xs text-muted-foreground">({ev.note})</span>
                          ) : null}
                        </label>
                      );
                    })}
                  </div>
                  {isDeployWebhookTarget(whUrl, whSelectedPresetId) && hasDraftWebhookEvents(whEvents) && (
                    <div
                      role="status"
                      className="flex flex-wrap items-start justify-between gap-2.5 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2.5 text-xs text-foreground"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
                        <p className="leading-relaxed text-muted-foreground">
                          <span className="font-medium text-foreground">Draft events enabled on a deploy hook.</span>{" "}
                          <Code>entry.updated</Code> and <Code>entry.created</Code> fire on every draft save and cause
                          duplicate builds on edit + publish. Static-site deploy hooks usually only need publish and
                          unpublish events.
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setWhEvents((prev) => stripDraftWebhookEvents(prev))}
                      >
                        Remove draft events
                      </Button>
                    </div>
                  )}
                  {isDeployWebhookTarget(whUrl, whSelectedPresetId) && hasFormSubmissionEvents(whEvents) && (
                    <div
                      role="status"
                      className="flex flex-wrap items-start justify-between gap-2.5 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2.5 text-xs text-foreground"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
                        <p className="leading-relaxed text-muted-foreground">
                          <span className="font-medium text-foreground">Form submissions enabled on a deploy hook.</span>{" "}
                          {whEvents.includes("*") ? (
                            <>
                              All Events includes <Code>form.submitted</Code>, which
                            </>
                          ) : (
                            <>
                              <Code>form.submitted</Code>
                            </>
                          )}{" "}
                          fires for every visitor submission, so each one would start a build.
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setWhEvents((prev) => stripFormSubmissionEvents(prev))}
                      >
                        Remove submission events
                      </Button>
                    </div>
                  )}
                </fieldset>

                <fieldset className="grid gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <legend className="text-sm font-medium text-foreground">Custom headers (optional)</legend>
                    {editingWebhook && !whReplaceHeaders ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setWhReplaceHeaders(true);
                          if (whHeaderRows.length === 0) {
                            setWhHeaderRows([{ key: "", value: "" }]);
                          }
                        }}
                      >
                        {editingWebhook.headerKeys?.length ? "Replace headers" : "Add headers"}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={whHeaderRows.length >= 20}
                        onClick={() => setWhHeaderRows((prev) => [...prev, { key: "", value: "" }])}
                      >
                        <Plus />
                        Add header
                      </Button>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Sent with every delivery (e.g. <Code>Authorization</Code> for GitHub Actions, Vercel, or Netlify).
                    Values are encrypted at rest and never displayed again after saving.
                  </p>

                  {editingWebhook && !whReplaceHeaders ? (
                    editingWebhook.headerKeys && editingWebhook.headerKeys.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-muted/40 p-2.5 text-xs text-muted-foreground">
                        <span>Configured:</span>
                        {editingWebhook.headerKeys.map((k) => (
                          <Badge key={k} variant="neutral" className="font-mono">
                            {k}
                          </Badge>
                        ))}
                      </div>
                    ) : null
                  ) : (
                    <div className="space-y-2">
                      {whHeaderRows.map((row, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <Input
                            aria-label={`Custom header ${idx + 1} name`}
                            placeholder="Authorization"
                            className="w-2/5 font-mono text-xs"
                            value={row.key}
                            autoComplete="off"
                            onChange={(e) =>
                              setWhHeaderRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, key: e.target.value } : r)),
                              )
                            }
                          />
                          <Input
                            aria-label={`Custom header ${idx + 1} value`}
                            placeholder="Bearer ghp_..."
                            className="flex-1 font-mono text-xs"
                            value={row.value}
                            autoComplete="off"
                            onChange={(e) =>
                              setWhHeaderRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)),
                              )
                            }
                          />
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost-muted"
                            aria-label={`Remove header ${idx + 1}`}
                            onClick={() => setWhHeaderRows((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      ))}
                      {editingWebhook && whReplaceHeaders && (
                        <p className="text-xs text-muted-foreground">
                          Saving replaces all existing custom headers (leave empty to clear them).
                        </p>
                      )}
                    </div>
                  )}
                </fieldset>

                <WebhookPayloadEditor
                  value={whPayloadTemplate}
                  onChange={setWhPayloadTemplate}
                  mode={whPayloadMode}
                  onModeChange={setWhPayloadMode}
                />

                <Field
                  orientation="horizontal"
                  label="Enabled"
                  htmlFor="webhook-enabled"
                  description="Deliver events immediately when triggered."
                >
                  <Switch id="webhook-enabled" checked={whEnabled} onCheckedChange={setWhEnabled} />
                </Field>

                {editingWebhook && (
                  <Field
                    orientation="horizontal"
                    label="Rotate signing secret (returns new secret once)"
                    htmlFor="webhook-rotate-secret"
                    description="The previous secret stops working immediately."
                  >
                    <Checkbox
                      id="webhook-rotate-secret"
                      checked={whRotateSecret}
                      onCheckedChange={(v) => setWhRotateSecret(Boolean(v))}
                    />
                  </Field>
                )}
              </FieldGroup>
            </form>
          </DialogBody>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setWebhookDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="webhook-form"
              loading={saveWebhookMutation.isPending}
              disabled={saveWebhookMutation.isPending || whEvents.length === 0 || !payloadValidation.valid}
            >
              {saveWebhookMutation.isPending
                ? "Saving…"
                : editingWebhook
                  ? "Save Webhook"
                  : "Create Webhook"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Webhook Confirmation */}
      <AlertDialog
        open={Boolean(deletingWebhook)}
        onOpenChange={(open) => {
          if (!open) setDeletingWebhook(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Webhook?</AlertDialogTitle>
            <AlertDialogDescription>
              Deleting <strong>{deletingWebhook?.name}</strong> will permanently stop event deliveries and remove
              its history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={() => {
                if (deletingWebhook) deleteWebhookMutation.mutate(deletingWebhook.id);
              }}
            >
              Delete Webhook
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Deliveries Drawer */}
      <WebhookDeliveriesSheet
        webhook={deliveriesWebhook}
        siteSlug={siteSlug}
        onClose={() => setDeliveriesWebhook(null)}
        onSendTest={(wh) => testWebhookMutation.mutate(wh)}
        sendingTest={testWebhookMutation.isPending}
      />
    </Tabs>
  );
}
