import { Link } from "react-router-dom";
import { ArrowRight, Eye, TriangleAlert } from "lucide-react";
import type {
  SEOVisibilitySettings,
  SiteVisibilityView,
  SitemapChangeFreq,
  ValidationIssue,
  VisibilityArtifact,
  VisibilitySettings,
} from "@/api/types";
import { FieldError } from "@/components/FormErrorBanner";
import { SettingRow, SettingsSection } from "@/components/patterns/settings-section";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { TableCell, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { CopyButton } from "@/components/patterns/copy-button";
import { CharCount, MediaAssetField, NumberInput, OffNote, StringListEditor } from "./controls";
import {
  CHANGE_FREQS,
  CHANGE_FREQ_LABEL,
  LIMITS,
  absoluteUrl,
  byteLength,
  modelDefaults,
  modelOverride,
  withModelOverride,
  type VisibilitySectionId,
} from "./model";
import { ModelNameCell, ModelTable, SaveError, modelDisplayName, saveFooter, type SectionSave } from "./parts";

const INHERIT = "__inherit";

type Update = (updater: (draft: VisibilitySettings) => VisibilitySettings) => void;

export function SeoTab({
  draft,
  view,
  issues,
  onChange,
  save,
  onPreview,
  onOpenAeo,
}: {
  draft: VisibilitySettings;
  view: SiteVisibilityView;
  issues: Record<string, ValidationIssue[]>;
  onChange: Update;
  /** Save state for one settings card. */
  save: (id: VisibilitySectionId) => SectionSave;
  onPreview: (artifact: VisibilityArtifact) => void;
  onOpenAeo: () => void;
}) {
  const seo = draft.seo;
  const setSeo = (patch: Partial<SEOVisibilitySettings>) => onChange((d) => ({ ...d, seo: { ...d.seo, ...patch } }));
  const setRobots = (patch: Partial<SEOVisibilitySettings["robots"]>) =>
    onChange((d) => ({ ...d, seo: { ...d.seo, robots: { ...d.seo.robots, ...patch } } }));
  const setSitemap = (patch: Partial<SEOVisibilitySettings["sitemap"]>) =>
    onChange((d) => ({ ...d, seo: { ...d.seo, sitemap: { ...d.seo.sitemap, ...patch } } }));
  const setRss = (patch: Partial<SEOVisibilitySettings["rss"]>) =>
    onChange((d) => ({ ...d, seo: { ...d.seo, rss: { ...d.seo.rss, ...patch } } }));

  const titleExample = seo.titleTemplate.includes("%s")
    ? seo.titleTemplate.replace("%s", "Hello world")
    : null;
  const collections = view.models.filter((m) => m.kind === "collection");
  const customRulesBytes = byteLength(seo.robots.customRules);

  return (
    <div className="space-y-6">
      {/* Indexing shield */}
      <SettingsSection
        {...saveFooter(save("indexing"))}
        title="Search indexing"
        description="Let search engines crawl this site and show it in results."
        headerAction={
          <Switch
            id="seo-allow-indexing"
            aria-label="Allow search engines to index this site"
            checked={seo.allowIndexing}
            onCheckedChange={(checked) => setSeo({ allowIndexing: checked })}
          />
        }
      >
        <SaveError save={save("indexing")} />
        {!seo.allowIndexing ? (
          <Alert variant="warning">
            <TriangleAlert />
            <AlertTitle>Search engines are blocked</AlertTitle>
            <AlertDescription>
              robots.txt serves <code className="code-chip">Disallow: /</code> to every crawler and ignores all other
              rules. Use this for staging or private sites.
            </AlertDescription>
          </Alert>
        ) : null}
        <div className="border-t border-border pt-4">
          <SettingRow
            title="Redirects"
            description={
              view.redirectsCount > 0
                ? `${view.redirectsCount.toLocaleString()} active ${view.redirectsCount === 1 ? "redirect keeps a moved URL" : "redirects keep moved URLs"} working in search results.`
                : "No redirects yet. Add one when you move or rename a page."
            }
            control={
              <Button asChild variant="outline" size="sm">
                <Link to="/operations?tab=redirects">
                  Manage redirects
                  <ArrowRight />
                </Link>
              </Button>
            }
          />
        </div>
      </SettingsSection>

      {/* Metadata defaults */}
      <SettingsSection
        {...saveFooter(save("metadata"))}
        title="Metadata defaults"
        description="Fallbacks your frontend uses when a page has no SEO fields of its own."
      >
        <SaveError save={save("metadata")} />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="Title template"
            htmlFor="seo-title-template"
            trailing={<CharCount value={seo.titleTemplate.length} max={LIMITS.titleTemplate} />}
            description={
              titleExample ? (
                <>
                  Renders as <span className="text-foreground">“{titleExample}”</span>
                </>
              ) : (
                <>
                  Use <code className="code-chip">%s</code> where the page title goes.
                </>
              )
            }
          >
            <Input
              id="seo-title-template"
              placeholder={`%s | ${view.siteName || "Brand"}`}
              value={seo.titleTemplate}
              onChange={(e) => setSeo({ titleTemplate: e.target.value })}
              aria-invalid={seo.titleTemplate.length > LIMITS.titleTemplate || undefined}
            />
            <FieldError issues={issues["seo.titleTemplate"]} />
          </Field>
          <Field label="X (Twitter) handle" htmlFor="seo-twitter-handle" description="Used for twitter:site cards.">
            <Input
              id="seo-twitter-handle"
              placeholder="@brand"
              value={seo.twitterHandle}
              onChange={(e) => setSeo({ twitterHandle: e.target.value.replace(/\s+/g, "") })}
            />
            <FieldError issues={issues["seo.twitterHandle"]} />
          </Field>
          <Field
            label="Default description"
            htmlFor="seo-default-description"
            className="sm:col-span-2"
            trailing={<CharCount value={seo.defaultDescription.length} max={LIMITS.defaultDescription} />}
          >
            <Textarea
              id="seo-default-description"
              rows={3}
              placeholder="A one or two sentence summary of the site for search results and link previews."
              value={seo.defaultDescription}
              onChange={(e) => setSeo({ defaultDescription: e.target.value })}
              aria-invalid={seo.defaultDescription.length > LIMITS.defaultDescription || undefined}
            />
            <FieldError issues={issues["seo.defaultDescription"]} />
          </Field>
          <Field label="Default social image" className="sm:col-span-2">
            <MediaAssetField
              assetId={seo.defaultOgImageAssetId}
              onChange={(id) => setSeo({ defaultOgImageAssetId: id })}
              pickerTitle="Choose a default social image"
              emptyHint="Shown in link previews when a page has no image. 1200×630 works best."
            />
            <FieldError issues={issues["seo.defaultOgImageAssetId"]} />
          </Field>
        </div>
      </SettingsSection>

      {/* robots.txt */}
      <SettingsSection
        {...saveFooter(save("robots"))}
        title="robots.txt"
        description={
          <>
            Rules for search crawlers. AI crawler rules are set on the{" "}
            <button type="button" onClick={onOpenAeo} className="font-medium text-foreground underline-offset-4 hover:underline">
              AEO tab
            </button>
            .
          </>
        }
        headerAction={<PreviewButton artifact="robots.txt" onPreview={onPreview} />}
      >
        <SaveError save={save("robots")} />
        {!seo.allowIndexing ? <OffNote>These rules are ignored while search indexing is off.</OffNote> : null}
        <SettingRow
          htmlFor="seo-robots-sitemap"
          title="Sitemap directive"
          description={
            seo.sitemap.enabled
              ? "Adds a Sitemap: line that points crawlers to sitemap.xml."
              : "Adds a Sitemap: line once the sitemap is turned on."
          }
          control={
            <Switch
              id="seo-robots-sitemap"
              checked={seo.robots.includeSitemapDirective}
              onCheckedChange={(checked) => setRobots({ includeSitemapDirective: checked })}
            />
          }
        />
        <Field
          label="Disallowed paths"
          htmlFor="seo-robots-disallow"
          description="Crawlers skip URLs that start with these paths."
        >
          <StringListEditor
            inputId="seo-robots-disallow"
            items={seo.robots.disallowPaths}
            onChange={(disallowPaths) => setRobots({ disallowPaths })}
            placeholder="/preview/"
            addLabel="Add path"
            validate={(v) => (v.startsWith("/") ? null : "Paths must start with /")}
          />
          <FieldError issues={Object.entries(issues).filter(([k]) => k.startsWith("seo.robots.disallowPaths")).flatMap(([, v]) => v)} />
        </Field>
        <Field
          label="Custom rules"
          htmlFor="seo-robots-custom"
          optional
          description="Appended to robots.txt exactly as written."
          trailing={<CharCount value={customRulesBytes} max={LIMITS.customRulesBytes} unit="bytes" />}
        >
          <Textarea
            id="seo-robots-custom"
            rows={4}
            spellCheck={false}
            placeholder={"User-agent: Bingbot\nCrawl-delay: 10"}
            className="font-mono text-xs leading-relaxed"
            value={seo.robots.customRules}
            onChange={(e) => setRobots({ customRules: e.target.value })}
            aria-invalid={customRulesBytes > LIMITS.customRulesBytes || undefined}
          />
          <FieldError issues={issues["seo.robots.customRules"]} />
        </Field>
      </SettingsSection>

      {/* Sitemap */}
      <SettingsSection
        {...saveFooter(save("sitemap"))}
        title="Sitemap"
        description="sitemap.xml lists your published pages so search engines find them quickly."
        headerAction={
          <div className="flex items-center gap-2">
            {seo.sitemap.enabled ? <PreviewButton artifact="sitemap.xml" onPreview={onPreview} /> : null}
            <Switch
              aria-label="Enable sitemap.xml"
              checked={seo.sitemap.enabled}
              onCheckedChange={(checked) => setSitemap({ enabled: checked })}
            />
          </div>
        }
      >
        <SaveError save={save("sitemap")} />
        {!seo.sitemap.enabled ? (
          <OffNote>sitemap.xml is off and returns 404.</OffNote>
        ) : (
          <>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Default change frequency" htmlFor="seo-sitemap-changefreq">
                <Select
                  value={seo.sitemap.defaultChangeFreq}
                  onValueChange={(v) => setSitemap({ defaultChangeFreq: v as SitemapChangeFreq })}
                >
                  <SelectTrigger id="seo-sitemap-changefreq">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CHANGE_FREQS.map((f) => (
                      <SelectItem key={f} value={f}>
                        {CHANGE_FREQ_LABEL[f]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldError issues={issues["seo.sitemap.defaultChangeFreq"]} />
              </Field>
              <Field label="Default priority" htmlFor="seo-sitemap-priority" description="From 0.0 to 1.0.">
                <NumberInput
                  id="seo-sitemap-priority"
                  value={seo.sitemap.defaultPriority}
                  onCommit={(v) => v !== undefined && setSitemap({ defaultPriority: v })}
                  min={0}
                  max={1}
                  step={0.1}
                />
                <FieldError issues={issues["seo.sitemap.defaultPriority"]} />
              </Field>
            </div>
            {view.models.length > 0 ? (
              <ModelTable
                label="Content models in the sitemap"
                columns={[
                  { key: "model", label: "Model", className: "min-w-[180px]" },
                  { key: "include", label: "Include", className: "w-20" },
                  { key: "freq", label: "Change frequency", className: "w-[184px]" },
                  { key: "priority", label: "Priority", className: "w-24" },
                ]}
              >
                {view.models.map((model) => {
                  const defaults = modelDefaults(model, draft);
                  const override = modelOverride(draft, model.slug);
                  const included = override.includeInSitemap ?? defaults.includeInSitemap;
                  const name = modelDisplayName(model);
                  return (
                    <TableRow key={model.slug} className="hover:bg-transparent">
                      <TableCell>
                        <ModelNameCell model={model} />
                      </TableCell>
                      <TableCell>
                        <Switch
                          size="sm"
                          aria-label={`Include ${name} in the sitemap`}
                          checked={included}
                          onCheckedChange={(checked) =>
                            onChange((d) => withModelOverride(d, model.slug, "includeInSitemap", checked, defaults.includeInSitemap))
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <Select
                          value={override.changeFreq || INHERIT}
                          disabled={!included}
                          onValueChange={(v) =>
                            onChange((d) =>
                              withModelOverride(d, model.slug, "changeFreq", v === INHERIT ? undefined : (v as SitemapChangeFreq)),
                            )
                          }
                        >
                          <SelectTrigger className="h-8 w-[160px]" aria-label={`${name} change frequency`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={INHERIT}>Default · {CHANGE_FREQ_LABEL[defaults.changeFreq]}</SelectItem>
                            <SelectSeparator />
                            {CHANGE_FREQS.map((f) => (
                              <SelectItem key={f} value={f}>
                                {CHANGE_FREQ_LABEL[f]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell>
                        <NumberInput
                          aria-label={`${name} priority`}
                          className="h-8 w-20"
                          value={override.priority}
                          allowEmpty
                          placeholder={defaults.priority.toFixed(1)}
                          disabled={!included}
                          onCommit={(v) => onChange((d) => withModelOverride(d, model.slug, "priority", v))}
                          min={0}
                          max={1}
                          step={0.1}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </ModelTable>
            ) : null}
          </>
        )}
      </SettingsSection>

      {/* RSS */}
      <SettingsSection
        {...saveFooter(save("rss"))}
        title="RSS feed"
        description="rss.xml publishes your latest entries for feed readers and aggregators."
        headerAction={
          <div className="flex items-center gap-2">
            {seo.rss.enabled ? <PreviewButton artifact="rss.xml" onPreview={onPreview} /> : null}
            <Switch
              aria-label="Enable rss.xml"
              checked={seo.rss.enabled}
              onCheckedChange={(checked) => setRss({ enabled: checked })}
            />
          </div>
        }
      >
        <SaveError save={save("rss")} />
        {!seo.rss.enabled ? (
          <OffNote>rss.xml is off and returns 404.</OffNote>
        ) : (
          <>
            <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_140px]">
              <Field label="Feed title" htmlFor="seo-rss-title">
                <Input
                  id="seo-rss-title"
                  placeholder={view.siteName || "Site name"}
                  value={seo.rss.title}
                  onChange={(e) => setRss({ title: e.target.value })}
                />
              </Field>
              <Field label="Items" htmlFor="seo-rss-max">
                <NumberInput
                  id="seo-rss-max"
                  integer
                  value={seo.rss.maxItems}
                  onCommit={(v) => v !== undefined && setRss({ maxItems: v })}
                  min={LIMITS.rssMaxItems.min}
                  max={LIMITS.rssMaxItems.max}
                />
                <FieldError issues={issues["seo.rss.maxItems"]} />
              </Field>
              <Field label="Feed description" htmlFor="seo-rss-description" className="sm:col-span-2">
                <Input
                  id="seo-rss-description"
                  placeholder={seo.defaultDescription || "What readers get from this feed"}
                  value={seo.rss.description}
                  onChange={(e) => setRss({ description: e.target.value })}
                />
              </Field>
            </div>
            {collections.length > 0 ? (
              <ModelTable
                label="Collections in the feed"
                columns={[
                  { key: "model", label: "Collection", className: "min-w-[180px]" },
                  { key: "include", label: "Include", className: "w-20" },
                  { key: "summary", label: "Summary field", className: "w-[184px]" },
                  { key: "body", label: "Body field", className: "w-[184px]" },
                  { key: "feed", label: <span className="sr-only">Feed URL</span>, className: "w-10" },
                ]}
              >
                {collections.map((model) => {
                  const defaults = modelDefaults(model, draft);
                  const override = modelOverride(draft, model.slug);
                  const included = override.includeInRss ?? defaults.includeInRss;
                  const name = modelDisplayName(model);
                  return (
                    <TableRow key={model.slug} className="hover:bg-transparent">
                      <TableCell>
                        <ModelNameCell model={model} />
                      </TableCell>
                      <TableCell>
                        <Switch
                          size="sm"
                          aria-label={`Include ${name} in the RSS feed`}
                          checked={included}
                          onCheckedChange={(checked) =>
                            onChange((d) => withModelOverride(d, model.slug, "includeInRss", checked, defaults.includeInRss))
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <FieldPicker
                          label={`${name} summary field`}
                          value={override.summaryField}
                          autoValue={defaults.summaryField}
                          candidates={model.summaryCandidates}
                          emptyLabel="No text fields"
                          disabled={!included}
                          onChange={(v) => onChange((d) => withModelOverride(d, model.slug, "summaryField", v))}
                        />
                      </TableCell>
                      <TableCell>
                        <FieldPicker
                          label={`${name} body field`}
                          value={override.bodyField}
                          autoValue={defaults.bodyField}
                          candidates={model.bodyCandidates}
                          emptyLabel="No rich text"
                          disabled={!included}
                          onChange={(v) => onChange((d) => withModelOverride(d, model.slug, "bodyField", v))}
                        />
                      </TableCell>
                      <TableCell className="pr-2">
                        <CopyButton
                          value={absoluteUrl(`/delivery/v1/${encodeURIComponent(model.slug)}/rss.xml`)}
                          label={`Copy ${name} feed URL`}
                          toastMessage={`${name} feed URL copied`}
                          size="icon-xs"
                          disabled={!included}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </ModelTable>
            ) : (
              <OffNote>Add a collection with a URL pattern to publish it in the feed.</OffNote>
            )}
          </>
        )}
      </SettingsSection>
    </div>
  );
}

export function PreviewButton({
  artifact,
  onPreview,
}: {
  artifact: VisibilityArtifact;
  onPreview: (artifact: VisibilityArtifact) => void;
}) {
  return (
    <Button type="button" variant="ghost-muted" size="sm" onClick={() => onPreview(artifact)} aria-label={`Preview ${artifact}`}>
      <Eye />
      Preview
    </Button>
  );
}

const AUTO = "__auto";

function FieldPicker({
  label,
  value,
  autoValue,
  candidates,
  emptyLabel,
  disabled,
  onChange,
}: {
  label: string;
  value: string | undefined;
  autoValue: string;
  candidates: string[];
  emptyLabel: string;
  disabled?: boolean;
  onChange: (value: string | undefined) => void;
}) {
  if (candidates.length === 0) {
    return <span className="text-xs text-faint">{emptyLabel}</span>;
  }
  return (
    <Select value={value || AUTO} disabled={disabled} onValueChange={(v) => onChange(v === AUTO ? undefined : v)}>
      <SelectTrigger className="h-8 w-[160px]" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={AUTO}>
          Auto · <span className="font-mono text-xs">{autoValue}</span>
        </SelectItem>
        <SelectSeparator />
        {candidates.map((c) => (
          <SelectItem key={c} value={c}>
            <span className="font-mono text-xs">{c}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
