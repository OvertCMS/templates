/**
 * In-memory interactive preview backend for the static GitHub Pages demo build.
 * Loaded only when built with VITE_DEMO_MODE=true; completely tree-shaken out
 * of standard production and Docker builds.
 */
import type {
  APIKey,
  Actor,
  AuditLog,
  Entry,
  FieldDefinition,
  Organization,
  PostType,
  Redirect,
  Site,
  User,
  VisibilitySettings,
  Webhook,
} from "@/api/types";
import { createDemoForms } from "./demoForms";

const NOW = "2026-01-15T10:00:00Z";
const ORG_ID = "01944b2a-7c00-7000-8000-000000000001";
const SITE_ID = "01944b2a-7c00-7000-8000-000000000002";
const USER_ID = "01944b2a-7c00-7000-8000-000000000003";
const SCHEMA_FP = "sha256:c154e3d5a6d93b21f51344a49ad83bdb8d0bae5a6b1d507f55f422e0fc8aff5f";

const ACTOR_ALEX: Actor = { kind: "user", id: USER_ID, name: "Alex Rivera" };
const ACTOR_CLI: Actor = { kind: "system", id: "cli", name: "CLI Import" };

const demoOrg: Organization = {
  id: ORG_ID,
  slug: "acme",
  name: "Acme Corp",
  mfaPolicy: "optional",
  createdAt: NOW,
  updatedAt: NOW,
};

const demoUser: User = {
  id: USER_ID,
  organizationId: ORG_ID,
  email: "alex@acme.dev",
  displayName: "Alex Rivera",
  title: "Documentation Lead",
  timezone: "UTC",
  locale: "en",
  role: "owner",
  allowedPostTypes: [],
  status: "active",
  createdAt: NOW,
  updatedAt: NOW,
};

const demoUsers: User[] = [
  demoUser,
  {
    id: "01944b2a-7c00-7000-8000-000000000004",
    organizationId: ORG_ID,
    email: "sam@acme.dev",
    displayName: "Sam Chen",
    title: "Staff Engineer",
    timezone: "UTC",
    locale: "en",
    role: "editor",
    allowedPostTypes: [],
    status: "active",
    createdAt: NOW,
    updatedAt: NOW,
  },
];

const defaultVisibility: VisibilitySettings = {
  seo: {
    allowIndexing: true,
    titleTemplate: "%s | Acme Docs",
    defaultDescription: "Developer guides and OpenAPI reference for Acme.",
    defaultOgImageAssetId: "",
    twitterHandle: "@acmedev",
    robots: { includeSitemapDirective: true, disallowPaths: [], customRules: "" },
    sitemap: { enabled: true, defaultChangeFreq: "weekly", defaultPriority: 0.7 },
    rss: { enabled: true, title: "Acme Docs Updates", description: "Latest documentation releases.", maxItems: 20 },
  },
  aeo: {
    enabled: true,
    summary: "Official documentation and Widgets OpenAPI reference for Acme.",
    customMarkdown: "",
    llmsTxtEnabled: true,
    llmsFullEnabled: true,
    maxFullEntries: 50,
    crawlerPolicy: "allow_all",
    customBotRules: {},
    entity: { type: "Organization", name: "Acme", logoAssetId: "", sameAs: ["https://docs.acme.dev"] },
  },
  models: {},
};

let demoSite: Site = {
  id: SITE_ID,
  organizationId: ORG_ID,
  slug: "default",
  name: "Acme Docs",
  baseUrl: "https://docs.acme.dev",
  timezone: "UTC",
  defaultLocale: "en",
  locales: ["en"],
  instruction: "Keep technical documentation concise, accurate, and grounded in runnable examples.",
  visibility: defaultVisibility,
  agentWritesPaused: false,
  schemaVersion: 3,
  schemaFingerprint: SCHEMA_FP,
  createdAt: NOW,
  updatedAt: NOW,
};

