import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StepUpMfaProvider } from "@/components/StepUpMfaDialog";
import { AuthProvider } from "@/contexts/AuthContext";
import { SiteProvider } from "@/contexts/SiteContext";
import { SiteSettingsPage } from "@/pages/SiteSettingsPage";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const ADMIN_USER = {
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

function makeSite(slug: string, name: string, deletedAt?: string | null) {
  return {
    id: `site-${slug}`,
    organizationId: "org-1",
    slug,
    name,
    baseUrl: `https://${slug}.example`,
    timezone: "UTC",
    defaultLocale: "en",
    locales: ["en"],
    instruction: "",
    agentWritesPaused: false,
    schemaVersion: 1,
    schemaFingerprint: `sha256:${slug}`,
    deletedAt: deletedAt ?? null,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };
}

describe("SiteSettingsPage Danger Zone (delete / restore / purge site)", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let activeSites: Array<ReturnType<typeof makeSite>>;
  let trashedSites: Array<ReturnType<typeof makeSite>>;
  let called: string[];

  beforeEach(() => {
    window.localStorage.clear();
    called = [];
    activeSites = [makeSite("default", "Main Site"), makeSite("blog", "Company Blog")];
    trashedSites = [];
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      called.push(`${method} ${url}`);

      if (url === "/admin-api/v1/auth/me") return jsonResponse({ user: ADMIN_USER, hasMfaEnabled: true });
      if (url === "/admin-api/v1/sites") {
        return jsonResponse({ sites: activeSites, defaultSiteSlug: "default", maxSites: 0 });
      }
      if (url === "/admin-api/v1/sites/trash") {
        return jsonResponse({ sites: trashedSites });
      }
      if (url.endsWith("/schema")) {
        const slug = url.split("/")[4] || "default";
        const found = activeSites.find((s) => s.slug === slug) ?? activeSites[0]!;
        return jsonResponse({
          site: found,
          components: [],
          postTypes: [],
          instructionCoverage: { totalItems: 0, documentedItems: 0, undocumentedItems: 0, coveragePercent: 100, missingPaths: [] },
          schemaVersion: 1,
          schemaFingerprint: found.schemaFingerprint,
        });
      }
      if (url === "/admin-api/v1/sites/blog" && method === "DELETE") {
        const target = activeSites.find((s) => s.slug === "blog")!;
        activeSites = activeSites.filter((s) => s.slug !== "blog");
        const trashed = { ...target, deletedAt: "2026-12-21T14:00:00Z" };
        trashedSites = [trashed];
        return jsonResponse({ site: trashed });
      }
      if (url === "/admin-api/v1/sites/blog/restore" && method === "POST") {
        const target = trashedSites.find((s) => s.slug === "blog")!;
        trashedSites = [];
        const restored = { ...target, deletedAt: null };
        activeSites = [...activeSites, restored];
        return jsonResponse({ site: restored });
      }
      if (url === "/admin-api/v1/sites/blog?permanent=true" && method === "DELETE") {
        trashedSites = trashedSites.filter((s) => s.slug !== "blog");
        return jsonResponse({ purged: true, slug: "blog" });
      }
      return jsonResponse({ error: { code: "not_found", message: `Unhandled ${method} ${url}` } }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  function renderSettings() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/settings"]}>
          <AuthProvider>
            <SiteProvider>
              <StepUpMfaProvider>
                <SiteSettingsPage />
              </StepUpMfaProvider>
            </SiteProvider>
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  it("disables Delete Site on the primary default site", async () => {
    renderSettings();
    await waitFor(() => expect(screen.getByLabelText("Site Name")).toHaveValue("Main Site"));
    expect(screen.getByRole("button", { name: "Delete Site" })).toBeDisabled();
    expect(screen.getByText(/primary default site cannot be deleted/i)).toBeInTheDocument();
  });

  it("trashes a secondary site after slug confirmation, then supports Restore and Delete Forever", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem("overtcms-active-site", "blog");
    renderSettings();

    await waitFor(() => expect(screen.getByLabelText("Site Name")).toHaveValue("Company Blog"));
    const delBtn = screen.getByRole("button", { name: "Delete Site" });
    expect(delBtn).toBeEnabled();

    await user.click(delBtn);
    const confirmInput = screen.getByLabelText('Type "blog" to confirm');
    const moveBtn = screen.getByRole("button", { name: "Move to Trash" });
    expect(moveBtn).toBeDisabled();

    await user.type(confirmInput, "blog");
    expect(moveBtn).toBeEnabled();
    await user.click(moveBtn);

    await waitFor(() => expect(called).toContain("DELETE /admin-api/v1/sites/blog"));
    // Switches back to default site and displays Company Blog in Deleted Sites (Trash)
    await waitFor(() => expect(screen.getByLabelText("Site Name")).toHaveValue("Main Site"));
    await waitFor(() => expect(screen.getByText("Deleted Sites (Trash)")).toBeInTheDocument());
    expect(screen.getByText("Company Blog")).toBeInTheDocument();

    // Permanently purge the trashed site
    await user.click(screen.getByRole("button", { name: "Delete Forever" }));
    const purgeInput = screen.getByLabelText('Type "blog" to confirm');
    const confirmPurgeBtn = screen.getAllByRole("button", { name: "Delete Forever" }).pop()!;
    expect(confirmPurgeBtn).toBeDisabled();

    await user.type(purgeInput, "blog");
    expect(confirmPurgeBtn).toBeEnabled();
    await user.click(confirmPurgeBtn);

    await waitFor(() => expect(called).toContain("DELETE /admin-api/v1/sites/blog?permanent=true"));
    await waitFor(() => expect(screen.queryByText("Deleted Sites (Trash)")).not.toBeInTheDocument());
  });
});
