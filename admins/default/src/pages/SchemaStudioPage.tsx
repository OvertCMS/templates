import { useEffect, useRef, useState, type ComponentType, type FormEvent, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  Files,
  History,
  Layers,
  MoreHorizontal,
  Plus,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ApiError } from "@/api/client";
import { schemaApi } from "@/api/endpoints";
import type { Component, FieldDefinition, PostType, PostTypeCapabilities } from "@/api/types";
import { EmptyState } from "@/components/EmptyState";
import { FormErrorBanner } from "@/components/FormErrorBanner";
import { useShellLayout } from "@/components/layout/shell-context";
import { PageHeader } from "@/components/PageHeader";
import { ListFrame, ListSkeleton, PageSkeleton, SettingsSection, StatusDot } from "@/components/patterns";
import {
  BreakingChangeDialog,
  parseBreakingChangeError,
  parseInUseConflictError,
  type BreakingChangePayload,
} from "@/components/schema/BreakingChangeDialog";
import { FieldBuilder } from "@/components/schema/FieldBuilder";
import { SchemaVersionsSheet } from "@/components/schema/SchemaVersionsSheet";
import { StarterBlueprintsDialog } from "@/components/schema/StarterBlueprintsDialog";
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
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuth } from "@/contexts/AuthContext";
import { useSite } from "@/contexts/SiteContext";
import { CAPABILITIES } from "@/lib/rbac";
import {
  DEFAULT_CAPABILITIES,
  labelToSlug,
  MAX_COMPONENT_DEPTH,
  MAX_COMPONENT_INSTRUCTION,
  MAX_POST_TYPE_DEPTH,
  MAX_POST_TYPE_INSTRUCTION,
  sanitizeFieldDefinition,
} from "@/lib/schema-meta";
import { errorMessage, isCancelled } from "@/lib/errors";

interface PostTypeDraft {
  isNew: boolean;
  slug: string;
  singularName: string;
  pluralName: string;
  kind: "collection" | "singleton";
  urlTemplate: string;
  displayField: string;
  slugSourceField: string;
  instruction: string;
  capabilities: PostTypeCapabilities;
  fields: FieldDefinition[];
}

interface ComponentDraft {
  isNew: boolean;
  slug: string;
  label: string;
  instruction: string;
  aiWritable: boolean;
  fields: FieldDefinition[];
}

const ADVANCED_POST_TYPE_FIELDS = new Set([
  "slug",
  "urlTemplate",
  "displayField",
  "slugSourceField",
  "capabilities",
]);

function createNewPostTypeDraft(): PostTypeDraft {
  return {
    isNew: true,
    slug: "",
    singularName: "",
    pluralName: "",
    kind: "collection",
    urlTemplate: "",
    displayField: "",
    slugSourceField: "",
    instruction: "",
    capabilities: { ...DEFAULT_CAPABILITIES },
    fields: [],
  };
}

function postTypeToDraft(pt: PostType): PostTypeDraft {
  return {
    isNew: false,
    slug: pt.slug,
    singularName: pt.singularName,
    pluralName: pt.pluralName,
    kind: pt.kind,
    urlTemplate: pt.urlTemplate || "",
    displayField: pt.displayField || "",
    slugSourceField: pt.slugSourceField || "",
    instruction: pt.instruction || "",
    capabilities: { ...pt.capabilities },
    fields: structuredClone(pt.fields ?? []),
  };
}

function createNewComponentDraft(): ComponentDraft {
  return {
    isNew: true,
    slug: "",
    label: "",
    instruction: "",
    aiWritable: true,
    fields: [],
  };
}

function componentToDraft(comp: Component): ComponentDraft {
  return {
    isNew: false,
    slug: comp.slug,
    label: comp.label,
    instruction: comp.instruction || "",
    aiWritable: comp.aiWritable ?? true,
    fields: structuredClone(comp.fields ?? []),
  };
}

function formatUrlExamplePreview(urlTemplate: string, singularName: string, slug: string): string {
  const sampleNoun = labelToSlug(singularName || slug || "post") || "post";
  const sampleSlug = `my-first-${sampleNoun}`;
  const trimmed = urlTemplate.trim();
  if (!trimmed) {
    return `/${sampleSlug}`;
  }
  if (trimmed.includes("{slug}")) {
    return trimmed.replace(/\{slug\}/g, sampleSlug);
  }
  return `${trimmed.replace(/\/$/, "")}/${sampleSlug}`;
}

function hasAdvancedPostTypeError(err: unknown): boolean {
  if (err instanceof ApiError) {
    if (
      err.issues?.some((issue) => {
        const field = issue.field?.split(".")[0] ?? "";
        return ADVANCED_POST_TYPE_FIELDS.has(field);
      })
    ) {
      return true;
    }
    const lower = err.message.toLowerCase();
    return (
      lower.includes("slug") ||
      lower.includes("urltemplate") ||
      lower.includes("url pattern") ||
      lower.includes("displayfield") ||
      lower.includes("slugsourcefield") ||
      lower.includes("capabilit")
    );
  }
  return false;
}

function hasAdvancedComponentError(err: unknown): boolean {
  if (err instanceof ApiError) {
    if (err.issues?.some((issue) => issue.field === "slug")) return true;
    return err.message.toLowerCase().includes("slug");
  }
  return false;
}


/* -------------------------------------------------------------------------- */
/* Studio presentation helpers                                                 */
/* -------------------------------------------------------------------------- */

type IconType = ComponentType<{ className?: string }>;

const CAPABILITY_META: Array<{ key: keyof PostTypeCapabilities; label: string; description: string }> = [
  { key: "draft", label: "Drafts", description: "Save work in progress before publishing." },
  { key: "publish", label: "Publishing", description: "Make entries publicly available." },
  { key: "schedule", label: "Scheduling", description: "Publish entries at a future date and time." },
  { key: "delete", label: "Deleting", description: "Allow entries to be deleted." },
  { key: "localize", label: "Localization", description: "Translate entries into the site's locales." },
];

function modelDisplayName(pt: PostType): string {
  return pt.kind === "singleton" ? pt.singularName || pt.pluralName || pt.slug : pt.pluralName || pt.slug;
}

function modelIcon(pt: PostType): IconType {
  return pt.kind === "singleton" ? FileText : Files;
}

