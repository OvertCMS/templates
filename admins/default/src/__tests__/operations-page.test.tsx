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

  it("supports GitHub repository_dispatch preset with custom JSON body and sends a test delivery", async () => {
    const createdPayloads: Array<Record<string, unknown>> = [];
    let testCalled = false;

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
              id: "wh-gh",
              siteId: "site-1",
              name: "GitHub Deploy",
              url: "https://api.github.com/repos/acme/site/dispatches",
              headerKeys: ["Accept", "Authorization", "X-Github-Api-Version"],
              payloadTemplate: '{"event_type":"cms_publish"}',
              events: ["entry.published"],
              enabled: true,
              createdAt: "2026-01-01T00:00:00Z",
              updatedAt: "2026-01-01T00:00:00Z",
            },
          ],
        });
      }
      if (url === "/admin-api/v1/sites/default/webhooks" && method === "POST") {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        createdPayloads.push(parsed);
        return jsonResponse(
          {
            webhook: {
              id: "wh-new",
              siteId: "site-1",
              name: parsed.name,
              url: parsed.url,
              payloadTemplate: parsed.payloadTemplate,
              events: parsed.events,
              enabled: true,
              createdAt: "2026-01-01T00:00:00Z",
              updatedAt: "2026-01-01T00:00:00Z",
            },
            signingSecret: "whsec_new_secret",
          },
          201,
        );
      }
      if (url === "/admin-api/v1/sites/default/webhooks/wh-gh/test" && method === "POST") {
        testCalled = true;
        return jsonResponse({
          delivery: {
            id: "del-test-1",
            webhookId: "wh-gh",
            outboxEventId: "ev-test-1",
            eventType: "webhook.test",
            requestUrl: "https://api.github.com/repos/acme/site/dispatches",
            payload: { event_type: "cms_publish" },
            status: "delivered",
            httpStatus: 204,
            attempts: 1,
            maxAttempts: 1,
            nextAttemptAt: "2026-01-02T00:00:00Z",
            createdAt: "2026-01-02T00:00:00Z",
          },
        });
      }
      if (url === "/admin-api/v1/sites/default/redirects") {
        return jsonResponse({ redirects: [] });
      }
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    renderOps();

    expect(await screen.findByText("GitHub Deploy")).toBeInTheDocument();
    expect(screen.getByText("Custom JSON template")).toBeInTheDocument();

    // Send a synchronous test delivery from the row actions menu
    await user.click(screen.getByRole("button", { name: /More actions for GitHub Deploy/i }));
    await user.click(await screen.findByRole("menuitem", { name: /Send test/i }));
    await waitFor(() => {
      expect(testCalled).toBe(true);
    });

    // Open Add Webhook dialog, verify presets, switch to GitHub repository_dispatch, preview & submit
    await user.click(screen.getByRole("button", { name: /Add Webhook/i }));
    // Category filtering shows Chat presets cleanly
    await user.click(await screen.findByRole("tab", { name: "Chat" }));
    expect(screen.getByRole("button", { name: "Slack" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Discord" })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "All" }));

    await user.click(screen.getByRole("button", { name: "GitHub repository_dispatch" }));
    const bodyInput = screen.getByLabelText(/Custom JSON body/i) as HTMLTextAreaElement;
    expect(bodyInput.value).toContain('"event_type": "cms_publish"');
    expect(screen.getByText("Valid JSON")).toBeInTheDocument();

    // Verify Live Preview renders sample AST-interpolated payload
    await user.click(screen.getByRole("button", { name: /Live Preview/i }));
    expect(screen.getByText(/hello-overtcms/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /JSON Template/i }));

    await user.click(screen.getByRole("button", { name: /Create Webhook/i }));
    await waitFor(() => {
      expect(createdPayloads.length).toBe(1);
    });
    expect(String(createdPayloads[0]?.payloadTemplate)).toContain('"event_type": "cms_publish"');
  });

  it("warns when a deploy webhook subscribes to draft events and removes them in one click", async () => {
    const updatedPayloads: Array<Record<string, unknown>> = [];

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
              id: "wh-cf",
              siteId: "site-1",
              name: "Cloudflare Page Rebuild",
              url: "https://api.cloudflare.com/client/v4/workers/builds/deploy_hooks/example",
              events: ["entry.published", "entry.unpublished", "entry.updated"],
              enabled: true,
              createdAt: "2026-01-01T00:00:00Z",
              updatedAt: "2026-01-01T00:00:00Z",
            },
          ],
        });
      }
      if (url === "/admin-api/v1/sites/default/webhooks/wh-cf" && method === "PATCH") {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        updatedPayloads.push(parsed);
        return jsonResponse({
          webhook: {
            id: "wh-cf",
            siteId: "site-1",
            name: parsed.name,
            url: parsed.url,
            events: parsed.events,
            enabled: true,
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-01T00:00:00Z",
          },
        });
      }
      if (url === "/admin-api/v1/sites/default/redirects") {
        return jsonResponse({ redirects: [] });
      }
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    renderOps();

    expect(await screen.findByText("Cloudflare Page Rebuild")).toBeInTheDocument();
    expect(screen.getByText("Fires on draft saves")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /More actions for Cloudflare Page Rebuild/i }));
    await user.click(await screen.findByRole("menuitem", { name: /Edit/i }));

    expect(await screen.findByText(/Draft events enabled on a deploy hook/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Remove draft events/i }));
    expect(screen.queryByText(/Draft events enabled on a deploy hook/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Save Webhook/i }));
    await waitFor(() => {
      expect(updatedPayloads.length).toBe(1);
    });
    expect(updatedPayloads[0]?.events).toEqual(["entry.published", "entry.unpublished"]);
  });

  it("offers form events and warns when a deploy hook would fire on every submission", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/admin-api/v1/auth/me") return jsonResponse({ user: MOCK_USER, hasMfaEnabled: true });
      if (url === "/admin-api/v1/sites") return jsonResponse({ sites: [MOCK_SITE] });
      if (url === "/admin-api/v1/sites/default/webhooks") {
        return jsonResponse({
          webhooks: [
            {
              id: "wh-netlify",
              siteId: "site-1",
              name: "Netlify build",
              url: "https://api.netlify.com/build_hooks/example",
              events: ["entry.published", "form.submitted"],
              enabled: true,
              createdAt: "2026-01-01T00:00:00Z",
              updatedAt: "2026-01-01T00:00:00Z",
            },
          ],
        });
      }
      return jsonResponse({}, 404);
    });
    const user = userEvent.setup();
    renderOps();

    expect(await screen.findByText("Fires on form submissions")).toBeInTheDocument();
    expect(screen.queryByText("Fires on draft saves")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /More actions for Netlify build/i }));
    await user.click(await screen.findByRole("menuitem", { name: /Edit/i }));

    const submitted = await screen.findByRole("checkbox", { name: /^form\.submitted/ });
    expect(submitted).toBeChecked();
    for (const name of [/^form\.created/, /^form\.updated/, /^form\.deleted/]) {
      expect(screen.getByRole("checkbox", { name })).not.toBeChecked();
    }
    expect(screen.getByText(/Form submissions enabled on a deploy hook/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove submission events" }));
    expect(submitted).not.toBeChecked();
    expect(screen.queryByText(/Form submissions enabled on a deploy hook/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: /^All Events/ }));
    expect(await screen.findByText(/All Events includes/)).toBeInTheDocument();
  });
});
