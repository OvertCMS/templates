import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Download,
  FileUp,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ApiError, issuesByField } from "@/api/client";
import { orgApi, portableApi, sitesApi, systemApi } from "@/api/endpoints";
import type { MFAPolicy, NotificationSettings, Organization, PortableImportResult, Site } from "@/api/types";
import { FieldError, FormErrorBanner } from "@/components/FormErrorBanner";
import { AddLocaleCombobox, LocaleChipLabel } from "@/components/LocalePicker";
import { PageHeader } from "@/components/PageHeader";
import {
  Code,
  CodeBlock,
  KeyValueList,
  SaveChangesButton,
  SettingRow,
  SettingsSection,
  StatusLabel,
  UnsavedChangesHint,
  type StatusTone,
} from "@/components/patterns";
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
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useSite } from "@/contexts/SiteContext";
import { CAPABILITIES } from "@/lib/rbac";
import { localeLabel } from "@/lib/locales";
import { cn, formatBytes, formatRelativeDate, formatTimeAgo } from "@/lib/utils";
import { smtpProblem } from "@/lib/errors";

type SettingsTab = "general" | "organization" | "infrastructure" | "portability";

const MAX_INSTRUCTION_CHARS = 8000;

const R2_ENV_SNIPPET = `OVERTCMS_MEDIA_DRIVER=s3
OVERTCMS_S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
OVERTCMS_S3_REGION=auto
OVERTCMS_S3_BUCKET=my-cms-media
OVERTCMS_S3_ACCESS_KEY_ID=<access-key-id>
OVERTCMS_S3_SECRET_ACCESS_KEY=<secret-access-key>
OVERTCMS_MEDIA_CDN_URL_TEMPLATE=https://cdn.example.com/{key}`;

const SMTP_ENV_SNIPPET = `OVERTCMS_SMTP_HOST=smtp.example.com
OVERTCMS_SMTP_PORT=587
OVERTCMS_SMTP_USERNAME=<smtp-username>
OVERTCMS_SMTP_PASSWORD=<smtp-password>
OVERTCMS_SMTP_FROM="OvertCMS <no-reply@example.com>"
OVERTCMS_SMTP_TLS_MODE=auto
OVERTCMS_ADMIN_BASE_URL=https://cms.example.com`;

const DEFAULT_NOTIFICATIONS: NotificationSettings = {
  sendInvitations: true,
  securityAlerts: true,
  agentKillSwitchAlerts: true,
};

const MFA_POLICY_OPTIONS: Array<{
  value: MFAPolicy;
  title: string;
  description: string;
}> = [
  {
    value: "optional",
    title: "Optional",
    description: "Team members can choose whether to enable two-factor authentication.",
  },
  {
    value: "required_for_publishers_and_admins",
    title: "Required for Editors, Admins & Owners",
    description: "Recommended. Everyone who can publish content or change settings must use 2FA.",
  },
  {
    value: "required_for_all",
    title: "Required for everyone",
    description: "All workspace members must enroll an authenticator app or passkey.",
  },
];

function formatTtl(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "—";
  if (seconds % 86400 === 0) return `${seconds / 86400}d`;
  if (seconds % 3600 === 0) return `${seconds / 3600}h`;
  if (seconds % 60 === 0) return `${seconds / 60}m`;
  return `${seconds}s`;
}

function formatDbDriver(driver: string): string {
  const normalized = driver.toLowerCase();
  if (normalized.includes("postgres") || normalized === "pg") return "PostgreSQL";
  if (normalized.includes("sqlite")) return "SQLite";
  return driver || "Unknown";
}

/** Boolean-ish runtime flag rendered as dot + label. */
function Flag({ on, onLabel, offLabel, offTone = "neutral" }: { on: boolean; onLabel: string; offLabel: string; offTone?: StatusTone }) {
  return (
    <StatusLabel tone={on ? "success" : offTone} className="text-sm font-normal">
      {on ? onLabel : offLabel}
    </StatusLabel>
  );
}

