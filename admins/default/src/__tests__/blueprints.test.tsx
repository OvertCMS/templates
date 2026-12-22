import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FieldDefinition, SiteVisibilityView, VisibilitySettings } from "@/api/types";
import { StarterBlueprintsDialog } from "@/components/schema/StarterBlueprintsDialog";
import {
  STARTER_BLUEPRINTS,
  applyStarterBlueprint,
  mergeBlueprintVisibility,
  type StarterBlueprint,
} from "@/lib/blueprints";
import {
  MAX_COMPONENT_INSTRUCTION,
  MAX_FIELD_INSTRUCTION,
  MAX_POST_TYPE_INSTRUCTION,
  fieldsHaveMissingInstruction,
} from "@/lib/schema-meta";

const byId = (id: string) => STARTER_BLUEPRINTS.find((bp) => bp.id === id)!;
const blog = byId("editorial-blog");
const docs = byId("docs-hub");
const marketing = byId("company-marketing");

/** A new site exactly as Core reports it. */
const freshSettings = (): VisibilitySettings => ({
  seo: {
    allowIndexing: true,
    titleTemplate: "",
    defaultDescription: "",
    defaultOgImageAssetId: "",
    twitterHandle: "",
    robots: { includeSitemapDirective: true, disallowPaths: [], customRules: "" },
    sitemap: { enabled: true, defaultChangeFreq: "weekly", defaultPriority: 0.5 },
    rss: { enabled: true, title: "", description: "", maxItems: 25 },
  },
  aeo: {
    enabled: true,
    summary: "",
    customMarkdown: "",
    llmsTxtEnabled: true,
    llmsFullEnabled: true,
    maxFullEntries: 50,
    crawlerPolicy: "allow_all",
    customBotRules: {},
    entity: { type: "Organization", name: "", logoAssetId: "", sameAs: [] },
  },
  models: {},
});

type ModelView = SiteVisibilityView["models"][number];
const modelView = (slug: string, fields: FieldDefinition[], includeInRss = false): ModelView =>
  ({
    slug,
    summaryCandidates: fields.filter((f) => f.type === "text" || f.type === "string").map((f) => f.key),
    bodyCandidates: fields.filter((f) => f.type === "rich_html").map((f) => f.key),
    effective: { includeInRss },
    override: {},
  }) as unknown as ModelView;

const viewFor = (bp: StarterBlueprint, visibility = freshSettings(), siteName = "Acme"): SiteVisibilityView =>
  ({
    siteSlug: "default",
    siteName,
    visibility,
    models: bp.postTypes.map((pt) => modelView(pt.slug, pt.fields)),
  }) as unknown as SiteVisibilityView;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const failure = (status: number, code: string) => json({ error: { code, message: code } }, status);

/** A small Core: it stores what it is sent and answers 409 for a slug it already has. */
function fakeCore({ instruction = "", visibility = freshSettings(), override }: {
  instruction?: string;
  visibility?: VisibilitySettings;
  override?: (method: string, path: string) => Response | undefined;
} = {}) {
  const state = {
    instruction,
    visibility,
    models: new Map<string, FieldDefinition[]>(),
    slugs: new Set<string>(),
    calls: [] as Array<{ method: string; path: string; body: Record<string, unknown> }>,
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input instanceof Request ? input.url : input).replace(/^.*\/sites\/default/, "").split("?")[0]!;
      const method = (init?.method ?? "GET").toUpperCase();
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      state.calls.push({ method, path, body });
      const forced = override?.(method, path);
      if (forced) return forced;
      if (method === "POST") {
        const key = `${path}/${String(body.slug)}`;
        if (state.slugs.has(key)) return failure(409, "already_exists");
        state.slugs.add(key);
        if (path === "/post-types") state.models.set(String(body.slug), body.fields as FieldDefinition[]);
        return json({}, 201);
      }
      if (path === "/visibility") {
        if (method === "PATCH") state.visibility = { ...state.visibility, ...body } as VisibilitySettings;
        return json({
          siteName: "Acme",
          visibility: state.visibility,
          models: [...state.models].map(([slug, fields]) => modelView(slug, fields)),
        });
      }
      if (method === "PATCH") state.instruction = String(body.instruction);
      return json({ site: { slug: "default", name: "Acme", instruction: state.instruction } });
    }),
  );
  const sent = (method: string, path: string) => state.calls.filter((c) => c.method === method && c.path === path);
  return { state, sent };
}

