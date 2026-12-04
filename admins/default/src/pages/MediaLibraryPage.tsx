import { useEffect, useRef, useState, type DragEvent, type FormEvent, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Check,
  Cloud,
  Copy,
  Crosshair,
  Download,
  Eye,
  FileText,
  Film,
  HardDrive,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  List as ListIcon,
  Music,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { mediaApi, systemApi } from "@/api/endpoints";
import type { FocalPoint, MediaAsset, MediaKind } from "@/api/types";
import { EmptyState } from "@/components/EmptyState";
import { FormErrorBanner } from "@/components/FormErrorBanner";
import { MediaUploader } from "@/components/media/MediaUploader";
import { PageHeader } from "@/components/PageHeader";
import {
  CopyButton,
  ErrorState,
  KeyValueList,
  ListSkeleton,
  SearchInput,
  Toolbar,
  ToolbarSpacer,
} from "@/components/patterns";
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
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SegmentedControl } from "@/components/ui/segmented-control";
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
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useSite } from "@/contexts/SiteContext";
import {
  formatDurationMs,
  getMediaDisplayUrl,
  parseMediaInUseError,
  type MediaInUseConflict,
} from "@/lib/media-upload";
import { CAPABILITIES } from "@/lib/rbac";
import { cn, formatBytes, formatRelativeDate, formatTimeAgo } from "@/lib/utils";
import { errorMessage } from "@/lib/errors";

const KIND_FILTERS: Array<{ value: MediaKind | ""; label: string }> = [
  { value: "", label: "All types" },
  { value: "image", label: "Images" },
  { value: "audio", label: "Audio" },
  { value: "video", label: "Video" },
  { value: "document", label: "Documents" },
];

function MediaTypeIcon({ kind, className }: { kind: MediaKind; className?: string }) {
  switch (kind) {
    case "image":
      return <ImageIcon className={className} />;
    case "audio":
      return <Music className={className} />;
    case "video":
      return <Film className={className} />;
    default:
      return <FileText className={className} />;
  }
}

function assetDimensions(asset: MediaAsset): string | null {
  if (asset.width && asset.height) return `${asset.width}×${asset.height}`;
  if (asset.durationMs) return formatDurationMs(asset.durationMs);
  return null;
}

const GRID_CLASSES = "grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5";

