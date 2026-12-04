import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/contexts/AuthContext";
import { SiteProvider } from "@/contexts/SiteContext";
import { ContentListPage } from "@/pages/ContentListPage";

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
  name: "Default Site",
  baseUrl: "https://example.com",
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

function field(key: string, label: string, type: string, extra: Record<string, unknown> = {}) {
  return {
    fieldId: `fid-${key}`,
    key,
    label,
    type,
    required: false,
    requiredOn: "draft",
    readOnly: false,
    filterable: true,
    sortable: false,
    unique: false,
    localized: false,
    deprecated: false,
    ...extra,
  };
}

const MOCK_SCHEMA = {
  site: { ...MOCK_SITE },
  components: [],
  postTypes: [
    {
      id: "pt-posts",
      siteId: "site-1",
      slug: "posts",
      singularName: "Post",
      pluralName: "Posts",
      kind: "collection",
      instruction: "",
      capabilities: { draft: true, publish: true, schedule: true, delete: true, localize: false },
      urlTemplate: "/blog/{slug}",
      displayField: "title",
      slugSourceField: "title",
      fields: [
        field("title", "Title", "string"),
        field("category", "Category", "select", {
          constraints: {
            options: [
              { value: "news", label: "News" },
              { value: "guides", label: "Guides" },
            ],
          },
        }),
        field("rating", "Rating", "number"),
        field("author", "Author", "reference", { constraints: { targets: ["authors"] } }),
        field("body", "Body", "rich_html"),
        field("hidden", "Hidden", "string", { filterable: false }),
      ],
      schemaVersion: 1,
      schemaFingerprint: "sha256:pt1",
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    },
  ],
  instructionCoverage: {
    totalItems: 1,
    documentedItems: 1,
    undocumentedItems: 0,
    coveragePercent: 100,
    missingPaths: [],
  },
  schemaVersion: 1,
  schemaFingerprint: "sha256:s1",
};

const AUTHORS = [
  { id: "auth-1", postType: "authors", slug: "ada", displayLabel: "Ada Lovelace", status: "published" },
  { id: "auth-2", postType: "authors", slug: "alan", displayLabel: "Alan Turing", status: "published" },
];

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/content/posts"]}>
        <AuthProvider>
          <SiteProvider>
            <Routes>
              <Route path="/content/:postType" element={<ContentListPage />} />
            </Routes>
          </SiteProvider>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ContentListPage filter bar", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let entryRequests: URL[];
  let optionRequests: URL[];

  beforeEach(() => {
    fetchMock.mockReset();
    entryRequests = [];
    optionRequests = [];
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(async (input) => {
      const raw = typeof input === "string" ? input : input.toString();
      const url = new URL(raw, "http://localhost");
      const path = url.pathname;
      if (path === "/admin-api/v1/auth/me") return jsonResponse({ user: MOCK_USER, hasMfaEnabled: true });
      if (path === "/admin-api/v1/sites") return jsonResponse({ sites: [MOCK_SITE] });
      if (path === "/admin-api/v1/sites/default/schema") return jsonResponse(MOCK_SCHEMA);
      if (path === "/admin-api/v1/sites/default/collections/posts/entries") {
        entryRequests.push(url);
        return jsonResponse({ entries: [], hasMore: false });
      }
      if (path === "/admin-api/v1/sites/default/collections/posts/fields/author/options") {
        optionRequests.push(url);
        const q = (url.searchParams.get("q") ?? "").toLowerCase();
        const items = AUTHORS.filter((a) => a.displayLabel.toLowerCase().includes(q));
        return jsonResponse({ field: "author", targets: ["authors"], items, hasMore: false, totalEligible: items.length });
      }
      return jsonResponse({ error: { code: "not_found", message: `unmocked ${path}` } }, 404);
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const lastEntryParams = () => entryRequests[entryRequests.length - 1]!.searchParams;

  async function openFilterField(user: ReturnType<typeof userEvent.setup>, name: string) {
    await user.click(await screen.findByRole("button", { name: /^filter$/i }));
    await user.click(await screen.findByRole("option", { name }));
  }

  it("lists only filterable fields plus Slug in the + Filter popover", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /^filter$/i }));

    const names = (await screen.findAllByRole("option")).map((o) => o.textContent?.trim());
    expect(names).toEqual(["Title", "Category", "Rating", "Author", "Slug"]);
    expect(screen.queryByRole("option", { name: /locale/i })).not.toBeInTheDocument();
  });

  it("applies a select filter as filter[key][eq]=value and removes it from its chip", async () => {
    const user = userEvent.setup();
    renderPage();
    await openFilterField(user, "Category");
    await user.click(await screen.findByRole("radio", { name: "Guides" }));
    await user.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(lastEntryParams().get("filter[category][eq]")).toBe("guides"));
    expect(await screen.findByRole("button", { name: "Edit Category filter" })).toHaveTextContent("Guides");

    await user.click(screen.getByRole("button", { name: "Remove Category filter" }));
    await waitFor(() => expect(lastEntryParams().has("filter[category][eq]")).toBe(false));
    expect(screen.queryByRole("button", { name: "Remove Category filter" })).not.toBeInTheDocument();
  });

  it("sends gte and lte for a number 'between' filter", async () => {
    const user = userEvent.setup();
    renderPage();
    await openFilterField(user, "Rating");
    await user.click(screen.getByRole("combobox", { name: "Operator" }));
    await user.click(await screen.findByRole("option", { name: "between" }));
    await user.type(screen.getByLabelText("Rating from"), "2");
    await user.type(screen.getByLabelText("Rating to"), "5{Enter}");

    await waitFor(() => {
      expect(lastEntryParams().get("filter[rating][gte]")).toBe("2");
      expect(lastEntryParams().get("filter[rating][lte]")).toBe("5");
    });
    expect(screen.getByRole("button", { name: "Edit Rating filter" })).toHaveTextContent("2 – 5");
  });

  it("filters by slug (contains) and clears all chips", async () => {
    const user = userEvent.setup();
    renderPage();
    await openFilterField(user, "Slug");
    await user.type(screen.getByLabelText("Slug value"), "hello{Enter}");
    await waitFor(() => expect(lastEntryParams().get("filter[slug][contains]")).toBe("hello"));

    await user.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(lastEntryParams().has("filter[slug][contains]")).toBe(false));
  });

  it("searches reference options and applies eq with the chosen id", async () => {
    const user = userEvent.setup();
    renderPage();
    await openFilterField(user, "Author");

    const picker = await screen.findByRole("listbox", { name: "Author entries" });
    expect(await within(picker).findByRole("option", { name: "Ada Lovelace" })).toBeInTheDocument();
    expect(optionRequests.length).toBeGreaterThan(0);

    await user.type(screen.getByLabelText("Search Author"), "alan");
    await waitFor(() => expect(optionRequests.some((u) => u.searchParams.get("q") === "alan")).toBe(true));

    await user.click(await within(picker).findByRole("option", { name: "Alan Turing" }));
    await user.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(lastEntryParams().get("filter[author][eq]")).toBe("auth-2"));
    expect(await screen.findByRole("button", { name: "Edit Author filter" })).toHaveTextContent("Alan Turing");
  });
});
