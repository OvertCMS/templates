import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MediaAsset } from "@/api/types";
import { MediaPickerDialog } from "@/components/media/MediaPickerDialog";
import { AuthProvider } from "@/contexts/AuthContext";
import { SiteProvider } from "@/contexts/SiteContext";
import { MediaLibraryPage } from "@/pages/MediaLibraryPage";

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
  schemaFingerprint: "sha256:123",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

const MOCK_ASSET: MediaAsset = {
  id: "asset-hero-1",
  siteId: "site-1",
  sha256: "abc123def456",
  kind: "image",
  mimeType: "image/png",
  extension: ".png",
  filename: "hero-banner.png",
  byteSize: 42000,
  width: 1200,
  height: 675,
  storageKey: "site-1/asset-hero-1.png",
  url: "/delivery/v1/media/asset-hero-1",
  status: "ready",
  defaultAlt: "Hero banner",
  isEphemeral: false,
  createdBy: { kind: "user", id: "u-1", name: "Admin User" },
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

function renderWithProviders(ui: React.ReactNode) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/media"]}>
        <AuthProvider>
          <SiteProvider>{ui}</SiteProvider>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("MediaLibraryPage & MediaPickerDialog", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("handles direct upload, presigned 3-step upload flow, and 409 media_in_use -> Force Delete", async () => {
    const calledEndpoints: string[] = [];

    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      calledEndpoints.push(`${method} ${url}`);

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
            totalItems: 1,
            documentedItems: 1,
            undocumentedItems: 0,
            coveragePercent: 100,
            missingPaths: [],
          },
          schemaVersion: 1,
          schemaFingerprint: "sha256:123",
        });
      }
      if (url.startsWith("/admin-api/v1/sites/default/media?") && method === "GET") {
        return jsonResponse({ assets: [MOCK_ASSET], hasMore: false });
      }
      // Direct upload
      if (url === "/admin-api/v1/sites/default/media" && method === "POST") {
        return jsonResponse({ asset: MOCK_ASSET, deduplicated: true }, 200);
      }
      // Presigned 3-step upload
      if (url === "/admin-api/v1/sites/default/media/upload-intent" && method === "POST") {
        return jsonResponse(
          {
            asset: { ...MOCK_ASSET, id: "asset-presigned-1", filename: "large-clip.mp4", status: "pending_upload" },
            upload: {
              method: "PUT",
              url: "/admin-api/v1/sites/default/media/asset-presigned-1/upload?token=sig123",
              headers: { "Content-Type": "video/mp4" },
              expiresAt: "2026-01-01T01:00:00Z",
            },
          },
          201,
        );
      }
      if (url === "/admin-api/v1/sites/default/media/asset-presigned-1/upload?token=sig123" && method === "PUT") {
        return jsonResponse({ uploaded: true, id: "asset-presigned-1" }, 200);
      }
      if (url === "/admin-api/v1/sites/default/media/asset-presigned-1/complete" && method === "POST") {
        return jsonResponse(
          {
            asset: {
              ...MOCK_ASSET,
              id: "asset-presigned-1",
              filename: "large-clip.mp4",
              kind: "video",
              mimeType: "video/mp4",
              status: "ready",
            },
            deduplicated: false,
          },
          200,
        );
      }
      // Safe delete -> 409 media_in_use
      if (url === "/admin-api/v1/sites/default/media/asset-hero-1" && method === "DELETE") {
        return jsonResponse(
          {
            error: {
              code: "media_in_use",
              message: 'media asset "asset-hero-1" is referenced by 1 entry field(s)',
              details: {
                assetId: "asset-hero-1",
                referencedBy: [{ entryId: "entry-post-42", field: "coverImage" }],
              },
            },
          },
          409,
        );
      }
      // Force delete -> 200
      if (url === "/admin-api/v1/sites/default/media/asset-hero-1?force=true" && method === "DELETE") {
        return jsonResponse({ deleted: true, id: "asset-hero-1" }, 200);
      }
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    renderWithProviders(<MediaLibraryPage />);

    // Asset appears in grid
    expect(await screen.findByText("hero-banner.png")).toBeInTheDocument();

    // Open Upload Media dialog
    await user.click(screen.getByRole("button", { name: /Upload Media/i }));

    // 1. Direct upload -> deduplicated badge
    const fileInput = screen.getByLabelText("Upload media files") as HTMLInputElement;
    const directFile = new File(["pngbytes"], "direct.png", { type: "image/png" });
    await user.upload(fileInput, directFile);
    expect(await screen.findByText(/deduplicated/i)).toBeInTheDocument();
    expect(calledEndpoints).toContain("POST /admin-api/v1/sites/default/media");

    // 2. Toggle presigned upload in popover -> executes 3-step intent -> PUT -> complete
    await user.click(screen.getByRole("button", { name: "Upload options" }));
    await user.click(screen.getByRole("switch", { name: /Use presigned upload/i }));
    const presignedFile = new File(["mp4bytes"], "large-clip.mp4", { type: "video/mp4" });
    await user.upload(fileInput, presignedFile);

    expect(await screen.findByText("large-clip.mp4")).toBeInTheDocument();
    await waitFor(() => {
      expect(calledEndpoints).toContain("POST /admin-api/v1/sites/default/media/upload-intent");
      expect(calledEndpoints).toContain("PUT /admin-api/v1/sites/default/media/asset-presigned-1/upload?token=sig123");
      expect(calledEndpoints).toContain("POST /admin-api/v1/sites/default/media/asset-presigned-1/complete");
    });

    // Close upload dialog
    await user.keyboard("{Escape}");

    // 3. Open asset detail sheet -> Delete -> 409 media_in_use -> Force Delete Anyway
    await user.click(screen.getByText("hero-banner.png"));
    await user.click(await screen.findByRole("button", { name: /Delete Asset/i }));
    await user.click(await screen.findByRole("button", { name: /^Delete$/i }));

    expect(await screen.findByText("Asset Is Currently In Use")).toBeInTheDocument();
    expect(screen.getByText("entry-post-42")).toBeInTheDocument();
    expect(screen.getByText("coverImage")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Force Delete Anyway/i }));

    await waitFor(() => {
      expect(calledEndpoints).toContain("DELETE /admin-api/v1/sites/default/media/asset-hero-1?force=true");
    });
  });

  it("MediaPickerDialog selects an asset from the Library tab", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/admin-api/v1/auth/me") return jsonResponse({ user: MOCK_USER, hasMfaEnabled: true });
      if (url === "/admin-api/v1/sites") return jsonResponse({ sites: [MOCK_SITE] });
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
          schemaFingerprint: "sha256:123",
        });
      }
      if (url.startsWith("/admin-api/v1/sites/default/media?")) {
        return jsonResponse({ assets: [MOCK_ASSET], hasMore: false });
      }
      return jsonResponse({}, 404);
    });

    const onSelect = vi.fn();
    const onOpenChange = vi.fn();
    const user = userEvent.setup();

    renderWithProviders(
      <MediaPickerDialog
        open={true}
        onOpenChange={onOpenChange}
        acceptKinds={["image"]}
        onSelect={onSelect}
      />,
    );

    const card = await screen.findByText("hero-banner.png");
    await user.click(card);

    expect(onSelect).toHaveBeenCalledWith(MOCK_ASSET);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
