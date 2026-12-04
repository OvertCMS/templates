import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Eye } from "lucide-react";
import { toast } from "sonner";
import { visibilityApi } from "@/api/endpoints";
import { issuesByField } from "@/api/client";
import type { SiteVisibilityView, VisibilityArtifact, VisibilitySettings } from "@/api/types";
import { PageHeader } from "@/components/PageHeader";
import { ErrorState } from "@/components/patterns/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSite } from "@/contexts/SiteContext";
import { AeoTab } from "@/components/visibility/AeoTab";
import {
  AEO_ARTIFACTS,
  LIMITS,
  SEO_ARTIFACTS,
  absoluteUrl,
  SECTIONS,
  artifactEnabled,
  byteLength,
  deliveryPath,
  isSectionDirty,
  mergeSection,
  normalizeSettings,
  sectionPayload,
  stableStringify,
  type VisibilitySectionId,
} from "@/components/visibility/model";
import { EndpointList, type EndpointItem, type SectionSave } from "@/components/visibility/parts";
import { PreviewSheet } from "@/components/visibility/PreviewSheet";
import { SeoTab } from "@/components/visibility/SeoTab";
import { errorMessage } from "@/lib/errors";

type VisibilityTab = "seo" | "aeo";

const TAB_ARTIFACTS: Record<VisibilityTab, VisibilityArtifact[]> = {
  seo: SEO_ARTIFACTS,
  // Crawler rules live on the AEO tab but are written to robots.txt.
  aeo: [...AEO_ARTIFACTS, "robots.txt"],
};

function settingsFromView(view: SiteVisibilityView): VisibilitySettings {
  return normalizeSettings(view.visibility, new Set(view.models.map((m) => m.slug)));
}

/** Fields over Core's limits block that card's Save (Core would reject them anyway). */
function sectionHasClientErrors(id: VisibilitySectionId, d: VisibilitySettings): boolean {
  switch (id) {
    case "metadata":
      return (
        d.seo.titleTemplate.length > LIMITS.titleTemplate || d.seo.defaultDescription.length > LIMITS.defaultDescription
      );
    case "robots":
      return byteLength(d.seo.robots.customRules) > LIMITS.customRulesBytes;
    case "aiVisibility":
      return d.aeo.summary.length > LIMITS.summary || byteLength(d.aeo.customMarkdown) > LIMITS.customMarkdownBytes;
    default:
      return false;
  }
}

