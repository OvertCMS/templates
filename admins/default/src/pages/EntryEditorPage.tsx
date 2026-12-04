import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Eye,
  FileText,
  GitCompare,
  History,
  Link2,
  Info,
  MoreHorizontal,
  PanelRight,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type * as Y from "yjs";
import { ApiError } from "@/api/client";
import { collabApi, entriesApi } from "@/api/endpoints";
import type {
  BodyPatch,
  Entry,
  EntrySavedCollabEvent,
  FieldDefinition,
  HTMLWarning,
  SchemaWarning,
  ValidationIssue,
} from "@/api/types";
import { ActiveEditorsBar } from "@/components/editor/ActiveEditorsBar";
import {
  DraftPublishedDiffDialog,
  hasDraftVsPublishedDiff,
} from "@/components/editor/DraftPublishedDiffDialog";
import {
  DynamicFieldRenderer,
  type FieldCollabContext,
} from "@/components/editor/DynamicFieldRenderer";
import { EntryStatusPill } from "@/components/editor/EntryStatusPill";
import { EntryVersionsSheet } from "@/components/editor/EntryVersionsSheet";
import { DEFAULT_PREVIEW_TTL_SECONDS, PreviewTokenDialog } from "@/components/editor/PreviewTokenDialog";
import { EmptyState } from "@/components/EmptyState";
import { TopbarActions, useShellLayout } from "@/components/layout/shell-context";
import { CopyButton } from "@/components/patterns/copy-button";
import { SectionHeader } from "@/components/patterns/settings-section";
import { KeyValueList } from "@/components/patterns/status";
import { FormErrorBanner } from "@/components/FormErrorBanner";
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
import { Button, buttonVariants } from "@/components/ui/button";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { SimpleTooltip, TooltipProvider } from "@/components/ui/tooltip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { useSite } from "@/contexts/SiteContext";
import {
  LOCAL_FIELD_ORIGIN,
  OvertCollabProvider,
  type CollabStateSnapshot,
} from "@/lib/collab-provider";
import { CAPABILITIES } from "@/lib/rbac";
import { buildPreviewUrl, entryPublicUrl, isAbsoluteHttpUrl } from "@/lib/public-url";
import { cn, createIdempotencyKey, formatRelativeDate, formatTimeAgo } from "@/lib/utils";
import { errorMessage } from "@/lib/errors";

interface EntryEditorPageProps {
  singletonSlug?: string;
}

type TakedownKind = "unpublish" | "archive" | "trash" | "purge";

interface VersionConflictInfo {
  currentVersion?: number;
  expectedVersion?: number;
  updatedByName?: string;
  updatedAt?: string;
  message: string;
}

interface ReferenceInUseInfo {
  message: string;
  referencedBy: Array<{ id: string; postType: string; field: string }>;
  action: "trash" | "purge";
}

interface FieldGroup {
  name: string | null;
  fields: FieldDefinition[];
}

const INITIAL_COLLAB_STATE: CollabStateSnapshot = {
  status: "disconnected",
  synced: false,
  canEdit: false,
  self: null,
  editors: [],
  roomId: null,
};

function buildInitialDefaults(fields: FieldDefinition[]): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const f of fields) {
    if (f.defaultValue !== undefined) {
      data[f.key] = f.defaultValue;
    }
  }
  return data;
}

function localDatetimeToIso(val: string): string {
  if (!val.trim()) return "";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return val;
  return d.toISOString();
}

function extractVersionConflict(err: unknown): VersionConflictInfo | null {
  if (!(err instanceof ApiError) || err.status !== 409 || err.code !== "version_conflict") {
    return null;
  }
  const d = err.details ?? {};
  const updatedBy =
    d.updatedBy && typeof d.updatedBy === "object"
      ? (d.updatedBy as { name?: string; id?: string; kind?: string })
      : undefined;
  return {
    currentVersion: typeof d.currentVersion === "number" ? d.currentVersion : undefined,
    expectedVersion: typeof d.expectedVersion === "number" ? d.expectedVersion : undefined,
    updatedByName: updatedBy?.name || updatedBy?.id,
    updatedAt: typeof d.updatedAt === "string" ? d.updatedAt : undefined,
    message: errorMessage(err),
  };
}

function extractReferenceInUse(err: unknown, action: "trash" | "purge"): ReferenceInUseInfo | null {
  if (!(err instanceof ApiError) || err.status !== 409 || err.code !== "reference_in_use") {
    return null;
  }
  const d = err.details ?? {};
  const rawRefs = Array.isArray(d.referencedBy) ? d.referencedBy : [];
  const referencedBy = rawRefs
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({
      id: String(item.id ?? ""),
      postType: String(item.postType ?? ""),
      field: String(item.field ?? ""),
    }));
  return {
    message: errorMessage(err),
    referencedBy,
    action,
  };
}

function extractUrlPrefix(urlTemplate?: string): string {
  if (!urlTemplate) return "/";
  const idx = urlTemplate.indexOf("{slug}");
  if (idx >= 0) {
    return urlTemplate.slice(0, idx) || "/";
  }
  return urlTemplate.endsWith("/") ? urlTemplate : `${urlTemplate}/`;
}

function groupFieldsByUiGroup(fields: FieldDefinition[]): FieldGroup[] {
  if (fields.length === 0) return [];
  const hasGroups = fields.some((f) => Boolean(f.ui?.group?.trim()));
  if (!hasGroups) {
    return [{ name: null, fields }];
  }
  const map = new Map<string, FieldDefinition[]>();
  for (const f of fields) {
    const grp = f.ui?.group?.trim() || "Details";
    const list = map.get(grp) ?? [];
    list.push(f);
    map.set(grp, list);
  }
  return Array.from(map.entries()).map(([name, grpFields]) => ({ name, fields: grpFields }));
}

/** Tooltip that works even when no app-level TooltipProvider is mounted (unit tests, isolated renders). */
function Tip({ content, children, side = "bottom" }: { content: ReactNode; children: ReactNode; side?: "top" | "bottom" }) {
  return (
    <TooltipProvider>
      <SimpleTooltip content={content} side={side}>
        {children}
      </SimpleTooltip>
    </TooltipProvider>
  );
}

/** Quiet inspector block: small heading + content, separated from siblings by a hairline. */
function InspectorSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3 border-t border-border pt-5 first:border-t-0 first:pt-0">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-foreground">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function isDesktopViewport(): boolean {
  return typeof window === "undefined" ? true : window.innerWidth >= 1024;
}

function defaultInspectorOpen(): boolean {
  // Document Mode keeps every non-body field in the panel, so show it whenever there's room.
  return typeof window !== "undefined" && window.innerWidth >= 1024;
}

