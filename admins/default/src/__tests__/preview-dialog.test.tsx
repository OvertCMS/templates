import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Entry } from "@/api/types";
import { PreviewTokenDialog } from "@/components/editor/PreviewTokenDialog";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const ENTRY = {
  id: "e-1",
  siteId: "site-1",
  postTypeId: "pt-1",
  postTypeSlug: "posts",
  locale: "en",
  slug: "hello",
  status: "draft",
  version: 3,
  etag: '"v3"',
  data: { title: "Hello" },
} as unknown as Entry;

describe("PreviewTokenDialog", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let calls: Array<{ url: string; method: string; previewHeader: string | null }>;

  beforeEach(() => {
    calls = [];
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      calls.push({ url, method, previewHeader: new Headers(init?.headers).get("X-Preview-Token") });
      if (url.endsWith("/entries/e-1/preview-token") && method === "POST") {
        return jsonResponse({ token: "pv_test123", entryId: "e-1", expiresAt: new Date(Date.now() + 1_800_000).toISOString() });
      }
      if (url.startsWith("/delivery/v1/posts/hello")) {
        return jsonResponse({ entry: { id: "e-1", slug: "hello", data: { title: "Hello draft" } }, preview: true });
      }
      return jsonResponse({ error: { code: "not_found", message: `Unhandled ${method} ${url}` } }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const renderDialog = (props: { publicUrl: string; hasSiteBaseUrl: boolean; hasUrlTemplate: boolean }) =>
    render(
      <MemoryRouter>
        <PreviewTokenDialog
          open
          onOpenChange={() => {}}
          siteSlug="default"
          postTypeSlug="posts"
          postTypeName="Posts"
          isSingleton={false}
          entry={ENTRY}
          {...props}
        />
      </MemoryRouter>,
    );

  it("leads with a ready-to-share preview link and only loads the raw JSON in Developer details", async () => {
    const user = userEvent.setup();
    renderDialog({ publicUrl: "https://example.com/blog/hello", hasSiteBaseUrl: true, hasUrlTemplate: true });

    await waitFor(() =>
      expect(screen.getByLabelText("Preview link")).toHaveValue("https://example.com/blog/hello?preview=pv_test123"),
    );
    expect(screen.getByRole("link", { name: "Open preview" })).toHaveAttribute(
      "href",
      "https://example.com/blog/hello?preview=pv_test123",
    );
    expect(screen.getByRole("link", { name: "Open preview" })).toHaveAttribute("target", "_blank");
    expect(screen.getByRole("button", { name: /Copy link/ })).toBeEnabled();
    expect(screen.getByText(/Shows the latest saved draft/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Regenerate link/ })).toBeInTheDocument();

    // The 30-minute default token was minted, but Delivery wasn't called and the token isn't shown.
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
    expect(calls.some((c) => c.url.startsWith("/delivery/"))).toBe(false);
    expect(screen.queryByText("pv_test123")).not.toBeInTheDocument();

    // Opening Developer details reveals the token and fetches the draft JSON with X-Preview-Token.
    await user.click(screen.getByRole("button", { name: /Developer details/ }));
    expect(await screen.findByText("pv_test123")).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.url.startsWith("/delivery/v1/posts/hello"))).toBe(true));
    const deliveryCall = calls.find((c) => c.url.startsWith("/delivery/v1/posts/hello"))!;
    expect(deliveryCall.previewHeader).toBe("pv_test123");
    expect(await screen.findByText(/Hello draft/)).toBeInTheDocument();
    expect(screen.getByText(/X-Preview-Token: pv_test123/)).toBeInTheDocument();
  });

  it("explains what to set up when the site URL is missing", async () => {
    renderDialog({ publicUrl: "/blog/hello", hasSiteBaseUrl: false, hasUrlTemplate: true });

    expect(await screen.findByText("Website preview isn't set up yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Site Settings" })).toHaveAttribute("href", "/settings");
    expect(screen.queryByRole("link", { name: "Posts" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Preview link")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open preview" })).not.toBeInTheDocument();
    await waitFor(() => expect(calls.filter((c) => c.method === "POST")).toHaveLength(1));
    expect(calls.some((c) => c.url.startsWith("/delivery/"))).toBe(false);
  });

  it("points to the content model when its URL pattern is missing", async () => {
    renderDialog({ publicUrl: "", hasSiteBaseUrl: true, hasUrlTemplate: false });

    expect(await screen.findByText("Website preview isn't set up yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Posts" })).toHaveAttribute("href", "/schema?model=posts");
    expect(screen.queryByRole("link", { name: "Site Settings" })).not.toBeInTheDocument();
  });
});