export function VisibilityPage() {
  const { siteSlug } = useSite();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: VisibilityTab = searchParams.get("tab") === "aeo" ? "aeo" : "seo";
  const setTab = (next: string) => setSearchParams(next === "aeo" ? { tab: "aeo" } : {}, { replace: true });

  const query = useQuery({
    queryKey: ["visibility", siteSlug],
    queryFn: () => visibilityApi.get(siteSlug),
    enabled: Boolean(siteSlug),
    refetchOnWindowFocus: false,
  });
  const view = query.data;

  // `base` is the saved state the draft started from; `draft` is what the form edits.
  const [base, setBase] = useState<VisibilitySettings | null>(null);
  const [draft, setDraft] = useState<VisibilitySettings | null>(null);
  const draftRef = useRef(draft);
  const baseRef = useRef(base);
  const syncedSite = useRef<string | null>(null);
  draftRef.current = draft;
  baseRef.current = base;

  useEffect(() => {
    if (!view) return;
    const next = settingsFromView(view);
    const d = draftRef.current;
    const b = baseRef.current;
    const untouched = !d || !b || syncedSite.current !== siteSlug || stableStringify(d) === stableStringify(b);
    syncedSite.current = siteSlug;
    setBase(next);
    if (untouched) setDraft(next);
  }, [view, siteSlug]);

  const dirty = useMemo(
    () => Boolean(draft && base && stableStringify(draft) !== stableStringify(base)),
    [draft, base],
  );

  // Each settings card saves on its own: its fields are merged onto the last saved state, so
  // unsaved edits in other cards are neither sent nor lost.
  const saveMutation = useMutation({
    mutationFn: (vars: { section: VisibilitySectionId; saved: VisibilitySettings; edited: VisibilitySettings }) =>
      visibilityApi.update(siteSlug, sectionPayload(vars.section, vars.saved, vars.edited)),
    onSuccess: (res, { section }) => {
      const next = settingsFromView(res);
      setBase(next);
      setDraft((d) => (d ? mergeSection(section, d, next) : next));
      queryClient.setQueryData(["visibility", siteSlug], res);
      void queryClient.invalidateQueries({ queryKey: ["visibility-preview", siteSlug] });
      toast.success(`${SECTIONS[section].label} saved`);
    },
    onError: (err, { section }) => {
      toast.error(errorMessage(err, `Couldn't save ${SECTIONS[section].label}`));
    },
  });

  const savingSection = saveMutation.isPending ? saveMutation.variables?.section : undefined;
  const failedSection = saveMutation.isError ? saveMutation.variables?.section : undefined;

  const sectionSave = (id: VisibilitySectionId): SectionSave => {
    const sectionDirty = Boolean(draft && base && isSectionDirty(id, draft, base));
    return {
      label: SECTIONS[id].label,
      dirty: sectionDirty,
      saving: savingSection === id,
      // One save at a time: each merges onto the latest saved state.
      blocked: Boolean(savingSection) || (draft ? sectionHasClientErrors(id, draft) : false),
      error: failedSection === id ? saveMutation.error : null,
      onSave: () => {
        if (!draft || !base || !sectionDirty || saveMutation.isPending) return;
        saveMutation.mutate({ section: id, saved: base, edited: draft });
      },
    };
  };

  // Warn before leaving with unsaved edits in any card.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const update = useCallback((updater: (d: VisibilitySettings) => VisibilitySettings) => {
    setDraft((d) => (d ? updater(d) : d));
  }, []);

  // Preview drawer
  const [previewOpen, setPreviewOpen] = useState(false);
  const [artifact, setArtifact] = useState<VisibilityArtifact>("robots.txt");
  const openPreview = (a: VisibilityArtifact) => {
    setArtifact(a);
    setPreviewOpen(true);
  };
  const previewArtifacts = TAB_ARTIFACTS[tab].includes(artifact)
    ? TAB_ARTIFACTS[tab]
    : [...TAB_ARTIFACTS[tab], artifact];

  const issues = issuesByField(saveMutation.isError ? saveMutation.error : null);

  const header = (
    <PageHeader
      title="Visibility"
      description="Control how search engines and AI assistants find, index and cite this site."
      actions={
        view ? (
          <Button type="button" variant="outline" onClick={() => openPreview(TAB_ARTIFACTS[tab][0] ?? "robots.txt")}>
            <Eye />
            Preview
          </Button>
        ) : undefined
      }
    >
      <TabsList aria-label="Visibility sections">
        <TabsTrigger value="seo">SEO</TabsTrigger>
        <TabsTrigger value="aeo">AEO</TabsTrigger>
      </TabsList>
    </PageHeader>
  );

  if (query.isError) {
    return (
      <Tabs value={tab} onValueChange={setTab}>
        {header}
        <ErrorState
          title="Couldn't load visibility settings"
          description={errorMessage(query.error)}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      </Tabs>
    );
  }

  if (!view || !draft || !base) {
    return (
      <Tabs value={tab} onValueChange={setTab}>
        {header}
        <div className="space-y-6" aria-label="Loading visibility settings">
          <Skeleton className="h-32 w-full rounded-lg" />
          <Skeleton className="h-64 w-full rounded-lg" />
          <Skeleton className="h-48 w-full rounded-lg" />
        </div>
      </Tabs>
    );
  }

  const url = (path: string) => absoluteUrl(deliveryPath(path));
  const e = view.endpoints;
  const seoEndpoints: EndpointItem[] = [
    { label: "robots.txt", url: url(e.robotsTxt), description: "Crawler rules", artifact: "robots.txt", enabled: true },
    {
      label: "sitemap.xml",
      url: url(e.sitemapXml),
      description: "XML sitemap",
      artifact: "sitemap.xml",
      enabled: artifactEnabled("sitemap.xml", base),
    },
    { label: "sitemap.json", url: url(e.sitemapJson), description: "Page list for your frontend" },
    {
      label: "rss.xml",
      url: url(e.rssXml),
      description: "RSS 2.0 feed",
      artifact: "rss.xml",
      enabled: artifactEnabled("rss.xml", base),
    },
    { label: "redirects", url: url(e.redirects), description: "Redirect map for your frontend" },
  ];
  const aeoEndpoints: EndpointItem[] = [
    {
      label: "llms.txt",
      url: url(e.llmsTxt),
      description: "Content index for AI tools",
      artifact: "llms.txt",
      enabled: artifactEnabled("llms.txt", base),
    },
    {
      label: "llms-full.txt",
      url: url(e.llmsFullTxt),
      description: "Full text for AI tools",
      artifact: "llms-full.txt",
      enabled: artifactEnabled("llms-full.txt", base),
    },
    { label: "visibility", url: url(e.visibility), description: "Metadata and JSON-LD for your frontend" },
  ];

  return (
    <Tabs value={tab} onValueChange={setTab}>
      {header}

      <TabsContent value="seo" className="mt-0 space-y-8">
        <SeoTab
          draft={draft}
          view={view}
          issues={issues}
          onChange={update}
          save={sectionSave}
          onPreview={openPreview}
          onOpenAeo={() => setTab("aeo")}
        />
        <EndpointList
          title="Endpoints"
          description="Public URLs Core serves from your saved settings."
          items={seoEndpoints}
          onPreview={openPreview}
        />
      </TabsContent>

      <TabsContent value="aeo" className="mt-0 space-y-8">
        <AeoTab
          draft={draft}
          view={view}
          issues={issues}
          onChange={update}
          save={sectionSave}
          onPreview={openPreview}
        />
        <EndpointList
          title="Endpoints"
          description="Public URLs Core serves from your saved settings."
          items={aeoEndpoints}
          onPreview={openPreview}
        />
      </TabsContent>

      <PreviewSheet
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        artifacts={previewArtifacts}
        artifact={artifact}
        onArtifactChange={setArtifact}
        view={view}
        siteSlug={siteSlug}
        dirty={dirty}
      />
    </Tabs>
  );
}