function ImportSummaryReport({
  result,
  mode,
}: {
  result: PortableImportResult;
  mode: "dry_run" | "applied";
}) {
  const { valid, summary } = result;
  const warnings = summary.warnings ?? [];
  const errors = summary.errors ?? [];

  const counts: Array<{ label: string; value: string | number }> = [
    { label: "Components", value: summary.components },
    { label: "Content Models", value: summary.postTypes },
    { label: "Media Records", value: summary.media },
    { label: "Entries", value: summary.entries },
    { label: "Redirects", value: summary.redirects },
    { label: "Site Config Updated", value: summary.siteUpdated ? "Yes" : "No" },
  ];

  return (
    <div className="space-y-4">
      <Alert variant={valid ? "success" : "destructive"}>
        {valid ? <CheckCircle2 /> : <AlertCircle />}
        <AlertTitle>
          {mode === "applied"
            ? "Site archive imported"
            : valid
              ? "Archive is valid and ready to import"
              : "Archive validation failed"}
        </AlertTitle>
        <AlertDescription>
          {mode === "applied"
            ? `Imported records into site "${summary.siteSlug}".`
            : valid
              ? "Dry run completed with no errors. Review the summary below before importing."
              : "Fix the errors listed below before importing this archive."}
        </AlertDescription>
      </Alert>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-3">
        {counts.map((c) => (
          <div key={c.label} className="bg-card px-4 py-3">
            <dt className="text-xs text-muted-foreground">{c.label}</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">{c.value}</dd>
          </div>
        ))}
      </dl>

      {warnings.length > 0 && (
        <Alert variant="warning">
          <AlertTriangle />
          <AlertTitle>Warnings ({warnings.length})</AlertTitle>
          <AlertDescription>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs">
              {warnings.map((w, idx) => (
                <li key={`warn-${idx}`}>{w}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {errors.length > 0 && (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>Validation Errors ({errors.length})</AlertTitle>
          <AlertDescription>
            <ul className="mt-1.5 max-h-56 space-y-1 overflow-y-auto font-mono text-xs">
              {errors.map((err, idx) => (
                <li key={`err-${idx}`} className="rounded bg-destructive/10 px-2 py-1 text-destructive">
                  {err}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

// --- Per-card saves ------------------------------------------------------------------------
// Each settings card saves only its own fields and its Save stays disabled until that card
// changes. After a save, only cards without pending edits are refreshed from the server.

type SiteCard = "general" | "languages" | "brief";

const SITE_CARD_LABEL: Record<SiteCard, string> = {
  general: "General settings",
  languages: "Languages",
  brief: "AI writing brief",
};

interface SiteForm {
  name: string;
  baseUrl: string;
  timezone: string;
  defaultLocale: string;
  locales: string[];
  instruction: string;
}

function siteFormFrom(site: Site): SiteForm {
  return {
    name: site.name,
    baseUrl: site.baseUrl || "",
    timezone: site.timezone || "UTC",
    defaultLocale: site.defaultLocale || "en",
    locales: site.locales?.length ? site.locales : [site.defaultLocale || "en"],
    instruction: site.instruction || "",
  };
}

function siteCardDirty(card: SiteCard, form: SiteForm, saved: SiteForm): boolean {
  switch (card) {
    case "general":
      return (
        form.name.trim() !== saved.name ||
        form.baseUrl.trim() !== saved.baseUrl ||
        form.timezone.trim() !== saved.timezone
      );
    case "languages":
      return form.defaultLocale !== saved.defaultLocale || form.locales.join("\n") !== saved.locales.join("\n");
    case "brief":
      return form.instruction !== saved.instruction;
  }
}

type OrgCard = "name" | "mfaPolicy" | "notifications";

interface OrgForm {
  name: string;
  mfaPolicy: MFAPolicy;
  notifications: NotificationSettings;
}

function orgFormFrom(org: Organization): OrgForm {
  const n = org.notifications;
  return {
    name: org.name,
    mfaPolicy: org.mfaPolicy,
    notifications: n
      ? {
          sendInvitations: n.sendInvitations,
          securityAlerts: n.securityAlerts,
          agentKillSwitchAlerts: n.agentKillSwitchAlerts,
        }
      : DEFAULT_NOTIFICATIONS,
  };
}

function orgCardDirty(card: OrgCard, form: OrgForm, saved: OrgForm): boolean {
  switch (card) {
    case "name":
      return form.name.trim() !== saved.name;
    case "mfaPolicy":
      return form.mfaPolicy !== saved.mfaPolicy;
    case "notifications":
      return (
        form.notifications.sendInvitations !== saved.notifications.sendInvitations ||
        form.notifications.securityAlerts !== saved.notifications.securityAlerts ||
        form.notifications.agentKillSwitchAlerts !== saved.notifications.agentKillSwitchAlerts
      );
  }
}

export function SiteSettingsPage() {
  const { user, can, isManagedMode, managed } = useAuth();
  const { site, siteSlug, defaultSiteSlug, isLoadingSites, setSiteSlug, refetchSites, refetchSchema } = useSite();
  const { withStepUp } = useStepUpMfa();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const canManageSite = can(CAPABILITIES.SITE_MANAGE);
  const canDeleteSites = canManageSite && (user?.allowedPostTypes?.length ?? 0) === 0;
  const isDefaultSite = Boolean(site && site.slug === defaultSiteSlug);
  const canManageOrg = can(CAPABILITIES.ORG_MANAGE);
  const showInfrastructureTab = canManageSite && !isManagedMode;

  const validTabs: SettingsTab[] = ["general"];
  if (canManageOrg) validTabs.push("organization");
  if (showInfrastructureTab) {
    validTabs.push("infrastructure");
  }
  if (canManageSite) {
    validTabs.push("portability");
  }

  const requestedTab = searchParams.get("tab") as SettingsTab | null;
  const activeTab: SettingsTab =
    requestedTab && validTabs.includes(requestedTab) ? requestedTab : "general";

  const handleTabChange = (next: string) => {
    const nextTab = validTabs.includes(next as SettingsTab) ? (next as SettingsTab) : "general";
    if (nextTab === "general") {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ tab: nextTab }, { replace: true });
    }
  };

  // Site form state
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [defaultLocale, setDefaultLocale] = useState("en");
  const [locales, setLocales] = useState<string[]>(["en"]);
  const [instruction, setInstruction] = useState("");

  // Org form state
  const [orgName, setOrgName] = useState("");
  const [mfaPolicy, setMfaPolicy] = useState<MFAPolicy>("optional");
  const [notifications, setNotifications] = useState<NotificationSettings>(DEFAULT_NOTIFICATIONS);

  // Storage & Infrastructure state
  const [r2GuideOpen, setR2GuideOpen] = useState(false);
  const [smtpGuideOpen, setSmtpGuideOpen] = useState(false);
  const [smtpTestEmail, setSmtpTestEmail] = useState("");

  // Backup & Portability state
  const importFileInputRef = useRef<HTMLInputElement | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<unknown>(null);
  const [selectedImportFile, setSelectedImportFile] = useState<File | null>(null);
  const [isDraggingArchive, setIsDraggingArchive] = useState(false);
  const [dryRunResult, setDryRunResult] = useState<PortableImportResult | null>(null);
  const [appliedImportResult, setAppliedImportResult] = useState<PortableImportResult | null>(null);
  const [importError, setImportError] = useState<unknown>(null);
  const [confirmImportOpen, setConfirmImportOpen] = useState(false);

  const orgQuery = useQuery({
    queryKey: ["organization"],
    queryFn: () => orgApi.get(),
    enabled: canManageOrg,
    staleTime: 30_000,
  });

  const runtimeQuery = useQuery({
    queryKey: ["system-runtime"],
    queryFn: () => systemApi.runtime(),
    enabled: showInfrastructureTab && activeTab === "infrastructure",
    staleTime: 30_000,
  });

  const siteForm: SiteForm = { name, baseUrl, timezone, defaultLocale, locales, instruction };
  const savedSiteForm = site ? siteFormFrom(site) : null;
  const siteDirty = (card: SiteCard) => Boolean(savedSiteForm && siteCardDirty(card, siteForm, savedSiteForm));
  const siteFormRef = useRef(siteForm);
  siteFormRef.current = siteForm;
  const syncedSiteRef = useRef<Site | null>(null);

  const applySiteCard = (card: SiteCard, from: SiteForm) => {
    if (card === "general") {
      setName(from.name);
      setBaseUrl(from.baseUrl);
      setTimezone(from.timezone);
    } else if (card === "languages") {
      setLocales(from.locales);
      setDefaultLocale(from.defaultLocale);
    } else {
      setInstruction(from.instruction);
    }
  };

  // Refresh cards from the server, keeping any card that has unsaved edits (unless the site changed).
  useEffect(() => {
    if (!site) return;
    const prev = syncedSiteRef.current;
    syncedSiteRef.current = site;
    const next = siteFormFrom(site);
    const prevForm = prev && prev.slug === site.slug ? siteFormFrom(prev) : null;
    for (const card of ["general", "languages", "brief"] as const) {
      if (!prevForm || !siteCardDirty(card, siteFormRef.current, prevForm)) applySiteCard(card, next);
    }
  }, [site]);

  const orgForm: OrgForm = { name: orgName, mfaPolicy, notifications };
  const savedOrg = orgQuery.data?.organization;
  const savedOrgForm = savedOrg ? orgFormFrom(savedOrg) : null;
  const orgDirty = (card: OrgCard) => Boolean(savedOrgForm && orgCardDirty(card, orgForm, savedOrgForm));
  const orgFormRef = useRef(orgForm);
  orgFormRef.current = orgForm;
  const syncedOrgRef = useRef<Organization | null>(null);

  useEffect(() => {
    const org = orgQuery.data?.organization;
    if (!org) return;
    const prev = syncedOrgRef.current;
    syncedOrgRef.current = org;
    const next = orgFormFrom(org);
    const prevForm = prev ? orgFormFrom(prev) : null;
    const untouched = (card: OrgCard) => !prevForm || !orgCardDirty(card, orgFormRef.current, prevForm);
    if (untouched("name")) setOrgName(next.name);
    if (untouched("mfaPolicy")) setMfaPolicy(next.mfaPolicy);
    if (untouched("notifications")) setNotifications(next.notifications);
  }, [orgQuery.data]);

  // Reset portability & delete confirmation state when switching sites
  useEffect(() => {
    setSelectedImportFile(null);
    setDryRunResult(null);
    setAppliedImportResult(null);
    setImportError(null);
    setExportError(null);
    setConfirmImportOpen(false);
    setTrashDialogOpen(false);
    setTrashConfirmSlug("");
  }, [siteSlug]);

  // --- Site trash / restore / permanent purge ---
  const [trashDialogOpen, setTrashDialogOpen] = useState(false);
  const [trashConfirmSlug, setTrashConfirmSlug] = useState("");
  const [purgeTarget, setPurgeTarget] = useState<Site | null>(null);
  const [purgeConfirmSlug, setPurgeConfirmSlug] = useState("");

  const trashedSitesQuery = useQuery({
    queryKey: ["sites-trash"],
    queryFn: () => sitesApi.listTrash(),
    enabled: canDeleteSites && activeTab === "general",
    staleTime: 30_000,
  });
  const trashedSites = trashedSitesQuery.data?.sites ?? [];

  const trashSiteMutation = useMutation({
    mutationFn: (slug: string) => sitesApi.trash(slug),
    onSuccess: async (res) => {
      setTrashDialogOpen(false);
      setTrashConfirmSlug("");
      setSiteSlug(defaultSiteSlug);
      await Promise.all([
        refetchSites(),
        queryClient.invalidateQueries({ queryKey: ["sites-trash"] }),
      ]);
      toast.success(`Moved "${res.site.name}" to Trash`);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Could not delete site");
    },
  });

  const restoreSiteMutation = useMutation({
    mutationFn: (slug: string) => sitesApi.restore(slug),
    onSuccess: async (res) => {
      await Promise.all([
        refetchSites(),
        queryClient.invalidateQueries({ queryKey: ["sites-trash"] }),
      ]);
      toast.success(`Restored "${res.site.name}"`);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Could not restore site");
    },
  });

  const purgeSiteMutation = useMutation({
    mutationFn: (slug: string) => sitesApi.purge(slug),
    onSuccess: async (res) => {
      setPurgeTarget(null);
      setPurgeConfirmSlug("");
      await queryClient.invalidateQueries({ queryKey: ["sites-trash"] });
      toast.success(`Permanently deleted site "${res.slug}"`);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Could not permanently delete site");
    },
  });

  const siteMutation = useMutation({
    mutationFn: (card: SiteCard) => {
      if (card === "general") {
        const trimmedBase = baseUrl.trim();
        return sitesApi.update(siteSlug, {
          name: name.trim(),
          baseUrl: trimmedBase ? trimmedBase : undefined,
          timezone: timezone.trim(),
          clearFields: !trimmedBase && site?.baseUrl ? ["baseUrl"] : undefined,
        });
      }
      if (card === "languages") {
        return sitesApi.update(siteSlug, { locales, defaultLocale: defaultLocale.trim() });
      }
      return sitesApi.update(siteSlug, {
        instruction: instruction ? instruction : undefined,
        clearFields: !instruction && site?.instruction ? ["instruction"] : undefined,
      });
    },
    onSuccess: async (res, card) => {
      applySiteCard(card, siteFormFrom(res.site));
      await Promise.all([refetchSites(), refetchSchema()]);
      toast.success(`${SITE_CARD_LABEL[card]} saved`);
    },
  });
  const savingSiteCard = siteMutation.isPending ? siteMutation.variables : undefined;

  const orgMutation = useMutation({
    mutationFn: (card: Exclude<OrgCard, "notifications">) =>
      withStepUp(() => orgApi.update(card === "name" ? { name: orgName.trim() } : { mfaPolicy })),
    onSuccess: async (_res, card) => {
      await queryClient.invalidateQueries({ queryKey: ["organization"] });
      toast.success(card === "name" ? "Organization name saved" : "Two-factor policy saved");
    },
  });
  const savingOrgCard = orgMutation.isPending ? orgMutation.variables : undefined;

  const notificationsMutation = useMutation({
    mutationFn: () =>
      orgApi.update({
        notifications,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["organization"] });
      toast.success("Email notification preferences saved");
    },
  });

  const verifySmtpMutation = useMutation({
    mutationFn: () => systemApi.verifySmtp(smtpTestEmail.trim() || undefined),
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["system-runtime"] }),
        queryClient.invalidateQueries({ queryKey: ["system", "runtime"] }),
        queryClient.invalidateQueries({ queryKey: ["auth", "status"] }),
      ]);
      if (res.verified) {
        toast.success(res.testEmailSent ? "Test email sent and SMTP verified" : "SMTP verified & active");
      } else {
        toast.error(smtpProblem(res.smtp?.lastError));
      }
    },
    onError: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["system-runtime"] }),
        queryClient.invalidateQueries({ queryKey: ["system", "runtime"] }),
      ]);
    },
  });

  const dryRunMutation = useMutation({
    mutationFn: (file: File) => portableApi.importArchive(siteSlug, file, true),
    onSuccess: (res) => {
      setImportError(null);
      setAppliedImportResult(null);
      setDryRunResult(res);
      if (res.valid) {
        toast.success("Archive validated successfully");
      } else {
        toast.error("Archive validation found errors");
      }
    },
    onError: (err) => {
      setDryRunResult(null);
      setImportError(err);
    },
  });

  const applyImportMutation = useMutation({
    mutationFn: (file: File) => withStepUp(() => portableApi.importArchive(siteSlug, file, false)),
    onSuccess: async (res) => {
      setConfirmImportOpen(false);
      setImportError(null);
      setAppliedImportResult(res);
      await Promise.all([
        refetchSites(),
        refetchSchema(),
        queryClient.invalidateQueries({ queryKey: ["entries", siteSlug] }),
        queryClient.invalidateQueries({ queryKey: ["media-library", siteSlug] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard-media-count", siteSlug] }),
        queryClient.invalidateQueries({ queryKey: ["redirects", siteSlug] }),
      ]);
      const s = res.summary;
      toast.success(
        `Imported ${s.entries} entries, ${s.postTypes} models, ${s.components} blocks, and ${s.media} media records`,
      );
    },
    onError: (err) => {
      setConfirmImportOpen(false);
      if (err instanceof ApiError && err.code === "step_up_cancelled") {
        return;
      }
      setImportError(err);
    },
  });

  const handleAddLocale = (code: string) => {
    setLocales((prev) => (prev.some((l) => l.toLowerCase() === code.toLowerCase()) ? prev : [...prev, code]));
  };

  const handleRemoveLocale = (loc: string) => {
    if (locales.length <= 1) return;
    const next = locales.filter((l) => l !== loc);
    setLocales(next);
    if (defaultLocale === loc && next[0]) {
      setDefaultLocale(next[0]);
    }
  };

  const submitSiteCard = (card: SiteCard) => (e: FormEvent) => {
    e.preventDefault();
    if (!siteDirty(card) || siteMutation.isPending) return;
    if (card === "brief" && [...instruction].length > MAX_INSTRUCTION_CHARS) return;
    siteMutation.mutate(card);
  };

  const submitOrgCard = (card: Exclude<OrgCard, "notifications">) => (e: FormEvent) => {
    e.preventDefault();
    if (!orgDirty(card) || orgMutation.isPending) return;
    orgMutation.mutate(card);
  };

  const handleVerifySmtpSubmit = (e: FormEvent) => {
    e.preventDefault();
    verifySmtpMutation.mutate();
  };

  const handleExportSite = async () => {
    if (!siteSlug) return;
    setExporting(true);
    setExportError(null);
    try {
      const blob = await portableApi.exportBlob(siteSlug);
      const url = URL.createObjectURL(blob);
      const filename = `${siteSlug}-export.ndjson`;
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${filename}`);
    } catch (err) {
      setExportError(err);
    } finally {
      setExporting(false);
    }
  };

  const selectArchiveFile = (file: File | null) => {
    setSelectedImportFile(file);
    setDryRunResult(null);
    setAppliedImportResult(null);
    setImportError(null);
  };

  const handleArchiveDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingArchive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      selectArchiveFile(file);
    }
  };

  const siteIssues = issuesByField(siteMutation.error);
  const orgIssues = issuesByField(orgMutation.error);
  const instructionLen = [...instruction].length;
  const runtime = runtimeQuery.data?.runtime;
  const isS3Media = runtime?.media.driver === "s3";
  const smtp = runtime?.smtp;
  const smtpConfigured = Boolean(smtp?.configured);
  const smtpVerified = Boolean(smtp?.configured && smtp?.verified);

  return (
    <Tabs value={activeTab} onValueChange={handleTabChange}>
      <PageHeader
        title="Site Settings"
        description={
          isManagedMode
            ? "Manage your site's identity, publishing languages, AI writing brief, organization security, and portable backups."
            : "Manage your site's identity, publishing languages, AI writing brief, infrastructure, and portable backups."
        }
        actions={
          showInfrastructureTab && activeTab === "infrastructure" ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => void runtimeQuery.refetch()}
              disabled={runtimeQuery.isFetching}
            >
              <RefreshCw className={cn(runtimeQuery.isFetching && "animate-spin")} />
              Refresh status
            </Button>
          ) : undefined
        }
      >
        <TabsList aria-label="Site settings sections">
          <TabsTrigger value="general">General</TabsTrigger>
          {canManageOrg && <TabsTrigger value="organization">Organization &amp; Security</TabsTrigger>}
          {showInfrastructureTab && <TabsTrigger value="infrastructure">Storage &amp; Infrastructure</TabsTrigger>}
          {canManageSite && <TabsTrigger value="portability">Backup &amp; Portability</TabsTrigger>}
        </TabsList>
      </PageHeader>

      {/* TAB 1: GENERAL */}
      <TabsContent value="general" className="mt-0 space-y-6">
        {isLoadingSites ? (
          <div className="space-y-4">
            <Skeleton className="h-52 w-full rounded-lg" />
            <Skeleton className="h-44 w-full rounded-lg" />
          </div>
        ) : (
          <div className="space-y-6">
            <FormErrorBanner
              error={siteMutation.error}
              title={`Could not save ${SITE_CARD_LABEL[siteMutation.variables ?? "general"].toLowerCase()}`}
              hideMatchedFieldIssues
            />

            <form onSubmit={submitSiteCard("general")}>
              <SettingsSection
                title="General"
                description="Basic details used across your workspace and published URLs."
                footerHint={siteDirty("general") ? <UnsavedChangesHint /> : undefined}
                footer={
                  canManageSite ? (
                    <SaveChangesButton
                      type="submit"
                      dirty={siteDirty("general")}
                      saving={savingSiteCard === "general"}
                      disabled={siteMutation.isPending}
                    />
                  ) : undefined
                }
              >
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field
                    label="Site Name"
                    htmlFor="site-name"
                    description="Displayed in the sidebar and workspace header."
                  >
                    <Input
                      id="site-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      disabled={!canManageSite}
                      required
                    />
                    <FieldError issues={siteIssues.name} />
                  </Field>
                  <Field
                    label="Timezone"
                    htmlFor="site-timezone"
                    description="Default timezone for scheduled publishing."
                  >
                    <Input
                      id="site-timezone"
                      placeholder="UTC"
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      disabled={!canManageSite}
                    />
                    <FieldError issues={siteIssues.timezone} />
                  </Field>
                  <Field
                    label="Public Website URL"
                    htmlFor="site-base-url"
                    description="Used to build live preview and canonical links."
                    className="sm:col-span-2"
                  >
                    <Input
                      id="site-base-url"
                      type="url"
                      placeholder="https://example.com"
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      disabled={!canManageSite}
                    />
                    <FieldError issues={siteIssues.baseUrl} />
                  </Field>
                </div>
              </SettingsSection>
            </form>

            <form onSubmit={submitSiteCard("languages")}>
              <SettingsSection
                title="Languages"
                description="Add extra languages only if you publish multi-language content. Single-language sites keep the editor free of language pickers."
                footerHint={
                  siteDirty("languages") ? (
                    <UnsavedChangesHint />
                  ) : canManageSite ? (
                    "Pick a common language or type any locale code, like sw or de-AT."
                  ) : undefined
                }
                footer={
                  canManageSite ? (
                    <SaveChangesButton
                      type="submit"
                      dirty={siteDirty("languages")}
                      saving={savingSiteCard === "languages"}
                      disabled={siteMutation.isPending}
                    />
                  ) : undefined
                }
              >
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label="Enabled Languages" className="sm:col-span-2">
                    <div className="flex flex-wrap gap-1.5">
                      {locales.map((loc) => (
                        <Badge key={loc} variant="neutral" className="h-7 gap-1.5 pl-2.5 pr-1">
                          <LocaleChipLabel code={loc} />
                          {loc === defaultLocale && (
                            <span className="rounded-sm bg-background px-1 text-2xs text-muted-foreground">Default</span>
                          )}
                          {canManageSite && locales.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveLocale(loc)}
                              aria-label={`Remove language ${loc}`}
                              className="inline-flex h-4 w-4 items-center justify-center rounded-sm text-faint transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </Badge>
                      ))}
                    </div>
                    {canManageSite && (
                      <div className="pt-1">
                        <AddLocaleCombobox existing={locales} onAdd={handleAddLocale} />
                      </div>
                    )}
                    <FieldError issues={siteIssues.locales} />
                  </Field>

                  {locales.length > 1 && (
                    <Field label="Default Language" htmlFor="site-default-locale" description="Primary language for new entries.">
                      <Select value={defaultLocale} onValueChange={setDefaultLocale} disabled={!canManageSite}>
                        <SelectTrigger id="site-default-locale">
                          <SelectValue placeholder="Select default language" />
                        </SelectTrigger>
                        <SelectContent>
                          {locales.map((loc) => (
                            <SelectItem key={loc} value={loc}>
                              {localeLabel(loc)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FieldError issues={siteIssues.defaultLocale} />
                    </Field>
                  )}
                </div>
              </SettingsSection>
            </form>

            <form onSubmit={submitSiteCard("brief")}>
              <SettingsSection
                title="AI Writing Brief"
                description="Tell AI agents about your brand voice, audience, and editorial rules. Shared automatically whenever an agent connects to this site."
                footerHint={
                  <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
                    {siteDirty("brief") ? <UnsavedChangesHint /> : null}
                    <span
                      className={cn(
                        "font-mono text-xs tabular-nums",
                        instructionLen > MAX_INSTRUCTION_CHARS && "font-semibold text-destructive",
                      )}
                    >
                      {instructionLen.toLocaleString()} / {MAX_INSTRUCTION_CHARS.toLocaleString()} characters
                    </span>
                  </span>
                }
                footer={
                  canManageSite ? (
                    <SaveChangesButton
                      type="submit"
                      dirty={siteDirty("brief")}
                      saving={savingSiteCard === "brief"}
                      disabled={siteMutation.isPending || instructionLen > MAX_INSTRUCTION_CHARS}
                    />
                  ) : undefined
                }
              >
                <Field label="AI Writing Brief" htmlFor="site-instruction" className="[&>div:first-child]:sr-only">
                  <Textarea
                    id="site-instruction"
                    rows={6}
                    placeholder="Example: Write in a clear, direct editorial voice. Avoid buzzwords. Always cite concrete examples and keep paragraphs under 4 sentences…"
                    value={instruction}
                    onChange={(e) => setInstruction(e.target.value)}
                    disabled={!canManageSite}
                    className="leading-relaxed"
                  />
                  <FieldError issues={siteIssues.instruction} />
                </Field>
              </SettingsSection>
            </form>

            {canDeleteSites && site && (
              <>
                <SettingsSection
                  title="Danger Zone"
                  description={
                    isDefaultSite
                      ? "The primary default site cannot be deleted from inside Admin."
                      : "Move this site to Trash. Its Delivery and Agent API endpoints stop serving immediately, and you can restore or permanently purge it below."
                  }
                  footer={
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={isDefaultSite || trashSiteMutation.isPending}
                      onClick={() => {
                        setTrashConfirmSlug("");
                        setTrashDialogOpen(true);
                      }}
                    >
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                      Delete Site
                    </Button>
                  }
                  footerHint={
                    isDefaultSite
                      ? "To remove the entire CMS instance and database, delete the project from your hosting console."
                      : `Site slug: ${site.slug}`
                  }
                >
                  <p className="text-sm text-muted-foreground">
                    {isDefaultSite
                      ? `“${site.name}” (${site.slug}) is the primary default site for this CMS instance.`
                      : `Moving “${site.name}” (${site.slug}) to Trash hides it from the site switcher and disables its API routes until restored or permanently deleted.`}
                  </p>
                </SettingsSection>

                {trashedSites.length > 0 && (
                  <SettingsSection
                    title="Deleted Sites (Trash)"
                    description="Restore a trashed site or permanently delete all of its entries, schemas, webhooks, API keys, and media."
                  >
                    <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                      {trashedSites.map((ts) => (
                        <div
                          key={ts.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-foreground">{ts.name}</p>
                            <p className="text-xs text-muted-foreground">
                              <Code>{ts.slug}</Code>
                              {ts.deletedAt ? ` · Trashed ${formatRelativeDate(ts.deletedAt)}` : ""}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={restoreSiteMutation.isPending || purgeSiteMutation.isPending}
                              onClick={() => restoreSiteMutation.mutate(ts.slug)}
                            >
                              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                              Restore
                            </Button>
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              disabled={restoreSiteMutation.isPending || purgeSiteMutation.isPending}
                              onClick={() => {
                                setPurgeConfirmSlug("");
                                setPurgeTarget(ts);
                              }}
                            >
                              <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                              Delete Forever
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </SettingsSection>
                )}

                <AlertDialog open={trashDialogOpen} onOpenChange={setTrashDialogOpen}>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Move “{site.name}” to Trash?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This immediately disables Delivery and Agent API access for <Code>{site.slug}</Code>. You can
                        restore it later from Deleted Sites (Trash) or purge it permanently.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <Field
                      label={`Type "${site.slug}" to confirm`}
                      htmlFor="confirm-trash-site-slug"
                    >
                      <Input
                        id="confirm-trash-site-slug"
                        value={trashConfirmSlug}
                        onChange={(e) => setTrashConfirmSlug(e.target.value)}
                        placeholder={site.slug}
                        autoComplete="off"
                      />
                    </Field>
                    <AlertDialogFooter>
                      <AlertDialogCancel disabled={trashSiteMutation.isPending}>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        disabled={trashConfirmSlug.trim() !== site.slug || trashSiteMutation.isPending}
                        onClick={(e) => {
                          e.preventDefault();
                          trashSiteMutation.mutate(site.slug);
                        }}
                      >
                        {trashSiteMutation.isPending ? "Moving to Trash…" : "Move to Trash"}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>

                <AlertDialog
                  open={Boolean(purgeTarget)}
                  onOpenChange={(open) => {
                    if (!open) {
                      setPurgeTarget(null);
                      setPurgeConfirmSlug("");
                    }
                  }}
                >
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Permanently delete “{purgeTarget?.name}”?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This cannot be undone. Every entry, content model, API key, webhook, and media file belonging to{" "}
                        <Code>{purgeTarget?.slug}</Code> will be permanently deleted.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <Field
                      label={`Type "${purgeTarget?.slug ?? ""}" to confirm`}
                      htmlFor="confirm-purge-site-slug"
                    >
                      <Input
                        id="confirm-purge-site-slug"
                        value={purgeConfirmSlug}
                        onChange={(e) => setPurgeConfirmSlug(e.target.value)}
                        placeholder={purgeTarget?.slug ?? ""}
                        autoComplete="off"
                      />
                    </Field>
                    <AlertDialogFooter>
                      <AlertDialogCancel disabled={purgeSiteMutation.isPending}>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        disabled={!purgeTarget || purgeConfirmSlug.trim() !== purgeTarget.slug || purgeSiteMutation.isPending}
                        onClick={(e) => {
                          e.preventDefault();
                          if (purgeTarget) purgeSiteMutation.mutate(purgeTarget.slug);
                        }}
                      >
                        {purgeSiteMutation.isPending ? "Deleting Forever…" : "Delete Forever"}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </>
            )}
          </div>
        )}
      </TabsContent>

      {/* TAB 2: ORGANIZATION & SECURITY */}
      {canManageOrg && (
        <TabsContent value="organization" className="mt-0 space-y-6">
          {orgQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-40 w-full rounded-lg" />
              <Skeleton className="h-64 w-full rounded-lg" />
            </div>
          ) : (
            <div className="space-y-6">
              <FormErrorBanner error={orgMutation.error} title="Could not update organization" hideMatchedFieldIssues />

              <form onSubmit={submitOrgCard("name")}>
                <SettingsSection
                  title="Organization"
                  description="Applies across your entire organization."
                  footerHint={orgDirty("name") ? <UnsavedChangesHint /> : undefined}
                  footer={
                    <SaveChangesButton
                      type="submit"
                      dirty={orgDirty("name")}
                      saving={savingOrgCard === "name"}
                      disabled={orgMutation.isPending}
                    >
                      Save Organization
                    </SaveChangesButton>
                  }
                >
                  <div className="max-w-md">
                    <Field label="Organization Name" htmlFor="org-name" description="Your company or publication name.">
                      <Input id="org-name" value={orgName} onChange={(e) => setOrgName(e.target.value)} required />
                      <FieldError issues={orgIssues.name} />
                    </Field>
                  </div>
                </SettingsSection>
              </form>

              <form onSubmit={submitOrgCard("mfaPolicy")}>
                <SettingsSection
                  title="Two-Factor Policy"
                  description="Choose who must use 2FA to sign in."
                  footerHint={
                    orgDirty("mfaPolicy") ? (
                      <UnsavedChangesHint />
                    ) : (
                      "Applies to all sites in this organization. Saving may ask for 2FA confirmation."
                    )
                  }
                  footer={
                    <SaveChangesButton
                      type="submit"
                      dirty={orgDirty("mfaPolicy")}
                      saving={savingOrgCard === "mfaPolicy"}
                      disabled={orgMutation.isPending}
                    >
                      Save Policy
                    </SaveChangesButton>
                  }
                >
                  <div
                    className="divide-y divide-border overflow-hidden rounded-lg border border-border"
                    role="radiogroup"
                    aria-label="Two-Factor Policy"
                  >
                    {MFA_POLICY_OPTIONS.map((option) => {
                      const selected = mfaPolicy === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setMfaPolicy(option.value)}
                          className={cn(
                            "flex w-full items-start gap-3 px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60",
                            selected ? "bg-muted/60" : "hover:bg-muted/40",
                          )}
                        >
                          <span
                            className={cn(
                              "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
                              selected ? "border-primary" : "border-border-strong",
                            )}
                          >
                            {selected && <span className="h-2 w-2 rounded-full bg-primary" />}
                          </span>
                          <span className="space-y-0.5">
                            <span className="block text-sm font-medium text-foreground">{option.title}</span>
                            <span className="block text-sm text-muted-foreground">{option.description}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <FieldError issues={orgIssues.mfaPolicy} />
                </SettingsSection>
              </form>

              {isManagedMode && (
                <SettingsSection
                  title="Email Notification Preferences"
                  description="Choose which workspace events trigger outbound emails across your organization."
                  footerHint={
                    orgDirty("notifications") ? (
                      <UnsavedChangesHint />
                    ) : managed?.dashboardUrl ? (
                      <>
                        Storage, custom domains, and email delivery are managed in your{" "}
                        <a
                          href={managed.dashboardUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-foreground underline underline-offset-4"
                        >
                          OvertCMS Cloud dashboard
                        </a>
                        .
                      </>
                    ) : (
                      "Storage, custom domains, and email delivery are managed by OvertCMS Cloud."
                    )
                  }
                  footer={
                    <SaveChangesButton
                      dirty={orgDirty("notifications")}
                      saving={notificationsMutation.isPending}
                      disabled={orgQuery.isLoading}
                      onClick={() => notificationsMutation.mutate()}
                    >
                      Save Notification Preferences
                    </SaveChangesButton>
                  }
                >
                  <FormErrorBanner
                    error={notificationsMutation.error}
                    title="Could not save notification preferences"
                  />
                  <div className="divide-y divide-border">
                    <SettingRow
                      htmlFor="managed-notif-send-invitations"
                      title="Team Invitations"
                      description="Automatically email invite links and one-time codes to new teammates."
                      control={
                        <Switch
                          id="managed-notif-send-invitations"
                          checked={notifications.sendInvitations}
                          onCheckedChange={(checked) =>
                            setNotifications((prev) => ({ ...prev, sendInvitations: checked }))
                          }
                        />
                      }
                    />
                    <SettingRow
                      htmlFor="managed-notif-security-alerts"
                      title="Security Alerts"
                      description="Email users when passwords, 2FA, passkeys, active sessions, or workspace roles change."
                      control={
                        <Switch
                          id="managed-notif-security-alerts"
                          checked={notifications.securityAlerts}
                          onCheckedChange={(checked) =>
                            setNotifications((prev) => ({ ...prev, securityAlerts: checked }))
                          }
                        />
                      }
                    />
                    <SettingRow
                      htmlFor="managed-notif-agent-kill-switch"
                      title="AI Agent Kill-Switch Alerts"
                      description="Email owners and admins whenever AI agent writes are paused or resumed."
                      control={
                        <Switch
                          id="managed-notif-agent-kill-switch"
                          checked={notifications.agentKillSwitchAlerts}
                          onCheckedChange={(checked) =>
                            setNotifications((prev) => ({ ...prev, agentKillSwitchAlerts: checked }))
                          }
                        />
                      }
                    />
                  </div>
                </SettingsSection>
              )}
            </div>
          )}
        </TabsContent>
      )}

      {/* TAB 3: STORAGE & INFRASTRUCTURE */}
      {showInfrastructureTab && (
        <TabsContent value="infrastructure" className="mt-0 space-y-6">
          <FormErrorBanner error={runtimeQuery.error} title="Could not load runtime status" />

          {runtimeQuery.isLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-56 w-full rounded-lg" />
              <div className="grid gap-4 md:grid-cols-2">
                <Skeleton className="h-40 w-full rounded-lg" />
                <Skeleton className="h-40 w-full rounded-lg" />
              </div>
              <Skeleton className="h-48 w-full rounded-lg" />
            </div>
          ) : runtime ? (
            <div className="space-y-6">
              {/* Media Storage */}
              <SettingsSection
                title="Media Storage"
                description="Active binary storage backend and upload limits for media assets."
                headerAction={
                  <Badge variant={isS3Media ? "success" : "neutral"}>
                    {isS3Media ? "S3 / Cloudflare R2" : "Local Disk"}
                  </Badge>
                }
              >
                <KeyValueList
                  items={[
                    ...(isS3Media
                      ? [
                          { label: "Bucket", value: runtime.media.s3Bucket || "—", mono: true },
                          { label: "Endpoint", value: runtime.media.s3Endpoint || "AWS S3 Default", mono: true },
                          { label: "Region", value: runtime.media.s3Region || "—", mono: true },
                          {
                            label: "Path-Style Addressing",
                            value: (
                              <Badge variant={runtime.media.s3ForcePathStyle ? "neutral" : "outline"}>
                                {runtime.media.s3ForcePathStyle ? "Enabled" : "Virtual-hosted"}
                              </Badge>
                            ),
                          },
                        ]
                      : [{ label: "Local Directory", value: runtime.media.localDir || "—", mono: true }]),
                    {
                      label: "CDN URL Template",
                      value: runtime.media.cdnUrlTemplate ? (
                        <code className="break-all font-mono text-xs">{runtime.media.cdnUrlTemplate}</code>
                      ) : (
                        <Badge variant="outline">Direct from Core</Badge>
                      ),
                    },
                    { label: "Max Direct Upload Size", value: formatBytes(runtime.media.maxDirectBytes) },
                    { label: "Max Presigned Upload Size", value: formatBytes(runtime.media.maxPresignedBytes) },
                  ]}
                />

                <Collapsible open={r2GuideOpen} onOpenChange={setR2GuideOpen}>
                  <CollapsibleTrigger asChild>
                    <Button type="button" variant="ghost-muted" size="sm" className="-ml-2">
                      <ChevronDown className={cn("transition-transform duration-200", !r2GuideOpen && "-rotate-90")} />
                      Configure Cloudflare R2 / S3 / MinIO
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="space-y-3 pt-2">
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      Storage credentials live in server environment variables for security and are never stored in
                      the database or exposed to browser clients. Set these variables in your Core server environment
                      and restart:
                    </p>
                    <CodeBlock code={R2_ENV_SNIPPET} title=".env" copyLabel="Copy .env snippet" />
                  </CollapsibleContent>
                </Collapsible>
              </SettingsSection>

              {/* Email & SMTP */}
              <SettingsSection
                title="Email & SMTP"
                description="Optional outbound email for team invitations, security alerts, and AI agent kill-switch notices."
                headerAction={
                  smtpVerified ? (
                    <Badge variant="success" dot>
                      Verified &amp; Active
                    </Badge>
                  ) : smtpConfigured ? (
                    <Badge variant="warning" dot>
                      Configured · Needs Verification
                    </Badge>
                  ) : (
                    <Badge variant="neutral">Not Configured (Link-Only Invites)</Badge>
                  )
                }
                footerHint={
                  smtpConfigured
                    ? "Leave the recipient blank to test the handshake only."
                    : "Configure SMTP below to enable live verification."
                }
                footer={
                  smtpConfigured ? (
                    <Button
                      type="submit"
                      form="smtp-verify-form"
                      variant={smtpVerified ? "outline" : "default"}
                      loading={verifySmtpMutation.isPending}
                    >
                      {!verifySmtpMutation.isPending ? (
                        smtpTestEmail.trim() ? <Send /> : <CheckCircle2 />
                      ) : null}
                      {verifySmtpMutation.isPending
                        ? smtpTestEmail.trim()
                          ? "Sending…"
                          : "Verifying…"
                        : smtpTestEmail.trim()
                          ? "Send Test Email"
                          : "Verify SMTP"}
                    </Button>
                  ) : undefined
                }
              >
                {smtpConfigured && smtp && (
                  <>
                    <KeyValueList
                      items={[
                        { label: "Host", value: smtp.host || "—", mono: true },
                        { label: "Port", value: smtp.port ? String(smtp.port) : "—", mono: true },
                        { label: "From", value: smtp.from || "—", mono: true },
                        {
                          label: "TLS Mode",
                          value: (
                            <Badge variant="outline" className="font-mono">
                              {smtp.tlsMode || "auto"}
                            </Badge>
                          ),
                        },
                        {
                          label: "Authentication",
                          value: (
                            <Badge variant={smtp.hasAuth ? "neutral" : "outline"}>
                              {smtp.hasAuth ? "Authenticated" : "None"}
                            </Badge>
                          ),
                        },
                        {
                          label: "Admin URL",
                          value: smtp.adminBaseUrl ? (
                            <code className="break-all font-mono text-xs">{smtp.adminBaseUrl}</code>
                          ) : (
                            <span className="text-muted-foreground">Not set</span>
                          ),
                        },
                        {
                          label: "Last Verified",
                          value: smtp.verifiedAt ? (
                            <span title={formatRelativeDate(smtp.verifiedAt)}>{formatTimeAgo(smtp.verifiedAt)}</span>
                          ) : (
                            <span className="text-muted-foreground">Not yet verified</span>
                          ),
                        },
                      ]}
                    />

                    {smtp.lastError && (
                      <Alert variant="destructive">
                        <AlertCircle />
                        <AlertTitle>Email settings couldn&apos;t be verified</AlertTitle>
                        <AlertDescription className="space-y-1.5">
                          <p>{smtpProblem(smtp.lastError)}</p>
                          <details className="text-xs">
                            <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Mail server reply</summary>
                            <p className="mt-1 break-all font-mono">{smtp.lastError}</p>
                          </details>
                        </AlertDescription>
                      </Alert>
                    )}

                    <FormErrorBanner error={verifySmtpMutation.error} title="SMTP verification failed" />

                    <form id="smtp-verify-form" onSubmit={handleVerifySmtpSubmit} className="max-w-md">
                      <Field
                        label="Verify Connection & Send Test Email"
                        htmlFor="smtp-test-email"
                        description="Confirm SMTP credentials live. Leave blank to test the handshake only, or enter an email address to send a plain-text test message."
                      >
                        <Input
                          id="smtp-test-email"
                          type="email"
                          placeholder="Test recipient email (optional)"
                          value={smtpTestEmail}
                          onChange={(e) => setSmtpTestEmail(e.target.value)}
                          disabled={verifySmtpMutation.isPending}
                        />
                      </Field>
                    </form>
                  </>
                )}

                <Collapsible open={smtpGuideOpen} onOpenChange={setSmtpGuideOpen}>
                  <CollapsibleTrigger asChild>
                    <Button type="button" variant="ghost-muted" size="sm" className="-ml-2">
                      <ChevronDown className={cn("transition-transform duration-200", !smtpGuideOpen && "-rotate-90")} />
                      Configure SMTP
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="space-y-3 pt-2">
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      SMTP is completely optional — without it, team invitations continue to work via shareable
                      one-time links. All emails sent by OvertCMS are clean plain text for reliable deliverability.
                      Credentials live in Core server environment variables and are never stored in the database:
                    </p>
                    <CodeBlock code={SMTP_ENV_SNIPPET} title=".env" copyLabel="Copy SMTP .env snippet" />
                  </CollapsibleContent>
                </Collapsible>
              </SettingsSection>

              {/* Organization Email Notification Controls */}
              {canManageOrg && (
                <SettingsSection
                  title="Email Notification Controls"
                  description="Choose which workspace events trigger outbound emails across your organization."
                  footerHint={
                    orgDirty("notifications") ? (
                      <UnsavedChangesHint />
                    ) : !smtpVerified ? (
                      "Notifications are only emailed once SMTP is configured and verified. Until then, invitations use shareable one-time links."
                    ) : undefined
                  }
                  footer={
                    <SaveChangesButton
                      dirty={orgDirty("notifications")}
                      saving={notificationsMutation.isPending}
                      disabled={orgQuery.isLoading}
                      onClick={() => notificationsMutation.mutate()}
                    >
                      Save Notification Preferences
                    </SaveChangesButton>
                  }
                >
                  <FormErrorBanner
                    error={notificationsMutation.error}
                    title="Could not save notification preferences"
                  />

                  {orgQuery.isLoading ? (
                    <div className="space-y-3">
                      <Skeleton className="h-12 w-full rounded-lg" />
                      <Skeleton className="h-12 w-full rounded-lg" />
                      <Skeleton className="h-12 w-full rounded-lg" />
                    </div>
                  ) : (
                    <div className="divide-y divide-border">
                      <SettingRow
                        htmlFor="notif-send-invitations"
                        title="Team Invitations"
                        description="Automatically email invite links and one-time codes to new teammates when SMTP is verified."
                        control={
                          <Switch
                            id="notif-send-invitations"
                            checked={notifications.sendInvitations}
                            onCheckedChange={(checked) =>
                              setNotifications((prev) => ({ ...prev, sendInvitations: checked }))
                            }
                          />
                        }
                      />
                      <SettingRow
                        htmlFor="notif-security-alerts"
                        title="Security Alerts"
                        description="Email users when 2FA, passkeys, active sessions, or workspace roles change."
                        control={
                          <Switch
                            id="notif-security-alerts"
                            checked={notifications.securityAlerts}
                            onCheckedChange={(checked) =>
                              setNotifications((prev) => ({ ...prev, securityAlerts: checked }))
                            }
                          />
                        }
                      />
                      <SettingRow
                        htmlFor="notif-agent-kill-switch"
                        title="AI Agent Kill-Switch Alerts"
                        description="Email owners and admins whenever AI agent writes are paused or resumed."
                        control={
                          <Switch
                            id="notif-agent-kill-switch"
                            checked={notifications.agentKillSwitchAlerts}
                            onCheckedChange={(checked) =>
                              setNotifications((prev) => ({ ...prev, agentKillSwitchAlerts: checked }))
                            }
                          />
                        }
                      />
                    </div>
                  )}
                </SettingsSection>
              )}

              {/* Database & Cache + CDN Purge & Worker */}
              <div className="grid gap-6 md:grid-cols-2">
                <SettingsSection
                  title="Database & Cache"
                  description="Primary persistence engine and L2 caching layer."
                >
                  <KeyValueList
                    items={[
                      {
                        label: "Database Driver",
                        value: <Badge variant="neutral">{formatDbDriver(runtime.database.driver)}</Badge>,
                      },
                      {
                        label: "Redis / Valkey L2 Cache",
                        value: (
                          <Flag on={runtime.cache.redisEnabled} onLabel="Enabled" offLabel="In-process memory" />
                        ),
                      },
                    ]}
                  />
                </SettingsSection>

                <SettingsSection
                  title="CDN Purge & Background Worker"
                  description="Cache invalidation hooks and async job processing."
                >
                  <KeyValueList
                    items={[
                      {
                        label: "Surrogate-Key Purge",
                        value: runtime.cdnPurge.enabled ? (
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <StatusLabel tone="success" className="font-normal">
                              Enabled
                            </StatusLabel>
                            {runtime.cdnPurge.signed && <Badge variant="outline">HMAC Signed</Badge>}
                          </div>
                        ) : (
                          <StatusLabel tone="neutral" className="font-normal">
                            Not configured
                          </StatusLabel>
                        ),
                      },
                      ...(runtime.cdnPurge.enabled
                        ? [{ label: "Purge Webhook Host", value: runtime.cdnPurge.webhookHost || "—", mono: true }]
                        : []),
                      {
                        label: "Background Worker",
                        value: (
                          <Flag on={runtime.worker.enabled} onLabel="Enabled" offLabel="Disabled" offTone="warning" />
                        ),
                      },
                      {
                        label: "Worker Poll Interval",
                        value: <span className="font-mono text-xs">{runtime.worker.pollIntervalSeconds}s</span>,
                      },
                      {
                        label: "Private-IP Webhooks",
                        value: runtime.worker.webhookAllowPrivateIps ? (
                          <StatusLabel tone="warning" className="font-normal">
                            Allowed
                          </StatusLabel>
                        ) : (
                          <StatusLabel tone="success" className="font-normal">
                            Blocked (SSRF safe)
                          </StatusLabel>
                        ),
                      },
                    ]}
                  />
                </SettingsSection>
              </div>

              {/* Auth & Security Runtime */}
              <SettingsSection
                title="Auth & Security Runtime"
                description="Active authentication, WebAuthn passkey configuration, cookie posture, and token lifetimes."
              >
                <KeyValueList
                  items={[
                    {
                      label: "OIDC Single Sign-On",
                      value: runtime.auth.oidcEnabled ? (
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <StatusLabel tone="success" className="font-normal">
                            Enabled
                          </StatusLabel>
                          {runtime.auth.oidcIssuer && (
                            <code className="break-all font-mono text-xs text-muted-foreground">
                              {runtime.auth.oidcIssuer}
                            </code>
                          )}
                        </div>
                      ) : (
                        <StatusLabel tone="neutral" className="font-normal">
                          Not configured
                        </StatusLabel>
                      ),
                    },
                    { label: "WebAuthn RP ID", value: runtime.auth.webauthnRpId || "—", mono: true },
                    { label: "WebAuthn Origin", value: runtime.auth.webauthnRpOrigin || "—", mono: true },
                    {
                      label: "Authentication Required",
                      value: (
                        <Flag on={runtime.auth.authRequired} onLabel="Required" offLabel="Disabled" offTone="warning" />
                      ),
                    },
                    {
                      label: "Delivery API Key Required",
                      value: (
                        <StatusLabel
                          tone={runtime.auth.deliveryRequireApiKey ? "success" : "neutral"}
                          className="font-normal"
                        >
                          {runtime.auth.deliveryRequireApiKey ? "Required" : "Public Read"}
                        </StatusLabel>
                      ),
                    },
                    {
                      label: "Cookie Secure Flag",
                      value: (
                        <Flag
                          on={runtime.auth.cookieSecure}
                          onLabel="Secure (HTTPS)"
                          offLabel="Insecure (HTTP dev)"
                          offTone="warning"
                        />
                      ),
                    },
                    {
                      label: "Access / Refresh / Step-Up TTLs",
                      value: (
                        <span className="font-mono text-xs">
                          {formatTtl(runtime.auth.accessTokenTtlSeconds)} /{" "}
                          {formatTtl(runtime.auth.refreshTokenTtlSeconds)} /{" "}
                          {formatTtl(runtime.auth.stepUpMfaTtlSeconds)}
                        </span>
                      ),
                    },
                  ]}
                />
              </SettingsSection>

              {/* Deployment Topology */}
              <SettingsSection
                title="Deployment Topology"
                description="Running Core version, listener mode, and active service planes."
              >
                <KeyValueList
                  items={[
                    { label: "Core Version", value: runtime.version || "—", mono: true },
                    {
                      label: "Listener Mode",
                      value: <Badge variant="neutral">{runtime.splitMode ? "Split-Listener" : "Combined"}</Badge>,
                    },
                    {
                      label: "Enabled Planes",
                      value: (
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {(runtime.planes ?? []).length > 0 ? (
                            runtime.planes.map((plane) => (
                              <Badge key={plane} variant="outline" className="font-mono">
                                {plane}
                              </Badge>
                            ))
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </div>
                      ),
                    },
                    ...(runtime.collab?.enabled
                      ? [
                          {
                            label: "Realtime Collaboration",
                            value: (
                              <Badge variant="success" dot>
                                Enabled · Yjs CRDT + Live Presence
                              </Badge>
                            ),
                          },
                        ]
                      : []),
                  ]}
                />
              </SettingsSection>
            </div>
          ) : null}
        </TabsContent>
      )}

      {/* TAB 4: BACKUP & PORTABILITY */}
      {canManageSite && (
        <TabsContent value="portability" className="mt-0 space-y-6">
          <SettingsSection
            title="Export Site (.ndjson)"
            description="Download a portable, line-delimited JSON snapshot of this site for backups, staging migrations, or version control."
            footerHint={<span className="font-mono text-xs">{siteSlug}-export.ndjson</span>}
            footer={
              <Button
                type="button"
                onClick={() => void handleExportSite()}
                loading={exporting}
                disabled={exporting || !siteSlug}
              >
                {!exporting ? <Download /> : null}
                {exporting ? "Exporting…" : "Export Site (.ndjson)"}
              </Button>
            }
          >
            <FormErrorBanner error={exportError} title="Could not export site archive" />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1 rounded-lg bg-muted/40 p-4">
                <p className="text-sm font-medium text-foreground">Included in archive</p>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Site configuration, reusable blocks (components), content models, media metadata, entries, and
                  redirects.
                </p>
              </div>
              <div className="space-y-1 rounded-lg bg-muted/40 p-4">
                <p className="text-sm font-medium text-foreground">Excluded for security &amp; size</p>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  No users or passwords, API keys, active sessions, MFA secrets, or webhook signing secrets. Media
                  binary files are synced separately from local disk or S3 / R2.
                </p>
              </div>
            </div>
          </SettingsSection>

          <SettingsSection
            title="Import Site (.ndjson)"
            description={
              <>
                Validate an exported archive first with a dry run, then apply it to{" "}
                <span className="font-medium text-foreground">{site?.name || siteSlug}</span>. Applying an import
                requires step-up 2FA confirmation when MFA is enabled.
              </>
            }
            footerHint={
              !selectedImportFile
                ? "Step 1: choose an archive."
                : !dryRunResult?.valid
                  ? "Step 2: validate the archive with a dry run."
                  : "Step 3: import the validated archive."
            }
            footer={
              <>
                <Button
                  type="button"
                  variant="outline"
                  loading={dryRunMutation.isPending}
                  disabled={!selectedImportFile || dryRunMutation.isPending || applyImportMutation.isPending}
                  onClick={() => {
                    if (selectedImportFile) dryRunMutation.mutate(selectedImportFile);
                  }}
                >
                  {!dryRunMutation.isPending ? <CheckCircle2 /> : null}
                  {dryRunMutation.isPending ? "Validating…" : "Validate Archive (Dry Run)"}
                </Button>
                <Button
                  type="button"
                  disabled={
                    !selectedImportFile ||
                    !dryRunResult?.valid ||
                    dryRunMutation.isPending ||
                    applyImportMutation.isPending
                  }
                  onClick={() => setConfirmImportOpen(true)}
                >
                  <Upload />
                  {applyImportMutation.isPending ? "Importing…" : "Import into Site"}
                </Button>
              </>
            }
          >
            <FormErrorBanner error={importError} title="Archive import failed" />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingArchive(true);
              }}
              onDragLeave={() => setIsDraggingArchive(false)}
              onDrop={handleArchiveDrop}
              className={cn(
                "flex flex-col items-center justify-center rounded-lg border border-dashed border-border-strong/70 bg-muted/25 px-6 py-8 text-center transition-colors",
                isDraggingArchive && "border-brand bg-brand/[0.05]",
              )}
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground shadow-xs">
                <FileUp className="h-4 w-4" />
              </div>

              {selectedImportFile ? (
                <div className="mt-3 space-y-0.5">
                  <p className="text-sm font-medium text-foreground">{selectedImportFile.name}</p>
                  <p className="text-xs text-muted-foreground">{formatBytes(selectedImportFile.size)}</p>
                </div>
              ) : (
                <>
                  <p className="mt-3 text-sm font-medium text-foreground">
                    Drop an <Code>.ndjson</Code> archive here, or click to browse
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Accepts <Code>.ndjson</Code>, <Code>.jsonl</Code>, or <Code>.txt</Code> portable exports.
                  </p>
                </>
              )}

              <input
                ref={importFileInputRef}
                type="file"
                aria-label="Select site export archive"
                accept=".ndjson,.jsonl,.txt"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  selectArchiveFile(file);
                  e.target.value = "";
                }}
              />

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={dryRunMutation.isPending || applyImportMutation.isPending}
                  onClick={() => importFileInputRef.current?.click()}
                >
                  {selectedImportFile ? "Choose Different File" : "Choose File"}
                </Button>
                {selectedImportFile && (
                  <Button
                    type="button"
                    variant="ghost-muted"
                    size="sm"
                    disabled={dryRunMutation.isPending || applyImportMutation.isPending}
                    onClick={() => selectArchiveFile(null)}
                  >
                    Clear
                  </Button>
                )}
              </div>
            </div>

            {appliedImportResult ? (
              <ImportSummaryReport result={appliedImportResult} mode="applied" />
            ) : dryRunResult ? (
              <ImportSummaryReport result={dryRunResult} mode="dry_run" />
            ) : null}
          </SettingsSection>
        </TabsContent>
      )}

      {/* Confirm Import Dialog */}
      <AlertDialog
        open={confirmImportOpen}
        onOpenChange={(open) => {
          if (!applyImportMutation.isPending) setConfirmImportOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Import archive into &ldquo;{site?.name || siteSlug}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              This will upsert site configuration, reusable blocks, content models, media metadata, entries, and
              redirects from <span className="font-mono text-foreground">{selectedImportFile?.name}</span>. Step-up 2FA
              verification may be requested before changes are written.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={applyImportMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={applyImportMutation.isPending || !selectedImportFile}
              onClick={(e) => {
                e.preventDefault();
                if (selectedImportFile) {
                  applyImportMutation.mutate(selectedImportFile);
                }
              }}
            >
              {applyImportMutation.isPending ? "Importing…" : "Confirm & Import"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Tabs>
  );
}