function makeField(
  partial: Pick<FieldDefinition, "key" | "label" | "type"> & Partial<Omit<FieldDefinition, "key" | "label" | "type">>,
): FieldDefinition {
  return {
    fieldId: `fld_${partial.key}`,
    required: false,
    requiredOn: "publish",
    readOnly: false,
    aiWritable: true,
    filterable: true,
    sortable: true,
    unique: false,
    localized: false,
    deprecated: false,
    ...partial,
  };
}

const postTypes: PostType[] = [
  {
    id: "01944b2a-7c00-7000-8000-00000000a001",
    siteId: SITE_ID,
    slug: "api_specs",
    singularName: "API spec",
    pluralName: "API specs",
    kind: "collection",
    instruction:
      "OpenAPI 3.x documents rendered as an interactive API reference. Each spec gets an overview page plus one page per operation under its path.",
    capabilities: { draft: true, publish: true, schedule: true, delete: true, localize: false },
    urlTemplate: "/api-reference/{{slug}}",
    displayField: "title",
    slugSourceField: "title",
    schemaVersion: 1,
    schemaFingerprint: SCHEMA_FP,
    createdAt: NOW,
    updatedAt: NOW,
    fields: [
      makeField({ key: "title", label: "Title", type: "string", required: true, constraints: { maxLength: 120 } }),
      makeField({ key: "path", label: "URL path", type: "string", required: true, unique: true, constraints: { maxLength: 200 } }),
      makeField({ key: "summary", label: "Summary", type: "text", constraints: { maxLength: 300 } }),
      makeField({ key: "tab", label: "Navigation tab", type: "string" }),
      makeField({ key: "order", label: "Order", type: "number" }),
      makeField({ key: "openapi_json", label: "OpenAPI JSON", type: "text", required: true }),
    ],
  },
  {
    id: "01944b2a-7c00-7000-8000-00000000a002",
    siteId: SITE_ID,
    slug: "doc_pages",
    singularName: "Doc page",
    pluralName: "Doc pages",
    kind: "collection",
    instruction:
      "Documentation pages written in Markdown. Each page belongs to one sidebar section and is published at its URL path.",
    capabilities: { draft: true, publish: true, schedule: true, delete: true, localize: false },
    urlTemplate: "/{{slug}}",
    displayField: "title",
    slugSourceField: "title",
    schemaVersion: 1,
    schemaFingerprint: SCHEMA_FP,
    createdAt: NOW,
    updatedAt: NOW,
    fields: [
      makeField({ key: "title", label: "Title", type: "string", required: true, constraints: { maxLength: 120 } }),
      makeField({ key: "sidebar_title", label: "Sidebar title", type: "string", constraints: { maxLength: 60 } }),
      makeField({ key: "path", label: "URL path", type: "string", required: true, unique: true, constraints: { maxLength: 200 } }),
      makeField({ key: "summary", label: "Summary", type: "text", constraints: { maxLength: 300 } }),
      makeField({ key: "section", label: "Section", type: "reference", constraints: { targets: ["doc_sections"] } }),
      makeField({ key: "order", label: "Order", type: "number" }),
      makeField({ key: "badge", label: "Badge", type: "string" }),
      makeField({ key: "featured", label: "Featured", type: "boolean" }),
      makeField({ key: "seo_keywords", label: "SEO keywords", type: "string" }),
      makeField({ key: "body_markdown", label: "Body (Markdown)", type: "text", required: true }),
    ],
  },
  {
    id: "01944b2a-7c00-7000-8000-00000000a003",
    siteId: SITE_ID,
    slug: "doc_sections",
    singularName: "Doc section",
    pluralName: "Doc sections",
    kind: "collection",
    instruction: "Sidebar groups for the documentation site. Each section belongs to one top navigation tab.",
    capabilities: { draft: true, publish: true, schedule: true, delete: true, localize: false },
    urlTemplate: "",
    displayField: "title",
    slugSourceField: "title",
    schemaVersion: 1,
    schemaFingerprint: SCHEMA_FP,
    createdAt: NOW,
    updatedAt: NOW,
    fields: [
      makeField({ key: "title", label: "Title", type: "string", required: true, constraints: { maxLength: 80 } }),
      makeField({ key: "tab", label: "Navigation tab", type: "string", required: true }),
      makeField({ key: "order", label: "Order", type: "number" }),
      makeField({ key: "description", label: "Description", type: "text" }),
    ],
  },
];

