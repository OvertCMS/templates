import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RequireCapability } from "@/App";
import { AppShell } from "@/components/layout/AppShell";
import { StepUpMfaProvider } from "@/components/StepUpMfaDialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import { SiteProvider } from "@/contexts/SiteContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { CAPABILITIES } from "@/lib/rbac";
import type { Role } from "@/api/types";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const MOCK_SITE = {
  id: "site-1",
  organizationId: "org-1",
  slug: "default",
  name: "Acme Editorial",
  baseUrl: "https://acme.example.com",
  timezone: "UTC",
  defaultLocale: "en",
  locales: ["en"],
  instruction: "",
  agentWritesPaused: false,
  schemaVersion: 2,
  schemaFingerprint: "sha256:s2",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

function renderShell(initialEntry = "/") {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <ThemeProvider>
        <TooltipProvider>
          <MemoryRouter initialEntries={[initialEntry]}>
            <AuthProvider>
              <SiteProvider>
                <StepUpMfaProvider>
                  <Routes>
                    <Route element={<AppShell />}>
                      <Route index element={<div>Home Content</div>} />
                      <Route
                        path="schema"
                        element={
                          <RequireCapability anyOf={[CAPABILITIES.SCHEMA_MANAGE]}>
                            <div>Schema Content</div>
                          </RequireCapability>
                        }
                      />
                      <Route
                        path="settings"
                        element={
                          <RequireCapability anyOf={[CAPABILITIES.SITE_MANAGE, CAPABILITIES.ORG_MANAGE]}>
                            <div>Settings Content</div>
                          </RequireCapability>
                        }
                      />
                    </Route>
                  </Routes>
                </StepUpMfaProvider>
              </SiteProvider>
            </AuthProvider>
          </MemoryRouter>
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

describe("AppShell role-gated navigation & route capability guards", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubApis(role: Role) {
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/admin-api/v1/auth/me") {
        return jsonResponse({
          user: {
            id: "u-1",
            organizationId: "org-1",
            email: `${role}@example.com`,
            displayName: `Test ${role}`,
            timezone: "UTC",
            locale: "en",
            role,
            allowedPostTypes: [],
            status: "active",
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-01T00:00:00Z",
          },
          hasMfaEnabled: true,
        });
      }
      if (url === "/admin-api/v1/sites") {
        return jsonResponse({ sites: [MOCK_SITE] });
      }
      if (url === "/admin-api/v1/sites/default/schema") {
        return jsonResponse({
          site: MOCK_SITE,
          components: [],
          postTypes: [
            {
              id: "pt-1",
              siteId: "site-1",
              slug: "posts",
              singularName: "Post",
              pluralName: "Posts",
              kind: "collection",
              instruction: "Blog articles",
              capabilities: { draft: true, publish: true, schedule: true, delete: true, localize: false },
              urlTemplate: "/blog/{slug}",
              displayField: "title",
              slugSourceField: "title",
              fields: [],
              schemaVersion: 1,
              schemaFingerprint: "sha256:p1",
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
          schemaVersion: 2,
          schemaFingerprint: "sha256:s2",
        });
      }
      if (url === "/healthz") {
        return jsonResponse({ status: "ok", database: "ok", driver: "sqlite", planes: ["admin"], version: "1.0.0" });
      }
      return jsonResponse({}, 404);
    });
  }

  it("hides Content Models and Site Settings from a writer in the sidebar", async () => {
    stubApis("writer");
    const { container } = renderShell("/");

    // Writer sees Workspace & Content items in the sidebar
    expect(await screen.findByText("Acme Editorial")).toBeInTheDocument();
    const sidebarEl = container.querySelector<HTMLElement>('[data-sidebar="sidebar"]');
    expect(sidebarEl).not.toBeNull();
    const sidebar = within(sidebarEl!);

    expect(await sidebar.findByRole("link", { name: "Posts" })).toBeInTheDocument();
    expect(sidebar.getByRole("link", { name: "Home" })).toBeInTheDocument();
    expect(sidebar.getByRole("link", { name: "Media" })).toBeInTheDocument();

    // Writer does NOT see Manage section links
    expect(sidebar.queryByRole("link", { name: "Content Models" })).not.toBeInTheDocument();
    expect(sidebar.queryByRole("link", { name: "Site Settings" })).not.toBeInTheDocument();
    expect(sidebar.queryByRole("link", { name: "AI Agents" })).not.toBeInTheDocument();
    expect(sidebar.queryByRole("link", { name: "Team" })).not.toBeInTheDocument();
    expect(sidebar.queryByRole("link", { name: "Webhooks & Logs" })).not.toBeInTheDocument();
  });

  it("blocks a writer from accessing /schema directly via RequireCapability", async () => {
    stubApis("writer");
    renderShell("/schema");

    expect(await screen.findByText("You don't have access to this area")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to Home" })).toBeInTheDocument();
    expect(screen.queryByText("Schema Content")).not.toBeInTheDocument();
  });

  it("shows Manage navigation items to an owner", async () => {
    stubApis("owner");
    renderShell("/");

    expect(await screen.findByRole("link", { name: "Content Models" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "AI Agents" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Team" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Webhooks & Logs" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Site Settings" })).toBeInTheDocument();
  });

  it("lets an owner create a new site from the site switcher and respects maxSites", async () => {
    const user = userEvent.setup();
    const sitesList = [MOCK_SITE];
    let createdBody: Record<string, unknown> | null = null;
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = (init?.method ?? "GET").toUpperCase();
      if (url === "/admin-api/v1/auth/me") {
        return jsonResponse({
          user: {
            id: "u-1",
            organizationId: "org-1",
            email: "owner@example.com",
            displayName: "Test owner",
            timezone: "UTC",
            locale: "en",
            role: "owner",
            allowedPostTypes: [],
            status: "active",
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-01T00:00:00Z",
          },
          hasMfaEnabled: true,
        });
      }
      if (url === "/admin-api/v1/sites" && method === "GET") {
        return jsonResponse({ sites: sitesList, defaultSiteSlug: "default", maxSites: 5 });
      }
      if (url === "/admin-api/v1/sites" && method === "POST") {
        createdBody = JSON.parse(String(init?.body ?? "{}"));
        const created = {
          ...MOCK_SITE,
          id: "site-2",
          slug: String(createdBody?.slug || "marketing"),
          name: String(createdBody?.name || "Marketing"),
        };
        sitesList.push(created);
        return jsonResponse({ site: created }, 201);
      }
      if (url.endsWith("/schema")) {
        return jsonResponse({
          site: MOCK_SITE,
          components: [],
          postTypes: [],
          instructionCoverage: { totalItems: 0, documentedItems: 0, undocumentedItems: 0, coveragePercent: 100, missingPaths: [] },
          schemaVersion: 1,
          schemaFingerprint: "sha256:s1",
        });
      }
      if (url === "/healthz") {
        return jsonResponse({ status: "ok", database: "ok", driver: "sqlite", planes: ["admin"], version: "1.0.0" });
      }
      return jsonResponse({}, 404);
    });

    renderShell("/");
    const switcher = await screen.findByRole("button", { name: /Current site: Acme Editorial/i });
    await user.click(switcher);
    expect(await screen.findByText("1 / 5")).toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: /New site/i }));

    await user.type(await screen.findByLabelText("Site name"), "Marketing Blog");
    expect(screen.getByLabelText("Slug")).toHaveValue("marketing-blog");
    await user.click(screen.getByRole("button", { name: "Create site" }));

    expect(createdBody).toMatchObject({ name: "Marketing Blog", slug: "marketing-blog" });
  });
});