export function MediaLibraryPage() {
  const { siteSlug } = useSite();
  const { user, can, isManagedMode } = useAuth();

  const canUpload = can(CAPABILITIES.MEDIA_UPLOAD);
  const canDelete = can(CAPABILITIES.MEDIA_DELETE);
  const canManageSite = can(CAPABILITIES.SITE_MANAGE);
  const isAdminOrOwner = user?.role === "admin" || user?.role === "owner";

  const runtimeQuery = useQuery({
    queryKey: ["system-runtime"],
    queryFn: () => systemApi.runtime(),
    enabled: canManageSite,
    staleTime: 60_000,
  });

  // Browser state
  const [kindFilter, setKindFilter] = useState<MediaKind | "">("");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [uploadTab, setUploadTab] = useState<"upload" | "url">("upload");
  const [pendingFiles, setPendingFiles] = useState<File[] | undefined>(undefined);
  const [pageDragging, setPageDragging] = useState(false);
  const dragDepth = useRef(0);
  const [sideloadUrl, setSideloadUrl] = useState("");
  const [sideloadFilename, setSideloadFilename] = useState("");
  const [sideloadAlt, setSideloadAlt] = useState("");
  const [sideloadCaption, setSideloadCaption] = useState("");
  const [sideloadTitle, setSideloadTitle] = useState("");
  const [sideloadCredit, setSideloadCredit] = useState("");
  const [sideloading, setSideloading] = useState(false);
  const [sideloadError, setSideloadError] = useState<unknown>(null);
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState<unknown>(null);

  // Asset Detail Sheet state
  const [selectedAsset, setSelectedAsset] = useState<MediaAsset | null>(null);
  const [defaultAlt, setDefaultAlt] = useState("");
  const [defaultCaption, setDefaultCaption] = useState("");
  const [defaultTitle, setDefaultTitle] = useState("");
  const [credit, setCredit] = useState("");
  const [focalPoint, setFocalPoint] = useState<FocalPoint | null>(null);
  const [hadInitialFocalPoint, setHadInitialFocalPoint] = useState(false);
  const [focalModeActive, setFocalModeActive] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaError, setMetaError] = useState<unknown>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Delete & 409 media_in_use state
  const [confirmDelete, setConfirmDelete] = useState<MediaAsset | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [inUseConflict, setInUseConflict] = useState<{
    asset: MediaAsset;
    conflict: MediaInUseConflict;
  } | null>(null);

  const loadAssets = async (cursor?: string) => {
    if (!siteSlug) return;
    if (cursor) setLoadingMore(true);
    else setLoading(true);
    setListError(null);
    try {
      const res = await mediaApi.list(siteSlug, {
        kind: kindFilter || undefined,
        status: "ready",
        q: search.trim() || undefined,
        limit: 24,
        cursor,
      });
      setAssets((prev) => (cursor ? [...prev, ...res.assets] : res.assets));
      setNextCursor(res.nextCursor);
      setHasMore(res.hasMore);
    } catch (err) {
      setListError(err);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAssets(undefined);
    }, 120);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteSlug, kindFilter, search]);

  const openAssetDetail = (asset: MediaAsset) => {
    setSelectedAsset(asset);
    setDefaultAlt(asset.defaultAlt ?? "");
    setDefaultCaption(asset.defaultCaption ?? "");
    setDefaultTitle(asset.defaultTitle ?? "");
    setCredit(asset.credit ?? "");
    setFocalPoint(asset.focalPoint ? { ...asset.focalPoint } : null);
    setHadInitialFocalPoint(Boolean(asset.focalPoint));
    setFocalModeActive(false);
    setMetaError(null);
  };

  const handleFocalPointClick = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.min(1, Math.max(0, Number(((e.clientX - rect.left) / rect.width).toFixed(3))));
    const y = Math.min(1, Math.max(0, Number(((e.clientY - rect.top) / rect.height).toFixed(3))));
    setFocalPoint({ x, y });
  };

  const handleSaveMetadata = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedAsset) return;
    setSavingMeta(true);
    setMetaError(null);
    try {
      const clearFields: string[] = [];
      if (hadInitialFocalPoint && focalPoint === null) {
        clearFields.push("focalPoint");
      }
      const res = await mediaApi.updateMetadata(siteSlug, selectedAsset.id, {
        defaultAlt,
        defaultCaption,
        defaultTitle,
        credit,
        ...(focalPoint ? { focalPoint } : {}),
        ...(clearFields.length > 0 ? { clearFields } : {}),
      });
      setSelectedAsset(res.asset);
      setHadInitialFocalPoint(Boolean(res.asset.focalPoint));
      setAssets((prev) => prev.map((a) => (a.id === res.asset.id ? res.asset : a)));
      toast.success("Media details saved");
    } catch (err) {
      setMetaError(err);
    } finally {
      setSavingMeta(false);
    }
  };

  const handleDeleteAsset = async (asset: MediaAsset, force: boolean) => {
    setDeleting(true);
    try {
      await mediaApi.delete(siteSlug, asset.id, force);
      setAssets((prev) => prev.filter((a) => a.id !== asset.id));
      if (selectedAsset?.id === asset.id) {
        setSelectedAsset(null);
      }
      setConfirmDelete(null);
      setInUseConflict(null);
      toast.success(force ? "Asset permanently deleted" : "Asset deleted");
    } catch (err) {
      setConfirmDelete(null);
      const conflict = parseMediaInUseError(err);
      if (conflict) {
        setInUseConflict({ asset, conflict });
      } else {
        toast.error(errorMessage(err, "Failed to delete asset"));
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyUrl = async (asset: MediaAsset) => {
    const url = getMediaDisplayUrl(asset);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(asset.id);
      setTimeout(() => setCopiedId((prev) => (prev === asset.id ? null : prev)), 1600);
      toast.success("Media URL copied");
    } catch {
      toast.error("Unable to copy URL");
    }
  };

  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");

  const handlePageDragEnter = (e: DragEvent) => {
    if (!canUpload || !hasFiles(e)) return;
    dragDepth.current += 1;
    setPageDragging(true);
  };

  const handlePageDragLeave = (e: DragEvent) => {
    if (!canUpload || !hasFiles(e)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setPageDragging(false);
  };

  const handlePageDrop = (e: DragEvent) => {
    if (!canUpload || !hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current = 0;
    setPageDragging(false);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length === 0) return;
    setPendingFiles(files);
    setUploadTab("upload");
    setUploadDialogOpen(true);
  };

  const resetSideloadForm = () => {
    setSideloadUrl("");
    setSideloadFilename("");
    setSideloadAlt("");
    setSideloadCaption("");
    setSideloadTitle("");
    setSideloadCredit("");
    setSideloadError(null);
  };

  const handleUploadDialogOpenChange = (open: boolean) => {
    setUploadDialogOpen(open);
    if (!open) {
      setPendingFiles(undefined);
      setUploadTab("upload");
      resetSideloadForm();
    }
  };

  const handleSideloadSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedUrl = sideloadUrl.trim();
    if (!trimmedUrl || !siteSlug) return;
    setSideloading(true);
    setSideloadError(null);
    try {
      const res = await mediaApi.sideloadUrl(siteSlug, {
        url: trimmedUrl,
        filename: sideloadFilename.trim() || undefined,
        alt: sideloadAlt.trim() || undefined,
        caption: sideloadCaption.trim() || undefined,
        title: sideloadTitle.trim() || undefined,
        credit: sideloadCredit.trim() || undefined,
      });
      setAssets((prev) => {
        const exists = prev.some((a) => a.id === res.asset.id);
        if (exists) {
          return prev.map((a) => (a.id === res.asset.id ? res.asset : a));
        }
        if (kindFilter && res.asset.kind !== kindFilter) {
          return prev;
        }
        return [res.asset, ...prev];
      });
      if (res.deduplicated) {
        toast.info(`Already in library — reused "${res.asset.filename}"`);
      } else {
        toast.success(`Imported "${res.asset.filename}" from URL`);
      }
      resetSideloadForm();
    } catch (err) {
      setSideloadError(err);
    } finally {
      setSideloading(false);
    }
  };

  const hasFilters = Boolean(kindFilter || search.trim());
  const mediaRuntime = runtimeQuery.data?.runtime.media;
  const maxUploadBytes = mediaRuntime
    ? Math.max(mediaRuntime.maxDirectBytes || 0, mediaRuntime.maxPresignedBytes || 0)
    : 0;
  const isS3Storage = mediaRuntime?.driver === "s3";
  const storageIndicatorLabel = mediaRuntime
    ? isS3Storage
      ? `S3 / R2${mediaRuntime.s3Bucket ? ` (${mediaRuntime.s3Bucket})` : ""}${maxUploadBytes > 0 ? ` · up to ${formatBytes(maxUploadBytes)}` : ""}`
      : `Local Disk${maxUploadBytes > 0 ? ` · up to ${formatBytes(maxUploadBytes)}` : ""}`
    : null;

  const selectedUrl = selectedAsset ? getMediaDisplayUrl(selectedAsset) : "";
  const resultLabel = `${hasMore ? `${assets.length}+` : assets.length} ${assets.length === 1 && !hasMore ? "file" : "files"}`;

  const copyIndicator = (assetId: string) =>
    copiedId === assetId ? <Check className="text-success" /> : <Copy />;

  return (
    <>
      <PageHeader
        title="Media Library"
        description="Manage images, audio, video, and documents across your site."
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            {!loading && !listError ? (
              <Badge variant="neutral" className="tabular-nums">
                {resultLabel}
              </Badge>
            ) : null}
            {!isManagedMode && canManageSite && storageIndicatorLabel ? (
              <Link
                to="/settings?tab=infrastructure"
                title="View storage and infrastructure settings"
                className="rounded-[5px] outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
              >
                <Badge
                  variant="outline"
                  className="transition-colors hover:border-border-strong hover:text-foreground"
                >
                  {isS3Storage ? <Cloud /> : <HardDrive />}
                  {storageIndicatorLabel}
                </Badge>
              </Link>
            ) : null}
          </div>
        }
        actions={
          canUpload ? (
            <Button type="button" onClick={() => setUploadDialogOpen(true)}>
              <Upload />
              Upload Media
            </Button>
          ) : undefined
        }
      />

      <div
        className="relative min-h-[60vh] space-y-4"
        onDragEnter={handlePageDragEnter}
        onDragLeave={handlePageDragLeave}
        onDragOver={(e) => {
          if (canUpload && hasFiles(e)) e.preventDefault();
        }}
        onDrop={handlePageDrop}
      >
        <Toolbar>
          <SearchInput
            aria-label="Search media assets"
            placeholder="Search files…"
            value={search}
            onValueChange={setSearch}
          />
          <Select
            value={kindFilter === "" ? "all" : kindFilter}
            onValueChange={(v) => setKindFilter(v === "all" ? "" : (v as MediaKind))}
          >
            <SelectTrigger className="w-36" aria-label="Filter media by type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {KIND_FILTERS.map((f) => (
                <SelectItem key={f.label} value={f.value === "" ? "all" : f.value}>
                  {f.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <ToolbarSpacer />
          <SegmentedControl
            aria-label="View mode"
            value={viewMode}
            onValueChange={setViewMode}
            options={[
              {
                value: "grid",
                label: <LayoutGrid />,
                ariaLabel: "Grid view",
                title: "Grid view",
              },
              {
                value: "table",
                label: <ListIcon />,
                ariaLabel: "List view",
                title: "List view",
              },
            ]}
          />
        </Toolbar>

        {listError && assets.length > 0 ? (
          <FormErrorBanner error={listError} title="Unable to load media library" />
        ) : null}

        {loading ? (
          viewMode === "grid" ? (
            <div className={GRID_CLASSES} aria-busy="true" aria-label="Loading media">
              {Array.from({ length: 10 }).map((_, i) => (
                <Skeleton key={i} className="aspect-square w-full rounded-lg" />
              ))}
            </div>
          ) : (
            <ListSkeleton rows={8} />
          )
        ) : listError && assets.length === 0 ? (
          <ErrorState
            title="Unable to load media library"
            description={
              errorMessage(listError, "Something went wrong loading your files.")
            }
            onRetry={() => void loadAssets(undefined)}
          />
        ) : assets.length === 0 ? (
          <EmptyState
            icon={ImageIcon}
            title={hasFilters ? "No matching files" : "Your media library is empty"}
            description={
              hasFilters
                ? "Try clearing your search or switching file type filters."
                : canUpload
                  ? "Drag files anywhere on this page, or upload images, video, audio and documents to use across your content."
                  : "Images, video, audio and documents uploaded to this site will appear here."
            }
            action={
              hasFilters ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setKindFilter("");
                    setSearch("");
                  }}
                >
                  Clear filters
                </Button>
              ) : canUpload ? (
                <Button type="button" size="sm" onClick={() => setUploadDialogOpen(true)}>
                  <Upload />
                  Upload Files
                </Button>
              ) : undefined
            }
          />
        ) : viewMode === "grid" ? (
          <ul className={GRID_CLASSES}>
            {assets.map((asset) => {
              const url = getMediaDisplayUrl(asset);
              const selected = selectedAsset?.id === asset.id;
              const dims = assetDimensions(asset);
              return (
                <li key={asset.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => openAssetDetail(asset)}
                    data-state={selected ? "selected" : undefined}
                    className={cn(
                      "block w-full overflow-hidden rounded-lg border bg-muted text-left outline-none transition-[border-color,box-shadow] duration-150",
                      "hover:border-border-strong focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:ring-offset-1 focus-visible:ring-offset-background",
                      selected ? "border-brand ring-2 ring-brand/60" : "border-border",
                    )}
                  >
                    <span className="relative flex aspect-square items-center justify-center overflow-hidden">
                      {asset.kind === "image" ? (
                        <img
                          src={url}
                          alt={asset.defaultAlt || asset.filename}
                          loading="lazy"
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <span className="flex flex-col items-center gap-1.5 text-muted-foreground">
                          <MediaTypeIcon kind={asset.kind} className="h-7 w-7" />
                          <span className="text-2xs font-medium uppercase tracking-wide">
                            {asset.extension?.replace(/^\./, "") || asset.kind}
                          </span>
                        </span>
                      )}
                    </span>
                    <span className="flex flex-col gap-0.5 border-t border-border bg-card px-2.5 py-2">
                      <span className="truncate text-sm font-medium text-foreground">{asset.filename}</span>
                      <span className="truncate text-2xs tabular-nums text-muted-foreground">
                        {formatBytes(asset.byteSize)}
                        {dims ? ` · ${dims}` : ""}
                      </span>
                    </span>
                  </button>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="outline"
                    className="absolute right-1.5 top-1.5 bg-background/90 opacity-0 backdrop-blur transition-opacity focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                    aria-label={`Copy URL for ${asset.filename}`}
                    title="Copy URL"
                    onClick={() => void handleCopyUrl(asset)}
                  >
                    {copyIndicator(asset.id)}
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <TableFrame>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>File</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Size</TableHead>
                  <TableHead>Dimensions</TableHead>
                  <TableHead>Uploaded</TableHead>
                  <TableHead className="w-24 text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {assets.map((asset) => {
                  const url = getMediaDisplayUrl(asset);
                  return (
                    <TableRow
                      key={asset.id}
                      className="cursor-pointer"
                      data-state={selectedAsset?.id === asset.id ? "selected" : undefined}
                      onClick={() => openAssetDetail(asset)}
                    >
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
                            {asset.kind === "image" ? (
                              <img
                                src={url}
                                alt={asset.defaultAlt || asset.filename}
                                loading="lazy"
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              <MediaTypeIcon kind={asset.kind} className="h-4 w-4 text-muted-foreground" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="max-w-[18rem] truncate font-medium text-foreground">
                              {asset.filename}
                            </p>
                            {asset.defaultAlt && (
                              <p className="max-w-[18rem] truncate text-xs text-muted-foreground">
                                {asset.defaultAlt}
                              </p>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="neutral" className="capitalize">
                          {asset.kind}
                        </Badge>
                      </TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">
                        {formatBytes(asset.byteSize)}
                      </TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">
                        {assetDimensions(asset) ?? "—"}
                      </TableCell>
                      <TableCell
                        className="whitespace-nowrap text-muted-foreground"
                        title={formatRelativeDate(asset.createdAt)}
                      >
                        {formatTimeAgo(asset.createdAt)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-0.5">
                          <Button
                            type="button"
                            variant="ghost-muted"
                            size="icon-sm"
                            aria-label={`Copy URL for ${asset.filename}`}
                            title="Copy URL"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleCopyUrl(asset);
                            }}
                          >
                            {copyIndicator(asset.id)}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost-muted"
                            size="icon-sm"
                            aria-label={`Inspect ${asset.filename}`}
                            title="Inspect"
                            onClick={(e) => {
                              e.stopPropagation();
                              openAssetDetail(asset);
                            }}
                          >
                            <Eye />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableFrame>
        )}

        {/* Keyset pagination */}
        {hasMore && nextCursor && (
          <div className="flex justify-center pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={loadingMore}
              onClick={() => void loadAssets(nextCursor)}
            >
              {loadingMore ? "Loading…" : "Load more files"}
            </Button>
          </div>
        )}

        {/* Page-level drop target */}
        {pageDragging ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-lg border-2 border-dashed border-brand bg-background/85 backdrop-blur-[2px]"
          >
            <div className="flex flex-col items-center gap-3 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-brand/40 bg-card text-brand shadow-xs">
                <Upload className="h-5 w-5" />
              </div>
              <div className="space-y-0.5">
                <p className="text-base font-medium text-foreground">Drop to upload</p>
                <p className="text-sm text-muted-foreground">Files are added to this library.</p>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Upload Media dialog */}
      <Dialog open={uploadDialogOpen} onOpenChange={handleUploadDialogOpenChange}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Upload Media</DialogTitle>
            <DialogDescription>
              Upload files from your device or import a remote file directly by URL.
            </DialogDescription>
          </DialogHeader>
          <Tabs
            value={uploadTab}
            onValueChange={(v) => setUploadTab(v as "upload" | "url")}
            className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden"
          >
            <TabsList className="w-fit shrink-0">
              <TabsTrigger value="upload">
                <Upload />
                Upload Files
              </TabsTrigger>
              <TabsTrigger value="url">
                <Link2 />
                Import from URL
              </TabsTrigger>
            </TabsList>

            <DialogBody>
              <TabsContent value="upload" className="mt-0">
                <MediaUploader
                  siteSlug={siteSlug}
                  initialFiles={pendingFiles}
                  onBatchComplete={() => {
                    void loadAssets(undefined);
                  }}
                />
              </TabsContent>

              <TabsContent value="url" className="mt-0">
                <form id="sideload-media-form" onSubmit={handleSideloadSubmit}>
                  <FieldGroup className="gap-4">
                    <FormErrorBanner error={sideloadError} title="Could not import media from URL" />

                    <Field
                      label="Remote file URL"
                      htmlFor="sideload-url"
                      description="The server will fetch, verify, and deduplicate the file automatically."
                    >
                      <Input
                        id="sideload-url"
                        type="url"
                        className="font-mono text-xs"
                        placeholder="https://example.com/images/hero.jpg"
                        value={sideloadUrl}
                        onChange={(e) => setSideloadUrl(e.target.value)}
                        disabled={sideloading}
                        required
                      />
                    </Field>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Filename" htmlFor="sideload-filename" optional>
                        <Input
                          id="sideload-filename"
                          placeholder="hero-banner.jpg"
                          value={sideloadFilename}
                          onChange={(e) => setSideloadFilename(e.target.value)}
                          disabled={sideloading}
                        />
                      </Field>
                      <Field label="Title" htmlFor="sideload-title" optional>
                        <Input
                          id="sideload-title"
                          placeholder="Display title…"
                          value={sideloadTitle}
                          onChange={(e) => setSideloadTitle(e.target.value)}
                          disabled={sideloading}
                        />
                      </Field>
                    </div>

                    <Field label="Alt text" htmlFor="sideload-alt" optional>
                      <Input
                        id="sideload-alt"
                        placeholder="Describe what's shown in this media…"
                        value={sideloadAlt}
                        onChange={(e) => setSideloadAlt(e.target.value)}
                        disabled={sideloading}
                      />
                    </Field>

                    <Field label="Caption" htmlFor="sideload-caption" optional>
                      <Textarea
                        id="sideload-caption"
                        rows={2}
                        placeholder="Optional caption shown below the media…"
                        value={sideloadCaption}
                        onChange={(e) => setSideloadCaption(e.target.value)}
                        disabled={sideloading}
                      />
                    </Field>

                    <Field label="Attribution / credit" htmlFor="sideload-credit" optional>
                      <Input
                        id="sideload-credit"
                        placeholder="e.g. Photo by Jane Doe"
                        value={sideloadCredit}
                        onChange={(e) => setSideloadCredit(e.target.value)}
                        disabled={sideloading}
                      />
                    </Field>
                  </FieldGroup>
                </form>
              </TabsContent>
            </DialogBody>
          </Tabs>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleUploadDialogOpenChange(false)}
              disabled={sideloading}
            >
              Done
            </Button>
            {uploadTab === "url" && (
              <Button
                type="submit"
                form="sideload-media-form"
                loading={sideloading}
                disabled={!sideloadUrl.trim()}
              >
                {!sideloading ? <Link2 /> : null}
                {sideloading ? "Importing…" : "Import from URL"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Asset detail sheet */}
      <Sheet open={selectedAsset !== null} onOpenChange={(o) => !o && setSelectedAsset(null)}>
        <SheetContent side="right" className="sm:max-w-lg">
          {selectedAsset && (
            <form onSubmit={handleSaveMetadata} className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <SheetHeader>
                <SheetTitle className="truncate">{selectedAsset.filename}</SheetTitle>
                <SheetDescription className="flex items-center gap-1.5 text-xs">
                  <span className="capitalize">{selectedAsset.kind}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatBytes(selectedAsset.byteSize)}</span>
                  {assetDimensions(selectedAsset) ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{assetDimensions(selectedAsset)}</span>
                    </>
                  ) : null}
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-6">
                {/* Preview */}
                {selectedAsset.kind === "image" ? (
                  <div className="space-y-2">
                    <div
                      role="button"
                      tabIndex={0}
                      aria-label="Set focal point on image"
                      onClick={handleFocalPointClick}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setFocalPoint({ x: 0.5, y: 0.5 });
                        }
                      }}
                      className={cn(
                        "relative overflow-hidden rounded-lg border bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                        focalModeActive ? "cursor-crosshair border-brand" : "cursor-crosshair border-border",
                      )}
                    >
                      <img
                        src={selectedUrl}
                        alt={defaultAlt || selectedAsset.filename}
                        className="mx-auto max-h-72 w-full object-contain"
                      />
                      {focalPoint && (
                        <div
                          data-testid="focal-point-crosshair"
                          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                          style={{
                            left: `${focalPoint.x * 100}%`,
                            top: `${focalPoint.y * 100}%`,
                          }}
                        >
                          <div className="h-6 w-6 rounded-full border-2 border-white bg-brand/40 shadow-md ring-2 ring-brand" />
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Button
                        type="button"
                        variant={focalModeActive || focalPoint ? "secondary" : "outline"}
                        size="sm"
                        onClick={() => setFocalModeActive((v) => !v)}
                      >
                        <Crosshair />
                        {focalModeActive ? "Click image to set crop focus" : "Set focal point"}
                      </Button>
                      {focalPoint ? (
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs tabular-nums text-muted-foreground">
                            {Math.round(focalPoint.x * 100)}%, {Math.round(focalPoint.y * 100)}%
                          </span>
                          <Button
                            type="button"
                            variant="ghost-muted"
                            size="sm"
                            onClick={() => setFocalPoint(null)}
                          >
                            Reset
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">Used when cropping this image.</span>
                      )}
                    </div>
                  </div>
                ) : selectedAsset.kind === "audio" ? (
                  <div className="rounded-lg border border-border bg-muted/40 p-3">
                    <audio controls src={selectedUrl} className="w-full" />
                  </div>
                ) : selectedAsset.kind === "video" ? (
                  <div className="overflow-hidden rounded-lg border border-border bg-muted">
                    <video controls src={selectedUrl} className="max-h-72 w-full" />
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 p-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <FileText className="h-6 w-6 shrink-0 text-muted-foreground" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{selectedAsset.filename}</p>
                        <p className="font-mono text-xs text-muted-foreground">{selectedAsset.mimeType}</p>
                      </div>
                    </div>
                    <Button variant="outline" size="sm" asChild>
                      <a
                        href={selectedUrl}
                        download={selectedAsset.filename}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Download />
                        Download
                      </a>
                    </Button>
                  </div>
                )}

                {/* Editorial metadata */}
                <FieldGroup className="gap-4">
                  <FormErrorBanner error={metaError} title="Unable to save metadata" />

                  <Field
                    label="Alt text"
                    htmlFor="media-alt"
                    description="Used by screen readers and search engines when this appears on your site."
                  >
                    <Input
                      id="media-alt"
                      placeholder="Describe what's shown…"
                      value={defaultAlt}
                      onChange={(e) => setDefaultAlt(e.target.value)}
                      disabled={!canUpload}
                    />
                  </Field>

                  <Field label="Title" htmlFor="media-title">
                    <Input
                      id="media-title"
                      placeholder="Optional display title…"
                      value={defaultTitle}
                      onChange={(e) => setDefaultTitle(e.target.value)}
                      disabled={!canUpload}
                    />
                  </Field>

                  <Field label="Caption" htmlFor="media-caption">
                    <Textarea
                      id="media-caption"
                      rows={2}
                      placeholder="Optional caption shown below the media…"
                      value={defaultCaption}
                      onChange={(e) => setDefaultCaption(e.target.value)}
                      disabled={!canUpload}
                    />
                  </Field>

                  <Field label="Attribution / credit" htmlFor="media-credit">
                    <Input
                      id="media-credit"
                      placeholder="e.g. Photo by Jane Doe"
                      value={credit}
                      onChange={(e) => setCredit(e.target.value)}
                      disabled={!canUpload}
                    />
                  </Field>
                </FieldGroup>

                {/* File details */}
                <div className="space-y-3 border-t border-border pt-5">
                  <h3 className="text-sm font-medium text-foreground">File details</h3>
                  <KeyValueList
                    items={[
                      {
                        key: "type",
                        label: "Type",
                        value: selectedAsset.mimeType,
                        mono: true,
                      },
                      {
                        key: "size",
                        label: "Size",
                        value: formatBytes(selectedAsset.byteSize),
                      },
                      ...(assetDimensions(selectedAsset)
                        ? [
                            {
                              key: "dims",
                              label: selectedAsset.width ? "Dimensions" : "Duration",
                              value:
                                selectedAsset.width && selectedAsset.height
                                  ? `${selectedAsset.width} × ${selectedAsset.height}px`
                                  : formatDurationMs(selectedAsset.durationMs),
                            },
                          ]
                        : []),
                      {
                        key: "uploaded",
                        label: "Uploaded",
                        value: formatRelativeDate(selectedAsset.createdAt),
                      },
                      ...(selectedAsset.createdBy?.name
                        ? [
                            {
                              key: "by",
                              label: "Uploaded by",
                              value: selectedAsset.createdBy.name,
                            },
                          ]
                        : []),
                      {
                        key: "id",
                        label: "Asset ID",
                        value: selectedAsset.id,
                        mono: true,
                      },
                      {
                        key: "sha",
                        label: "SHA-256",
                        value: selectedAsset.sha256 || "—",
                        mono: true,
                      },
                      {
                        key: "url",
                        label: "URL",
                        value: (
                          <span className="inline-flex max-w-full items-start gap-1">
                            <span className="min-w-0 break-all font-mono text-xs leading-5">
                              {selectedUrl}
                            </span>
                            <CopyButton
                              value={selectedUrl}
                              label="Copy media URL"
                              toastMessage="Media URL copied"
                              size="icon-xs"
                            />
                          </span>
                        ),
                      },
                    ]}
                  />
                </div>
              </SheetBody>

              <SheetFooter className="sm:justify-between">
                {canDelete ? (
                  <Button
                    type="button"
                    variant="destructive-outline"
                    onClick={() => setConfirmDelete(selectedAsset)}
                    disabled={deleting}
                  >
                    <Trash2 />
                    Delete Asset
                  </Button>
                ) : (
                  <span />
                )}

                <div className="flex flex-col-reverse gap-2 sm:flex-row">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setSelectedAsset(null)}
                    disabled={savingMeta}
                  >
                    Cancel
                  </Button>
                  {canUpload && (
                    <Button type="submit" loading={savingMeta}>
                      {savingMeta ? "Saving…" : "Save Changes"}
                    </Button>
                  )}
                </div>
              </SheetFooter>
            </form>
          )}
        </SheetContent>
      </Sheet>

      {/* Safe delete confirm */}
      <AlertDialog
        open={confirmDelete !== null}
        onOpenChange={(o) => !o && !deleting && setConfirmDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &ldquo;{confirmDelete?.filename}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              We&apos;ll check if any content entries use this file before removing it. If it&apos;s still
              referenced, deletion will be blocked safely.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                if (confirmDelete) void handleDeleteAsset(confirmDelete, false);
              }}
              className={buttonVariants({ variant: "destructive" })}
            >
              {deleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 409 media_in_use */}
      <AlertDialog
        open={inUseConflict !== null}
        onOpenChange={(o) => !o && !deleting && setInUseConflict(null)}
      >
        <AlertDialogContent className="max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-warning" />
              Asset Is Currently In Use
            </AlertDialogTitle>
            <AlertDialogDescription>
              {inUseConflict?.conflict.message || "This media asset is referenced by one or more entries."}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {inUseConflict && inUseConflict.conflict.referencedBy.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                Referenced by {inUseConflict.conflict.referencedBy.length}{" "}
                {inUseConflict.conflict.referencedBy.length === 1 ? "entry" : "entries"}
              </p>
              <ul className="max-h-48 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-muted/40">
                {inUseConflict.conflict.referencedBy.map((ref, idx) => (
                  <li
                    key={`${ref.entryId}-${ref.field}-${idx}`}
                    className="flex items-center justify-between gap-3 px-3 py-2"
                  >
                    <span className="truncate font-mono text-xs text-foreground">{ref.entryId}</span>
                    {ref.field && <Badge variant="outline">{ref.field}</Badge>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {isAdminOrOwner && (
            <Alert variant="destructive">
              <AlertTriangle />
              <AlertDescription>
                Force-deleting removes the underlying file immediately and leaves broken media links in the
                entries above.
              </AlertDescription>
            </Alert>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Keep Asset</AlertDialogCancel>
            {isAdminOrOwner && inUseConflict && (
              <AlertDialogAction
                disabled={deleting}
                onClick={(e) => {
                  e.preventDefault();
                  void handleDeleteAsset(inUseConflict.asset, true);
                }}
                className={buttonVariants({ variant: "destructive" })}
              >
                {deleting ? "Force Deleting…" : "Force Delete Anyway"}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
