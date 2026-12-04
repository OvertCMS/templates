import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StepUpMfaProvider } from "@/components/StepUpMfaDialog";
import { AuthProvider } from "@/contexts/AuthContext";
import { SiteProvider } from "@/contexts/SiteContext";
import { OperationsPage } from "@/pages/OperationsPage";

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

function renderOps() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/operations"]}>
        <AuthProvider>
          <SiteProvider>
            <StepUpMfaProvider>
              <OperationsPage />
            </StepUpMfaProvider>
          </SiteProvider>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("OperationsPage", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lists webhooks, replays a dead_letter delivery, and renders audit logs with SIEM export", async () => {
    let replayCalled = false;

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
        return jsonResponse({
          site: MOCK_SITE,
          components: [],
          postTypes: [],
          instructionCoverage: {
            totalItems: 0,
            documentedItems: 0,
            undocumentedItems: 0,
            coveragePercent: 100,
            missingPaths: [],
          },
          schemaVersion: 1,
          schemaFingerprint: "sha256:s1",
        });
      }
      if (url === "/admin-api/v1/sites/default/webhooks" && method === "GET") {
        return jsonResponse({
          webhooks: [
            {
              id: "wh-1",
              siteId: "site-1",
              name: "Vercel Rebuild",
              url: "https://hooks.vercel.com/deploy",
              events: ["entry.published"],
              enabled: true,
              createdAt: "2026-01-01T00:00:00Z",
              updatedAt: "2026-01-01T00:00:00Z",
            },
          ],
        });
      }
      if (url.startsWith("/admin-api/v1/sites/default/webhooks/wh-1/deliveries") && method === "GET") {
        return jsonResponse({
          deliveries: [
            {
              id: "del-1",
              webhookId: "wh-1",
              outboxEventId: "ev-1",
              eventType: "entry.published",
              requestUrl: "https://hooks.vercel.com/deploy",
              payload: { event: "entry.published" },
              status: replayCalled ? "pending" : "dead_letter",
              httpStatus: 500,
              attempts: replayCalled ? 0 : 5,
              maxAttempts: 5,
              nextAttemptAt: "2026-01-02T00:00:00Z",
              lastError: replayCalled ? undefined : "HTTP 500 Internal Server Error",
              createdAt: "2026-01-02T00:00:00Z",
            },
          ],
          hasMore: false,
        });
      }
      if (url === "/admin-api/v1/sites/default/webhooks/wh-1/deliveries/del-1/replay" && method === "POST") {
        replayCalled = true;
        return jsonResponse({
          delivery: {
            id: "del-1",
            webhookId: "wh-1",
            outboxEventId: "ev-1",
            eventType: "entry.published",
            requestUrl: "https://hooks.vercel.com/deploy",
            payload: { event: "entry.published" },
            status: "pending",
            attempts: 0,
            maxAttempts: 5,
            nextAttemptAt: "2026-01-02T00:05:00Z",
            createdAt: "2026-01-02T00:00:00Z",
          },
        });
      }
      if (url === "/admin-api/v1/sites/default/redirects") {
        return jsonResponse({
          redirects: [
            {
              id: "red-1",
              siteId: "site-1",
              fromPath: "/blog/old-slug",
              toPath: "/blog/new-slug",
              statusCode: 301,
              createdAt: "2026-01-02T00:00:00Z",
            },
          ],
        });
      }
      if (url.startsWith("/admin-api/v1/audit-logs")) {
        return jsonResponse({
          logs: [
            {
              id: "aud-1",
              organizationId: "org-1",
              siteId: "site-1",
              actorKind: "user",
              actorId: "u-1",
              actorName: "Admin User",
              action: "entry.published",
              resourceType: "entry",
              resourceId: "ent-1",
              diffSummary: { slug: "launch-post" },
              createdAt: "2026-01-02T00:00:00Z",
            },
          ],
          hasMore: false,
        });
      }
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    renderOps();

    // Webhooks list rendered
    expect(await screen.findByText("Vercel Rebuild")).toBeInTheDocument();

    // Open Deliveries drawer and replay dead_letter delivery
    await user.click(screen.getByRole("button", { name: /Deliveries/i }));
    expect(await screen.findByText("Dead Letter")).toBeInTheDocument();
    expect(screen.getByText("HTTP 500 Internal Server Error")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Replay/i }));
    await waitFor(() => {
      expect(replayCalled).toBe(true);
    });

    // Close sheet with Escape and inspect Audit Log tab
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("tab", { name: /Audit Log/i }));
    expect(await screen.findByText("entry.published")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Export NDJSON/i })).toHaveAttribute(
      "href",
      expect.stringContaining("/admin-api/v1/audit-logs/export"),
    );
  });
});