export function EntryEditorPage({ singletonSlug }: EntryEditorPageProps) {
  const params = useParams<{ postType?: string; entryId?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, can } = useAuth();
  const { site, siteSlug, schema, isLoadingSchema } = useSite();

  const postTypeSlug = singletonSlug ?? params.postType ?? "";
  const isSingleton = Boolean(singletonSlug);
  const entryIdParam = isSingleton ? undefined : params.entryId;
  const isNew = !isSingleton && !entryIdParam;

  const queryLocale = searchParams.get("locale") || "";
  const queryTranslationGroupId = searchParams.get("translationGroupId") || undefined;
  const queryPrefillField = searchParams.get("prefillField") || "";
  const queryPrefillValue = searchParams.get("prefillValue");

  const postType = useMemo(
    () => schema?.postTypes.find((pt) => pt.slug === postTypeSlug) ?? null,
    [schema, postTypeSlug],
  );
  const components = useMemo(() => schema?.components ?? [], [schema]);
  const hasMultipleLocales = (site?.locales?.length ?? 1) > 1;

  // Dual-Mode Detection: Editorial/Document Model vs Structured Record Model
  const hasRichHtmlField = useMemo(
    () => Boolean(postType?.fields.some((f) => f.type === "rich_html")),
    [postType],
  );

  const [locale, setLocale] = useState<string>(queryLocale || site?.defaultLocale || "en");
  useEffect(() => {
    if (isNew) {
      setLocale(queryLocale || site?.defaultLocale || "en");
    }
  }, [queryLocale, site?.defaultLocale, isNew]);

  const entryQuery = useQuery({
    queryKey: isSingleton
      ? ["singleton", siteSlug, postTypeSlug, locale]
      : ["entry", siteSlug, postTypeSlug, entryIdParam],
    queryFn: async () => {
      if (isSingleton) {
        try {
          const res = await entriesApi.getSingleton(siteSlug, postTypeSlug, locale);
          return res.entry;
        } catch (err) {
          if (err instanceof ApiError && err.status === 404 && err.code === "entry_not_found") {
            return null;
          }
          throw err;
        }
      }
      const res = await entriesApi.get(siteSlug, postTypeSlug, entryIdParam!);
      return res.entry;
    },
    enabled: Boolean(siteSlug && postTypeSlug && (!isNew || isSingleton)),
    retry: false,
  });

  const entry: Entry | null = entryQuery.data ?? null;

  // Query sibling translations when site has multiple locales and we're editing an existing collection entry
  const translationsQuery = useQuery({
    queryKey: ["entry-translations", siteSlug, postTypeSlug, entry?.translationGroupId || entry?.id],
    queryFn: async () => {
      const res = await entriesApi.list(siteSlug, postTypeSlug, { limit: 100 });
      const groupId = entry?.translationGroupId || entry?.id;
      return (res.entries ?? []).filter(
        (item) => item.id === entry?.id || (groupId && item.translationGroupId === groupId),
      );
    },
    enabled: Boolean(hasMultipleLocales && !isSingleton && entry && siteSlug && postTypeSlug),
    staleTime: 30_000,
  });

  const [formData, setFormData] = useState<Record<string, unknown>>({});
  const [clearFields, setClearFields] = useState<string[]>([]);
  const [bodyPatchesByField, setBodyPatchesByField] = useState<Record<string, BodyPatch[]>>({});
  const [commitMessage, setCommitMessage] = useState("");
  const [idempotencyOverride, setIdempotencyOverride] = useState("");
  const [actionError, setActionError] = useState<unknown>(null);
  const [versionConflict, setVersionConflict] = useState<VersionConflictInfo | null>(null);
  const [referenceInUse, setReferenceInUse] = useState<ReferenceInUseInfo | null>(null);
  const [htmlWarnings, setHtmlWarnings] = useState<HTMLWarning[]>([]);
  const [schemaWarnings, setSchemaWarnings] = useState<SchemaWarning[]>([]);
  const [dryRunResult, setDryRunResult] = useState<{
    valid: boolean;
    publicUrl?: string;
    warnings?: HTMLWarning[];
  } | null>(null);

  // Side Panel state: open by default on desktop when editing a Document/Editorial model
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(defaultInspectorOpen);
  const [isDesktop, setIsDesktop] = useState<boolean>(isDesktopViewport);
  const [panelTab, setPanelTab] = useState<"fields" | "settings">("fields");
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [techDetailsOpen, setTechDetailsOpen] = useState(false);

  // Lifecycle & tool dialogs
  const [publishDialogOpen, setPublishDialogOpen] = useState(false);
  const [publishUnpublishAt, setPublishUnpublishAt] = useState("");
  const [scheduleDialogOpen, setScheduleDialogOpen] = useState(false);
  const [scheduledAtInput, setScheduledAtInput] = useState("");
  const [scheduleUnpublishAt, setScheduleUnpublishAt] = useState("");
  const [pendingTakedown, setPendingTakedown] = useState<{ kind: TakedownKind; message: string } | null>(null);
  const [purgeConfirmOpen, setPurgeConfirmOpen] = useState(false);
  const [diffOpen, setDiffOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewOpening, setPreviewOpening] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);

  // Real-time collaboration & live presence state
  const [collabProvider, setCollabProvider] = useState<OvertCollabProvider | null>(null);
  const [collabState, setCollabState] = useState<CollabStateSnapshot>(INITIAL_COLLAB_STATE);
  const [externalUpdate, setExternalUpdate] = useState<EntrySavedCollabEvent | null>(null);

  const collabProviderRef = useRef<OvertCollabProvider | null>(null);
  const entryRef = useRef<Entry | null>(entry);
  entryRef.current = entry;
  const entryQueryRef = useRef(entryQuery);
  entryQueryRef.current = entryQuery;
  const queryClientRef = useRef(queryClient);
  queryClientRef.current = queryClient;
  const syncScopeRef = useRef({ siteSlug, postTypeSlug });
  syncScopeRef.current = { siteSlug, postTypeSlug };
  const lastKnownSavedVersionRef = useRef<number>(0);
  const hasUnsavedLocalEditsRef = useRef<boolean>(false);

  // Partition fields for Mode A (Document: the primary rich_html body owns the canvas and every
  // other field — title, slug, excerpt, references… — lives in the panel's Fields tab) vs
  // Mode B (Structured Record: all fields in a centred form).
  const {
    heroTitleField,
    richHtmlFields,
    canvasRichField,
    metadataFields,
    metadataFieldGroups,
    allFieldGroups,
  } = useMemo(() => {
    if (!postType) {
      return {
        heroTitleField: null as FieldDefinition | null,
        richHtmlFields: [] as FieldDefinition[],
        canvasRichField: null as FieldDefinition | null,
        metadataFields: [] as FieldDefinition[],
        metadataFieldGroups: [] as FieldGroup[],
        allFieldGroups: [] as FieldGroup[],
      };
    }

    const sorted = [...postType.fields].sort((a, b) => (a.ui?.order ?? 0) - (b.ui?.order ?? 0));

    const titleCandidate =
      (postType.displayField
        ? sorted.find((f) => f.key === postType.displayField && f.type === "string")
        : undefined) ??
      sorted.find((f) => (f.key === "title" || f.key === "name") && f.type === "string") ??
      null;

    const richFields = sorted.filter((f) => f.type === "rich_html");
    const primaryRich = richFields[0] ?? null;
    const metaFields = primaryRich ? sorted.filter((f) => f.key !== primaryRich.key) : sorted;

    return {
      heroTitleField: titleCandidate,
      // Every rich field (drives Yjs fragment vs. map sync), not just the canvas one.
      richHtmlFields: richFields,
      canvasRichField: primaryRich,
      metadataFields: metaFields,
      metadataFieldGroups: groupFieldsByUiGroup(metaFields),
      allFieldGroups: groupFieldsByUiGroup(sorted),
    };
  }, [postType]);

  const richHtmlKeySet = useMemo(
    () => new Set(richHtmlFields.map((f) => f.key)),
    [richHtmlFields],
  );
  const richHtmlKeysRef = useRef<Set<string>>(richHtmlKeySet);
  richHtmlKeysRef.current = richHtmlKeySet;

  // Sync default panel openness & tab when switching content models
  useEffect(() => {
    setInspectorOpen(defaultInspectorOpen());
    setPanelTab(hasRichHtmlField && metadataFields.length > 0 ? "fields" : "settings");
  }, [postTypeSlug, hasRichHtmlField, metadataFields.length]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Reset version tracking when navigating to a different entry
  const activeEntryId = entry?.id ?? "";
  useEffect(() => {
    lastKnownSavedVersionRef.current = entry?.version ?? 0;
    hasUnsavedLocalEditsRef.current = false;
    setExternalUpdate(null);
  }, [activeEntryId]);

  // Sync loaded entry into form state
  useEffect(() => {
    if (entry) {
      setFormData(entry.draftData ? { ...entry.draftData } : {});
      setLocale(entry.locale || site?.defaultLocale || "en");
      setClearFields([]);
      setBodyPatchesByField({});
      setVersionConflict(null);
      setReferenceInUse(null);
      lastKnownSavedVersionRef.current = Math.max(lastKnownSavedVersionRef.current, entry.version);
      hasUnsavedLocalEditsRef.current = false;
    } else if ((isNew || isSingleton) && postType) {
      const defaults = buildInitialDefaults(postType.fields);
      if (isNew && queryPrefillField && queryPrefillValue !== null && queryPrefillValue !== "") {
        const matchingField = postType.fields.find((f) => f.key === queryPrefillField);
        if (matchingField) {
          defaults[queryPrefillField] = queryPrefillValue;
        }
      }
      setFormData(defaults);
      setClearFields([]);
      setBodyPatchesByField({});
      hasUnsavedLocalEditsRef.current = false;
    }
  }, [entry, isNew, isSingleton, postType, site?.defaultLocale, queryPrefillField, queryPrefillValue]);

  // Permissions
  const canEdit = useMemo(() => {
    if (isNew) return can(CAPABILITIES.ENTRY_CREATE);
    if (isSingleton && !entry) return can(CAPABILITIES.ENTRY_EDIT_ALL) || can(CAPABILITIES.ENTRY_CREATE);
    if (can(CAPABILITIES.ENTRY_EDIT_ALL)) return true;
    if (can(CAPABILITIES.ENTRY_EDIT_OWN) && entry?.createdBy?.id && user?.id && entry.createdBy.id === user.id) {
      return true;
    }
    return false;
  }, [can, isNew, isSingleton, entry, user]);

  const canPublish = can(CAPABILITIES.ENTRY_PUBLISH) && Boolean(postType?.capabilities.publish);
  const canSchedule = can(CAPABILITIES.ENTRY_PUBLISH) && Boolean(postType?.capabilities.schedule);
  const canDelete = can(CAPABILITIES.ENTRY_DELETE) && Boolean(postType?.capabilities.delete);
  const isTrashed = entry?.status === "trashed";
  const formDisabled = !canEdit || isTrashed;

  // Real-Time Collaboration Provider lifecycle (existing, non-trashed entries only)
  const collabEntryId = entry?.id && !isTrashed ? entry.id : "";
  const collabLocale = isSingleton ? locale : "";

  useEffect(() => {
    if (!siteSlug || !postTypeSlug || !collabEntryId) {
      collabProviderRef.current = null;
      setCollabProvider(null);
      setCollabState(INITIAL_COLLAB_STATE);
      return;
    }

    const provider = new OvertCollabProvider({
      mintToken: () =>
        isSingleton
          ? collabApi.mintSingletonToken(siteSlug, postTypeSlug, collabLocale || undefined)
          : collabApi.mintEntryToken(siteSlug, postTypeSlug, collabEntryId),
      locale: isSingleton && collabLocale ? collabLocale : undefined,
      onStateChange: (snapshot) => {
        setCollabState(snapshot);
      },
      onEntrySaved: (evt) => {
        const currentVersion = Math.max(
          entryRef.current?.version ?? 0,
          lastKnownSavedVersionRef.current,
        );
        if (evt.version <= currentVersion) {
          return;
        }
        lastKnownSavedVersionRef.current = evt.version;
        const actorName = evt.actor?.name || evt.actor?.kind || "Collaborator";
        toast.info(`${actorName} saved v${evt.version}`);
        void queryClientRef.current.invalidateQueries({
          queryKey: ["entries", syncScopeRef.current.siteSlug, syncScopeRef.current.postTypeSlug],
        });

        // If another human saved and we have no local unsaved changes, refresh cache automatically
        // so version & ETag stay current and avoid false 409 conflicts.
        if (!hasUnsavedLocalEditsRef.current && evt.actor?.kind === "user") {
          void entryQueryRef.current.refetch();
        } else {
          setExternalUpdate(evt);
        }
      },
      onError: (code, message) => {
        if (code === "read_only") {
          toast.warning(message || "Read-only session: edits cannot be broadcast");
        }
      },
    });

    const fieldsMap = provider.doc.getMap<unknown>("fields");
    const handleRemoteFieldsChange = (event: Y.YMapEvent<unknown>) => {
      if (event.transaction.origin === LOCAL_FIELD_ORIGIN) return;
      setFormData((prev) => {
        let changed = false;
        const next = { ...prev };
        event.keysChanged.forEach((key) => {
          if (richHtmlKeysRef.current.has(key)) return;
          if (fieldsMap.has(key)) {
            const remoteVal = fieldsMap.get(key);
            if (next[key] !== remoteVal) {
              next[key] = remoteVal;
              changed = true;
            }
          } else if (key in next) {
            delete next[key];
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    };
    fieldsMap.observe(handleRemoteFieldsChange);

    collabProviderRef.current = provider;
    setCollabProvider(provider);
    provider.connect();

    return () => {
      fieldsMap.unobserve(handleRemoteFieldsChange);
      if (collabProviderRef.current === provider) {
        collabProviderRef.current = null;
      }
      setCollabProvider(null);
      setCollabState(INITIAL_COLLAB_STATE);
      provider.destroy();
    };
  }, [siteSlug, postTypeSlug, collabEntryId, isSingleton, collabLocale]);

  // Apply any already-synced structured field edits from Y.Map("fields") for late-joining peers
  useEffect(() => {
    if (!collabProvider || !collabState.synced) return;
    const fieldsMap = collabProvider.doc.getMap<unknown>("fields");
    if (fieldsMap.size === 0) return;

    setFormData((prev) => {
      let changed = false;
      const next = { ...prev };
      fieldsMap.forEach((val, key) => {
        if (richHtmlKeysRef.current.has(key)) return;
        if (next[key] !== val) {
          next[key] = val;
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [collabProvider, collabState.synced]);

  const handleFieldFocus = useCallback((fieldLabel: string) => {
    collabProviderRef.current?.setActiveField(fieldLabel);
  }, []);

  const richHtmlCollab = useMemo<FieldCollabContext | undefined>(() => {
    if (!collabProvider || !entry || isTrashed || collabState.status === "disconnected") {
      return undefined;
    }
    return {
      ydoc: collabProvider.doc,
      awareness: collabProvider.awareness,
      user: {
        name: collabState.self?.name || user?.displayName || user?.email || "Editor",
        color: collabState.self?.color || "#2563EB",
      },
      canEdit: collabState.canEdit && canEdit,
      synced: collabState.synced,
    };
  }, [
    collabProvider,
    entry,
    isTrashed,
    collabState.status,
    collabState.self?.name,
    collabState.self?.color,
    collabState.canEdit,
    collabState.synced,
    user?.displayName,
    user?.email,
    canEdit,
  ]);

  const issues: ValidationIssue[] = useMemo(() => {
    return actionError instanceof ApiError ? actionError.issues : [];
  }, [actionError]);

  const metadataHasIssues = useMemo(() => {
    if (!hasRichHtmlField || issues.length === 0 || metadataFields.length === 0) return false;
    const metaKeys = new Set(metadataFields.map((f) => f.key));
    return issues.some((issue) => {
      const raw = issue.field?.trim();
      if (!raw) return false;
      const rootKey = raw.split(/[.[]/)[0] ?? "";
      return metaKeys.has(rootKey);
    });
  }, [hasRichHtmlField, issues, metadataFields]);

  // Auto-surface Fields tab when a validation issue lands on a side-panel metadata field
  useEffect(() => {
    if (metadataHasIssues) {
      setInspectorOpen(true);
      setMobileInspectorOpen(true);
      setPanelTab("fields");
    }
  }, [metadataHasIssues]);

  const resolveIdempotencyKey = (prefix: string) =>
    idempotencyOverride.trim() || createIdempotencyKey(prefix);

  const handleFieldChange = (key: string, nextVal: unknown) => {
    hasUnsavedLocalEditsRef.current = true;
    setFormData((prev) => {
      const copy = { ...prev };
      if (nextVal === undefined) {
        delete copy[key];
      } else {
        copy[key] = nextVal;
      }
      return copy;
    });

    const provider = collabProviderRef.current;
    if (provider && provider.canEdit && !richHtmlKeysRef.current.has(key)) {
      const fieldsMap = provider.doc.getMap<unknown>("fields");
      provider.doc.transact(() => {
        if (nextVal === undefined) {
          fieldsMap.delete(key);
        } else {
          fieldsMap.set(key, nextVal);
        }
      }, LOCAL_FIELD_ORIGIN);
    }
  };

  const handleToggleClearField = (fieldKey: string) => {
    setClearFields((prev) =>
      prev.includes(fieldKey) ? prev.filter((k) => k !== fieldKey) : [...prev, fieldKey],
    );
  };

  const buildCleanedPayload = () => {
    const clearSet = new Set(clearFields);
    const activePatches: Record<string, BodyPatch[]> = {};
    for (const [fk, patches] of Object.entries(bodyPatchesByField)) {
      if (patches.length > 0 && !clearSet.has(fk)) {
        activePatches[fk] = patches;
      }
    }

    const data: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(formData)) {
      if (clearSet.has(k)) continue;
      if (activePatches[k]) continue;
      if (v !== undefined) {
        data[k] = v;
      }
    }
    return {
      data,
      clearFields: clearFields.length > 0 ? clearFields : undefined,
      bodyPatches: Object.keys(activePatches).length > 0 ? activePatches : undefined,
    };
  };

  const syncUpdatedEntry = (updated: Entry) => {
    lastKnownSavedVersionRef.current = Math.max(lastKnownSavedVersionRef.current, updated.version);
    hasUnsavedLocalEditsRef.current = false;
    setExternalUpdate(null);
    if (isSingleton) {
      queryClient.setQueryData(["singleton", siteSlug, postTypeSlug, updated.locale || locale], updated);
    } else {
      queryClient.setQueryData(["entry", siteSlug, postTypeSlug, updated.id], updated);
      if (entryIdParam && entryIdParam !== updated.id) {
        queryClient.setQueryData(["entry", siteSlug, postTypeSlug, entryIdParam], updated);
      }
    }
    void queryClient.invalidateQueries({ queryKey: ["entries", siteSlug, postTypeSlug] });
    setFormData(updated.draftData ? { ...updated.draftData } : {});
    setClearFields([]);
    setBodyPatchesByField({});
    setCommitMessage("");
    setIdempotencyOverride("");
    setActionError(null);
    setVersionConflict(null);
    setReferenceInUse(null);
    setDryRunResult(null);
  };

  const handleMutationError = (
    err: unknown,
    context?: { takedownKind?: TakedownKind; refAction?: "trash" | "purge" },
  ) => {
    const conflict = extractVersionConflict(err);
    if (conflict) {
      setVersionConflict(conflict);
      setActionError(null);
      return;
    }

    if (
      context?.takedownKind &&
      err instanceof ApiError &&
      err.status === 409 &&
      err.code === "live_takedown_confirmation_required"
    ) {
      setPendingTakedown({ kind: context.takedownKind, message: errorMessage(err) });
      return;
    }

    if (context?.refAction) {
      const refErr = extractReferenceInUse(err, context.refAction);
      if (refErr) {
        setReferenceInUse(refErr);
        setActionError(null);
        return;
      }
    }

    setActionError(err);
  };

  // --- Save / Create Mutation ---
  const saveMutation = useMutation({
    mutationFn: async () => {
      const { data, clearFields: cf, bodyPatches } = buildCleanedPayload();
      const idempotencyKey = resolveIdempotencyKey("save");

      if (isSingleton) {
        return await entriesApi.updateSingleton(
          siteSlug,
          postTypeSlug,
          {
            expectedVersion: entry?.version,
            data,
            clearFields: cf,
            bodyPatches,
            commitMessage: commitMessage.trim() || undefined,
          },
          { locale, idempotencyKey },
        );
      }

      if (isNew || !entry) {
        const res = await entriesApi.create(
          siteSlug,
          postTypeSlug,
          {
            locale,
            translationGroupId: queryTranslationGroupId,
            status: "draft",
            data,
            commitMessage: commitMessage.trim() || undefined,
          },
          { idempotencyKey },
        );
        return { changed: true, entry: res.entry!, warnings: res.warnings, schemaWarnings: res.schemaWarnings };
      }

      return await entriesApi.update(
        siteSlug,
        postTypeSlug,
        entry.id,
        {
          expectedVersion: entry.version,
          data,
          clearFields: cf,
          bodyPatches,
          commitMessage: commitMessage.trim() || undefined,
        },
        { idempotencyKey },
      );
    },
    onSuccess: (res) => {
      setHtmlWarnings(res.warnings ?? []);
      setSchemaWarnings(res.schemaWarnings ?? []);
      if (isNew && res.entry) {
        toast.success(`Created ${postType?.singularName || "entry"} draft`);
        void queryClient.invalidateQueries({ queryKey: ["entries", siteSlug, postTypeSlug] });
        navigate(`/content/${encodeURIComponent(postTypeSlug)}/${encodeURIComponent(res.entry.id)}`, {
          replace: true,
        });
        return;
      }
      if (res.entry) {
        syncUpdatedEntry(res.entry);
        toast.success(res.changed ? "Changes saved" : "No changes to save");
      }
    },
    onError: (err) => handleMutationError(err),
  });

  // --- Dry-Run Validate Mutation ---
  const dryRunMutation = useMutation({
    mutationFn: async () => {
      const { data } = buildCleanedPayload();
      return entriesApi.create(siteSlug, postTypeSlug, {
        locale,
        status: entry?.status === "published" ? "published" : "draft",
        data,
        dryRun: true,
      });
    },
    onSuccess: (res) => {
      setActionError(null);
      setVersionConflict(null);
      setHtmlWarnings(res.warnings ?? []);
      setSchemaWarnings(res.schemaWarnings ?? []);
      setDryRunResult({
        valid: Boolean(res.valid),
        publicUrl: res.publicUrl,
        warnings: res.warnings,
      });
      toast.success("All checks passed — ready to publish");
    },
    onError: (err) => {
      setDryRunResult(null);
      setActionError(err);
    },
  });

  // --- Publish Mutation ---
  const publishMutation = useMutation({
    mutationFn: async (opts?: { unpublishAt?: string }) => {
      if (!entry) throw new Error("Save draft before publishing");
      return entriesApi.publish(
        siteSlug,
        postTypeSlug,
        entry.id,
        {
          expectedVersion: entry.version,
          unpublishAt: opts?.unpublishAt ? localDatetimeToIso(opts.unpublishAt) : undefined,
          commitMessage: commitMessage.trim() || undefined,
        },
        { idempotencyKey: resolveIdempotencyKey("pub") },
      );
    },
    onSuccess: (res) => {
      setPublishDialogOpen(false);
      setPublishUnpublishAt("");
      syncUpdatedEntry(res.entry);
      toast.success("Published live");
    },
    onError: (err) => handleMutationError(err),
  });

  // --- Schedule Mutation ---
  const scheduleMutation = useMutation({
    mutationFn: async () => {
      if (!entry) throw new Error("Save draft before scheduling");
      return entriesApi.schedule(
        siteSlug,
        postTypeSlug,
        entry.id,
        {
          expectedVersion: entry.version,
          scheduledAt: localDatetimeToIso(scheduledAtInput),
          unpublishAt: scheduleUnpublishAt ? localDatetimeToIso(scheduleUnpublishAt) : undefined,
          commitMessage: commitMessage.trim() || undefined,
        },
        { idempotencyKey: resolveIdempotencyKey("sched") },
      );
    },
    onSuccess: (res) => {
      setScheduleDialogOpen(false);
      setScheduledAtInput("");
      setScheduleUnpublishAt("");
      syncUpdatedEntry(res.entry);
      toast.success(`Scheduled for ${formatRelativeDate(res.entry.scheduledAt)}`);
    },
    onError: (err) => handleMutationError(err),
  });

  // --- Unpublish / Archive / Trash / Restore / Purge ---
  const unpublishMutation = useMutation({
    mutationFn: async (confirmUnpublish: boolean) => {
      if (!entry) throw new Error("Entry not loaded");
      return entriesApi.unpublish(
        siteSlug,
        postTypeSlug,
        entry.id,
        {
          expectedVersion: entry.version,
          confirmUnpublish,
          commitMessage: commitMessage.trim() || undefined,
        },
        { idempotencyKey: resolveIdempotencyKey("unpub") },
      );
    },
    onSuccess: (res) => {
      setPendingTakedown(null);
      syncUpdatedEntry(res.entry);
      toast.success("Unpublished back to draft");
    },
    onError: (err) => handleMutationError(err, { takedownKind: "unpublish" }),
  });

  const archiveMutation = useMutation({
    mutationFn: async (confirmUnpublish: boolean) => {
      if (!entry) throw new Error("Entry not loaded");
      return entriesApi.archive(
        siteSlug,
        postTypeSlug,
        entry.id,
        {
          expectedVersion: entry.version,
          confirmUnpublish,
          commitMessage: commitMessage.trim() || undefined,
        },
        { idempotencyKey: resolveIdempotencyKey("arch") },
      );
    },
    onSuccess: (res) => {
      setPendingTakedown(null);
      syncUpdatedEntry(res.entry);
      toast.success("Moved to archive");
    },
    onError: (err) => handleMutationError(err, { takedownKind: "archive" }),
  });

  const trashMutation = useMutation({
    mutationFn: async (opts: { confirmUnpublish: boolean; force?: boolean }) => {
      if (!entry) throw new Error("Entry not loaded");
      return entriesApi.delete(siteSlug, postTypeSlug, entry.id, {
        expectedVersion: entry.version,
        confirmUnpublish: opts.confirmUnpublish,
        force: opts.force,
        idempotencyKey: resolveIdempotencyKey("trash"),
      });
    },
    onSuccess: (res) => {
      setPendingTakedown(null);
      if (res.entry) {
        syncUpdatedEntry(res.entry);
      }
      toast.success("Moved to Trash");
    },
    onError: (err) => handleMutationError(err, { takedownKind: "trash", refAction: "trash" }),
  });

  const restoreMutation = useMutation({
    mutationFn: async () => {
      if (!entry) throw new Error("Entry not loaded");
      return entriesApi.restore(
        siteSlug,
        postTypeSlug,
        entry.id,
        {
          expectedVersion: entry.version,
          commitMessage: commitMessage.trim() || undefined,
        },
        { idempotencyKey: resolveIdempotencyKey("restore") },
      );
    },
    onSuccess: (res) => {
      syncUpdatedEntry(res.entry);
      toast.success("Restored to draft");
    },
    onError: (err) => handleMutationError(err),
  });

  const purgeMutation = useMutation({
    mutationFn: async (opts: { confirmUnpublish: boolean; force?: boolean }) => {
      if (!entry) throw new Error("Entry not loaded");
      return entriesApi.delete(siteSlug, postTypeSlug, entry.id, {
        permanent: true,
        expectedVersion: entry.version,
        confirmUnpublish: opts.confirmUnpublish,
        force: opts.force,
        idempotencyKey: resolveIdempotencyKey("purge"),
      });
    },
    onSuccess: () => {
      setPurgeConfirmOpen(false);
      setPendingTakedown(null);
      toast.success("Permanently deleted");
      void queryClient.invalidateQueries({ queryKey: ["entries", siteSlug, postTypeSlug] });
      if (isSingleton) {
        void entryQuery.refetch();
      } else {
        navigate(`/content/${encodeURIComponent(postTypeSlug)}`, { replace: true });
      }
    },
    onError: (err) => {
      setPurgeConfirmOpen(false);
      handleMutationError(err, { takedownKind: "purge", refAction: "purge" });
    },
  });

  const handleConfirmLiveTakedown = () => {
    if (!pendingTakedown) return;
    switch (pendingTakedown.kind) {
      case "unpublish":
        unpublishMutation.mutate(true);
        break;
      case "archive":
        archiveMutation.mutate(true);
        break;
      case "trash":
        trashMutation.mutate({ confirmUnpublish: true });
        break;
      case "purge":
        purgeMutation.mutate({ confirmUnpublish: true });
        break;
    }
  };

  const handleReloadLatest = async () => {
    setVersionConflict(null);
    setExternalUpdate(null);
    setActionError(null);
    const res = await entryQuery.refetch();
    if (res.data) {
      lastKnownSavedVersionRef.current = Math.max(lastKnownSavedVersionRef.current, res.data.version);
      hasUnsavedLocalEditsRef.current = false;
      setFormData(res.data.draftData ? { ...res.data.draftData } : {});
      setClearFields([]);
      setBodyPatchesByField({});
      toast.info(`Reloaded latest version (v${res.data.version})`);
    }
  };

  const handleLocaleSwitch = (targetLocale: string) => {
    if (targetLocale === locale) return;
    if (isSingleton || isNew) {
      setLocale(targetLocale);
      return;
    }
    if (!entry) return;
    const sibling = (translationsQuery.data ?? []).find((t) => t.locale === targetLocale);
    if (sibling) {
      navigate(`/content/${encodeURIComponent(postTypeSlug)}/${encodeURIComponent(sibling.id)}`);
      return;
    }
    const groupId = entry.translationGroupId || entry.id;
    navigate(
      `/content/${encodeURIComponent(postTypeSlug)}/new?locale=${encodeURIComponent(targetLocale)}&translationGroupId=${encodeURIComponent(groupId)}`,
    );
  };

  const anyPending =
    saveMutation.isPending ||
    dryRunMutation.isPending ||
    publishMutation.isPending ||
    scheduleMutation.isPending ||
    unpublishMutation.isPending ||
    archiveMutation.isPending ||
    trashMutation.isPending ||
    restoreMutation.isPending ||
    purgeMutation.isPending;

  const shellTitle = isNew
    ? `New ${postType?.singularName ?? "entry"}`
    : entry?.displayLabel || postType?.singularName || null;
  useShellLayout({ fullBleed: true, title: shellTitle });

  if (isLoadingSchema || (!isNew && entryQuery.isLoading)) {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[760px] space-y-5 px-4 pt-10 sm:px-8 sm:pt-16">
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-72 w-full" />
        </div>
      </div>
    );
  }

  if (!postType) {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-8">
        <EmptyState
          icon={FileText}
          title="Content model not found"
          description={
            <>
              No content model with key <code className="font-mono">{postTypeSlug}</code> exists in this site.
            </>
          }
          action={
            <Button asChild variant="outline">
              <Link to="/schema">Open Content Models</Link>
            </Button>
          }
        />
      </div>
    );
  }

  if (!isNew && !isSingleton && entryQuery.error) {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-2xl space-y-4 px-4 py-8 sm:px-8">
          <Button asChild variant="ghost-muted" size="sm">
            <Link to={`/content/${encodeURIComponent(postTypeSlug)}`}>
              <ArrowLeft />
              {postType.pluralName}
            </Link>
          </Button>
          <FormErrorBanner error={entryQuery.error} title="Unable to load entry" />
        </div>
      </div>
    );
  }


  const hasDiff = hasDraftVsPublishedDiff(entry);
  const urlPrefix = extractUrlPrefix(postType.urlTemplate);

  const handleToggleInspector = () => {
    if (!isDesktop) {
      setMobileInspectorOpen((v) => !v);
    } else {
      setInspectorOpen((v) => !v);
    }
  };

  const stringValue = (key: string) => (typeof formData[key] === "string" ? (formData[key] as string) : "");

  const renderFieldGroups = (groups: FieldGroup[], opts?: { withSlugPrefix?: boolean }) => (
    <div className="space-y-8">
      {groups.map((group, gIdx) => (
        <section
          key={group.name ?? `group-${gIdx}`}
          className={cn("space-y-5", gIdx > 0 && "border-t border-border pt-8")}
        >
          {group.name && <SectionHeader title={group.name} as="h2" />}
          <div className="space-y-5">
            {group.fields.map((field) => (
              <DynamicFieldRenderer
                key={field.key}
                field={field}
                fieldPath={field.key}
                value={formData[field.key]}
                onChange={(val) => handleFieldChange(field.key, val)}
                components={components}
                siteSlug={siteSlug}
                postTypeSlug={postType.slug}
                issues={issues}
                formData={formData}
                slugSourceField={postType.slugSourceField}
                urlPrefix={opts?.withSlugPrefix && field.type === "slug" ? urlPrefix : undefined}
                disabled={formDisabled}
                isTopLevel
                isExistingEntry={Boolean(entry)}
                isCleared={clearFields.includes(field.key)}
                onToggleClearField={handleToggleClearField}
                bodyPatches={bodyPatchesByField[field.key] ?? []}
                onBodyPatchesChange={(nextPatches) =>
                  setBodyPatchesByField((prev) => ({ ...prev, [field.key]: nextPatches }))
                }
                collab={richHtmlCollab}
                onFocusField={handleFieldFocus}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );

  // ------------------------------------------------------------------
  // Inspector (single source of truth — rendered in the aside on desktop and in a Sheet below lg)
  // ------------------------------------------------------------------
  // Rebuilt from the current site URL: Core stores publicUrl at write time, so older entries
  // can hold a bare path (or an outdated domain) after the site's Public Website URL changes.
  const publicUrl = entry
    ? entryPublicUrl({
        baseUrl: site?.baseUrl,
        urlTemplate: postType?.urlTemplate,
        slug: entry.slug,
        locale: entry.locale,
        storedUrl: entry.publicUrl,
      })
    : "";
  const publicUrlIsAbsolute = isAbsoluteHttpUrl(publicUrl);
  const canPreview = Boolean(entry && !isTrashed && can(CAPABILITIES.ENTRY_CREATE));

  /**
   * One-click Preview: with a public site URL and model URL pattern, mint a 30-minute token and
   * open `<publicUrl>?preview=<token>`. The tab opens synchronously on click (popup blockers
   * allow that) and navigates once the token arrives. Otherwise, or if the popup is blocked,
   * the Preview dialog opens instead.
   */
  const openPreview = () => {
    if (!entry) return;
    if (!publicUrlIsAbsolute) {
      setPreviewOpen(true);
      return;
    }
    const win = window.open("", "_blank");
    if (!win) {
      setPreviewOpen(true);
      return;
    }
    try {
      win.opener = null;
      win.document.title = "Opening preview…";
      win.document.body.style.cssText = "font:14px system-ui,sans-serif;color:#888;padding:24px";
      win.document.body.textContent = "Opening draft preview…";
    } catch {
      // Cross-origin or locked-down window: navigation below still works.
    }
    setPreviewOpening(true);
    entriesApi
      .createPreviewToken(siteSlug, postType.slug, entry.id, DEFAULT_PREVIEW_TTL_SECONDS)
      .then((res) => {
        win.location.href = buildPreviewUrl(publicUrl, res.token);
      })
      .catch((err) => {
        win.close();
        toast.error(`Couldn't open the preview. ${errorMessage(err)}`);
      })
      .finally(() => setPreviewOpening(false));
  };

  const renderPublishingSection = () => {
    const rows: Array<{ label: ReactNode; value: ReactNode; key: string }> = [];
    if (entry) {
      rows.push({
        key: "updated",
        label: "Updated",
        value: (
          <span title={formatRelativeDate(entry.updatedAt)}>
            {formatTimeAgo(entry.updatedAt)} by{" "}
            <span className="font-medium">{entry.updatedBy?.name || entry.updatedBy?.id}</span>
          </span>
        ),
      });
      if (entry.publishedAt) {
        rows.push({ key: "published", label: "Published", value: formatRelativeDate(entry.publishedAt) });
      }
      if (entry.scheduledAt) {
        rows.push({
          key: "scheduled",
          label: "Scheduled",
          value: <span className="font-medium text-warning">{formatRelativeDate(entry.scheduledAt)}</span>,
        });
      }
      if (entry.unpublishAt) {
        rows.push({ key: "unpublish", label: "Auto-unpublish", value: formatRelativeDate(entry.unpublishAt) });
      }
    }

    const canOpenPublic = entry?.status === "published" && publicUrlIsAbsolute;

    return (
      <InspectorSection title="Publishing" action={<EntryStatusPill status={entry?.status ?? "draft"} />}>
        {publicUrl && (
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Public URL</Label>
            <div className="flex h-9 items-center gap-0.5 rounded-md bg-muted/40 pl-3 pr-1">
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground" title={publicUrl}>
                {publicUrl}
              </span>
              <CopyButton value={publicUrl} label="Copy public URL" toastMessage="Public URL copied" size="icon-xs" />
              {canOpenPublic && (
                <Button asChild variant="ghost-muted" size="icon-xs">
                  <a href={publicUrl} target="_blank" rel="noopener noreferrer" aria-label="Open public URL">
                    <ExternalLink />
                  </a>
                </Button>
              )}
            </div>
            {!publicUrlIsAbsolute && can(CAPABILITIES.SITE_MANAGE) ? (
              <p className="text-xs text-muted-foreground">
                Add your Public Website URL in{" "}
                <Link to="/settings" className="font-medium text-foreground underline-offset-4 hover:underline">
                  Site Settings
                </Link>{" "}
                to copy full links.
              </p>
            ) : null}
          </div>
        )}

        {rows.length > 0 && <KeyValueList dense className="text-xs" items={rows} />}

        {entry && (
          <div className="grid gap-1.5">
            {!isTrashed && canSchedule && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="justify-start"
                disabled={anyPending}
                onClick={() => setScheduleDialogOpen(true)}
              >
                <CalendarClock className="text-muted-foreground" />
                {entry.scheduledAt ? "Reschedule publication" : "Schedule publish date…"}
              </Button>
            )}
            {entry.publishedData && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="justify-start"
                onClick={() => setDiffOpen(true)}
              >
                <GitCompare className="text-muted-foreground" />
                Compare draft vs live
                {hasDiff && (
                  <Badge variant="warning" size="sm" className="ml-auto">
                    Edited
                  </Badge>
                )}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="justify-start"
              onClick={() => setVersionsOpen(true)}
            >
              <History className="text-muted-foreground" />
              Version history
              <span className="ml-auto font-mono text-2xs text-muted-foreground">v{entry.version}</span>
            </Button>
            {canPreview && (
              <div className="flex gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="flex-1 justify-start"
                  onClick={openPreview}
                  loading={previewOpening}
                >
                  {!previewOpening ? <Eye className="text-muted-foreground" /> : null}
                  Preview
                  {publicUrlIsAbsolute ? <ExternalLink className="ml-auto !size-3.5 text-faint" /> : null}
                </Button>
                <SimpleTooltip content="Share preview link">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    aria-label="Share preview link"
                    onClick={() => setPreviewOpen(true)}
                  >
                    <Link2 className="text-muted-foreground" />
                  </Button>
                </SimpleTooltip>
              </div>
            )}
          </div>
        )}
      </InspectorSection>
    );
  };

  const renderSettingsContent = () => (
    <div className="space-y-5">
      {renderPublishingSection()}

      <InspectorSection title="Revision note">
        <div className="space-y-1.5">
          <Label htmlFor="commit-message-input" className="sr-only">
            Revision note
          </Label>
          <Input
            id="commit-message-input"
            placeholder="Optional note for version history…"
            value={commitMessage}
            onChange={(e) => setCommitMessage(e.target.value)}
            disabled={formDisabled || anyPending}
          />
          <p className="text-xs text-muted-foreground">Attached to the next save, publish or schedule.</p>
        </div>
      </InspectorSection>

      <section className="border-t border-border pt-4">
        <Collapsible open={techDetailsOpen} onOpenChange={setTechDetailsOpen}>
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between rounded-sm text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
            >
              <span>Technical details</span>
              <ChevronDown className={cn("h-4 w-4 transition-transform", techDetailsOpen && "rotate-180")} />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-3 space-y-4">
            {entry ? (
              <KeyValueList
                dense
                className="text-xs"
                items={[
                  { key: "id", label: "Entry ID", value: entry.id, mono: true },
                  { key: "version", label: "Version", value: `v${entry.version}`, mono: true },
                  { key: "locale", label: "Locale", value: entry.locale, mono: true },
                  ...(entry.etag ? [{ key: "etag", label: "ETag", value: entry.etag, mono: true }] : []),
                ]}
              />
            ) : (
              <p className="text-xs text-muted-foreground">
                Save this draft to assign an entry ID, version number, and ETag.
              </p>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="idempotency-key-input" className="text-xs text-muted-foreground">
                Idempotency-Key override
              </Label>
              <Input
                id="idempotency-key-input"
                className="font-mono text-xs"
                placeholder="Auto-generated per request"
                value={idempotencyOverride}
                onChange={(e) => setIdempotencyOverride(e.target.value)}
                disabled={formDisabled || anyPending}
              />
            </div>
          </CollapsibleContent>
        </Collapsible>
      </section>
    </div>
  );

  const renderInspectorBody = () => {
    if (!hasRichHtmlField) {
      return renderSettingsContent();
    }

    return (
      <Tabs
        value={panelTab}
        onValueChange={(next) => setPanelTab(next as "fields" | "settings")}
        className="w-full"
      >
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="fields">
            <SlidersHorizontal />
            Fields
            {metadataHasIssues && (
              <span className="h-1.5 w-1.5 rounded-full bg-destructive" role="img" aria-label="Has validation issues" />
            )}
          </TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>

        <TabsContent value="fields" className="mt-5">
          {metadataFieldGroups.length === 0 ? (
            <div className="rounded-lg bg-muted/40 px-4 py-8 text-center text-xs text-muted-foreground">
              No additional metadata fields on this content model.
            </div>
          ) : (
            renderFieldGroups(metadataFieldGroups, { withSlugPrefix: true })
          )}
        </TabsContent>

        <TabsContent value="settings" className="mt-5">
          {renderSettingsContent()}
        </TabsContent>
      </Tabs>
    );
  };

  // ------------------------------------------------------------------
  // Top bar: status + actions
  // ------------------------------------------------------------------
  const showPrimaryPublish = Boolean(entry && !isTrashed && canPublish);
  const saveLabel = isNew || (isSingleton && !entry) ? "Save Draft" : "Save Changes";
  const structuredRecordHeading =
    entry?.displayLabel ||
    (heroTitleField && stringValue(heroTitleField.key).trim()) ||
    (isNew ? `New ${postType.singularName}` : postType.singularName);

  const siteLocales = site?.locales ?? [];
  const localeOptions = siteLocales.map((loc) => {
    const hasTranslation =
      isSingleton || isNew || locale === loc || (translationsQuery.data ?? []).some((t) => t.locale === loc);
    return {
      value: loc,
      label: loc.toUpperCase(),
      title: hasTranslation ? `Switch to ${loc.toUpperCase()}` : `Create ${loc.toUpperCase()} translation`,
    };
  });

  const topbar = (
    <TopbarActions>
      <div className="flex min-w-0 items-center gap-1.5">
        <EntryStatusPill status={entry?.status ?? "draft"} className="hidden sm:inline-flex" />

        {entry?.status === "published" && hasDiff && (
          <Badge variant="warning" dot className="hidden lg:inline-flex">
            Unpublished changes
          </Badge>
        )}

        {entry && !isTrashed && (
          <ActiveEditorsBar
            editors={collabState.editors}
            selfUserId={collabState.self?.userId ?? user?.id}
            status={collabState.status}
            className="hidden sm:inline-flex"
          />
        )}

        {hasMultipleLocales &&
          site &&
          (siteLocales.length <= 4 ? (
            <SegmentedControl
              aria-label="Language switcher"
              size="sm"
              value={locale}
              onValueChange={handleLocaleSwitch}
              options={localeOptions}
            />
          ) : (
            <Select value={locale} onValueChange={handleLocaleSwitch}>
              <SelectTrigger aria-label="Language switcher" className="h-8 w-[5rem] px-2.5 text-xs uppercase">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {localeOptions.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value} className="uppercase">
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ))}

        {canEdit && !isTrashed && (
          <Button
            type="submit"
            form="entry-editor-form"
            size="sm"
            className="max-md:w-8 max-md:px-0"
            variant={showPrimaryPublish ? "outline" : "default"}
            disabled={anyPending}
            aria-label={saveLabel}
          >
            {saveMutation.isPending ? <Spinner /> : <Save />}
            <span className="hidden md:inline">{saveLabel}</span>
          </Button>
        )}

        {showPrimaryPublish && entry && (
          <Button
            type="button"
            size="sm"
            className="max-md:w-8 max-md:px-0"
            disabled={anyPending}
            onClick={() => setPublishDialogOpen(true)}
            aria-label={entry.status === "published" ? "Republish" : "Publish"}
          >
            <Send />
            <span className="hidden md:inline">{entry.status === "published" ? "Republish" : "Publish"}</span>
          </Button>
        )}

        {entry && (entry.status === "trashed" || entry.status === "archived") && canEdit && (
          <Button
            type="button"
            size="sm"
            className="max-md:w-8 max-md:px-0"
            disabled={anyPending}
            onClick={() => restoreMutation.mutate()}
            aria-label="Restore to Draft"
          >
            <RotateCcw />
            <span className="hidden md:inline">Restore to Draft</span>
          </Button>
        )}

        <Tip content={hasRichHtmlField ? "Entry panel" : "Entry settings"}>
          <Button
            type="button"
            variant={(isDesktop ? inspectorOpen : mobileInspectorOpen) ? "secondary" : "ghost-muted"}
            size="icon-sm"
            onClick={handleToggleInspector}
            aria-pressed={isDesktop ? inspectorOpen : mobileInspectorOpen}
            aria-label={hasRichHtmlField ? "Toggle entry panel" : "Toggle entry settings"}
          >
            <PanelRight />
          </Button>
        </Tip>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost-muted" size="icon-sm" aria-label="More entry actions">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {entry && !isTrashed && canSchedule && (
              <DropdownMenuItem onSelect={() => setScheduleDialogOpen(true)}>
                <CalendarClock />
                Schedule publish
              </DropdownMenuItem>
            )}

            {entry?.publishedData && (
              <DropdownMenuItem onSelect={() => setDiffOpen(true)}>
                <GitCompare />
                Compare draft vs live
              </DropdownMenuItem>
            )}

            {entry && (
              <DropdownMenuItem onSelect={() => setVersionsOpen(true)}>
                <History />
                Version history
              </DropdownMenuItem>
            )}

            {canPreview && (
              <>
                <DropdownMenuItem onSelect={openPreview}>
                  <Eye />
                  Preview
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setPreviewOpen(true)}>
                  <Link2 />
                  Share preview link…
                </DropdownMenuItem>
              </>
            )}

            {canEdit && !isTrashed && (
              <DropdownMenuItem disabled={dryRunMutation.isPending} onSelect={() => dryRunMutation.mutate()}>
                <CheckCircle2 />
                Check for issues (Dry-run)
              </DropdownMenuItem>
            )}

            {entry && !isTrashed && canPublish && (entry.status === "published" || entry.status === "scheduled") && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => unpublishMutation.mutate(false)}>
                  <Undo2 />
                  Unpublish
                </DropdownMenuItem>
              </>
            )}

            {entry && !isTrashed && entry.status !== "archived" && canPublish && (
              <DropdownMenuItem onSelect={() => archiveMutation.mutate(false)}>
                <Archive />
                Archive
              </DropdownMenuItem>
            )}

            {entry && (entry.status === "trashed" || entry.status === "archived") && canEdit && (
              <DropdownMenuItem onSelect={() => restoreMutation.mutate()}>
                <RotateCcw />
                {entry.status === "trashed" ? "Restore from Trash" : "Restore to Draft"}
              </DropdownMenuItem>
            )}

            {entry && !isTrashed && canDelete && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => trashMutation.mutate({ confirmUnpublish: false })}
                >
                  <Trash2 />
                  Move to Trash
                </DropdownMenuItem>
              </>
            )}

            {entry && isTrashed && canDelete && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => setPurgeConfirmOpen(true)}>
                  <Trash2 />
                  Delete permanently
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </TopbarActions>
  );

  // ------------------------------------------------------------------
  // Banners (top of the document column)
  // ------------------------------------------------------------------
  const hasBanners = Boolean(
    (externalUpdate && !versionConflict) ||
      versionConflict ||
      referenceInUse ||
      isTrashed ||
      actionError ||
      dryRunResult ||
      htmlWarnings.length > 0 ||
      schemaWarnings.length > 0,
  );

  const banners = (
    <div className="space-y-3 empty:hidden">
      {externalUpdate && !versionConflict && (
        <Alert variant="info" role="status">
          <Info />
          <AlertTitle className="flex items-center justify-between gap-2">
            <span>
              Updated to v{externalUpdate.version} by{" "}
              {externalUpdate.actor?.name || externalUpdate.actor?.kind || "collaborator"}
            </span>
            <Button
              type="button"
              variant="ghost-muted"
              size="icon-xs"
              aria-label="Dismiss update notice"
              onClick={() => setExternalUpdate(null)}
            >
              <X />
            </Button>
          </AlertTitle>
          <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-2">
            <span>A newer saved revision ({externalUpdate.status}) is available on the server.</span>
            <Button type="button" size="sm" variant="outline" onClick={() => void handleReloadLatest()}>
              <RefreshCw />
              Sync Latest
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {versionConflict && (
        <Alert variant="destructive" role="alert">
          <AlertTriangle />
          <AlertTitle>Someone else updated this entry</AlertTitle>
          <AlertDescription className="space-y-2.5">
            <p>
              It changed while you were editing
              {versionConflict.updatedByName ? `, by ${versionConflict.updatedByName}` : ""}
              {versionConflict.updatedAt ? ` ${formatRelativeDate(versionConflict.updatedAt)}` : ""}
              {versionConflict.currentVersion ? ` (now version ${versionConflict.currentVersion})` : ""}. Reload to see the latest
              version before saving; your unsaved changes here will be replaced.
            </p>
            <div>
              <Button type="button" size="sm" variant="outline" onClick={() => void handleReloadLatest()}>
                <RefreshCw />
                Reload Latest Version
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {referenceInUse && (
        <Alert variant="destructive" role="alert">
          <ShieldAlert />
          <AlertTitle>Other entries link to this entry</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>{referenceInUse.message}</p>
            {referenceInUse.referencedBy.length > 0 && (
              <ul className="list-disc space-y-1 pl-4 text-xs">
                {referenceInUse.referencedBy.map((ref, idx) => (
                  <li key={`${ref.id}-${ref.field}-${idx}`}>
                    <Link
                      to={`/content/${encodeURIComponent(ref.postType)}/${encodeURIComponent(ref.id)}`}
                      className="font-mono underline hover:opacity-80"
                    >
                      {ref.postType}/{ref.id}
                    </Link>{" "}
                    via field <code className="font-mono">{ref.field}</code>
                  </li>
                ))}
              </ul>
            )}
            {canDelete && (
              <div className="pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={anyPending}
                  onClick={() => {
                    if (referenceInUse.action === "purge") {
                      purgeMutation.mutate({ confirmUnpublish: true, force: true });
                    } else {
                      trashMutation.mutate({ confirmUnpublish: true, force: true });
                    }
                  }}
                >
                  Force {referenceInUse.action === "purge" ? "Permanent Delete" : "Move to Trash"}
                </Button>
              </div>
            )}
          </AlertDescription>
        </Alert>
      )}

      {isTrashed && (
        <Alert>
          <Trash2 />
          <AlertTitle>This entry is in the Trash</AlertTitle>
          <AlertDescription>
            Trashed entries are read-only. Restore it to Draft before making further edits.
          </AlertDescription>
        </Alert>
      )}

      <FormErrorBanner error={actionError} title="Unable to save entry" hideMatchedFieldIssues />

      {dryRunResult && (
        <Alert variant="success">
          <CheckCircle2 />
          <AlertTitle>All checks passed</AlertTitle>
          <AlertDescription>
            No validation issues were found.
            {dryRunResult.publicUrl ? (
              <span className="ml-1">
                Projected URL: <code className="font-mono text-xs">{dryRunResult.publicUrl}</code>
              </span>
            ) : null}
          </AlertDescription>
        </Alert>
      )}

      {(htmlWarnings.length > 0 || schemaWarnings.length > 0) && (
        <Alert variant="warning">
          <AlertTriangle />
          <AlertTitle>Notices</AlertTitle>
          <AlertDescription>
            <ul className="list-disc space-y-1 pl-4 text-xs">
              {htmlWarnings.map((w, idx) => (
                <li key={`hw-${idx}`}>{w.message}</li>
              ))}
              {schemaWarnings.map((w, idx) => (
                <li key={`sw-${idx}`}>{w.message}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );

  // ------------------------------------------------------------------
  // Document column
  // ------------------------------------------------------------------
  const noFields = postType.fields.length === 0;

  // Document Mode: the primary rich_html body owns the whole canvas. Its toolbar is sticky
  // directly under the shell top bar; page notices render between toolbar and prose.
  const documentMode = canvasRichField ? (
    <DynamicFieldRenderer
      key={canvasRichField.key}
      field={canvasRichField}
      fieldPath={canvasRichField.key}
      value={formData[canvasRichField.key]}
      onChange={(val) => handleFieldChange(canvasRichField.key, val)}
      components={components}
      siteSlug={siteSlug}
      postTypeSlug={postType.slug}
      issues={issues}
      formData={formData}
      slugSourceField={postType.slugSourceField}
      richHtmlVariant="document"
      richHtmlDocumentBanner={hasBanners ? banners : undefined}
      hideLabel
      disabled={formDisabled}
      isTopLevel
      isExistingEntry={Boolean(entry)}
      isCleared={clearFields.includes(canvasRichField.key)}
      onToggleClearField={handleToggleClearField}
      bodyPatches={bodyPatchesByField[canvasRichField.key] ?? []}
      onBodyPatchesChange={(nextPatches) =>
        setBodyPatchesByField((prev) => ({ ...prev, [canvasRichField.key]: nextPatches }))
      }
      collab={richHtmlCollab}
      onFocusField={handleFieldFocus}
    />
  ) : null;

  const structuredMode = (
    <div className="space-y-8">
      <header className="space-y-1 border-b border-border pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">{structuredRecordHeading}</h1>
        {postType.instruction && <p className="text-sm text-muted-foreground">{postType.instruction}</p>}
      </header>
      {renderFieldGroups(allFieldGroups, { withSlugPrefix: true })}
    </div>
  );

  return (
    <>
      {topbar}

      <form
        id="entry-editor-form"
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        className="flex h-full min-h-0 flex-1"
      >
        {/* Document scroll area */}
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          {hasRichHtmlField && !noFields ? (
            <div className="flex min-h-full flex-col [&>[data-field-key]]:flex-1 [&>[data-field-key]]:gap-0">
              {documentMode}
            </div>
          ) : (
          <div className="mx-auto w-full max-w-[800px] space-y-6 px-4 pb-32 pt-8 sm:px-8 sm:pt-12">
            {banners}
            {noFields ? (
              <EmptyState
                icon={FileText}
                title="No fields defined yet"
                description="Add fields to this content model in Content Models Studio to start writing."
                action={
                  <Button asChild variant="outline" size="sm">
                    <Link to="/schema">Edit Content Model</Link>
                  </Button>
                }
              />
            ) : (
              structuredMode
            )}
          </div>
          )}
        </div>

        {/* Desktop inspector */}
        {isDesktop && inspectorOpen && (
          <aside
            aria-label="Entry inspector"
            className="w-[360px] shrink-0 overflow-y-auto border-l border-border bg-background px-6 py-6 xl:w-[384px]"
          >
            {renderInspectorBody()}
          </aside>
        )}
      </form>

      {/* Narrow-screen inspector sheet */}
      {!isDesktop && (
        <Sheet open={mobileInspectorOpen} onOpenChange={setMobileInspectorOpen}>
          <SheetContent side="right" className="w-full sm:max-w-md">
            <SheetHeader>
              <SheetTitle>{hasRichHtmlField ? "Entry Fields & Settings" : "Entry Settings"}</SheetTitle>
              <SheetDescription>
                {hasRichHtmlField
                  ? "Manage entry metadata fields, publishing status, schedule, and revision notes."
                  : "Publishing details, schedule, and revision notes."}
              </SheetDescription>
            </SheetHeader>
            <SheetBody>{renderInspectorBody()}</SheetBody>
            <SheetFooter>
              <Button type="button" variant="outline" onClick={() => setMobileInspectorOpen(false)}>
                Done
              </Button>
            </SheetFooter>
          </SheetContent>
        </Sheet>
      )}

      {/* Publish Dialog (with optional auto-unpublish) */}
      <Dialog open={publishDialogOpen} onOpenChange={setPublishDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Publish {postType.singularName}</DialogTitle>
            <DialogDescription>
              Your current draft will go live immediately and update public pages.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="publish-unpublish-at">Auto-unpublish date (optional)</Label>
              <Input
                id="publish-unpublish-at"
                type="datetime-local"
                value={publishUnpublishAt}
                onChange={(e) => setPublishUnpublishAt(e.target.value)}
                className="font-mono"
              />
              <p className="text-xs text-muted-foreground">
                Leave empty to keep this entry published indefinitely.
              </p>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPublishDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={publishMutation.isPending}
              onClick={() => publishMutation.mutate({ unpublishAt: publishUnpublishAt || undefined })}
            >
              {publishMutation.isPending ? "Publishing…" : "Confirm Publish"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Schedule Dialog */}
      <Dialog open={scheduleDialogOpen} onOpenChange={setScheduleDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Schedule Publication</DialogTitle>
            <DialogDescription>
              Choose a future date and time to publish this entry automatically.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="schedule-at-input">
                Publish At <span className="text-destructive">*</span>
              </Label>
              <Input
                id="schedule-at-input"
                type="datetime-local"
                value={scheduledAtInput}
                onChange={(e) => setScheduledAtInput(e.target.value)}
                className="font-mono"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="schedule-unpublish-at">Auto-unpublish At (optional)</Label>
              <Input
                id="schedule-unpublish-at"
                type="datetime-local"
                value={scheduleUnpublishAt}
                onChange={(e) => setScheduleUnpublishAt(e.target.value)}
                className="font-mono"
              />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setScheduleDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!scheduledAtInput || scheduleMutation.isPending}
              onClick={() => scheduleMutation.mutate()}
            >
              {scheduleMutation.isPending ? "Scheduling…" : "Schedule"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Live Takedown Confirmation Dialog (409 live_takedown_confirmation_required) */}
      <AlertDialog
        open={Boolean(pendingTakedown)}
        onOpenChange={(open) => {
          if (!open) setPendingTakedown(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Live Takedown</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingTakedown?.message ||
                "This entry is currently published live. Confirming will immediately remove it from your public site."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={handleConfirmLiveTakedown}
            >
              Confirm Live Takedown
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Permanent Purge Dialog */}
      <AlertDialog open={purgeConfirmOpen} onOpenChange={setPurgeConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Entry Permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the entry and its entire revision history and cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={() => purgeMutation.mutate({ confirmUnpublish: false })}
            >
              Delete Permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Editorial Tool Modals & Sheets */}
      {entry && (
        <>
          <DraftPublishedDiffDialog open={diffOpen} onOpenChange={setDiffOpen} entry={entry} postType={postType} />
          <PreviewTokenDialog
            open={previewOpen}
            onOpenChange={setPreviewOpen}
            siteSlug={siteSlug}
            postTypeSlug={postType.slug}
            postTypeName={isSingleton ? postType.singularName : postType.pluralName}
            isSingleton={isSingleton}
            entry={entry}
            publicUrl={publicUrl}
            hasSiteBaseUrl={Boolean(site?.baseUrl?.trim())}
            hasUrlTemplate={Boolean(postType.urlTemplate?.trim())}
          />
          <EntryVersionsSheet
            open={versionsOpen}
            onOpenChange={setVersionsOpen}
            siteSlug={siteSlug}
            postTypeSlug={postType.slug}
            entry={entry}
            canRestore={canEdit && !isTrashed}
            onRestored={syncUpdatedEntry}
          />
        </>
      )}
    </>
  );
}
