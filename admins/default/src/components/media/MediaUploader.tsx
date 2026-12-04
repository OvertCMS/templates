import { useEffect, useRef, useState, type DragEvent } from "react";
import { CheckCircle2, CloudUpload, CopyCheck, Settings2, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { DIRECT_UPLOAD_MAX_BYTES, uploadMediaFile, type UploadFileResult } from "@/lib/media-upload";
import { cn, formatBytes } from "@/lib/utils";
import { errorMessage } from "@/lib/errors";

interface UploadItemState {
  id: string;
  filename: string;
  size: number;
  progress: number;
  mode: "direct" | "presigned";
  status: "uploading" | "uploaded" | "deduplicated" | "error";
  error?: string;
}

interface MediaUploaderProps {
  siteSlug: string;
  accept?: string;
  multiple?: boolean;
  compact?: boolean;
  /** Files handed over from a page-level drop; uploaded once on mount. */
  initialFiles?: File[];
  onUploaded?: (result: UploadFileResult) => void;
  onBatchComplete?: () => void;
}

export function MediaUploader({
  siteSlug,
  accept,
  multiple = true,
  compact = false,
  initialFiles,
  onUploaded,
  onBatchComplete,
}: MediaUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const initialHandled = useRef(false);
  const [isDragging, setIsDragging] = useState(false);
  const [forcePresigned, setForcePresigned] = useState(false);
  const [items, setItems] = useState<UploadItemState[]>([]);

  const processFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const batchEntries: Array<{
      id: string;
      file: File;
      mode: "direct" | "presigned";
    }> = files.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${file.name}`,
      file,
      mode: forcePresigned || file.size > DIRECT_UPLOAD_MAX_BYTES ? "presigned" : "direct",
    }));

    setItems((prev) => [
      ...batchEntries.map((entry) => ({
        id: entry.id,
        filename: entry.file.name,
        size: entry.file.size,
        progress: 5,
        mode: entry.mode,
        status: "uploading" as const,
      })),
      ...prev,
    ]);

    for (const entry of batchEntries) {
      try {
        const result = await uploadMediaFile(siteSlug, entry.file, {
          forcePresigned,
          onProgress: (pct) => {
            setItems((prev) =>
              prev.map((item) => (item.id === entry.id ? { ...item, progress: pct } : item)),
            );
          },
        });
        setItems((prev) =>
          prev.map((item) =>
            item.id === entry.id
              ? {
                  ...item,
                  progress: 100,
                  mode: result.mode,
                  status: result.deduplicated ? "deduplicated" : "uploaded",
                }
              : item,
          ),
        );
        onUploaded?.(result);
      } catch (err) {
        setItems((prev) =>
          prev.map((item) =>
            item.id === entry.id
              ? {
                  ...item,
                  progress: 100,
                  status: "error",
                  error: errorMessage(err, "Upload failed"),
                }
              : item,
          ),
        );
      }
    }

    onBatchComplete?.();
  };

  useEffect(() => {
    if (initialHandled.current || !initialFiles || initialFiles.length === 0) return;
    initialHandled.current = true;
    void processFiles(initialFiles);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFiles]);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      void processFiles(e.dataTransfer.files);
    }
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "relative flex flex-col items-center justify-center rounded-lg border border-dashed text-center transition-colors duration-150",
          compact ? "px-4 py-8" : "px-6 py-10",
          isDragging
            ? "border-brand bg-brand/[0.06]"
            : "border-border-strong/70 bg-muted/30 hover:bg-muted/50",
        )}
      >
        <div className="absolute right-2 top-2 flex items-center gap-1.5">
          {forcePresigned ? (
            <Badge variant="neutral" size="sm">
              Presigned
            </Badge>
          ) : null}
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-sm"
                aria-label="Upload options"
                title="Upload options"
              >
                <Settings2 />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <Label htmlFor="uploader-force-presigned">Use presigned upload</Label>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Force the 3-step presigned upload flow even for files under 25 MB.
                  </p>
                </div>
                <Switch
                  id="uploader-force-presigned"
                  checked={forcePresigned}
                  onCheckedChange={setForcePresigned}
                />
              </div>
            </PopoverContent>
          </Popover>
        </div>

        <div
          className={cn(
            "flex h-10 w-10 items-center justify-center rounded-lg border bg-card shadow-xs transition-colors",
            isDragging ? "border-brand/40 text-brand" : "border-border text-muted-foreground",
          )}
        >
          <CloudUpload className="h-[18px] w-[18px]" />
        </div>
        <p className="mt-3 text-sm font-medium text-foreground">
          {isDragging ? "Release to upload" : `Drop ${multiple ? "files" : "a file"} here`}
        </p>
        <p className="mt-1 max-w-sm text-xs text-muted-foreground">
          Images, video, audio and documents. Duplicates are detected automatically.
        </p>

        <input
          ref={inputRef}
          type="file"
          aria-label="Upload media files"
          accept={accept}
          multiple={multiple}
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            if (e.target.files?.length) {
              void processFiles(e.target.files);
              e.target.value = "";
            }
          }}
        />

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-4"
          onClick={() => inputRef.current?.click()}
        >
          Choose {multiple ? "Files" : "File"}
        </Button>
      </div>

      {items.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-border">
          <div className="flex h-10 items-center justify-between border-b border-border bg-muted/40 pl-4 pr-2">
            <span className="text-xs font-medium text-muted-foreground">Uploads ({items.length})</span>
            <Button type="button" variant="ghost-muted" size="xs" onClick={() => setItems([])}>
              Clear
            </Button>
          </div>
          <ul className="max-h-60 divide-y divide-border overflow-y-auto">
            {items.map((item) => (
              <li key={item.id} className="flex items-start gap-3 px-3.5 py-2.5 text-sm">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center" aria-hidden="true">
                  {item.status === "uploading" ? <Spinner /> : null}
                  {item.status === "uploaded" ? <CheckCircle2 className="h-4 w-4 text-success" /> : null}
                  {item.status === "deduplicated" ? (
                    <CopyCheck className="h-4 w-4 text-muted-foreground" />
                  ) : null}
                  {item.status === "error" ? <XCircle className="h-4 w-4 text-destructive" /> : null}
                </span>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <div className="flex min-w-0 items-baseline gap-2">
                      <span className="truncate font-medium text-foreground">{item.filename}</span>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {formatBytes(item.size)}
                      </span>
                    </div>
                    {item.status === "uploading" && (
                      <span className="text-xs tabular-nums text-muted-foreground">
                        Uploading {item.progress}%
                      </span>
                    )}
                    {item.status === "uploaded" && (
                      <Badge variant="success" size="sm">
                        Uploaded
                      </Badge>
                    )}
                    {item.status === "deduplicated" && (
                      <Badge variant="neutral" size="sm">
                        Already in library (deduplicated)
                      </Badge>
                    )}
                    {item.status === "error" && (
                      <Badge variant="destructive" size="sm">
                        Error
                      </Badge>
                    )}
                  </div>
                  {item.status === "uploading" && (
                    <Progress
                      value={item.progress}
                      className="h-1"
                      aria-label={`Uploading ${item.filename}`}
                    />
                  )}
                  {item.error && <p className="text-xs text-destructive">{item.error}</p>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
