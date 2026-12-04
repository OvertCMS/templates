import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SiteVisibilityView, UpdateSiteVisibilityInput } from "@/api/types";
import { AuthProvider } from "@/contexts/AuthContext";
import { SiteProvider } from "@/contexts/SiteContext";
import { VisibilityPage } from "@/pages/VisibilityPage";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const MOCK_USER = {
  id: "u-1",
  organizationId: "org-1",
  email: "admin@example.com",
  displayName: "Admin User",
  timezone: "UTC",
  locale: "en",
  role: "admin",
  allowedPostTypes: [],
  status: "active",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

const MOCK_SITE = {
  id: "site-1",
  organizationId: "org-1",
  slug: "default",
  name: "Acme Docs",
  baseUrl: "https://acme.example",
  timezone: "UTC",
  defaultLocale: "en",
  locales: ["en"],
  instruction: "",
  agentWritesPaused: false,
  schemaVersion: 1,
  schemaFingerprint: "sha256:s1",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

function makeView(): SiteVisibilityView {
  return {
    siteSlug: "default",
    siteName: "Acme Docs",
    baseUrl: "https://acme.example",
    redirectsCount: 3,
    visibility: {
      seo: {
        allowIndexing: true,
        titleTemplate: "%s | Acme",
        defaultDescription: "Docs for Acme.",
        defaultOgImageAssetId: "",
        twitterHandle: "@acme",
        robots: { includeSitemapDirective: true, disallowPaths: ["/preview/"], customRules: "" },
        sitemap: { enabled: true, defaultChangeFreq: "weekly", defaultPriority: 0.5 },
        rss: { enabled: false, title: "", description: "", maxItems: 25 },
      },
      aeo: {
        enabled: true,
        summary: "Acme builds tools.",
        customMarkdown: "",
        llmsTxtEnabled: true,
        llmsFullEnabled: true,
        maxFullEntries: 50,
        crawlerPolicy: "allow_all",
        customBotRules: {},
        entity: { type: "Organization", name: "", logoAssetId: "", sameAs: [] },
      },
      // `legacy` no longer exists as a model; the page must not send it back (Core would reject it).
      models: { legacy: { includeInSitemap: false } },
    },
    models: [
      {
        slug: "posts",
        singularName: "Post",
        pluralName: "Posts",
        kind: "collection",
        urlTemplate: "/blog/{slug}",
        summaryCandidates: ["excerpt"],
        bodyCandidates: ["body"],
        effective: {
          includeInSitemap: true,
          changeFreq: "weekly",
          priority: 0.5,
          includeInRss: true,
          summaryField: "excerpt",
          bodyField: "body",
          includeInLlmsTxt: true,
          includeInLlmsFull: true,
        },
        override: {},
      },
    ],
    crawlers: [
      { userAgent: "OAI-SearchBot", vendor: "OpenAI", role: "search", description: "Search citations." },
      { userAgent: "GPTBot", vendor: "OpenAI", role: "training", description: "Model training." },
    ],
    endpoints: {
      robotsTxt: "/robots.txt",
      sitemapXml: "/sitemap.xml",
      sitemapJson: "/delivery/v1/sitemap.json",
      rssXml: "/rss.xml",
      llmsTxt: "/delivery/v1/llms.txt",
      llmsFullTxt: "/llms-full.txt",
      visibility: "/delivery/v1/visibility",
      redirects: "/delivery/v1/redirects",
    },
  };
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/visibility"]}>
        <AuthProvider>
          <SiteProvider>
            <VisibilityPage />
          </SiteProvider>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("VisibilityPage", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let patchBodies: UpdateSiteVisibilityInput[];
  let previewRequests: string[];
  let releaseView: () => void;
  let server: SiteVisibilityView;

  beforeEach(() => {
    patchBodies = [];
    previewRequests = [];
    server = makeView();
    let viewReady!: () => void;
    const viewGate = new Promise<void>((resolve) => {
      viewReady = resolve;
    });
    releaseView = viewReady;

    fetchMock.mockReset();
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";

      if (url === "/admin-api/v1/auth/me") return jsonResponse({ user: MOCK_USER, hasMfaEnabled: true });
      if (url === "/admin-api/v1/sites") return jsonResponse({ sites: [MOCK_SITE] });
      if (url === "/admin-api/v1/sites/default/visibility" && method === "GET") {
        await viewGate;
        return jsonResponse(server);
      }
      if (url === "/admin-api/v1/sites/default/visibility" && method === "PATCH") {
        const body = JSON.parse(String(init?.body)) as UpdateSiteVisibilityInput;
        patchBodies.push(body);
        // Like Core: each provided top-level key replaces the stored one wholesale.
        server = {
          ...server,
          visibility: {
            seo: body.seo ?? server.visibility.seo,
            aeo: body.aeo ?? server.visibility.aeo,
            models: body.models ?? server.visibility.models,
          },
        };
        return jsonResponse(server);
      }
      const preview = url.match(/^\/admin-api\/v1\/sites\/default\/visibility\/preview\/(.+)$/);
      if (preview && method === "GET") {
        const artifact = decodeURIComponent(preview[1] ?? "");
        previewRequests.push(artifact);
        if (artifact === "rss.xml") {
          return jsonResponse({ artifact, contentType: "application/rss+xml", enabled: false, content: "" });
        }
        const content =
          artifact === "robots.txt"
            ? "User-agent: *\nAllow: /\nDisallow: /preview/\n\nSitemap: https://acme.example/sitemap.xml\n"
            : '<?xml version="1.0"?>\n<urlset><url><loc>https://acme.example/blog/hello</loc></url></urlset>\n';
        return jsonResponse({ artifact, contentType: "text/plain", enabled: true, content, etag: '"abc"' });
      }
      return jsonResponse({ error: { code: "not_found", message: `Unhandled ${method} ${url}` } }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads settings and saves each card on its own without sending or losing edits in other cards", async () => {
    const user = userEvent.setup();
    renderPage();
    const card = (title: string) => screen.getByRole("heading", { level: 2, name: title }).closest("section")!;
    const saveButton = (title: string) => within(card(title)).getByRole("button", { name: "Save Changes" });

    // Loading state renders before the view arrives.
    expect(await screen.findByLabelText("Loading visibility settings")).toBeInTheDocument();
    releaseView();

    const indexing = await screen.findByRole("switch", { name: "Allow search engines to index this site" });
    expect(indexing).toBeChecked();
    expect(screen.getByLabelText("Title template")).toHaveValue("%s | Acme");
    expect(screen.getByText(/3 active redirects/)).toBeInTheDocument();
    // No floating bar: every card has its own Save, disabled until that card changes.
    expect(screen.queryByRole("region", { name: "Unsaved changes" })).not.toBeInTheDocument();
    for (const title of ["Search indexing", "Metadata defaults", "robots.txt", "Sitemap", "RSS feed"]) {
      expect(saveButton(title)).toBeDisabled();
    }

    // Edit three cards: indexing, robots.txt and the sitemap's per-model override.
    await user.click(indexing);
    expect(screen.getByText("Search engines are blocked")).toBeInTheDocument();
    expect(saveButton("Search indexing")).toBeEnabled();
    expect(within(card("Search indexing")).getByText("Unsaved changes")).toBeInTheDocument();

    const disallow = screen.getByLabelText("Disallowed paths");
    await user.type(disallow, "drafts{Enter}");
    expect(screen.getByText("Paths must start with /")).toBeInTheDocument();
    await user.clear(disallow);
    await user.type(disallow, "/drafts/{Enter}");
    expect(saveButton("robots.txt")).toBeEnabled();

    expect(saveButton("Sitemap")).toBeDisabled();
    await user.click(screen.getByRole("switch", { name: "Include Posts in the sitemap" }));
    expect(saveButton("Sitemap")).toBeEnabled();

    // Save only the sitemap card.
    await user.click(saveButton("Sitemap"));
    await waitFor(() => expect(patchBodies).toHaveLength(1));
    const sitemapSave = patchBodies[0]!;
    expect(Object.keys(sitemapSave).sort()).toEqual(["models", "seo"]);
    // Unsaved edits in other cards are not sent…
    expect(sitemapSave.seo).toMatchObject({
      allowIndexing: true,
      robots: { includeSitemapDirective: true, disallowPaths: ["/preview/"], customRules: "" },
      sitemap: { enabled: true, defaultChangeFreq: "weekly", defaultPriority: 0.5 },
      titleTemplate: "%s | Acme",
    });
    // …and overrides for models that no longer exist are pruned.
    expect(sitemapSave.models).toEqual({ posts: { includeInSitemap: false } });

    // …nor lost: the other cards keep their edits and stay unsaved.
    await waitFor(() => expect(saveButton("Sitemap")).toBeDisabled());
    expect(indexing).not.toBeChecked();
    expect(saveButton("Search indexing")).toBeEnabled();
    expect(within(card("robots.txt")).getByText("/drafts/")).toBeInTheDocument();
    expect(saveButton("robots.txt")).toBeEnabled();

    // Saving indexing merges onto the latest saved state (keeps the saved sitemap override).
    await user.click(saveButton("Search indexing"));
    await waitFor(() => expect(patchBodies).toHaveLength(2));
    expect(Object.keys(patchBodies[1]!)).toEqual(["seo"]);
    expect(patchBodies[1]!.seo).toMatchObject({ allowIndexing: false, robots: { disallowPaths: ["/preview/"] } });
    expect(server.visibility.models).toEqual({ posts: { includeInSitemap: false } });
    await waitFor(() => expect(saveButton("Search indexing")).toBeDisabled());
    expect(saveButton("robots.txt")).toBeEnabled();

    // AEO: crawler policy and entity profile are separate cards.
    await user.click(screen.getByRole("tab", { name: "AEO" }));
    await user.click(await screen.findByRole("radio", { name: "Search only" }));
    const gptBot = screen.getByText("GPTBot").closest("li")!;
    expect(within(gptBot).getByText("Blocked")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Profiles"), "https://github.com/acme{Enter}");

    await user.click(saveButton("AI crawlers"));
    await waitFor(() => expect(patchBodies).toHaveLength(3));
    expect(Object.keys(patchBodies[2]!)).toEqual(["aeo"]);
    expect(patchBodies[2]!.aeo).toMatchObject({
      crawlerPolicy: "search_only",
      summary: "Acme builds tools.",
      entity: { type: "Organization", sameAs: [] },
    });

    await waitFor(() => expect(saveButton("AI crawlers")).toBeDisabled());
    expect(saveButton("Entity identity")).toBeEnabled();
    await user.click(saveButton("Entity identity"));
    await waitFor(() => expect(patchBodies).toHaveLength(4));
    expect(patchBodies[3]!.aeo).toMatchObject({
      crawlerPolicy: "search_only",
      entity: { sameAs: ["https://github.com/acme"] },
    });
    await waitFor(() => expect(saveButton("Entity identity")).toBeDisabled());
  });

  it("opens a live artifact preview and shows disabled artifacts as off", async () => {
    const user = userEvent.setup();
    renderPage();
    releaseView();

    await screen.findByRole("switch", { name: "Allow search engines to index this site" });
    await user.click(screen.getByRole("button", { name: "Preview" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Preview" })).toBeInTheDocument();
    const contents = await within(dialog).findByLabelText("robots.txt contents");
    expect(contents).toHaveTextContent("Disallow: /preview/");
    expect(contents).toHaveTextContent("Sitemap: https://acme.example/sitemap.xml");
    expect(previewRequests).toContain("robots.txt");
    // Copy/open use the delivery path the admin origin proxies.
    expect(within(dialog).getByRole("link", { name: "Open robots.txt in a new tab" })).toHaveAttribute(
      "href",
      expect.stringMatching(/\/delivery\/v1\/robots\.txt$/),
    );

    await user.click(within(dialog).getByRole("radio", { name: "sitemap.xml" }));
    expect(await within(dialog).findByLabelText("sitemap.xml contents")).toHaveTextContent(
      "https://acme.example/blog/hello",
    );

    await user.click(within(dialog).getByRole("radio", { name: "rss.xml" }));
    expect(await within(dialog).findByText(/is off/)).toBeInTheDocument();
    expect(previewRequests).toEqual(expect.arrayContaining(["robots.txt", "sitemap.xml", "rss.xml"]));
  });
});