afterEach(() => vi.unstubAllGlobals());

describe("starter blueprint content", () => {
  it.each(STARTER_BLUEPRINTS.map((bp) => [bp.id, bp] as const))("%s explains everything it installs", (_id, bp) => {
    expect(bp.siteInstruction.trim()).not.toBe("");
    expect(bp.siteInstruction.length).toBeLessThanOrEqual(8000);
    for (const item of [...bp.components, ...bp.postTypes]) {
      expect(item.instruction.trim(), item.slug).not.toBe("");
      expect(fieldsHaveMissingInstruction(item.fields), item.slug).toBe(false);
    }
    for (const c of bp.components) expect(c.instruction.length).toBeLessThanOrEqual(MAX_COMPONENT_INSTRUCTION);
    for (const pt of bp.postTypes) expect(pt.instruction.length).toBeLessThanOrEqual(MAX_POST_TYPE_INSTRUCTION);
    const walk = (fields: FieldDefinition[]) => {
      for (const f of fields) {
        expect(f.instruction!.length, f.key).toBeLessThanOrEqual(MAX_FIELD_INSTRUCTION);
        if (f.type === "image") expect(f.constraints?.requireAlt, f.key).toBe(true);
        if (f.type === "rich_html") expect(f.constraints, f.key).toMatchObject({ strictness: "strict", disallowH1: true });
        for (const o of f.constraints?.options ?? []) expect(o.instruction?.trim(), `${f.key}.${o.value}`).toBeTruthy();
        walk(f.constraints?.fields ?? []);
        walk(f.constraints?.of?.fields ?? []);
        for (const v of f.constraints?.of?.variants ?? []) walk(v.fields ?? []);
      }
    };
    for (const item of [...bp.components, ...bp.postTypes]) walk(item.fields);
  });

  it.each(STARTER_BLUEPRINTS.map((bp) => [bp.id, bp] as const))("%s only refers to things it installs", (_id, bp) => {
    const text = JSON.stringify(bp.postTypes);
    const components = new Set(bp.components.map((c) => c.slug));
    const models = new Map(bp.postTypes.map((pt) => [pt.slug, pt.fields.map((f) => f.key)]));
    for (const [, slug] of text.matchAll(/"componentRef":"([^"]+)"/g)) expect(components).toContain(slug);
    for (const [, list] of text.matchAll(/"allowedComponents":(\[[^\]]*\])/g))
      for (const slug of JSON.parse(list!) as string[]) expect(components).toContain(slug);
    for (const [, list] of text.matchAll(/"targets":(\[[^\]]*\])/g))
      for (const slug of JSON.parse(list!) as string[]) expect([...models.keys()]).toContain(slug);
    expect(Object.keys(bp.visibility.models).sort()).toEqual([...models.keys()].sort());
    for (const [slug, rule] of Object.entries(bp.visibility.models))
      for (const key of [rule.summaryField, rule.bodyField].filter(Boolean)) expect(models.get(slug)).toContain(key);
    for (const form of bp.forms) {
      expect(form.settings?.honeypotField).toBe("_gotcha");
      expect((form.fields ?? []).map((f) => f.key)).not.toContain("_gotcha");
    }
  });

  it("models nothing Core already owns", () => {
    expect(STARTER_BLUEPRINTS.flatMap((bp) => bp.postTypes.map((pt) => pt.slug))).not.toContain("site-settings");
    const keys = STARTER_BLUEPRINTS.flatMap((bp) => bp.postTypes.flatMap((pt) => pt.fields.map((f) => f.key)));
    for (const key of ["siteName", "productName", "brandLabel", "baseUrl", "timezone"]) expect(keys).not.toContain(key);
  });

  it("uses one SEO block everywhere", () => {
    const seo = STARTER_BLUEPRINTS.map((bp) => bp.components.find((c) => c.slug === "seo"));
    expect(seo[0]).toBeDefined();
    expect(new Set(seo).size).toBe(1);
  });
});

