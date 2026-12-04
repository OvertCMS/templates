import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, FileText, Film, Image as ImageIcon, Music, Upload } from "lucide-react";
import { mediaApi } from "@/api/endpoints";
import type { MediaAsset, MediaKind } from "@/api/types";
import { EmptyState } from "@/components/EmptyState";
import { MediaUploader } from "@/components/media/MediaUploader";
import { ErrorState, SearchInput } from "@/components/patterns";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSite } from "@/contexts/SiteContext";
import { acceptStringForKinds, getMediaDisplayUrl } from "@/lib/media-upload";
import { formatBytes } from "@/lib/utils";
import { errorMessage } from "@/lib/errors";

interface MediaPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  acceptKinds?: MediaKind[];
  onSelect: (asset: MediaAsset) => void;
  title?: string;
}

const KIND_LABELS: Record<MediaKind, string> = {
  image: "Images",
  audio: "Audio",
  video: "Video",
  document: "Documents",
};

function KindIcon({ kind, className }: { kind: MediaKind; className?: string }) {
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

export function MediaPickerDialog({
  open,
  onOpenChange,
  acceptKinds,
  onSelect,
  title = "Select Media",
}: MediaPickerDialogProps) {
  const { siteSlug } = useSite();
  const queryClient = useQueryClient();

  const fixedKind: MediaKind | "" = acceptKinds && acceptKinds.length === 1 ? (acceptKinds[0] ?? "") : "";
  const [tab, setTab] = useState<"library" | "upload">("library");
  const [kindFilter, setKindFilter] = useState<MediaKind | "">(fixedKind);
  const [search, setSearch] = useState("");
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    setKindFilter(fixedKind);
  }, [fixedKind]);

  const fetchPage = async (cursor?: string) => {
    if (!siteSlug) return;
    if (cursor) setLoadingMore(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await mediaApi.list(siteSlug, {
        kind: kindFilter || undefined,
        status: "ready",
        q: search.trim() || undefined,
        limit: 18,
        cursor,
      });
      const filtered =
        acceptKinds && acceptKinds.length > 0
          ? res.assets.filter((a) => acceptKinds.includes(a.kind))
          : res.assets;
      setAssets((prev) => (cursor ? [...prev, ...filtered] : filtered));
      setNextCursor(res.nextCursor);
      setHasMore(res.hasMore);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    if (!open || tab !== "library") return;
    const timer = setTimeout(() => {
      void fetchPage(undefined);
    }, 120);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab, siteSlug, kindFilter, search]);

  const allowedFilterKinds: MediaKind[] =
    acceptKinds && acceptKinds.length > 0 ? acceptKinds : ["image", "audio", "video", "document"];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Choose an existing file from your media library or upload a new one.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={tab}
          onValueChange={(v) => setTab(v as "library" | "upload")}
          className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden"
        >
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <TabsList>
              <TabsTrigger value="library">Library</TabsTrigger>
              <TabsTrigger value="upload">Upload New</TabsTrigger>
            </TabsList>

            {tab === "library" ? (
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:justify-end">
                {allowedFilterKinds.length > 1 && (
                  <Select
                    value={kindFilter === "" ? "all" : kindFilter}
                    onValueChange={(v) => setKindFilter(v === "all" ? "" : (v as MediaKind))}
                  >
                    <SelectTrigger className="w-32" aria-label="Filter by file type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All types</SelectItem>
                      {allowedFilterKinds.map((k) => (
                        <SelectItem key={k} value={k}>
                          {KIND_LABELS[k]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                <SearchInput
                  aria-label="Search media library"
                  placeholder="Search by filename or alt text…"
                  value={search}
                  onValueChange={setSearch}
                  className="min-w-[180px] flex-1 sm:w-64 sm:flex-none"
                />
              </div>
            ) : null}
          </div>

          <DialogBody className="min-h-[18rem]">
            <TabsContent value="library" className="mt-0 space-y-4">
              {error && assets.length === 0 ? (
                <ErrorState
                  title="Unable to load media"
                  description={
                    errorMessage(error, "Something went wrong loading your library.")
                  }
                  onRetry={() => void fetchPage(undefined)}
                  retrying={loading}
                />
              ) : loading ? (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <Skeleton key={i} className="aspect-[4/5] w-full rounded-lg" />
                  ))}
                </div>
              ) : assets.length === 0 ? (
                <EmptyState
                  icon={ImageIcon}
                  title="No matching files"
                  description="Upload a new file or try a different search term."
                  size="sm"
                  action={
                    <Button type="button" size="sm" variant="outline" onClick={() => setTab("upload")}>
                      <Upload />
                      Upload New
                    </Button>
                  }
                />
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                    {assets.map((asset) => {
                      const url = getMediaDisplayUrl(asset);
                      return (
                        <button
                          key={asset.id}
                          type="button"
                          onClick={() => {
                            onSelect(asset);
                            onOpenChange(false);
                          }}
                          className="group relative flex flex-col overflow-hidden rounded-lg border border-border bg-card text-left outline-none transition-[border-color,box-shadow] duration-150 hover:border-border-strong focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/40"
                        >
                          <div className="relative flex aspect-square items-center justify-center overflow-hidden bg-muted">
                            {asset.kind === "image" ? (
                              <img
                                src={url}
                                alt={asset.defaultAlt || asset.filename}
                                loading="lazy"
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              <div className="flex flex-col items-center gap-1 text-muted-foreground">
                                <KindIcon kind={asset.kind} className="h-7 w-7" />
                                <span className="text-2xs font-medium uppercase tracking-wide">
                                  {asset.kind}
                                </span>
                              </div>
                            )}
                            <span
                              aria-hidden="true"
                              className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand text-brand-foreground opacity-0 shadow-xs transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                            >
                              <Check className="h-3 w-3" />
                            </span>
                          </div>
                          <div className="border-t border-border px-2.5 py-2">
                            <p className="truncate text-xs font-medium text-foreground">{asset.filename}</p>
                            <p className="mt-0.5 truncate text-2xs tabular-nums text-muted-foreground">
                              {formatBytes(asset.byteSize)}
                              {asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ""}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {hasMore && nextCursor && (
                    <div className="flex justify-center">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        loading={loadingMore}
                        onClick={() => void fetchPage(nextCursor)}
                      >
                        {loadingMore ? "Loading…" : "Load More"}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </TabsContent>

            <TabsContent value="upload" className="mt-0">
              <MediaUploader
                siteSlug={siteSlug}
                accept={acceptStringForKinds(acceptKinds)}
                multiple={false}
                compact
                onUploaded={(res) => {
                  void queryClient.invalidateQueries({
                    queryKey: ["media-library", siteSlug],
                  });
                  onSelect(res.asset);
                  onOpenChange(false);
                }}
              />
            </TabsContent>
          </DialogBody>
        </Tabs>

        <DialogFooter>
          <p className="mr-auto hidden text-xs text-muted-foreground sm:block">
            {tab === "library" ? "Click a file to select it." : "The file is selected once it uploads."}
          </p>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