function makeEntry(params: {
  id: string;
  postTypeSlug: string;
  slug: string;
  title: string;
  data: Record<string, unknown>;
  status?: Entry["status"];
}): Entry {
  const pt = postTypes.find((p) => p.slug === params.postTypeSlug)!;
  return {
    id: params.id,
    siteId: SITE_ID,
    postTypeId: pt.id,
    postTypeSlug: pt.slug,
    locale: "en",
    status: params.status ?? "published",
    slug: params.slug,
    publicUrl: `https://docs.acme.dev/${params.slug}`,
    version: 1,
    etag: `"demo-${params.id}-v1"`,
    schemaVersionAtWrite: 1,
    draftData: { ...params.data },
    publishedData: (params.status ?? "published") === "published" ? { ...params.data } : undefined,
    displayLabel: params.title,
    labelKey: "title",
    searchKey: params.title.toLowerCase(),
    createdBy: ACTOR_CLI,
    updatedBy: ACTOR_ALEX,
    publishedAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

const entries: Entry[] = [
  makeEntry({
    id: "01944b2a-7c00-7000-8000-00000000s001",
    postTypeSlug: "doc_sections",
    slug: "getting-started",
    title: "Getting started",
    data: { title: "Getting started", tab: "Documentation", order: 1, description: "Install Acme and make your first API call." },
  }),
  makeEntry({
    id: "01944b2a-7c00-7000-8000-00000000s002",
    postTypeSlug: "doc_sections",
    slug: "guides",
    title: "Guides",
    data: { title: "Guides", tab: "Documentation", order: 2, description: "Configuration, authoring components and production checklists." },
  }),
  makeEntry({
    id: "01944b2a-7c00-7000-8000-00000000e001",
    postTypeSlug: "doc_pages",
    slug: "introduction",
    title: "Introduction",
    data: {
      title: "Introduction",
      path: "introduction",
      summary: "What Acme is, what these docs cover and how this site is built.",
      section: "01944b2a-7c00-7000-8000-00000000s001",
      order: 1,
      featured: true,
      body_markdown:
        "# Welcome to Acme\n\nAcme is a fast, headless platform powered by OvertCMS.\n\n- **Typed schemas** declared in JSON and synced via CLI\n- **AI-ready** with built-in MCP, `llms.txt`, and Markdown mirrors\n- **Static-first** delivery with instant rebuild webhooks",
    },
  }),
  makeEntry({
    id: "01944b2a-7c00-7000-8000-00000000e002",
    postTypeSlug: "doc_pages",
    slug: "quickstart",
    title: "Quickstart",
    data: {
      title: "Quickstart",
      path: "quickstart",
      summary: "Install Acme, start the server and create your first widget.",
      section: "01944b2a-7c00-7000-8000-00000000s001",
      order: 2,
      badge: "5 min",
      featured: true,
      body_markdown:
        "This guide takes you from nothing to a working Acme instance and your first API call.\n\n## 1. Install the CLI\n\n```bash\ncurl -fsSL https://downloads.example.com/acme/install.sh | sh\nacme version\n```\n\n## 2. Start the server\n\n```bash\nacme serve --data ./acme-data\n```",
    },
  }),
  makeEntry({
    id: "01944b2a-7c00-7000-8000-00000000e003",
    postTypeSlug: "doc_pages",
    slug: "configuration",
    title: "Configuration",
    data: {
      title: "Configuration",
      path: "guides/configuration",
      summary: "Environment variables, configuration files and a production checklist.",
      section: "01944b2a-7c00-7000-8000-00000000s002",
      order: 1,
      featured: true,
      body_markdown:
        "## Environment variables\n\nConfigure `OVERTCMS_DB_DRIVER`, `OVERTCMS_DB_DSN`, and `OVERTCMS_SECRET_KEY` before deploying to production.",
    },
  }),
  makeEntry({
    id: "01944b2a-7c00-7000-8000-00000000e004",
    postTypeSlug: "doc_pages",
    slug: "components",
    title: "Components guide",
    data: {
      title: "Components guide",
      sidebar_title: "Components",
      path: "guides/components",
      summary: "Callouts, code blocks, tabs, cards, diagrams and other building blocks for writers.",
      section: "01944b2a-7c00-7000-8000-00000000s002",
      order: 2,
      featured: false,
      body_markdown:
        "Writers format pages with GitHub-flavoured Markdown plus a small set of components: Callouts, Steps, Tabs, Cards, and Mermaid diagrams.",
    },
  }),
  makeEntry({
    id: "01944b2a-7c00-7000-8000-00000000a101",
    postTypeSlug: "api_specs",
    slug: "widgets",
    title: "Widgets API",
    data: {
      title: "Widgets API",
      path: "api-reference/widgets",
      summary: "Create, list and read widgets.",
      tab: "API reference",
      order: 1,
      openapi_json: JSON.stringify(
        {
          openapi: "3.1.0",
          info: { title: "Widgets API", version: "1.0.0" },
          paths: { "/v1/widgets": { get: { summary: "List widgets" }, post: { summary: "Create a widget" } } },
        },
        null,
        2,
      ),
    },
  }),
];

const apiKeys: APIKey[] = [
  {
    id: "01944b2a-7c00-7000-8000-00000000k001",
    siteId: SITE_ID,
    name: "Docs Static Build",
    keyPrefix: "ocms_pub_",
    preset: "public_read",
    scopes: ["delivery:read"],
    allowedPostTypes: { doc_pages: "read", doc_sections: "read", api_specs: "read" },
    allowedIps: [],
    rateLimitRpm: 300,
    dailyWriteCap: 0,
    dailyMediaBytesCap: 0,
    lastUsedAt: NOW,
    createdBy: USER_ID,
    createdAt: NOW,
  },
  {
    id: "01944b2a-7c00-7000-8000-00000000k002",
    siteId: SITE_ID,
    name: "Docs Editorial Agent (MCP)",
    keyPrefix: "ocms_agt_",
    preset: "agent_drafter",
    scopes: ["schema:read", "entries:read", "entries:write"],
    allowedPostTypes: { doc_pages: "write", doc_sections: "read" },
    allowedIps: [],
    rateLimitRpm: 120,
    dailyWriteCap: 250,
    dailyMediaBytesCap: 50_000_000,
    lastUsedAt: NOW,
    createdBy: USER_ID,
    createdAt: NOW,
  },
];

const webhooks: Webhook[] = [
  {
    id: "01944b2a-7c00-7000-8000-00000000w001",
    siteId: SITE_ID,
    name: "Trigger Docs Rebuild",
    url: "https://hooks.example.com/deploy/acme-docs",
    events: ["entry.published", "entry.unpublished", "schema.updated"],
    enabled: true,
    createdBy: USER_ID,
    createdAt: NOW,
    updatedAt: NOW,
  },
];

const redirects: Redirect[] = [
  {
    id: "01944b2a-7c00-7000-8000-00000000r001",
    siteId: SITE_ID,
    fromPath: "/getting-started",
    toPath: "/quickstart",
    statusCode: 301,
    createdAt: NOW,
  },
];

const auditLogs: AuditLog[] = [
  {
    id: "01944b2a-7c00-7000-8000-00000000l001",
    organizationId: ORG_ID,
    siteId: SITE_ID,
    actorKind: "user",
    actorId: USER_ID,
    actorName: "Alex Rivera",
    action: "entry.published",
    resourceType: "entry",
    resourceId: "01944b2a-7c00-7000-8000-00000000e002",
    diffSummary: { postType: "doc_pages", slug: "quickstart" },
    createdAt: NOW,
  },
  {
    id: "01944b2a-7c00-7000-8000-00000000l002",
    organizationId: ORG_ID,
    siteId: SITE_ID,
    actorKind: "mcp",
    actorId: "01944b2a-7c00-7000-8000-00000000k002",
    actorName: "Docs Editorial Agent (MCP)",
    action: "entry.updated",
    resourceType: "entry",
    resourceId: "01944b2a-7c00-7000-8000-00000000e003",
    diffSummary: { postType: "doc_pages", slug: "configuration" },
    createdAt: NOW,
  },
  {
    id: "01944b2a-7c00-7000-8000-00000000l003",
    organizationId: ORG_ID,
    siteId: SITE_ID,
    actorKind: "system",
    actorId: "cli",
    actorName: "CLI Import",
    action: "site.imported",
    resourceType: "site",
    resourceId: SITE_ID,
    diffSummary: { entries: 7, redirects: 1 },
    createdAt: NOW,
  },
];

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

async function parseBody(init?: RequestInit): Promise<Record<string, unknown>> {
  if (!init?.body || typeof init.body !== "string") return {};
  try {
    return JSON.parse(init.body) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function installDemoFetch(): void {
  const realFetch = window.fetch.bind(window);
  const handleForms = createDemoForms(SITE_ID);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(rawUrl, window.location.origin);
    const path = url.pathname;
    const method = (init?.method ?? "GET").toUpperCase();

    if (
      !path.startsWith("/admin-api/") &&
      !path.startsWith("/delivery/") &&
      !path.startsWith("/agent/") &&
      path !== "/healthz" &&
      path !== "/readyz"
    ) {
      return realFetch(input, init);
    }

    if (path === "/healthz" || path === "/readyz") {
      return jsonResponse({ status: "ready", database: "ok", driver: "sqlite", version: "0.1.0-demo" });
    }

    if (path === "/admin-api/v1/auth/status") {
      return jsonResponse({
        setupRequired: false,
        setupTokenConfigured: false,
        passwordLoginEnabled: true,
        oidcEnabled: false,
        webauthnEnabled: false,
      });
    }
    if (path === "/admin-api/v1/auth/me") {
      return jsonResponse({ user: demoUser, hasMfaEnabled: false, mfaVerifiedAt: null });
    }
    if (path === "/admin-api/v1/auth/refresh" || path === "/admin-api/v1/auth/login") {
      return jsonResponse({ user: demoUser });
    }
    if (path === "/admin-api/v1/auth/logout") {
      return jsonResponse({ loggedOut: true });
    }
    if (path === "/admin-api/v1/auth/webauthn/credentials") {
      return jsonResponse({ credentials: [] });
    }

    if (path === "/admin-api/v1/organization") {
      return jsonResponse({ organization: demoOrg });
    }
    if (path === "/admin-api/v1/system/runtime") {
      return jsonResponse({
        runtime: {
          version: "0.1.0",
          planes: ["delivery", "agent", "admin", "worker"],
          splitMode: false,
          database: { driver: "sqlite" },
          media: { driver: "local", maxDirectBytes: 25_000_000, maxPresignedBytes: 100_000_000 },
          cache: { redisEnabled: false },
          cdnPurge: { enabled: false, signed: false },
          smtp: { enabled: false },
        },
      });
    }

    if (path === "/admin-api/v1/users") {
      return jsonResponse({ users: demoUsers });
    }
    if (path === "/admin-api/v1/invitations") {
      return jsonResponse({ invitations: [] });
    }
    if (path === "/admin-api/v1/audit-logs") {
      return jsonResponse({ logs: auditLogs, hasMore: false });
    }

    if (path === "/admin-api/v1/sites") {
      if (method === "POST") {
        const body = await parseBody(init);
        const name = typeof body.name === "string" && body.name.trim() ? body.name.trim() : "New Site";
        const slug =
          typeof body.slug === "string" && body.slug.trim()
            ? body.slug.trim().toLowerCase()
            : name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "site";
        const created = {
          ...demoSite,
          id: `site_${slug}`,
          slug,
          name,
          baseUrl: typeof body.baseUrl === "string" ? body.baseUrl : "",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        return jsonResponse({ site: created }, 201);
      }
      return jsonResponse({ sites: [demoSite], defaultSiteSlug: demoSite.slug, maxSites: 0 });
    }
    if (path === "/admin-api/v1/sites/trash") {
      return jsonResponse({ sites: [] });
    }
    if (path === `/admin-api/v1/sites/${demoSite.slug}` || path === "/admin-api/v1/sites/default") {
      if (method === "PATCH") {
        const body = await parseBody(init);
        demoSite = {
          ...demoSite,
          name: typeof body.name === "string" && body.name.trim() ? body.name.trim() : demoSite.name,
          baseUrl: typeof body.baseUrl === "string" ? body.baseUrl : demoSite.baseUrl,
          instruction: typeof body.instruction === "string" ? body.instruction : demoSite.instruction,
          updatedAt: new Date().toISOString(),
        };
      }
      return jsonResponse({ site: demoSite });
    }
    if (path.endsWith("/visibility") || path.includes("/visibility/")) {
      const current = demoSite.visibility ?? defaultVisibility;
      if (method === "PATCH" || method === "PUT") {
        const body = await parseBody(init);
        demoSite = {
          ...demoSite,
          visibility: {
            seo: { ...current.seo, ...(body.seo as Partial<VisibilitySettings["seo"]> | undefined) },
            aeo: { ...current.aeo, ...(body.aeo as Partial<VisibilitySettings["aeo"]> | undefined) },
            models: { ...current.models, ...(body.models as VisibilitySettings["models"] | undefined) },
          },
          updatedAt: new Date().toISOString(),
        };
      }
      return jsonResponse({
        visibility: demoSite.visibility ?? defaultVisibility,
        site: demoSite,
        models: postTypes.map((pt) => ({
          slug: pt.slug,
          singularName: pt.singularName,
          pluralName: pt.pluralName,
          kind: pt.kind,
          urlTemplate: pt.urlTemplate,
          displayField: pt.displayField,
          summaryCandidates: ["summary", "description"],
          bodyCandidates: ["body_markdown"],
          effective: {
            includeInSitemap: true,
            changeFreq: "weekly",
            priority: 0.7,
            includeInRss: true,
            summaryField: "summary",
            bodyField: "",
            includeInLlmsTxt: true,
            includeInLlmsFull: true,
          },
          override: {},
        })),
        crawlers: [],
        endpoints: {
          robotsTxt: "https://docs.acme.dev/robots.txt",
          sitemapXml: "https://docs.acme.dev/sitemap.xml",
          sitemapJson: "https://docs.acme.dev/sitemap.json",
          rssXml: "https://docs.acme.dev/rss.xml",
          llmsTxt: "https://docs.acme.dev/llms.txt",
          llmsFullTxt: "https://docs.acme.dev/llms-full.txt",
        },
        redirectCount: redirects.length,
      });
    }

    const formsResponse = handleForms(url, method, await parseBody(init));
    if (formsResponse) return formsResponse;

    if (path.endsWith("/schema")) {
      return jsonResponse({
        siteSlug: demoSite.slug,
        schemaVersion: demoSite.schemaVersion,
        schemaFingerprint: demoSite.schemaFingerprint,
        postTypes,
        components: [],
      });
    }
    if (path.endsWith("/components")) {
      return jsonResponse({ components: [] });
    }
    if (path.endsWith("/post-types")) {
      return jsonResponse({ postTypes });
    }
    const ptMatch = /^\/admin-api\/v1\/sites\/[^/]+\/post-types\/([^/]+)$/.exec(path);
    if (ptMatch) {
      const pt = postTypes.find((p) => p.slug === decodeURIComponent(ptMatch[1]!));
      return pt ? jsonResponse({ postType: pt }) : jsonResponse({ error: { code: "not_found", message: "Post type not found" } }, 404);
    }
    if (path.endsWith("/schema-versions")) {
      return jsonResponse({ schemaVersions: [] });
    }

    const listMatch = /^\/admin-api\/v1\/sites\/[^/]+\/collections\/([^/]+)\/entries$/.exec(path);
    if (listMatch) {
      const ptSlug = decodeURIComponent(listMatch[1]!);
      if (method === "POST") {
        const body = await parseBody(init);
        const data = (body.data as Record<string, unknown>) ?? {};
        const title = String(data.title ?? body.slug ?? "Untitled");
        const slug = String(body.slug ?? title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""));
        const created = makeEntry({
          id: `01944b2a-7c00-7000-8000-${String(Date.now()).slice(-12)}`,
          postTypeSlug: ptSlug,
          slug: slug || "untitled",
          title,
          data,
          status: body.publish ? "published" : "draft",
        });
        entries.unshift(created);
        return jsonResponse({ entry: created }, 201);
      }
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      const statusFilter = url.searchParams.get("status");
      const filtered = entries.filter((e) => {
        if (e.postTypeSlug !== ptSlug) return false;
        if (statusFilter && statusFilter !== "all" && e.status !== statusFilter) return false;
        if (q && !e.displayLabel.toLowerCase().includes(q) && !e.slug.toLowerCase().includes(q)) return false;
        return true;
      });
      return jsonResponse({ entries: filtered, hasMore: false });
    }

    const entryActionMatch =
      /^\/admin-api\/v1\/sites\/[^/]+\/collections\/([^/]+)\/entries\/([^/]+)(?:\/(publish|unpublish|archive|restore|versions|presence|collab-token|preview-token))?$/.exec(
        path,
      );
    if (entryActionMatch) {
      const ptSlug = decodeURIComponent(entryActionMatch[1]!);
      const idOrSlug = decodeURIComponent(entryActionMatch[2]!);
      const sub = entryActionMatch[3];
      const entry = entries.find((e) => e.postTypeSlug === ptSlug && (e.id === idOrSlug || e.slug === idOrSlug));
      if (!entry) {
        return jsonResponse({ error: { code: "not_found", message: "Entry not found" } }, 404);
      }
      if (sub === "versions") {
        return jsonResponse({
          versions: [
            {
              version: entry.version,
              status: entry.status,
              data: entry.draftData,
              createdBy: entry.updatedBy,
              createdAt: entry.updatedAt,
            },
          ],
        });
      }
      if (sub === "presence") {
        return jsonResponse({ entryId: entry.id, editors: [] });
      }
      if (sub === "collab-token") {
        return jsonResponse({ error: { code: "collab_disabled", message: "Live collaboration requires a Core server" } }, 501);
      }
      if (sub === "preview-token") {
        return jsonResponse({ token: "demo-preview", entryId: entry.id, expiresAt: NOW });
      }
      if (sub === "publish") {
        entry.status = "published";
        entry.publishedData = { ...entry.draftData };
        entry.version += 1;
        entry.updatedAt = new Date().toISOString();
        return jsonResponse({ entry });
      }
      if (sub === "unpublish") {
        entry.status = "draft";
        entry.updatedAt = new Date().toISOString();
        return jsonResponse({ entry });
      }
      if (sub === "archive") {
        entry.status = "archived";
        entry.updatedAt = new Date().toISOString();
        return jsonResponse({ entry });
      }
      if (sub === "restore") {
        entry.status = "draft";
        entry.updatedAt = new Date().toISOString();
        return jsonResponse({ entry });
      }
      if (method === "PATCH" || method === "PUT") {
        const body = await parseBody(init);
        if (body.data && typeof body.data === "object") {
          entry.draftData = { ...entry.draftData, ...(body.data as Record<string, unknown>) };
          if (typeof entry.draftData.title === "string" && entry.draftData.title.trim()) {
            entry.displayLabel = entry.draftData.title.trim();
          }
        }
        entry.version += 1;
        entry.updatedAt = new Date().toISOString();
        return jsonResponse({ changed: true, entry });
      }
      return jsonResponse({ entry });
    }

    const fieldOptionsMatch = /^\/admin-api\/v1\/sites\/[^/]+\/collections\/[^/]+\/fields\/[^/]+\/options$/.exec(path);
    if (fieldOptionsMatch) {
      const sectionEntries = entries.filter((e) => e.postTypeSlug === "doc_sections");
      return jsonResponse({
        options: sectionEntries.map((e) => ({
          id: e.id,
          slug: e.slug,
          postType: e.postTypeSlug,
          displayLabel: e.displayLabel,
          status: e.status,
        })),
        hasMore: false,
      });
    }

    if (path.endsWith("/media")) {
      return jsonResponse({ assets: [], hasMore: false });
    }
    if (path.endsWith("/api-keys")) {
      return jsonResponse({ apiKeys });
    }
    if (path.endsWith("/webhooks")) {
      if (method === "POST") {
        const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
        const headerObj =
          body.headers && typeof body.headers === "object" ? (body.headers as Record<string, string>) : undefined;
        const created: Webhook = {
          id: `01944b2a-7c00-7000-8000-00000000w${String(webhooks.length + 1).padStart(3, "0")}`,
          siteId: SITE_ID,
          name: String(body.name || "Untitled Webhook"),
          url: String(body.url || "https://hooks.example.com/cms"),
          headerKeys: headerObj ? Object.keys(headerObj) : [],
          payloadTemplate: typeof body.payloadTemplate === "string" ? body.payloadTemplate : undefined,
          events: Array.isArray(body.events) ? body.events.map(String) : ["entry.published"],
          enabled: body.enabled !== false,
          createdBy: USER_ID,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        webhooks.unshift(created);
        return jsonResponse({ webhook: created, signingSecret: "whsec_demo_preview_secret_000000000000" }, 201);
      }
      return jsonResponse({ webhooks });
    }
    const webhookTestMatch = path.match(/\/webhooks\/([^/]+)\/test$/);
    if (webhookTestMatch && method === "POST") {
      const target = webhooks.find((w) => w.id === webhookTestMatch[1]) ?? webhooks[0];
      return jsonResponse({
        delivery: {
          id: `del-demo-${Date.now()}`,
          webhookId: target?.id ?? webhookTestMatch[1],
          outboxEventId: `ev-demo-${Date.now()}`,
          eventType: "webhook.test",
          requestUrl: target?.url ?? "https://hooks.example.com/cms",
          payload: { event: "webhook.test" },
          status: "delivered",
          httpStatus: 200,
          attempts: 1,
          maxAttempts: 1,
          nextAttemptAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        },
      });
    }
    const webhookIdMatch = path.match(/\/webhooks\/([^/]+)$/);
    if (webhookIdMatch) {
      const idx = webhooks.findIndex((w) => w.id === webhookIdMatch[1]);
      if (method === "DELETE" && idx >= 0) {
        webhooks.splice(idx, 1);
        return jsonResponse({ deleted: true });
      }
      const existing = idx >= 0 ? webhooks[idx] : undefined;
      if (method === "PATCH" && existing) {
        const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
        const headerObj =
          body.headers && typeof body.headers === "object" ? (body.headers as Record<string, string>) : undefined;
        webhooks[idx] = {
          ...existing,
          ...(typeof body.name === "string" ? { name: body.name } : {}),
          ...(typeof body.url === "string" ? { url: body.url } : {}),
          ...(Array.isArray(body.events) ? { events: body.events.map(String) } : {}),
          ...(typeof body.payloadTemplate === "string" ? { payloadTemplate: body.payloadTemplate || undefined } : {}),
          ...(typeof body.enabled === "boolean" ? { enabled: body.enabled } : {}),
          ...(headerObj ? { headerKeys: Object.keys(headerObj) } : {}),
          updatedAt: new Date().toISOString(),
        };
        return jsonResponse({ webhook: webhooks[idx] });
      }
    }
    if (path.endsWith("/deliveries")) {
      return jsonResponse({ deliveries: [], hasMore: false });
    }
    if (path.endsWith("/redirects")) {
      return jsonResponse({ redirects });
    }
    if (path.startsWith("/delivery/v1/site")) {
      return jsonResponse({ site: demoSite });
    }

    return jsonResponse({ ok: true });
  };
}
