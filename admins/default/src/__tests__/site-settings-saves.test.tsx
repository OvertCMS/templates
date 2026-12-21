import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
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

describe("SiteSettingsPage per-card saves", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let site: Record<string, unknown>;
  let patchBodies: Array<Record<string, unknown>>;

  beforeEach(() => {
    patchBodies = [];
    site = {
      id: "site-1",
      organizationId: "org-1",
      slug: "default",
      name: "Acme Docs",
      baseUrl: "https://acme.example",
      timezone: "UTC",
      defaultLocale: "en",
      locales: ["en"],
      instruction: "Write plainly.",
      agentWritesPaused: false,
      schemaVersion: 1,
      schemaFingerprint: "sha256:s1",
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    };
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      if (url === "/admin-api/v1/auth/me") return jsonResponse({ user: MOCK_USER, hasMfaEnabled: true });
      if (url === "/admin-api/v1/sites") return jsonResponse({ sites: [site], defaultSiteSlug: "default" });
      if (url === "/admin-api/v1/sites/trash") return jsonResponse({ sites: [] });
      if (url === "/admin-api/v1/sites/default/schema") {
        return jsonResponse({
          site,
          components: [],
          postTypes: [],
          instructionCoverage: { totalItems: 0, documentedItems: 0, undocumentedItems: 0, coveragePercent: 100, missingPaths: [] },
          schemaVersion: 1,
          schemaFingerprint: "sha256:s1",
        });
      }
      if (url === "/admin-api/v1/sites/default" && method === "PATCH") {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        patchBodies.push(body);
        const { clearFields: _clear, ...fields } = body;
        site = { ...site, ...fields };
        return jsonResponse({ site });
      }
      return jsonResponse({ error: { code: "not_found", message: `Unhandled ${method} ${url}` } }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("enables Save only for the card that changed and saves just that card's fields", async () => {
    const user = userEvent.setup();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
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

    const card = (title: string) => screen.getByRole("heading", { level: 2, name: title }).closest("section")!;
    const saveIn = (title: string) => within(card(title)).getByRole("button", { name: "Save Changes" });

    await waitFor(() => expect(screen.getByLabelText("Site Name")).toHaveValue("Acme Docs"));
    const siteName = screen.getByLabelText("Site Name");
    expect(saveIn("General")).toBeDisabled();
    expect(saveIn("Languages")).toBeDisabled();
    expect(saveIn("AI Writing Brief")).toBeDisabled();

    // Editing one card enables only that card's Save.
    await user.type(siteName, " Hub");
    expect(saveIn("General")).toBeEnabled();
    expect(within(card("General")).getByText("Unsaved changes")).toBeInTheDocument();
    expect(saveIn("Languages")).toBeDisabled();
    expect(saveIn("AI Writing Brief")).toBeDisabled();

    // Typing back to the saved value disables it again.
    await user.clear(siteName);
    await user.type(siteName, "Acme Docs");
    expect(saveIn("General")).toBeDisabled();

    await user.type(siteName, " Hub");
    const brief = screen.getByLabelText("AI Writing Brief");
    await user.type(brief, " Cite sources.");
    expect(saveIn("AI Writing Brief")).toBeEnabled();

    // Saving General sends only General's fields and keeps the unsaved brief edit.
    await user.click(saveIn("General"));
    await waitFor(() => expect(patchBodies).toHaveLength(1));
    expect(patchBodies[0]).toEqual({ name: "Acme Docs Hub", baseUrl: "https://acme.example", timezone: "UTC" });
    await waitFor(() => expect(saveIn("General")).toBeDisabled());
    expect(siteName).toHaveValue("Acme Docs Hub");
    expect(brief).toHaveValue("Write plainly. Cite sources.");
    expect(saveIn("AI Writing Brief")).toBeEnabled();

    await user.click(saveIn("AI Writing Brief"));
    await waitFor(() => expect(patchBodies).toHaveLength(2));
    expect(patchBodies[1]).toEqual({ instruction: "Write plainly. Cite sources." });
    await waitFor(() => expect(saveIn("AI Writing Brief")).toBeDisabled());
  });
});
