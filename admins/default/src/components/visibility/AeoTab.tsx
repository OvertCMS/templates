import { useState } from "react";
import { Plus, TriangleAlert, X } from "lucide-react";
import type {
  AEOVisibilitySettings,
  AICrawlerInfo,
  AICrawlerPolicy,
  AICrawlerRule,
  SiteVisibilityView,
  ValidationIssue,
  VisibilityArtifact,
  VisibilityEntityType,
  VisibilitySettings,
} from "@/api/types";
import { FieldError } from "@/components/FormErrorBanner";
import { SettingRow, SettingsSection } from "@/components/patterns/settings-section";
import { StatusLabel } from "@/components/patterns/status";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { TableCell, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { CharCount, ChoiceCards, MediaAssetField, NumberInput, OffNote, StringListEditor } from "./controls";
import {
  CRAWLER_POLICY_OPTIONS,
  LIMITS,
  byteLength,
  crawlerState,
  isValidHttpUrl,
  modelDefaults,
  modelOverride,
  seedCustomRules,
  withModelOverride,
  type VisibilitySectionId,
} from "./model";
import { ModelNameCell, ModelTable, SaveError, modelDisplayName, saveFooter, type SectionSave } from "./parts";
import { PreviewButton } from "./SeoTab";

type Update = (updater: (draft: VisibilitySettings) => VisibilitySettings) => void;

export function AeoTab({
  draft,
  view,
  issues,
  onChange,
  save,
  onPreview,
}: {
  draft: VisibilitySettings;
  view: SiteVisibilityView;
  issues: Record<string, ValidationIssue[]>;
  onChange: Update;
  /** Save state for one settings card. */
  save: (id: VisibilitySectionId) => SectionSave;
  onPreview: (artifact: VisibilityArtifact) => void;
}) {
  const aeo = draft.aeo;
  const setAeo = (patch: Partial<AEOVisibilitySettings>) => onChange((d) => ({ ...d, aeo: { ...d.aeo, ...patch } }));
  const setEntity = (patch: Partial<AEOVisibilitySettings["entity"]>) =>
    onChange((d) => ({ ...d, aeo: { ...d.aeo, entity: { ...d.aeo.entity, ...patch } } }));

  const customMdBytes = byteLength(aeo.customMarkdown);

  const setPolicy = (policy: AICrawlerPolicy) => {
    onChange((d) => {
      const next: AEOVisibilitySettings = { ...d.aeo, crawlerPolicy: policy };
      if (policy === "custom") {
        next.customBotRules = seedCustomRules(d.aeo.crawlerPolicy, view.crawlers, d.aeo.customBotRules);
      }
      return { ...d, aeo: next };
    });
  };

  return (
    <div className="space-y-6">
      {/* Master switch, summary, extra context */}
      <SettingsSection
        {...saveFooter(save("aiVisibility"))}
        title="AI visibility"
        description="Publish llms.txt files that help AI assistants understand, quote and link to your site."
        headerAction={
          <Switch
            id="aeo-enabled"
            aria-label="Enable AI visibility files"
            checked={aeo.enabled}
            onCheckedChange={(checked) => setAeo({ enabled: checked })}
          />
        }
      >
        <SaveError save={save("aiVisibility")} />
        {!aeo.enabled ? (
          <OffNote>llms.txt and llms-full.txt are off and return 404. Crawler rules and JSON-LD below still apply.</OffNote>
        ) : (
          <div className="space-y-5">
            <Field
              label="Site summary"
              htmlFor="aeo-summary"
              description="What this site or product is, in a sentence or two. Opens llms.txt; falls back to the default meta description."
              trailing={<CharCount value={aeo.summary.length} max={LIMITS.summary} />}
            >
              <Textarea
                id="aeo-summary"
                rows={3}
                placeholder={view.siteName ? `${view.siteName} is…` : "Acme builds…"}
                value={aeo.summary}
                onChange={(e) => setAeo({ summary: e.target.value })}
                aria-invalid={aeo.summary.length > LIMITS.summary || undefined}
              />
              <FieldError issues={issues["aeo.summary"]} />
            </Field>
            <Field
              label="Additional context"
              htmlFor="aeo-custom-markdown"
              optional
              description="Markdown added to both files: key pages, product facts, pricing, contact details."
              trailing={<CharCount value={customMdBytes} max={LIMITS.customMarkdownBytes} unit="bytes" />}
            >
              <Textarea
                id="aeo-custom-markdown"
                rows={5}
                spellCheck={false}
                placeholder={"## Key pages\n- [Pricing](https://example.com/pricing): plans and limits"}
                className="font-mono text-xs leading-relaxed"
                value={aeo.customMarkdown}
                onChange={(e) => setAeo({ customMarkdown: e.target.value })}
                aria-invalid={customMdBytes > LIMITS.customMarkdownBytes || undefined}
              />
              <FieldError issues={issues["aeo.customMarkdown"]} />
            </Field>
          </div>
        )}
      </SettingsSection>

      {/* llms.txt files — always shown so pending edits can still be saved while AI visibility is off */}
      <SettingsSection
        {...saveFooter(save("llms"))}
        title="llms.txt files"
        description="Markdown files AI tools can read instead of crawling every page."
        headerAction={
          aeo.enabled ? (
            <PreviewButton artifact={aeo.llmsTxtEnabled ? "llms.txt" : "llms-full.txt"} onPreview={onPreview} />
          ) : undefined
        }
      >
        <SaveError save={save("llms")} />
        {!aeo.enabled ? (
          <OffNote>Turn on AI visibility above to publish these files.</OffNote>
        ) : (
          <>
            <div className="divide-y divide-border">
              <SettingRow
                htmlFor="aeo-llms-txt"
                title="llms.txt"
                description="A short index of your content with links."
                control={
                  <Switch
                    id="aeo-llms-txt"
                    checked={aeo.llmsTxtEnabled}
                    onCheckedChange={(checked) => setAeo({ llmsTxtEnabled: checked })}
                  />
                }
              />
              <SettingRow
                htmlFor="aeo-llms-full"
                title="llms-full.txt"
                description="The full text of your latest entries in a single file."
                control={
                  <Switch
                    id="aeo-llms-full"
                    checked={aeo.llmsFullEnabled}
                    onCheckedChange={(checked) => setAeo({ llmsFullEnabled: checked })}
                  />
                }
              />
              {aeo.llmsFullEnabled ? (
                <SettingRow
                  htmlFor="aeo-max-full"
                  title="Entries in llms-full.txt"
                  description={`Most recent published entries, from ${LIMITS.llmsMaxFull.min} to ${LIMITS.llmsMaxFull.max}.`}
                  control={
                    <NumberInput
                      id="aeo-max-full"
                      integer
                      className="w-24"
                      value={aeo.maxFullEntries}
                      onCommit={(v) => v !== undefined && setAeo({ maxFullEntries: v })}
                      min={LIMITS.llmsMaxFull.min}
                      max={LIMITS.llmsMaxFull.max}
                    />
                  }
                />
              ) : null}
            </div>
            <FieldError issues={issues["aeo.maxFullEntries"]} />
            {view.models.length > 0 && (aeo.llmsTxtEnabled || aeo.llmsFullEnabled) ? (
              <ModelTable
                label="Content models in llms files"
                columns={[
                  { key: "model", label: "Model", className: "min-w-[180px]" },
                  { key: "llms", label: "llms.txt", className: "w-24" },
                  { key: "full", label: "llms-full.txt", className: "w-28" },
                ]}
              >
                {view.models.map((model) => {
                  const defaults = modelDefaults(model, draft);
                  const override = modelOverride(draft, model.slug);
                  const name = modelDisplayName(model);
                  return (
                    <TableRow key={model.slug} className="hover:bg-transparent">
                      <TableCell>
                        <ModelNameCell model={model} />
                      </TableCell>
                      <TableCell>
                        <Switch
                          size="sm"
                          aria-label={`Include ${name} in llms.txt`}
                          disabled={!aeo.llmsTxtEnabled}
                          checked={override.includeInLlmsTxt ?? defaults.includeInLlmsTxt}
                          onCheckedChange={(checked) =>
                            onChange((d) => withModelOverride(d, model.slug, "includeInLlmsTxt", checked, defaults.includeInLlmsTxt))
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <Switch
                          size="sm"
                          aria-label={`Include ${name} in llms-full.txt`}
                          disabled={!aeo.llmsFullEnabled}
                          checked={override.includeInLlmsFull ?? defaults.includeInLlmsFull}
                          onCheckedChange={(checked) =>
                            onChange((d) => withModelOverride(d, model.slug, "includeInLlmsFull", checked, defaults.includeInLlmsFull))
                          }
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

      {/* AI crawler policy */}
      <SettingsSection
        {...saveFooter(save("crawlers"))}
        title="AI crawlers"
        description="Choose which AI bots may read your site. Written to robots.txt."
        headerAction={<PreviewButton artifact="robots.txt" onPreview={onPreview} />}
      >
        <SaveError save={save("crawlers")} />
        {!draft.seo.allowIndexing ? (
          <Alert variant="warning">
            <TriangleAlert />
            <AlertDescription>
              Search indexing is off on the SEO tab, so robots.txt blocks every crawler regardless of this policy.
            </AlertDescription>
          </Alert>
        ) : null}
        <ChoiceCards
          aria-label="AI crawler policy"
          value={aeo.crawlerPolicy}
          onValueChange={setPolicy}
          options={CRAWLER_POLICY_OPTIONS}
        />
        <FieldError issues={issues["aeo.crawlerPolicy"]} />
        <CrawlerGroups
          crawlers={view.crawlers}
          policy={aeo.crawlerPolicy}
          rules={aeo.customBotRules}
          onRulesChange={(customBotRules) => setAeo({ customBotRules })}
        />
      </SettingsSection>

      {/* Entity identity (JSON-LD) */}
      <SettingsSection
        {...saveFooter(save("entity"))}
        title="Entity identity"
        description="Who publishes this site, shared as schema.org JSON-LD so search and AI engines attribute your content correctly."
      >
        <SaveError save={save("entity")} />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Type">
            <SegmentedControl<VisibilityEntityType>
              aria-label="Entity type"
              className="justify-self-start"
              value={aeo.entity.type}
              onValueChange={(type) => setEntity({ type })}
              options={[
                { value: "Organization", label: "Organization" },
                { value: "Person", label: "Person" },
              ]}
            />
            <FieldError issues={issues["aeo.entity.type"]} />
          </Field>
          <Field label="Name" htmlFor="aeo-entity-name" description="Defaults to the site name.">
            <Input
              id="aeo-entity-name"
              placeholder={view.siteName}
              value={aeo.entity.name}
              onChange={(e) => setEntity({ name: e.target.value })}
            />
          </Field>
          <Field label={aeo.entity.type === "Person" ? "Photo" : "Logo"} className="sm:col-span-2">
            <MediaAssetField
              assetId={aeo.entity.logoAssetId}
              onChange={(logoAssetId) => setEntity({ logoAssetId })}
              pickerTitle={aeo.entity.type === "Person" ? "Choose a photo" : "Choose a logo"}
              emptyHint={aeo.entity.type === "Person" ? "A clear headshot." : "A square logo works best."}
            />
            <FieldError issues={issues["aeo.entity.logoAssetId"]} />
          </Field>
          <Field
            label="Profiles"
            htmlFor="aeo-entity-sameas"
            className="sm:col-span-2"
            description="Official pages for the same entity, such as GitHub, X, LinkedIn or Wikidata."
          >
            <StringListEditor
              inputId="aeo-entity-sameas"
              items={aeo.entity.sameAs}
              onChange={(sameAs) => setEntity({ sameAs })}
              placeholder="https://github.com/acme"
              addLabel="Add profile"
              validate={(v) => (isValidHttpUrl(v) ? null : "Enter a full http:// or https:// URL")}
            />
            <FieldError
              issues={Object.entries(issues)
                .filter(([k]) => k.startsWith("aeo.entity.sameAs"))
                .flatMap(([, v]) => v)}
            />
          </Field>
        </div>
      </SettingsSection>
    </div>
  );
}

const ROLE_GROUPS: Array<{ role: AICrawlerInfo["role"]; title: string; description: string }> = [
  { role: "search", title: "Search & citation", description: "Fetch pages to answer questions and link back to you." },
  { role: "training", title: "Model training", description: "Collect content to train AI models." },
];

function CrawlerGroups({
  crawlers,
  policy,
  rules,
  onRulesChange,
}: {
  crawlers: AICrawlerInfo[];
  policy: AICrawlerPolicy;
  rules: Record<string, AICrawlerRule>;
  onRulesChange: (rules: Record<string, AICrawlerRule>) => void;
}) {
  const custom = policy === "custom";
  const known = new Set(crawlers.map((c) => c.userAgent));
  const extra = Object.keys(rules)
    .filter((ua) => !known.has(ua))
    .sort();

  const setRule = (ua: string, rule: AICrawlerRule) => onRulesChange({ ...rules, [ua]: rule });

  return (
    <div className="space-y-4">
      {ROLE_GROUPS.map((group) => {
        const list = crawlers.filter((c) => c.role === group.role);
        if (list.length === 0) return null;
        return (
          <div key={group.role} className="space-y-2">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <h3 className="text-xs font-medium text-foreground">{group.title}</h3>
              <p className="text-xs text-muted-foreground">{group.description}</p>
            </div>
            <ul className="divide-y divide-border overflow-hidden rounded-md border border-border">
              {list.map((c) => (
                <CrawlerRow
                  key={c.userAgent}
                  userAgent={c.userAgent}
                  vendor={c.vendor}
                  description={c.description}
                  state={crawlerState(policy, c, rules)}
                  editable={custom}
                  onRuleChange={(rule) => setRule(c.userAgent, rule)}
                />
              ))}
            </ul>
          </div>
        );
      })}

      {custom ? (
        <OtherCrawlers
          userAgents={extra}
          rules={rules}
          onRuleChange={setRule}
          onRemove={(ua) => {
            const next = { ...rules };
            delete next[ua];
            onRulesChange(next);
          }}
          onAdd={(ua) => setRule(ua, "disallow")}
          known={known}
        />
      ) : null}
    </div>
  );
}

function CrawlerRow({
  userAgent,
  vendor,
  description,
  state,
  editable,
  onRuleChange,
  onRemove,
}: {
  userAgent: string;
  vendor?: string;
  description?: string;
  state: "allow" | "disallow" | "inherit";
  editable: boolean;
  onRuleChange: (rule: AICrawlerRule) => void;
  onRemove?: () => void;
}) {
  const allowed = state !== "disallow";
  return (
    <li className="flex items-center gap-3 px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-mono text-xs font-medium text-foreground">{userAgent}</span>
          {vendor ? <span className="text-xs text-faint">{vendor}</span> : null}
        </div>
        {description ? <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{description}</p> : null}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {editable ? (
          <SegmentedControl<AICrawlerRule>
            size="sm"
            aria-label={`${userAgent} access`}
            value={allowed ? "allow" : "disallow"}
            onValueChange={onRuleChange}
            options={[
              { value: "allow", label: "Allow" },
              { value: "disallow", label: "Block" },
            ]}
          />
        ) : (
          <StatusLabel tone={allowed ? "success" : "danger"} className="text-xs text-muted-foreground">
            {allowed ? "Allowed" : "Blocked"}
          </StatusLabel>
        )}
        {onRemove ? (
          <Button type="button" variant="ghost-muted" size="icon-xs" aria-label={`Remove ${userAgent}`} onClick={onRemove}>
            <X />
          </Button>
        ) : null}
      </div>
    </li>
  );
}

function OtherCrawlers({
  userAgents,
  rules,
  known,
  onRuleChange,
  onRemove,
  onAdd,
}: {
  userAgents: string[];
  rules: Record<string, AICrawlerRule>;
  known: Set<string>;
  onRuleChange: (ua: string, rule: AICrawlerRule) => void;
  onRemove: (ua: string) => void;
  onAdd: (ua: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  const add = () => {
    const ua = draft.trim();
    if (!ua) return;
    if (/\s/.test(ua)) {
      setError("User-agents can't contain spaces");
      return;
    }
    if (known.has(ua) || rules[ua]) {
      setError(`${ua} is already listed`);
      return;
    }
    onAdd(ua);
    setDraft("");
    setError(null);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h3 className="text-xs font-medium text-foreground">Other crawlers</h3>
        <p className="text-xs text-muted-foreground">Add another user-agent. New entries start blocked.</p>
      </div>
      {userAgents.length > 0 ? (
        <ul className="divide-y divide-border overflow-hidden rounded-md border border-border">
          {userAgents.map((ua) => (
            <CrawlerRow
              key={ua}
              userAgent={ua}
              state={rules[ua] ?? "inherit"}
              editable
              onRuleChange={(rule) => onRuleChange(ua, rule)}
              onRemove={() => onRemove(ua)}
            />
          ))}
        </ul>
      ) : null}
      <div className="flex max-w-md gap-2">
        <Input
          aria-label="Crawler user-agent"
          placeholder="e.g. Meta-ExternalAgent"
          className="font-mono text-xs"
          value={draft}
          aria-invalid={error ? true : undefined}
          onChange={(e) => {
            setDraft(e.target.value);
            if (error) setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <Button type="button" variant="outline" className="shrink-0" disabled={!draft.trim()} onClick={add}>
          <Plus />
          Add crawler
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
