import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { sitesApi } from "@/api/endpoints";
import type { Site } from "@/api/types";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage } from "@/lib/errors";

interface CreateSiteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (site: Site) => void;
}

function slugifySite(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function CreateSiteDialog({ open, onOpenChange, onCreated }: CreateSiteDialogProps) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [baseUrl, setBaseUrl] = useState("");

  const reset = () => {
    setName("");
    setSlug("");
    setSlugTouched(false);
    setBaseUrl("");
  };

  const createMutation = useMutation({
    mutationFn: () =>
      sitesApi.create({
        name: name.trim(),
        slug: slug.trim() || undefined,
        baseUrl: baseUrl.trim() || undefined,
      }),
    onSuccess: (res) => {
      toast.success(`Created site ${res.site.name}`);
      reset();
      onOpenChange(false);
      onCreated(res.site);
    },
    onError: (err) => {
      toast.error(errorMessage(err, "Failed to create site"));
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || createMutation.isPending) return;
    createMutation.mutate();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !createMutation.isPending) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New site</DialogTitle>
          <DialogDescription>
            Create an isolated site with its own content models, entries, media, and visibility settings.
          </DialogDescription>
        </DialogHeader>
        <form id="create-site-form" onSubmit={handleSubmit} className="contents">
          <DialogBody className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="new-site-name">Site name</Label>
              <Input
                id="new-site-name"
                required
                autoFocus
                placeholder="Marketing Blog"
                value={name}
                onChange={(e) => {
                  const next = e.target.value;
                  setName(next);
                  if (!slugTouched) setSlug(slugifySite(next));
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-site-slug">Slug</Label>
              <Input
                id="new-site-slug"
                className="font-mono text-sm"
                placeholder="marketing-blog"
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"));
                }}
              />
              <p className="text-xs text-muted-foreground">
                Used in Delivery and Agent API paths (<span className="font-mono">/sites/{slug || "slug"}</span>).
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-site-url">Site URL (optional)</Label>
              <Input
                id="new-site-url"
                type="url"
                placeholder="https://blog.example.com"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
              />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={createMutation.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || createMutation.isPending}>
              {createMutation.isPending ? "Creating..." : "Create site"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
