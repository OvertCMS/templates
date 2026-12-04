import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StepUpMfaProvider } from "@/components/StepUpMfaDialog";
import { AuthProvider } from "@/contexts/AuthContext";
import { SiteProvider } from "@/contexts/SiteContext";
import { SchemaStudioPage } from "@/pages/SchemaStudioPage";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const MOCK_USER = {
  id: "u-1",
  organizationId: "org-1",
  email: "owner@example.com",
  displayName: "Site Owner",
  timezone: "UTC",
  locale: "en",
  role: "owner",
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
  instruction: "Site editorial guide",
  agentWritesPaused: false,
  schemaVersion: 3,
  schemaFingerprint: "sha256:abcdef123456",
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
    instruction: "Site editorial guide",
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
      instruction: "Blog articles",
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
          instruction: "",
          required: false,
          requiredOn: "publish",
          readOnly: false,
          filterable: false,
          sortable: false,
          unique: false,
          localized: false,
          deprecated: false,
        },
      ],
      schemaVersion: 2,
      schemaFingerprint: "sha256:ptposts2",
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    },
  ],
  instructionCoverage: {
    totalItems: 3,
    documentedItems: 2,
    undocumentedItems: 1,
    coveragePercent: 66.67,
    missingPaths: ["postTypes.posts.fields.title"],
  },
  schemaVersion: 3,
  schemaFingerprint: "sha256:abcdef123456",
};

function renderStudio() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/schema"]}>
        <AuthProvider>
          <SiteProvider>
            <StepUpMfaProvider>
              <SchemaStudioPage />
            </StepUpMfaProvider>
          </SiteProvider>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("SchemaStudioPage", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders instructionCoverage and retries PATCH with confirmBreakingChange: true after 409 breaking change dialog", async () => {
    const patchPayloads: Array<Record<string, unknown>> = [];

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
      if (url === "/admin-api/v1/sites/default/post-types/posts" && method === "PATCH") {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        patchPayloads.push(body);
        if (!body.confirmBreakingChange) {
          return jsonResponse(
            {
              error: {
                code: "breaking_schema_change_confirmation_required",
                message: 'updating post type "posts" introduces breaking schema changes',
                details: {
                  breaking: true,
                  affectedEntriesCount: 7,
                  breakingChanges: [
                    {
                      field: "title",
                      kind: "field_made_required",
                      breaking: true,
                      message: 'field "title" changed from optional to required',
                    },
                  ],
                  confirmField: "confirmBreakingChange",
                },
              },
            },
            409,
          );
        }
        return jsonResponse({
          postType: MOCK_SCHEMA.postTypes[0],
          drift: { breaking: true, breakingChanges: [], nonBreakingChanges: [] },
        });
      }
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    renderStudio();

    // AI readiness strip rendered with clickable missing path inside Improve guidelines popover
    expect(await screen.findByText("67% ready for AI agents")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Improve guidelines/i }));
    expect(await screen.findByText("postTypes.posts.fields.title")).toBeInTheDocument();
    await user.keyboard("{Escape}");

    // Open the model editor (clicking the model's row opens it full-page)
    await user.click(screen.getByRole("button", { name: "Edit model posts" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Posts" })).toBeInTheDocument();

    // Submit changes -> hits 409 breaking change (Save lives on the Settings tab; on Fields it
    // only appears once something changed)
    await user.click(screen.getByRole("tab", { name: "Settings" }));
    await user.click(screen.getByRole("button", { name: /Save Changes/i }));

    // Breaking-Change Impact modal appears with details & affected entries count
    expect(await screen.findByText(/Breaking change on "posts"/i)).toBeInTheDocument();
    expect(screen.getByText("7 entries")).toBeInTheDocument();
    expect(screen.getByText('field "title" changed from optional to required')).toBeInTheDocument();

    // Confirm -> retries PATCH with confirmBreakingChange: true
    await user.click(screen.getByRole("button", { name: /Apply Breaking Change/i }));

    await waitFor(() => {
      expect(patchPayloads).toHaveLength(2);
    });
    expect(patchPayloads[0]?.confirmBreakingChange).toBe(false);
    expect(patchPayloads[1]?.confirmBreakingChange).toBe(true);
  });
});