describe("mergeBlueprintVisibility", () => {
  it("adds the title template and model rules to a new site", () => {
    const { update, keptOff } = mergeBlueprintVisibility(blog, viewFor(blog));
    expect(update?.seo).toEqual({ ...freshSettings().seo, titleTemplate: "%s | Acme" });
    expect(update?.models).toEqual(blog.visibility.models);
    expect(update?.aeo).toBeUndefined();
    expect(keptOff).toEqual([]);
  });

  it("keeps every setting someone already made", () => {
    const visibility = freshSettings();
    visibility.seo = {
      ...visibility.seo,
      allowIndexing: false,
      titleTemplate: "%s · Mine",
      defaultDescription: "Mine",
      defaultOgImageAssetId: "asset-1",
      twitterHandle: "@mine",
      robots: { includeSitemapDirective: false, disallowPaths: ["/private"], customRules: "User-agent: X" },
    };
    visibility.aeo.llmsFullEnabled = false;
    visibility.models = { posts: { includeInRss: false, summaryField: "title" } };
    const { update, keptOff } = mergeBlueprintVisibility(blog, viewFor(blog, visibility));
    expect(update?.seo).toBeUndefined();
    expect(update?.aeo).toBeUndefined();
    expect(update?.models?.posts).toEqual({ ...blog.visibility.models.posts, includeInRss: false, summaryField: "title" });
    expect(keptOff).toEqual(["search indexing", "llms-full.txt"]);
  });

  it("sends the rest of the SEO section back unchanged when it fills the title template", () => {
    const visibility = freshSettings();
    visibility.seo.defaultDescription = "Mine";
    visibility.seo.robots.customRules = "User-agent: X";
    const { update } = mergeBlueprintVisibility(blog, viewFor(blog, visibility));
    expect(update?.seo).toEqual({ ...visibility.seo, titleTemplate: "%s | Acme" });
  });

  it("turns RSS off only while nobody uses it", () => {
    expect(mergeBlueprintVisibility(marketing, viewFor(marketing)).update?.seo?.rss.enabled).toBe(false);

    const customised = freshSettings();
    customised.seo.rss.title = "My feed";
    expect(mergeBlueprintVisibility(marketing, viewFor(marketing, customised)).update?.seo?.rss.enabled).toBe(true);

    const withBlog = viewFor(marketing);
    withBlog.models.push(modelView("posts", [], true));
    expect(mergeBlueprintVisibility(marketing, withBlog).update?.seo?.rss.enabled).toBe(true);
  });

  it("leaves out models that are missing and fields a model does not have", () => {
    const view = viewFor(blog);
    view.models = [modelView("posts", [])];
    const { update } = mergeBlueprintVisibility(blog, view);
    expect(Object.keys(update?.models ?? {})).toEqual(["posts"]);
    expect(update?.models?.posts).not.toHaveProperty("summaryField");
    expect(update?.models?.posts).not.toHaveProperty("bodyField");
  });

  it("does nothing the second time", () => {
    const { update } = mergeBlueprintVisibility(docs, viewFor(docs));
    const after = { ...freshSettings(), ...update } as VisibilitySettings;
    expect(mergeBlueprintVisibility(docs, viewFor(docs, after)).update).toBeNull();
  });

  it("keeps a site name with replacement patterns as written", () => {
    expect(mergeBlueprintVisibility(blog, viewFor(blog, freshSettings(), "A$&B")).update?.seo?.titleTemplate).toBe("%s | A$&B");
  });
});