function fieldReferencesComponent(field: FieldDefinition, slug: string): boolean {
  const c = field.constraints;
  if (!c) return false;
  if (c.componentRef === slug || c.allowedComponents?.includes(slug)) return true;
  if (c.fields?.some((f) => fieldReferencesComponent(f, slug))) return true;
  const of = c.of;
  if (of) {
    if (of.componentRef === slug) return true;
    if (of.fields?.some((f) => fieldReferencesComponent(f, slug))) return true;
    if (
      of.variants?.some((v) => v.componentRef === slug || v.fields?.some((f) => fieldReferencesComponent(f, slug)))
    ) {
      return true;
    }
  }
  return false;
}

/** Models and blocks whose fields embed the given reusable block. */
function findComponentUsages(slug: string, postTypes: PostType[], components: Component[]): string[] {
  const used: string[] = [];
  for (const pt of postTypes) {
    if ((pt.fields ?? []).some((f) => fieldReferencesComponent(f, slug))) used.push(modelDisplayName(pt));
  }
  for (const comp of components) {
    if (comp.slug !== slug && (comp.fields ?? []).some((f) => fieldReferencesComponent(f, slug))) {
      used.push(comp.label);
    }
  }
  return used;
}

/** Turns a coverage path like `postTypes.posts.fields.title` into a human description. */
function describeMissingPath(path: string, postTypes: PostType[], components: Component[]) {
  const parts = path.split(".");
  if (path === "site") return { title: "Site guidelines", hint: "Set in Settings" };
  if (parts[0] === "postTypes" && parts[1]) {
    const pt = postTypes.find((p) => p.slug === parts[1]);
    const name = pt ? modelDisplayName(pt) : parts[1];
    if (parts[2] === "fields" && parts[3]) {
      const field = pt?.fields?.find((f) => f.key === parts[3]);
      return { title: field?.label || parts[3], hint: `Field in ${name}` };
    }
    return { title: name, hint: "Model guidelines" };
  }
  if (parts[0] === "components" && parts[1]) {
    const comp = components.find((c) => c.slug === parts[1]);
    const name = comp?.label ?? parts[1];
    if (parts[2] === "fields" && parts[3]) {
      const field = comp?.fields?.find((f) => f.key === parts[3]);
      return { title: field?.label || parts[3], hint: `Field in ${name}` };
    }
    return { title: name, hint: "Block guidelines" };
  }
  return { title: path, hint: "Guidelines" };
}

type EditorTab = "fields" | "settings" | "guidelines";
type NewKind = "collection" | "singleton" | "block";

/**
 * Content Models
 *
 * Two views, driven by the URL so Back/forward and deep links work:
 *  - List   (/schema)                 every model and block in one calm list; click a row to open it.
 *  - Editor (/schema?model=posts | ?block=callout | ?new=collection|singleton|block)
 *           a full-page editor with Fields / Settings / AI guidelines tabs and a single Save.
 */
