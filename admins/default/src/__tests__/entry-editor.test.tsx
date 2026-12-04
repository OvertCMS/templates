import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StepUpMfaProvider } from "@/components/StepUpMfaDialog";
import { AuthProvider } from "@/contexts/AuthContext";
import { SiteProvider } from "@/contexts/SiteContext";
import { EntryEditorPage } from "@/pages/EntryEditorPage";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const MOCK_USER = {
  id: "u-1",
  organizationId: "org-1",
  email: "editor@example.com",
  displayName: "Chief Editor",
  timezone: "UTC",
  locale: "en",
  role: "editor",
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

const MOCK_SCHEMA = {
  site: {
    slug: "default",
    name: "Default Site",
    baseUrl: "https://example.com",
    timezone: "UTC",
    defaultLocale: "en",
    locales: ["en"],
    instruction: "",
  },
  components: [],
  postTypes: [
    {
      id: "pt-posts",
      siteId: "site-1",
      slug: "posts",
      singularName: "Post",
      pluralName: "Posts",
      kind: "collection",
      instruction: "Blog posts",
      capabilities: { draft: true, publish: true, schedule: true, delete: true, localize: false },
      urlTemplate: "/blog/{slug}",
      displayField: "title",
      slugSourceField: "title",
      fields: [
        {
          fieldId: "fid-title",
          key: "title",
          label: "Title",
          type: "string",
          required: true,
          requiredOn: "draft",
          readOnly: false,
          filterable: true,
          sortable: true,
          unique: false,
          localized: false,
          deprecated: false,
        },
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

const INITIAL_ENTRY = {
  id: "ent-1",
  siteId: "site-1",
  postTypeId: "pt-posts",
  postTypeSlug: "posts",
  locale: "en",
  status: "published",
  slug: "launch-post",
  publicUrl: "https://example.com/blog/launch-post",
  version: 2,
  etag: "etag-v2",
  schemaVersionAtWrite: 1,
  draftData: { title: "Launch Post" },
  publishedData: { title: "Launch Post" },
  displayLabel: "Launch Post",
  labelKey: "launch post",
  searchKey: "launch post",
  publishedAt: "2026-01-02T00:00:00Z",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-02T00:00:00Z",
  createdBy: { kind: "user", id: "u-1", name: "Chief Editor" },
  updatedBy: { kind: "user", id: "u-1", name: "Chief Editor" },
};

function renderEditor() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/content/posts/ent-1"]}>
        <AuthProvider>
          <SiteProvider>
            <StepUpMfaProvider>
              <Routes>
                <Route path="/content/:postType/:entryId" element={<EntryEditorPage />} />
              </Routes>
            </StepUpMfaProvider>
          </SiteProvider>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("EntryEditorPage", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("displays 409 version_conflict banner on stale save and handles 409 live_takedown_confirmation_required on unpublish", async () => {
    const unpublishPayloads: Array<Record<string, unknown>> = [];
    let currentEntry = { ...INITIAL_ENTRY };

    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";

      if (url === "/admin-api/v1/auth/me") {
        return jsonResponse({ user: MOCK_USER, hasMfaEnabled: true });
      }
      if (url === "/admin-api/v1/sites") {
        return jsonResponse({ sites: [MOCK_SITE] });
      }
      if (url === "/admin-api/v1/sites/default/schema") {
        return jsonResponse(MOCK_SCHEMA);
      }
      if (url === "/admin-api/v1/sites/default/collections/posts/entries/ent-1" && method === "GET") {
        return jsonResponse({ entry: currentEntry });
      }
      if (url === "/admin-api/v1/sites/default/collections/posts/entries/ent-1" && method === "PATCH") {
        currentEntry = {
          ...currentEntry,
          version: 3,
          draftData: { title: "Updated by Coworker" },
          displayLabel: "Updated by Coworker",
        };
        return jsonResponse(
          {
            error: {
              code: "version_conflict",
              message: 'entry "ent-1" was modified concurrently (current version is 3)',
              details: {
                currentVersion: 3,
                expectedVersion: 2,
                updatedBy: { kind: "user", id: "u-2", name: "Alice Writer" },
                updatedAt: "2026-01-03T10:00:00Z",
              },
            },
          },
          409,
        );
      }
      if (url === "/admin-api/v1/sites/default/collections/posts/entries/ent-1/unpublish" && method === "POST") {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        unpublishPayloads.push(body);
        if (!body.confirmUnpublish) {
          return jsonResponse(
            {
              error: {
                code: "live_takedown_confirmation_required",
                message: "taking down a published entry requires confirmUnpublish: true",
                details: { entryId: "ent-1", status: "published", confirmField: "confirmUnpublish" },
              },
            },
            409,
          );
        }
        currentEntry = { ...currentEntry, status: "draft", version: currentEntry.version + 1 };
        return jsonResponse({ entry: currentEntry });
      }
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    renderEditor();

    // Wait for entry to load
    expect(await screen.findByDisplayValue("Launch Post")).toBeInTheDocument();

    // 1. Trigger Save Changes -> hits 409 version_conflict
    await user.click(screen.getByRole("button", { name: /Save Changes/i }));
    expect(await screen.findByText("Someone else updated this entry")).toBeInTheDocument();
    expect(screen.getByText(/Alice Writer/i)).toBeInTheDocument();
    expect(screen.queryByText(/409|modified concurrently/i)).not.toBeInTheDocument();

    // Click Reload Latest Version -> loads v3
    await user.click(screen.getByRole("button", { name: /Reload Latest Version/i }));
    expect(await screen.findByDisplayValue("Updated by Coworker")).toBeInTheDocument();

    // 2. Open More menu -> Click Unpublish -> hits 409 live_takedown_confirmation_required -> opens AlertDialog
    await user.click(screen.getByRole("button", { name: /More entry actions/i }));
    await user.click(await screen.findByRole("menuitem", { name: /^Unpublish$/i }));
    expect(await screen.findByRole("heading", { name: /Confirm Live Takedown/i })).toBeInTheDocument();
    // The dialog explains the takedown in plain words, never the API's "confirmUnpublish: true" instruction.
    expect(screen.getByText("This entry is live. Confirming removes it from your public site right away.")).toBeInTheDocument();
    expect(screen.queryByText(/confirmUnpublish/)).not.toBeInTheDocument();

    // Confirm live takedown -> retries with confirmUnpublish: true
    await user.click(screen.getByRole("button", { name: /Confirm Live Takedown/i }));

    await waitFor(() => {
      expect(unpublishPayloads).toHaveLength(2);
    });
    expect(unpublishPayloads[0]?.confirmUnpublish).toBe(false);
    expect(unpublishPayloads[1]?.confirmUnpublish).toBe(true);
  });

  describe("Preview", () => {
    const routeBase = (previewResponse: () => Response, tokenBodies: Array<Record<string, unknown>>) =>
      fetchMock.mockImplementation(async (input, init) => {
        const url = typeof input === "string" ? input : input.toString();
        const method = init?.method ?? "GET";
        if (url === "/admin-api/v1/auth/me") return jsonResponse({ user: MOCK_USER, hasMfaEnabled: true });
        if (url === "/admin-api/v1/sites") return jsonResponse({ sites: [MOCK_SITE] });
        if (url === "/admin-api/v1/sites/default/schema") return jsonResponse(MOCK_SCHEMA);
        if (url === "/admin-api/v1/sites/default/collections/posts/entries/ent-1" && method === "GET") {
          return jsonResponse({ entry: { ...INITIAL_ENTRY, status: "draft" } });
        }
        if (url === "/admin-api/v1/sites/default/collections/posts/entries/ent-1/preview-token" && method === "POST") {
          tokenBodies.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
          return previewResponse();
        }
        return jsonResponse({}, 404);
      });

    const fakeWindow = () => ({
      opener: {} as unknown,
      document: { title: "", body: { style: { cssText: "" }, textContent: "" } },
      location: { href: "" },
      close: vi.fn(),
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("opens the draft on the website with a fresh 30-minute token in one click", async () => {
      const tokenBodies: Array<Record<string, unknown>> = [];
      routeBase(
        () => jsonResponse({ token: "pv_one_click", entryId: "ent-1", expiresAt: "2026-01-02T00:30:00Z" }),
        tokenBodies,
      );
      const win = fakeWindow();
      const openSpy = vi.spyOn(window, "open").mockReturnValue(win as unknown as Window);

      const user = userEvent.setup();
      renderEditor();
      expect(await screen.findByDisplayValue("Launch Post")).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: /More entry actions/i }));
      await user.click(await screen.findByRole("menuitem", { name: /^Preview$/ }));

      // The tab opens synchronously (popup blockers allow it) with no opener…
      expect(openSpy).toHaveBeenCalledWith("", "_blank");
      expect(win.opener).toBeNull();
      // …then navigates to <publicUrl>?preview=<token> once the 30-minute token is minted.
      await waitFor(() => expect(win.location.href).toBe("https://example.com/blog/launch-post?preview=pv_one_click"));
      expect(tokenBodies).toEqual([{ ttlSeconds: 1800 }]);
      expect(win.close).not.toHaveBeenCalled();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("falls back to the Preview dialog when the browser blocks the new tab", async () => {
      const tokenBodies: Array<Record<string, unknown>> = [];
      routeBase(
        () => jsonResponse({ token: "pv_blocked", entryId: "ent-1", expiresAt: "2026-01-02T00:30:00Z" }),
        tokenBodies,
      );
      vi.spyOn(window, "open").mockReturnValue(null);

      const user = userEvent.setup();
      renderEditor();
      expect(await screen.findByDisplayValue("Launch Post")).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: /More entry actions/i }));
      await user.click(await screen.findByRole("menuitem", { name: /^Preview$/ }));

      const dialog = await screen.findByRole("dialog");
      await waitFor(() =>
        expect(within(dialog).getByLabelText("Preview link")).toHaveValue(
          "https://example.com/blog/launch-post?preview=pv_blocked",
        ),
      );
    });

    it("closes the blank tab when the token can't be minted", async () => {
      const tokenBodies: Array<Record<string, unknown>> = [];
      routeBase(() => jsonResponse({ error: { code: "forbidden", message: "nope" } }, 403), tokenBodies);
      const win = fakeWindow();
      vi.spyOn(window, "open").mockReturnValue(win as unknown as Window);

      const user = userEvent.setup();
      renderEditor();
      expect(await screen.findByDisplayValue("Launch Post")).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: /More entry actions/i }));
      await user.click(await screen.findByRole("menuitem", { name: /^Preview$/ }));

      await waitFor(() => expect(win.close).toHaveBeenCalled());
      expect(win.location.href).toBe("");
    });
  });
});