describe("applyStarterBlueprint", () => {
  it.each(STARTER_BLUEPRINTS.map((bp) => [bp.id, bp] as const))("installs all of %s, blocks before models", async (_id, bp) => {
    const core = fakeCore();
    const result = await applyStarterBlueprint("default", bp);
    expect(result).toMatchObject({ existing: [], errors: [], notes: [], instructionSet: true, visibilityUpdated: true });
    expect(core.state.calls.filter((c) => c.method === "POST").map((c) => `${c.path}/${String(c.body.slug)}`)).toEqual([
      ...bp.components.map((c) => `/components/${c.slug}`),
      ...bp.postTypes.map((pt) => `/post-types/${pt.slug}`),
      ...bp.forms.map((f) => `/forms/${f.slug}`),
    ]);
    expect(core.state.instruction).toBe(bp.siteInstruction);
    expect(core.state.visibility.models).toEqual(bp.visibility.models);
  });

  it("changes nothing when run again", async () => {
    const core = fakeCore();
    await applyStarterBlueprint("default", blog);
    const before = structuredClone(core.state.visibility);
    core.state.calls.length = 0;
    const again = await applyStarterBlueprint("default", blog);
    expect(again).toMatchObject({ created: [], errors: [], notes: [], instructionSet: false, visibilityUpdated: false });
    expect(again.existing).toHaveLength(blog.components.length + blog.postTypes.length + blog.forms.length);
    expect(core.state.calls.some((c) => c.method === "PATCH")).toBe(false);
    expect(core.state.visibility).toEqual(before);
  });

  it("never replaces the site's own instructions", async () => {
    const core = fakeCore({ instruction: "Our house style" });
    const result = await applyStarterBlueprint("default", blog);
    expect(result.instructionSet).toBe(false);
    expect(core.sent("PATCH", "")).toHaveLength(0);
    expect(core.state.instruction).toBe("Our house style");
  });

  it("installs the rest on a Core without Forms", async () => {
    const core = fakeCore({ override: (_m, path) => (path === "/forms" ? new Response("404 page not found", { status: 404 }) : undefined) });
    const result = await applyStarterBlueprint("default", marketing);
    expect(result.errors).toEqual([]);
    expect(result.notes).toEqual([expect.stringContaining("Core 0.4")]);
    expect(core.sent("POST", "/forms")).toHaveLength(1);
    expect(result).toMatchObject({ instructionSet: true, visibilityUpdated: true });
  });

  it("skips what the person's role does not allow", async () => {
    fakeCore({
      override: (method, path) =>
        path === "/forms" || path === "/visibility" || (method === "PATCH" && path === "") ? failure(403, "forbidden") : undefined,
    });
    const result = await applyStarterBlueprint("default", blog);
    expect(result.errors).toEqual([]);
    expect(result.notes).toHaveLength(3);
    expect(result.created).toHaveLength(blog.components.length + blog.postTypes.length);
  });

  it("reports a failure and carries on", async () => {
    const core = fakeCore({
      override: (method, path) => (method === "POST" && path === "/components" ? failure(500, "internal_error") : undefined),
    });
    const result = await applyStarterBlueprint("default", blog);
    expect(result.errors).toHaveLength(blog.components.length);
    expect(core.sent("POST", "/post-types")).toHaveLength(blog.postTypes.length);
    expect(core.sent("POST", "/forms")).toHaveLength(blog.forms.length);
  });
});

describe("StarterBlueprintsDialog", () => {
  const onOpenChange = vi.fn();
  beforeEach(() => onOpenChange.mockClear());

  it("lists what a blueprint installs, then installs it and closes", async () => {
    const core = fakeCore();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <StarterBlueprintsDialog open onOpenChange={onOpenChange} siteSlug="default" />
      </QueryClientProvider>,
    );
    await userEvent.click(screen.getByRole("radio", { name: /Company Marketing Site/ }));
    const contents = within(screen.getByRole("region", { name: "Company Marketing Site contents" }));
    for (const text of ["Pages", "FAQ Item", "Contact Us", "Newsletter & Updates", "SEO & AI visibility", "AI instructions"])
      expect(contents.getByText(text)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Install Company Marketing Site" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(core.sent("POST", "/forms")).toHaveLength(2);
  });
});