export function SchemaStudioPage() {
  const { siteSlug, schema, isLoadingSchema, refetchSchema } = useSite();
  const { can } = useAuth();
  const { withStepUp } = useStepUpMfa();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const canManage = can(CAPABILITIES.SCHEMA_MANAGE);
  const [blueprintsOpen, setBlueprintsOpen] = useState(false);
  const [guidelinesPopoverOpen, setGuidelinesPopoverOpen] = useState(false);

  // Editor state
  const [editorTab, setEditorTab] = useState<EditorTab>("fields");
  const [baseline, setBaseline] = useState("");
  const [discardOpen, setDiscardOpen] = useState(false);
  const [fieldActionsEl, setFieldActionsEl] = useState<HTMLElement | null>(null);
  const initializedKeyRef = useRef<string | null>(null);
  const pendingOpenRef = useRef<{ tab?: EditorTab; fieldKey?: string } | null>(null);

  // Post type draft
  const [ptDraft, setPtDraft] = useState<PostTypeDraft | null>(null);
  const [ptSlugTouched, setPtSlugTouched] = useState(false);
  const [ptAutoFieldKey, setPtAutoFieldKey] = useState<string | null>(null);
  const [ptSaving, setPtSaving] = useState(false);
  const [ptError, setPtError] = useState<unknown>(null);

  // Reusable block draft
  const [compDraft, setCompDraft] = useState<ComponentDraft | null>(null);
  const [compSlugTouched, setCompSlugTouched] = useState(false);
  const [compAutoFieldKey, setCompAutoFieldKey] = useState<string | null>(null);
  const [compSaving, setCompSaving] = useState(false);
  const [compError, setCompError] = useState<unknown>(null);

  // Schema Versions Sheet
  const [versionsTarget, setVersionsTarget] = useState<PostType | null>(null);

  // Breaking Change Confirmation Dialog
  const [breakingImpact, setBreakingImpact] = useState<BreakingChangePayload | null>(null);
  const [breakingRetryFn, setBreakingRetryFn] = useState<(() => Promise<void>) | null>(null);
  const [breakingPending, setBreakingPending] = useState(false);

  // Delete Confirmation Dialog
  const [deleteConfirm, setDeleteConfirm] = useState<
    { kind: "postType"; slug: string; label: string } | { kind: "component"; slug: string; label: string } | null
  >(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // In-Use Conflict Dialog
  const [inUseError, setInUseError] = useState<{
    kind: "component" | "postType";
    slug: string;
    referencedBy: string[];
    message: string;
  } | null>(null);

  const postTypes = schema?.postTypes ?? [];
  const components = schema?.components ?? [];
  const coverage = schema?.instructionCoverage;
  const coveragePct = coverage ? Math.round(coverage.coveragePercent) : 100;
  const missingPaths = coverage?.missingPaths ?? [];
  const collections = postTypes.filter((pt) => pt.kind !== "singleton");
  const singletons = postTypes.filter((pt) => pt.kind === "singleton");
  const missingFor = (prefix: string) => missingPaths.filter((p) => p === prefix || p.startsWith(`${prefix}.`));
  const shortFingerprint = schema?.schemaFingerprint
    ? schema.schemaFingerprint.replace(/^sha256:/, "").slice(0, 8)
    : "";

  /* ------------------------------ URL ⇄ editor ------------------------------ */
  const editModel = searchParams.get("model");
  const editBlock = searchParams.get("block");
  const newParam = searchParams.get("new");
  const newKind: NewKind | null =
    newParam === "collection" || newParam === "singleton" || newParam === "block" ? newParam : null;
  const editorKey = editModel
    ? `model:${editModel}`
    : editBlock
      ? `block:${editBlock}`
      : newKind && canManage
        ? `new:${newKind}`
        : null;

  useEffect(() => {
    if (!editorKey) {
      initializedKeyRef.current = null;
      setPtDraft(null);
      setCompDraft(null);
      setDiscardOpen(false);
      return;
    }
    if (initializedKeyRef.current === editorKey || !schema) return;
    const opts = pendingOpenRef.current;
    pendingOpenRef.current = null;

    if (editModel) {
      const pt = schema.postTypes.find((p) => p.slug === editModel);
      if (!pt) return;
      const draft = postTypeToDraft(pt);
      setCompDraft(null);
      setPtDraft(draft);
      setBaseline(JSON.stringify(draft));
      setPtError(null);
      setPtSlugTouched(true);
      setPtAutoFieldKey(opts?.fieldKey ?? null);
    } else if (editBlock) {
      const comp = schema.components.find((c) => c.slug === editBlock);
      if (!comp) return;
      const draft = componentToDraft(comp);
      setPtDraft(null);
      setCompDraft(draft);
      setBaseline(JSON.stringify(draft));
      setCompError(null);
      setCompSlugTouched(true);
      setCompAutoFieldKey(opts?.fieldKey ?? null);
    } else if (newKind === "block") {
      const draft = createNewComponentDraft();
      setPtDraft(null);
      setCompDraft(draft);
      setBaseline(JSON.stringify(draft));
      setCompError(null);
      setCompSlugTouched(false);
      setCompAutoFieldKey(null);
    } else if (newKind) {
      const draft = { ...createNewPostTypeDraft(), kind: newKind };
      setCompDraft(null);
      setPtDraft(draft);
      setBaseline(JSON.stringify(draft));
      setPtError(null);
      setPtSlugTouched(false);
      setPtAutoFieldKey(null);
    }
    // New items start on Settings (they need a name first); existing ones on Fields.
    setEditorTab(opts?.tab ?? (newKind ? "settings" : "fields"));
    initializedKeyRef.current = editorKey;
    document.querySelector("[data-shell-scroll]")?.scrollTo({ top: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorKey, schema]);

  const openEditor = (params: Record<string, string>, opts?: { tab?: EditorTab; fieldKey?: string }) => {
    pendingOpenRef.current = opts ?? null;
    initializedKeyRef.current = null;
    setSearchParams(params);
  };
  const openModel = (slug: string, opts?: { tab?: EditorTab; fieldKey?: string }) => openEditor({ model: slug }, opts);
  const openBlock = (slug: string, opts?: { tab?: EditorTab; fieldKey?: string }) => openEditor({ block: slug }, opts);
  const openNew = (kind: NewKind) => openEditor({ new: kind });
  const closeEditor = () => setSearchParams({});

  const draftJson = ptDraft ? JSON.stringify(ptDraft) : compDraft ? JSON.stringify(compDraft) : "";
  const isDirty = Boolean(draftJson) && draftJson !== baseline;
  const requestClose = () => (isDirty ? setDiscardOpen(true) : closeEditor());

  /** After a save, rebuild the draft from the refreshed schema (keeps the current tab). */
  const reopenAfterSave = (params: Record<string, string>) => {
    pendingOpenRef.current = { tab: editorTab };
    initializedKeyRef.current = null;
    setSearchParams(params, { replace: true });
  };

  const handleCopyFingerprint = async () => {
    if (!schema?.schemaFingerprint) return;
    try {
      await navigator.clipboard.writeText(schema.schemaFingerprint);
      toast.success("Schema fingerprint copied");
    } catch {
      toast.error("Unable to copy fingerprint");
    }
  };

  const copyApiKey = async (slug: string) => {
    try {
      await navigator.clipboard.writeText(slug);
      toast.success("API key copied");
    } catch {
      toast.error("Unable to copy API key");
    }
  };

  // Jump from AI Readiness missingPaths straight to the right item and tab
  const handleJumpToMissingPath = (path: string) => {
    setGuidelinesPopoverOpen(false);
    if (path === "site") {
      navigate("/settings");
      return;
    }
    const parts = path.split(".");
    const targetField = parts[2] === "fields" && parts[3] ? parts[3] : undefined;
    const opts = targetField ? { tab: "fields" as const, fieldKey: targetField } : { tab: "guidelines" as const };
    if (parts[0] === "postTypes" && parts[1] && postTypes.some((p) => p.slug === parts[1])) {
      openModel(parts[1], opts);
    } else if (parts[0] === "components" && parts[1] && components.some((c) => c.slug === parts[1])) {
      openBlock(parts[1], opts);
    }
  };

  /* --------------------------------- Saving --------------------------------- */
  // Save Post Type (Create or Patch with automatic 409 breaking change confirmation)
  const executeSavePostType = async (draft: PostTypeDraft, confirmBreakingChange: boolean) => {
    const cleanFields = draft.fields.map(sanitizeFieldDefinition);
    if (draft.isNew) {
      await schemaApi.createPostType(siteSlug, {
        slug: draft.slug.trim(),
        singularName: draft.singularName.trim(),
        pluralName: draft.pluralName.trim(),
        kind: draft.kind,
        instruction: draft.instruction,
        capabilities: draft.capabilities,
        urlTemplate: draft.urlTemplate.trim(),
        displayField: draft.displayField.trim(),
        slugSourceField: draft.slugSourceField.trim(),
        fields: cleanFields,
      });
      toast.success(`Content model "${draft.pluralName}" created`);
    } else {
      await schemaApi.updatePostType(siteSlug, draft.slug, {
        singularName: draft.singularName.trim(),
        pluralName: draft.pluralName.trim(),
        kind: draft.kind,
        instruction: draft.instruction,
        capabilities: draft.capabilities,
        urlTemplate: draft.urlTemplate.trim(),
        displayField: draft.displayField.trim(),
        slugSourceField: draft.slugSourceField.trim(),
        fields: cleanFields,
        confirmBreakingChange,
      });
      toast.success(`Content model "${draft.pluralName}" updated`);
    }
    await refetchSchema();
    reopenAfterSave({ model: draft.slug.trim() });
  };

  const handleSubmitPostType = async (e: FormEvent) => {
    e.preventDefault();
    if (!ptDraft) return;
    if (!ptDraft.pluralName.trim() || !ptDraft.singularName.trim()) {
      setEditorTab("settings");
      setPtError(new Error("Please give this content model a plural and singular name."));
      return;
    }
    if (!ptDraft.slug.trim()) {
      setEditorTab("settings");
      setPtError(new Error("Please enter an API key for this content model."));
      return;
    }
    setPtError(null);
    setPtSaving(true);
    try {
      await executeSavePostType(ptDraft, false);
    } catch (err) {
      const breaking = parseBreakingChangeError(err);
      if (breaking) {
        const snapshot = structuredClone(ptDraft);
        setBreakingImpact({
          ...breaking,
          title: `Breaking change on "${snapshot.slug}"`,
          confirmLabel: "Apply Breaking Change",
        });
        setBreakingRetryFn(() => async () => {
          await executeSavePostType(snapshot, true);
        });
      } else {
        if (hasAdvancedPostTypeError(err)) setEditorTab("settings");
        setPtError(err);
      }
    } finally {
      setPtSaving(false);
    }
  };

  // Save Component (Create or Patch with automatic 409 breaking change confirmation)
  const executeSaveComponent = async (draft: ComponentDraft, confirmBreakingChange: boolean) => {
    const cleanFields = draft.fields.map(sanitizeFieldDefinition);
    if (draft.isNew) {
      await schemaApi.createComponent(siteSlug, {
        slug: draft.slug.trim(),
        label: draft.label.trim(),
        instruction: draft.instruction,
        aiWritable: draft.aiWritable,
        fields: cleanFields,
      });
      toast.success(`Reusable block "${draft.label}" created`);
    } else {
      await schemaApi.updateComponent(siteSlug, draft.slug, {
        label: draft.label.trim(),
        instruction: draft.instruction,
        aiWritable: draft.aiWritable,
        fields: cleanFields,
        confirmBreakingChange,
      });
      toast.success(`Reusable block "${draft.label}" updated`);
    }
    await refetchSchema();
    reopenAfterSave({ block: draft.slug.trim() });
  };

  const handleSubmitComponent = async (e: FormEvent) => {
    e.preventDefault();
    if (!compDraft) return;
    if (!compDraft.label.trim()) {
      setEditorTab("settings");
      setCompError(new Error("Please give this reusable block a name."));
      return;
    }
    if (!compDraft.slug.trim()) {
      setEditorTab("settings");
      setCompError(new Error("Please enter an API key for this reusable block."));
      return;
    }
    setCompError(null);
    setCompSaving(true);
    try {
      await executeSaveComponent(compDraft, false);
    } catch (err) {
      const breaking = parseBreakingChangeError(err);
      if (breaking) {
        const snapshot = structuredClone(compDraft);
        setBreakingImpact({
          ...breaking,
          title: `Breaking change on block "${snapshot.slug}"`,
          confirmLabel: "Apply Breaking Change",
        });
        setBreakingRetryFn(() => async () => {
          await executeSaveComponent(snapshot, true);
        });
      } else {
        if (hasAdvancedComponentError(err)) setEditorTab("settings");
        setCompError(err);
      }
    } finally {
      setCompSaving(false);
    }
  };

  // Delete Post Type or Component
  const handleConfirmDelete = async () => {
    if (!deleteConfirm) return;
    const target = deleteConfirm;
    setDeleteBusy(true);
    try {
      if (target.kind === "postType") {
        await withStepUp(() => schemaApi.deletePostType(siteSlug, target.slug, false));
        await refetchSchema();
        toast.success(`Content model "${target.label}" deleted`);
        setDeleteConfirm(null);
        closeEditor();
      } else {
        await withStepUp(() => schemaApi.deleteComponent(siteSlug, target.slug));
        await refetchSchema();
        toast.success(`Reusable block "${target.label}" deleted`);
        setDeleteConfirm(null);
        closeEditor();
      }
    } catch (err) {
      setDeleteConfirm(null);
      const breaking = parseBreakingChangeError(err);
      if (breaking && target.kind === "postType") {
        setBreakingImpact({
          ...breaking,
          title: `Delete "${target.slug}"?`,
          confirmLabel: "Delete Model",
        });
        setBreakingRetryFn(() => async () => {
          await withStepUp(() => schemaApi.deletePostType(siteSlug, target.slug, true));
          await refetchSchema();
          toast.success(`Content model "${target.label}" deleted`);
          closeEditor();
        });
        return;
      }
      const inUse = parseInUseConflictError(err);
      if (inUse) {
        setInUseError(inUse);
        return;
      }
      if (isCancelled(err)) return;
      toast.error(errorMessage(err, "Delete failed"));
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleConfirmBreakingRetry = async () => {
    if (!breakingRetryFn) return;
    setBreakingPending(true);
    try {
      await breakingRetryFn();
      setBreakingImpact(null);
      setBreakingRetryFn(null);
    } catch (err) {
      setBreakingImpact(null);
      setBreakingRetryFn(null);
      if (isCancelled(err)) return;
      toast.error(errorMessage(err, "Failed to apply breaking change"));
    } finally {
      setBreakingPending(false);
    }
  };

  /* --------------------------------- Views ---------------------------------- */
  const editorTitle = ptDraft
    ? ptDraft.isNew
      ? ptDraft.pluralName.trim() || (ptDraft.kind === "singleton" ? "New single page" : "New collection")
      : ptDraft.kind === "singleton"
        ? ptDraft.singularName || ptDraft.pluralName
        : ptDraft.pluralName
    : compDraft
      ? compDraft.label.trim() || (compDraft.isNew ? "New reusable block" : compDraft.slug)
      : "";

  // Top bar reads "Content Models / Posts"; the first crumb leaves the editor (with the unsaved guard).
  useShellLayout({
    crumbs: editorKey && editorTitle ? [{ label: "Content Models", onClick: requestClose }, { label: editorTitle }] : null,
  });

  /** Save lives in the header on Settings/AI guidelines; on Fields it appears once something changed. */
  const showSave = editorTab !== "fields" || isDirty;
  /** Slot in the header where the field builder renders Add Field + JSON toggle (Fields tab only). */
  const fieldActionsSlot = editorTab === "fields" ? <div ref={setFieldActionsEl} className="contents" /> : null;
  const hasAnything = postTypes.length > 0 || components.length > 0;
  const editingPostType = ptDraft && !ptDraft.isNew ? postTypes.find((p) => p.slug === ptDraft.slug) ?? null : null;

  const listView = (
    <>
      <PageHeader
        title="Content Models"
        description="Define your collections, single pages, and reusable blocks."
        badge={
          !isLoadingSchema && coverage && missingPaths.length === 0 ? (
            <Badge variant="success" dot>
              AI-ready
            </Badge>
          ) : undefined
        }
        actions={
          <>
            {schema && shortFingerprint ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="ghost-muted" size="icon" aria-label="Schema details">
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-auto min-w-56 [&_[role=menuitem]]:whitespace-nowrap">
                  <DropdownMenuLabel>Schema v{schema.schemaVersion}</DropdownMenuLabel>
                  <DropdownMenuItem onSelect={() => void handleCopyFingerprint()}>
                    <Copy />
                    Copy schema fingerprint
                    <DropdownMenuShortcut>{shortFingerprint}</DropdownMenuShortcut>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            {canManage ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button">
                    <Plus />
                    New
                    <ChevronDown className="-mr-0.5 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <NewMenuItem
                    icon={Files}
                    title="Collection"
                    description="Many entries, like posts or products"
                    onSelect={() => openNew("collection")}
                  />
                  <NewMenuItem
                    icon={FileText}
                    title="Single page"
                    description="One document, like a homepage"
                    onSelect={() => openNew("singleton")}
                  />
                  <NewMenuItem
                    icon={Layers}
                    title="Reusable block"
                    description="Embed in rich text, objects and lists"
                    onSelect={() => openNew("block")}
                  />
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => setBlueprintsOpen(true)}>
                    <Sparkles />
                    Start from a template…
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </>
        }
      />

      <div className="space-y-8">
          {/* Shown only when something needs attention; complete coverage becomes the header badge. */}
          {!isLoadingSchema && coverage && missingPaths.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-lg border border-warning/25 bg-warning/[0.05] px-4 py-2.5">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 shrink-0 text-warning" />
                  <span className="text-sm font-medium text-foreground">{`${coveragePct}% ready for AI agents`}</span>
                </div>
                <Progress
                  value={coveragePct}
                  aria-label="AI readiness"
                  className="w-32 sm:w-44"
                  indicatorClassName={coveragePct >= 100 ? "bg-success" : undefined}
                />
                <span className="hidden text-xs text-muted-foreground md:inline">
                  {coverage.documentedItems} of {coverage.totalItems} items have writing guidelines
                </span>
              </div>

              {missingPaths.length > 0 ? (
                <Popover open={guidelinesPopoverOpen} onOpenChange={setGuidelinesPopoverOpen}>
                  <PopoverTrigger asChild>
                    <Button type="button" variant="outline" size="sm">
                      Improve guidelines
                      <Badge variant="warning" size="sm" className="tabular-nums">
                        {missingPaths.length}
                      </Badge>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-[22rem] max-w-[calc(100vw-2rem)] space-y-3 p-3">
                    <div className="space-y-0.5 px-1">
                      <p className="text-sm font-medium text-foreground">
                        Missing AI writing guidelines ({missingPaths.length})
                      </p>
                      <p className="text-xs text-muted-foreground">Pick an item to jump straight to its guidelines.</p>
                    </div>
                    <ul className="max-h-64 space-y-0.5 overflow-y-auto">
                      {missingPaths.map((path) => {
                        const info = describeMissingPath(path, postTypes, components);
                        return (
                          <li key={path}>
                            <button
                              type="button"
                              onClick={() => handleJumpToMissingPath(path)}
                              className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/60"
                            >
                              <StatusDot tone="warning" />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate font-mono text-xs text-foreground">{path}</span>
                                <span className="block truncate text-xs text-muted-foreground">
                                  {info.title} · {info.hint}
                                </span>
                              </span>
                              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-faint" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </PopoverContent>
                </Popover>
              ) : null}
            </div>
          ) : null}

        {isLoadingSchema ? (
          <ListSkeleton rows={5} />
        ) : !hasAnything ? (
          <EmptyState
            icon={Files}
            title="No content models yet"
            description="Start from a ready-made template, or create your first collection or single page from scratch."
            action={
              canManage ? (
                <>
                  <Button type="button" variant="outline" onClick={() => setBlueprintsOpen(true)}>
                    <Sparkles />
                    Starter Templates
                  </Button>
                  <Button type="button" onClick={() => openNew("collection")}>
                    <Plus />
                    New Model
                  </Button>
                </>
              ) : undefined
            }
          />
        ) : (
          <>
            {collections.length > 0 ? (
              <ModelGroup title="Collections" count={collections.length}>
                {collections.map((pt) => (
                  <ModelRow
                    key={pt.id || pt.slug}
                    icon={modelIcon(pt)}
                    name={modelDisplayName(pt)}
                    fieldCount={pt.fields?.length ?? 0}
                    missingCount={missingFor(`postTypes.${pt.slug}`).length}
                    ariaLabel={`Edit model ${pt.slug}`}
                    onOpen={() => openModel(pt.slug)}
                  />
                ))}
              </ModelGroup>
            ) : null}
            {singletons.length > 0 ? (
              <ModelGroup title="Single pages" count={singletons.length}>
                {singletons.map((pt) => (
                  <ModelRow
                    key={pt.id || pt.slug}
                    icon={modelIcon(pt)}
                    name={modelDisplayName(pt)}
                    fieldCount={pt.fields?.length ?? 0}
                    missingCount={missingFor(`postTypes.${pt.slug}`).length}
                    ariaLabel={`Edit model ${pt.slug}`}
                    onOpen={() => openModel(pt.slug)}
                  />
                ))}
              </ModelGroup>
            ) : null}
            {components.length > 0 ? (
              <ModelGroup title="Reusable blocks" count={components.length}>
                {components.map((comp) => (
                  <ModelRow
                    key={comp.id || comp.slug}
                    icon={Layers}
                    name={comp.label}
                    fieldCount={comp.fields?.length ?? 0}
                    missingCount={missingFor(`components.${comp.slug}`).length}
                    ariaLabel={`Edit block ${comp.slug}`}
                    onOpen={() => openBlock(comp.slug)}
                  />
                ))}
              </ModelGroup>
            ) : null}
          </>
        )}
      </div>
    </>
  );

  const saveButton = (saving: boolean, isNew: boolean, createLabel: string) => (
    <Button type="submit" loading={saving} disabled={!canManage}>
      {!saving && <Save />}
      {saving ? "Saving…" : isNew ? createLabel : "Save Changes"}
    </Button>
  );

  const postTypeEditor = ptDraft ? (
    <form onSubmit={handleSubmitPostType} className="space-y-6">
      <EditorHeader
        title={editorTitle}
        dirty={isDirty}
        actions={
          <>
            {!ptDraft.isNew ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="ghost-muted" size="icon" aria-label={`More actions for ${ptDraft.slug}`}>
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-auto min-w-52 [&_[role=menuitem]]:whitespace-nowrap">
                  <DropdownMenuItem onSelect={() => navigate(`/content/${encodeURIComponent(ptDraft.slug)}`)}>
                    <ArrowUpRight />
                    Open content
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!editingPostType}
                    onSelect={() => editingPostType && setVersionsTarget(editingPostType)}
                  >
                    <History />
                    Version history
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void copyApiKey(ptDraft.slug)}>
                    <Copy />
                    Copy API key
                    <DropdownMenuShortcut>{ptDraft.slug}</DropdownMenuShortcut>
                  </DropdownMenuItem>
                  {canManage ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() =>
                          setDeleteConfirm({ kind: "postType", slug: ptDraft.slug, label: ptDraft.pluralName })
                        }
                      >
                        <Trash2 />
                        Delete model
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            {fieldActionsSlot}
            {showSave ? saveButton(ptSaving, ptDraft.isNew, "Create Model") : null}
          </>
        }
      />

      <Tabs value={editorTab} onValueChange={(v) => setEditorTab(v as EditorTab)}>
        <TabsList variant="underline" aria-label="Model sections">
          <TabsTrigger value="fields">
            Fields
            <span className="tabular-nums text-faint">{ptDraft.fields.length}</span>
          </TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
          <TabsTrigger value="guidelines">
            AI guidelines
            {!ptDraft.instruction.trim() ? <StatusDot tone="warning" label="Missing guidelines" /> : null}
          </TabsTrigger>
        </TabsList>

        {ptError ? (
          <div className="mt-6">
            <FormErrorBanner error={ptError} title="Unable to save content model" />
          </div>
        ) : null}

        <TabsContent value="fields" forceMount className="mt-6 data-[state=inactive]:hidden">
          <FieldBuilder
            fields={ptDraft.fields}
            onChange={(nextFields) => setPtDraft((prev) => (prev ? { ...prev, fields: nextFields } : null))}
            components={components}
            postTypes={postTypes}
            currentPostTypeSlug={ptDraft.slug}
            depth={0}
            maxDepth={MAX_POST_TYPE_DEPTH}
            autoOpenFieldKey={ptAutoFieldKey}
            onAutoOpenHandled={() => setPtAutoFieldKey(null)}
            hideHeading
            actionsContainer={editorTab === "fields" ? fieldActionsEl : null}
            addFieldVariant={isDirty ? "outline" : "default"}
          />
        </TabsContent>

        <TabsContent value="settings" forceMount className="mt-6 space-y-6 data-[state=inactive]:hidden">
          <SettingsSection title="General" description="How this model is named in navigation and in the API.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Plural Name" htmlFor="pt-plural">
                <Input
                  id="pt-plural"
                  autoFocus={ptDraft.isNew}
                  placeholder="Blog Posts"
                  value={ptDraft.pluralName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPtDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            pluralName: val,
                            slug: prev.isNew && !ptSlugTouched ? labelToSlug(val) : prev.slug,
                          }
                        : null,
                    );
                  }}
                />
              </Field>
              <Field label="Singular Name" htmlFor="pt-singular">
                <Input
                  id="pt-singular"
                  placeholder="Blog Post"
                  value={ptDraft.singularName}
                  onChange={(e) => setPtDraft((prev) => (prev ? { ...prev, singularName: e.target.value } : null))}
                />
              </Field>
            </div>
            <div className="grid gap-1.5">
              <p className="text-sm font-medium text-foreground">Model Type</p>
              <SegmentedControl
                aria-label="Model Type"
                value={ptDraft.kind}
                onValueChange={(v) => setPtDraft((prev) => (prev ? { ...prev, kind: v } : null))}
                options={[
                  { value: "collection", label: "Collection", title: "Multiple entries" },
                  { value: "singleton", label: "Single Page", title: "One document" },
                ]}
                className="w-fit"
              />
              <p className="text-xs text-muted-foreground">
                {ptDraft.kind === "collection"
                  ? "A collection holds many entries, like blog posts or products."
                  : "A single page holds exactly one document, like a homepage or site settings."}
              </p>
            </div>
          </SettingsSection>

          <SettingsSection title="Routing" description="Where entries live on your site and how they're identified.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="API Key"
                htmlFor="pt-slug"
                description={ptDraft.isNew ? "Permanent once created." : "Locked after creation."}
              >
                <Input
                  id="pt-slug"
                  placeholder="posts"
                  className="font-mono text-xs"
                  disabled={!ptDraft.isNew}
                  value={ptDraft.slug}
                  onChange={(e) => {
                    setPtSlugTouched(true);
                    setPtDraft((prev) => (prev ? { ...prev, slug: e.target.value } : null));
                  }}
                />
              </Field>

              <Field
                label="URL Pattern"
                htmlFor="pt-url"
                description={
                  <>
                    Preview:{" "}
                    <code className="code-chip">
                      {formatUrlExamplePreview(ptDraft.urlTemplate, ptDraft.singularName, ptDraft.slug)}
                    </code>
                  </>
                }
              >
                <Input
                  id="pt-url"
                  placeholder="/blog/{slug}"
                  className="font-mono text-xs"
                  value={ptDraft.urlTemplate}
                  onChange={(e) => setPtDraft((prev) => (prev ? { ...prev, urlTemplate: e.target.value } : null))}
                />
              </Field>

              <Field label="Title Field" htmlFor="pt-display-field" description="Shown as the entry name in lists.">
                <Select
                  value={ptDraft.displayField || "__auto__"}
                  onValueChange={(v) =>
                    setPtDraft((prev) => (prev ? { ...prev, displayField: v === "__auto__" ? "" : v } : null))
                  }
                >
                  <SelectTrigger id="pt-display-field" aria-label="Title Field">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__auto__">Auto (first short text field)</SelectItem>
                    {ptDraft.fields.map((f) => (
                      <SelectItem key={f.key} value={f.key}>
                        {f.label || f.key} ({f.key})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field
                label="Auto-Generate Slug From"
                htmlFor="pt-slug-source"
                description="New entries get their URL slug from this field."
              >
                <Select
                  value={ptDraft.slugSourceField || "__none__"}
                  onValueChange={(v) =>
                    setPtDraft((prev) => (prev ? { ...prev, slugSourceField: v === "__none__" ? "" : v } : null))
                  }
                >
                  <SelectTrigger id="pt-slug-source" aria-label="Auto-Generate Slug From">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">None (manual slug)</SelectItem>
                    {ptDraft.fields
                      .filter((f) => f.type === "string" || f.type === "text" || f.type === "slug")
                      .map((f) => (
                        <SelectItem key={f.key} value={f.key}>
                          {f.label || f.key} ({f.key})
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
          </SettingsSection>

          <SettingsSection title="Publishing capabilities" description="What editors can do with entries of this model.">
            <div
              role="group"
              aria-label="Publishing Capabilities"
              className="divide-y divide-border overflow-hidden rounded-lg border border-border"
            >
              {CAPABILITY_META.map((cap) => (
                <label
                  key={cap.key}
                  className="flex cursor-pointer items-start gap-3 px-3.5 py-2.5 transition-colors hover:bg-accent/40"
                >
                  <Checkbox
                    className="mt-0.5"
                    checked={ptDraft.capabilities[cap.key]}
                    aria-label={`Capability ${cap.key}`}
                    onCheckedChange={(checked) =>
                      setPtDraft((prev) =>
                        prev ? { ...prev, capabilities: { ...prev.capabilities, [cap.key]: checked === true } } : null,
                      )
                    }
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-foreground">{cap.label}</span>
                    <span className="block text-xs text-muted-foreground">{cap.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </SettingsSection>
        </TabsContent>

        <TabsContent value="guidelines" forceMount className="mt-6 data-[state=inactive]:hidden">
          <SettingsSection
            title="AI writing guidelines"
            description="Read by editors and AI agents before they create or change entries. Describe what an entry represents, the tone of voice, and your editorial standards."
          >
            <Field
              label="Editorial prompt for agents & writers"
              htmlFor="pt-instruction"
              trailing={
                <span className="font-mono tabular-nums">
                  {ptDraft.instruction.length.toLocaleString()} / {MAX_POST_TYPE_INSTRUCTION.toLocaleString()}
                </span>
              }
            >
              <Textarea
                id="pt-instruction"
                rows={10}
                maxLength={MAX_POST_TYPE_INSTRUCTION}
                placeholder="Describe what entries in this model represent, tone of voice, and editorial standards…"
                value={ptDraft.instruction}
                onChange={(e) => setPtDraft((prev) => (prev ? { ...prev, instruction: e.target.value } : null))}
              />
            </Field>
          </SettingsSection>
        </TabsContent>
      </Tabs>
    </form>
  ) : null;

  const blockUsages = compDraft && !compDraft.isNew ? findComponentUsages(compDraft.slug, postTypes, components) : [];

  const blockEditor = compDraft ? (
    <form onSubmit={handleSubmitComponent} className="space-y-6">
      <EditorHeader
        title={editorTitle}
        dirty={isDirty}
        actions={
          <>
            {!compDraft.isNew ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost-muted"
                    size="icon"
                    aria-label={`More actions for block ${compDraft.slug}`}
                  >
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-auto min-w-52 [&_[role=menuitem]]:whitespace-nowrap">
                  <DropdownMenuItem onSelect={() => void copyApiKey(compDraft.slug)}>
                    <Copy />
                    Copy API key
                    <DropdownMenuShortcut>{compDraft.slug}</DropdownMenuShortcut>
                  </DropdownMenuItem>
                  {canManage ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() =>
                          setDeleteConfirm({ kind: "component", slug: compDraft.slug, label: compDraft.label })
                        }
                      >
                        <Trash2 />
                        Delete block
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            {fieldActionsSlot}
            {showSave ? saveButton(compSaving, compDraft.isNew, "Create Block") : null}
          </>
        }
      />

      <Tabs value={editorTab} onValueChange={(v) => setEditorTab(v as EditorTab)}>
        <TabsList variant="underline" aria-label="Block sections">
          <TabsTrigger value="fields">
            Fields
            <span className="tabular-nums text-faint">{compDraft.fields.length}</span>
          </TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
          <TabsTrigger value="guidelines">
            AI guidelines
            {!compDraft.instruction.trim() ? <StatusDot tone="warning" label="Missing guidelines" /> : null}
          </TabsTrigger>
        </TabsList>

        {compError ? (
          <div className="mt-6">
            <FormErrorBanner error={compError} title="Unable to save reusable block" />
          </div>
        ) : null}

        <TabsContent value="fields" forceMount className="mt-6 data-[state=inactive]:hidden">
          <FieldBuilder
            fields={compDraft.fields}
            onChange={(nextFields) => setCompDraft((prev) => (prev ? { ...prev, fields: nextFields } : null))}
            components={components}
            postTypes={postTypes}
            currentComponentSlug={compDraft.slug}
            depth={0}
            maxDepth={MAX_COMPONENT_DEPTH}
            autoOpenFieldKey={compAutoFieldKey}
            onAutoOpenHandled={() => setCompAutoFieldKey(null)}
            hideHeading
            actionsContainer={editorTab === "fields" ? fieldActionsEl : null}
            addFieldVariant={isDirty ? "outline" : "default"}
          />
        </TabsContent>

        <TabsContent value="settings" forceMount className="mt-6 space-y-6 data-[state=inactive]:hidden">
          <SettingsSection title="General" description="Name this block and decide who can edit it.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" htmlFor="comp-label">
                <Input
                  id="comp-label"
                  autoFocus={compDraft.isNew}
                  placeholder="Callout Box"
                  value={compDraft.label}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCompDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            label: val,
                            slug: prev.isNew && !compSlugTouched ? labelToSlug(val) : prev.slug,
                          }
                        : null,
                    );
                  }}
                />
              </Field>
              <Field
                label="API Key"
                htmlFor="comp-slug"
                description={compDraft.isNew ? "Permanent once created." : "Locked after creation."}
              >
                <Input
                  id="comp-slug"
                  placeholder="callout"
                  className="font-mono text-xs"
                  disabled={!compDraft.isNew}
                  value={compDraft.slug}
                  onChange={(e) => {
                    setCompSlugTouched(true);
                    setCompDraft((prev) => (prev ? { ...prev, slug: e.target.value } : null));
                  }}
                />
              </Field>
            </div>
            <Field
              orientation="horizontal"
              label="AI can edit"
              htmlFor="comp-ai-writable"
              description="Turn off to restrict this block to human editors only."
              className="rounded-lg border border-border px-3.5 py-3"
            >
              <Switch
                id="comp-ai-writable"
                checked={compDraft.aiWritable}
                onCheckedChange={(checked) => setCompDraft((prev) => (prev ? { ...prev, aiWritable: checked } : null))}
              />
            </Field>
          </SettingsSection>

          {!compDraft.isNew ? (
            <SettingsSection title="Used in" description="Models and blocks that embed this block.">
              {blockUsages.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Not used yet. Embed it from a rich text, object or list field.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {blockUsages.map((name) => (
                    <Badge key={name} variant="outline" size="lg">
                      {name}
                    </Badge>
                  ))}
                </div>
              )}
            </SettingsSection>
          ) : null}
        </TabsContent>

        <TabsContent value="guidelines" forceMount className="mt-6 data-[state=inactive]:hidden">
          <SettingsSection
            title="AI writing guidelines"
            description="Explain when and how editors and AI agents should use this block."
          >
            <Field
              label="Usage guidance for agents & writers"
              htmlFor="comp-instruction"
              trailing={
                <span className="font-mono tabular-nums">
                  {compDraft.instruction.length.toLocaleString()} / {MAX_COMPONENT_INSTRUCTION.toLocaleString()}
                </span>
              }
            >
              <Textarea
                id="comp-instruction"
                rows={10}
                maxLength={MAX_COMPONENT_INSTRUCTION}
                placeholder="Describe when and how AI agents should use this reusable block…"
                value={compDraft.instruction}
                onChange={(e) => setCompDraft((prev) => (prev ? { ...prev, instruction: e.target.value } : null))}
              />
            </Field>
          </SettingsSection>
        </TabsContent>
      </Tabs>
    </form>
  ) : null;

  const editorView =
    postTypeEditor ??
    blockEditor ??
    (isLoadingSchema || !schema ? (
      <PageSkeleton />
    ) : (
      <EmptyState
        icon={Files}
        title="This model no longer exists"
        description="It may have been renamed or deleted."
        action={
          <Button type="button" variant="outline" onClick={closeEditor}>
            <ArrowLeft />
            Back to content models
          </Button>
        }
      />
    ));

  return (
    <TooltipProvider>
      {editorKey ? editorView : listView}

      {/* Unsaved changes guard for the in-app back button */}
      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>Your edits to this model haven&apos;t been saved yet.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={() => {
                setDiscardOpen(false);
                closeEditor();
              }}
            >
              Discard
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Starter Templates Dialog */}
      <StarterBlueprintsDialog
        open={blueprintsOpen}
        onOpenChange={setBlueprintsOpen}
        siteSlug={siteSlug}
        onApplied={refetchSchema}
      />

      {/* Schema Versions Sheet */}
      <SchemaVersionsSheet
        siteSlug={siteSlug}
        postType={versionsTarget}
        onClose={() => setVersionsTarget(null)}
      />

      {/* Breaking-Change Impact Preview Modal */}
      <BreakingChangeDialog
        impact={breakingImpact}
        pending={breakingPending}
        onCancel={() => {
          setBreakingImpact(null);
          setBreakingRetryFn(null);
        }}
        onConfirm={handleConfirmBreakingRetry}
      />

      {/* Standard Delete Confirm Dialog */}
      <AlertDialog open={deleteConfirm !== null} onOpenChange={(o) => !o && !deleteBusy && setDeleteConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {deleteConfirm?.kind === "component" ? "reusable block" : "content model"} &ldquo;
              {deleteConfirm?.label}&rdquo;?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteConfirm?.kind === "postType"
                ? "Deleting a content model requires fresh 2FA verification and breaking-change confirmation."
                : "This reusable block will be permanently removed if no models reference it."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteBusy}
              onClick={(e) => {
                e.preventDefault();
                handleConfirmDelete();
              }}
              className={buttonVariants({ variant: "destructive" })}
            >
              {deleteBusy ? "Deleting…" : "Continue"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* In-Use Conflict Dialog */}
      <AlertDialog open={inUseError !== null} onOpenChange={(o) => !o && setInUseError(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-destructive" />
              Cannot Delete — Still Referenced
            </AlertDialogTitle>
            <AlertDialogDescription>{inUseError?.message}</AlertDialogDescription>
          </AlertDialogHeader>
          {inUseError && inUseError.referencedBy.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-foreground">Referenced by</p>
              <div className="flex flex-wrap gap-1.5">
                {inUseError.referencedBy.map((ref) => (
                  <Badge key={ref} variant="outline" className="font-mono">
                    {ref}
                  </Badge>
                ))}
              </div>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setInUseError(null)}>Understood</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </TooltipProvider>
  );
}

/* -------------------------------------------------------------------------- */
/* List + editor building blocks                                               */
/* -------------------------------------------------------------------------- */

function ModelGroup({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2">
      <h2 className="flex items-center gap-2 px-1 text-sm font-medium text-muted-foreground">
        {title}
        <span className="tabular-nums text-faint">{count}</span>
      </h2>
      <ListFrame>{children}</ListFrame>
    </section>
  );
}

/** One model/block in the list. The whole row opens it — no separate edit button. */
function ModelRow({
  icon: Icon,
  name,
  fieldCount,
  missingCount,
  ariaLabel,
  onOpen,
}: {
  icon: IconType;
  name: string;
  fieldCount: number;
  missingCount: number;
  ariaLabel: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onClick={onOpen}
      className="group/row flex h-14 w-full items-center gap-3 px-4 text-left outline-none transition-colors hover:bg-accent/40 focus-visible:bg-accent/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60"
    >
      <span
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted/50 text-muted-foreground"
      >
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{name}</span>
      {missingCount > 0 ? (
        <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-warning">
          <StatusDot tone="warning" />
          <span className="hidden sm:inline">
            {missingCount} missing {missingCount === 1 ? "guideline" : "guidelines"}
          </span>
        </span>
      ) : null}
      <span className="hidden w-16 shrink-0 text-right text-xs tabular-nums text-muted-foreground sm:block">
        {fieldCount} {fieldCount === 1 ? "field" : "fields"}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-faint transition-transform duration-150 group-hover/row:translate-x-0.5" />
    </button>
  );
}

/** Editor title bar: name, unsaved indicator and the actions for the current tab. Nothing else. */
function EditorHeader({ title, dirty, actions }: { title: string; dirty: boolean; actions: ReactNode }) {
  return (
    <header className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-2">
      <h1 className="min-w-0 flex-1 truncate text-2xl font-semibold text-foreground">{title}</h1>
      {dirty ? (
        <span className="hidden shrink-0 items-center gap-1.5 text-sm text-muted-foreground sm:inline-flex">
          <StatusDot tone="warning" />
          Unsaved changes
        </span>
      ) : null}
      <div className="flex shrink-0 items-center gap-2">{actions}</div>
    </header>
  );
}

/** Item in the header's "New" menu: icon, title and a one-line explanation. */
function NewMenuItem({
  icon: Icon,
  title,
  description,
  onSelect,
}: {
  icon: IconType;
  title: string;
  description: string;
  onSelect: () => void;
}) {
  return (
    <DropdownMenuItem onSelect={onSelect} className="h-auto items-start gap-2.5 py-2">
      <Icon className="mt-0.5" />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-foreground">{title}</span>
        <span className="block text-xs text-muted-foreground">{description}</span>
      </span>
    </DropdownMenuItem>
  );
}
