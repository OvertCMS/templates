import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Form, FormSubmission, Role } from "@/api/types";
import { RequireCapability } from "@/App";
import { AppShell } from "@/components/layout/AppShell";
import { StepUpMfaProvider } from "@/components/StepUpMfaDialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import { SiteProvider } from "@/contexts/SiteContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { CAPABILITIES } from "@/lib/rbac";
import { FormInboxPage } from "@/pages/FormInboxPage";
import { FormsPage } from "@/pages/FormsPage";

const T = "2026-01-01T00:00:00Z";
const SITE = {
  id: "site-1", organizationId: "org-1", slug: "default", name: "Acme", baseUrl: "https://acme.example", timezone: "UTC",
  defaultLocale: "en", locales: ["en"], instruction: "", agentWritesPaused: false, schemaVersion: 1,
  schemaFingerprint: "sha256:1", createdAt: T, updatedAt: T,
};
const COUNTS = { total: 3, new: 2, read: 0, archived: 0, spam: 1, starred: 1 };
const FORM: Form = {
  id: "form-1", siteId: "site-1", slug: "contact", name: "Contact", status: "active",
  fields: [{ key: "email", label: "Email address", type: "email" }, { key: "utm", label: "UTM", hidden: true }],
  settings: { honeypotField: "_gotcha", rateLimitPerMinute: 10, successMessage: "Thanks" },
  version: 4, createdAt: T, updatedAt: T, submissionCounts: COUNTS, lastSubmissionAt: T,
};
const submission = (id: string, extra: Partial<FormSubmission> = {}): FormSubmission => ({
  id, siteId: "site-1", formId: "form-1", formSlug: "contact", status: "new", starred: false,
  data: { email: `${id}@example.com`, company: "Acme", utm: "ad" }, meta: { pageUrl: "https://acme.example/contact" },
  createdAt: T, updatedAt: T, ...extra,
});

interface Call {
  method: string;
  path: string;
  params: URLSearchParams;
  body: Record<string, unknown> | null;
}
type Handler = (call: Call) => Response | undefined;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const failure = (status: number, code: string) => json({ error: { code, message: code } }, status);

function LocationProbe() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname + search}</output>;
}

describe("Forms", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let calls: Call[] = [];

  beforeEach(() => {
    calls = [];
    window.localStorage.clear();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const formCalls = (method: string) => calls.filter((c) => c.method === method && c.path.includes("/forms"));

  function start(path: string, handler: Handler, account: { role?: Role; allowedPostTypes?: string[] } = {}) {
    const user = {
      id: "u-1", organizationId: "org-1", email: "a@example.com", displayName: "Alex", timezone: "UTC", locale: "en",
      role: "owner", allowedPostTypes: [], status: "active", createdAt: T, updatedAt: T, ...account,
    };
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input), "http://localhost");
      const call: Call = {
        method: (init?.method ?? "GET").toUpperCase(),
        path: url.pathname,
        params: url.searchParams,
        body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
      };
      calls.push(call);
      if (call.path === "/admin-api/v1/auth/me") return json({ user, hasMfaEnabled: true });
      if (call.path === "/admin-api/v1/sites") return json({ sites: [SITE], defaultSiteSlug: "default" });
      if (call.path.endsWith("/schema")) return json({ site: SITE, components: [], postTypes: [], schemaVersion: 1, schemaFingerprint: "x" });
      return handler(call) ?? new Response("404 page not found", { status: 404 });
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <ThemeProvider>
          <TooltipProvider>
            <MemoryRouter initialEntries={[path]}>
              <AuthProvider>
                <SiteProvider>
                  <StepUpMfaProvider>
                    <Routes>
                      <Route element={<AppShell />}>
                        <Route index element={<div>Home</div>} />
                        <Route
                          path="forms"
                          element={
                            <RequireCapability anyOf={[CAPABILITIES.FORM_READ]} unrestrictedOnly>
                              <FormsPage />
                            </RequireCapability>
                          }
                        />
                        <Route path="forms/:formSlug" element={<FormInboxPage />} />
                      </Route>
                    </Routes>
                    <LocationProbe />
                  </StepUpMfaProvider>
                </SiteProvider>
              </AuthProvider>
            </MemoryRouter>
          </TooltipProvider>
        </ThemeProvider>
      </QueryClientProvider>,
    );
  }

  const inbox =
    (rows: FormSubmission[], more?: Handler): Handler =>
    (call) =>
      more?.(call) ??
      (call.method === "GET" && call.path.endsWith("/forms/contact/submissions")
        ? json({ form: FORM, submissions: rows, counts: COUNTS, discoveredKeys: ["company", "email", "utm"], hasMore: false })
        : call.method === "GET" && call.path.includes("/submissions/")
          ? json({ submission: rows.find((r) => call.path.endsWith(r.id)) })
          : undefined);

  describe("overview", () => {
    it("lists forms and copies the public submission URL", async () => {
      const user = userEvent.setup();
      const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
      start("/forms", () => json({ forms: [FORM, { ...FORM, id: "form-2", slug: "rsvp", name: "RSVP", status: "paused" }] }));
      const link = await screen.findByRole("link", { name: "Contact" });
      expect(link).toHaveAttribute("href", "/forms/contact");
      const row = within(link.closest("tr")!);
      expect(row.getByText("Active")).toBeInTheDocument();
      expect(row.getByText("2")).toBeInTheDocument();
      expect(row.getByText("3")).toBeInTheDocument();
      expect(screen.getByText("Paused")).toBeInTheDocument();
      await user.click(row.getByRole("button", { name: "Copy submission URL for Contact" }));
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/delivery/v1/forms/contact/submissions`);
    });

    it("shows the upgrade message, not an error, when Core has no Forms API", async () => {
      start("/forms", () => undefined);
      expect(await screen.findByText("Update OvertCMS Core to use Forms")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "New Form" })).not.toBeInTheDocument();
      expect(formCalls("GET")).toHaveLength(1);
    });

    it("creates a form with a slug made from its name, then shows how to use it", async () => {
      const user = userEvent.setup();
      start("/forms", ({ method, body }) =>
        method === "POST" ? json({ form: { ...FORM, fields: [], ...body } }, 201) : json({ forms: [] }),
      );
      await user.click((await screen.findAllByRole("button", { name: "New Form" }))[0]!);
      await user.type(await screen.findByLabelText(/^Name/), "Beta Sign-up");
      expect(screen.getByLabelText(/^Form ID/)).toHaveValue("beta-sign-up");
      await user.click(screen.getByRole("button", { name: "Create Form" }));
      expect(await screen.findByLabelText("Submission URL")).toHaveValue(
        `${window.location.origin}/delivery/v1/forms/beta-sign-up/submissions`,
      );
      expect(formCalls("POST")[0]?.body).toEqual({ name: "Beta Sign-up", slug: "beta-sign-up", status: "active" });
    });

    it("adds, reorders and saves field hints", async () => {
      const user = userEvent.setup();
      start("/forms", ({ method, body }) =>
        method === "PATCH" ? json({ form: { ...FORM, ...body } }) : json({ forms: [FORM] }),
      );
      await user.click(await screen.findByRole("button", { name: "More actions for Contact" }));
      await user.click(await screen.findByRole("menuitem", { name: "Settings" }));
      await user.click(await screen.findByRole("tab", { name: /Fields/ }));
      await user.click(screen.getByRole("button", { name: "Add Field Hint" }));
      await user.type(screen.getAllByLabelText("Key")[2]!, "phone");
      await user.click(screen.getByRole("button", { name: "Move phone up" }));
      await user.click(screen.getByRole("button", { name: "Remove Email address" }));
      await user.click(screen.getByRole("button", { name: "Save Changes" }));
      await waitFor(() => expect(formCalls("PATCH")).toHaveLength(1));
      expect(formCalls("PATCH")[0]?.body).toEqual({
        fields: [
          { key: "phone", type: "text" },
          { key: "utm", label: "UTM", type: "text", hidden: true },
        ],
        expectedVersion: 4,
      });
    });

    it("sends only changed settings and offers a reload when someone else saved first", async () => {
      const user = userEvent.setup();
      start("/forms", ({ method, path }) => {
        if (method === "PATCH") return failure(409, "version_conflict");
        if (path.endsWith("/forms/form-1")) return json({ form: { ...FORM, name: "Renamed", version: 5 } });
        return json({ forms: [FORM] });
      });
      await user.click(await screen.findByRole("button", { name: "More actions for Contact" }));
      await user.click(await screen.findByRole("menuitem", { name: "Settings" }));
      await user.click(await screen.findByRole("tab", { name: /Protection/ }));
      expect(screen.getByRole("button", { name: "Save Changes" })).toBeDisabled();
      await user.click(screen.getByRole("switch", { name: "Require an API key" }));
      await user.click(screen.getByRole("button", { name: "Save Changes" }));
      expect(await screen.findByText("Someone else changed this form")).toBeInTheDocument();
      expect(formCalls("PATCH")[0]?.path).toBe("/admin-api/v1/sites/default/forms/form-1");
      expect(formCalls("PATCH")[0]?.body).toEqual({ settings: { requireApiKey: true }, expectedVersion: 4 });

      await user.click(screen.getByRole("button", { name: "Reload latest version" }));
      await waitFor(() => expect(screen.queryByText("Someone else changed this form")).not.toBeInTheDocument());
      await user.click(screen.getByRole("tab", { name: /Basics/ }));
      expect(await screen.findByLabelText(/^Name/)).toHaveValue("Renamed");
    });

    it("confirms before deleting a form", async () => {
      const user = userEvent.setup();
      start("/forms", ({ method }) => (method === "DELETE" ? json({ deleted: true, id: "form-1" }) : json({ forms: [FORM] })));
      await user.click(await screen.findByRole("button", { name: "More actions for Contact" }));
      await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
      expect(await screen.findByText(/its 3 submissions/)).toBeInTheDocument();
      expect(formCalls("DELETE")).toHaveLength(0);
      await user.click(screen.getByRole("button", { name: "Delete Form" }));
      await waitFor(() => expect(formCalls("DELETE")).toHaveLength(1));
    });

    it("gives viewers the integration code but no way to change forms", async () => {
      const user = userEvent.setup();
      start("/forms", () => json({ forms: [FORM] }), { role: "viewer" });
      await user.click(await screen.findByRole("button", { name: "More actions for Contact" }));
      expect(await screen.findByRole("menuitem", { name: "Integration" })).toBeInTheDocument();
      expect(screen.queryByRole("menuitem", { name: "Settings" })).not.toBeInTheDocument();
      expect(screen.queryByRole("menuitem", { name: "Delete" })).not.toBeInTheDocument();
    });

    it("keeps Forms from accounts limited to specific collections", async () => {
      start("/forms", () => json({ forms: [FORM] }), { role: "editor", allowedPostTypes: ["posts"] });
      expect(await screen.findByText(/limited to specific collections/)).toBeInTheDocument();
      expect(document.querySelector('a[href="/forms"]')).toBeNull();
      expect(formCalls("GET")).toHaveLength(0);
    });
  });

  describe("inbox", () => {
    it("shows declared columns, then discovered ones, and leaves hidden hints to the detail", async () => {
      const user = userEvent.setup();
      start("/forms/contact", inbox([submission("s1")]));
      expect(await screen.findByText("s1@example.com")).toBeInTheDocument();
      expect(screen.getAllByRole("columnheader").map((h) => h.textContent).slice(2)).toEqual([
        "Received", "Status", "Email address", "company",
      ]);
      await user.click(screen.getByRole("button", { name: /^Open submission/ }));
      const sheet = within(await screen.findByRole("dialog"));
      expect(sheet.getByText("UTM")).toBeInTheDocument();
      expect(sheet.getByText("https://acme.example/contact")).toBeInTheDocument();
    });

    it("sends filters to Core, and the same ones to the export", async () => {
      const user = userEvent.setup();
      const createObjectURL = vi.fn((_blob: Blob) => "blob:x");
      vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
      const saved: string[] = [];
      vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
        saved.push(this.download);
      });
      start(
        "/forms/contact?from=2026-01-01&to=2026-01-31",
        inbox([submission("s1")], ({ path }) => (path.endsWith("/export") ? new Response("id\n") : undefined)),
      );
      await user.click(await screen.findByRole("tab", { name: /New/ }));
      await user.click(screen.getByRole("button", { name: /^Starred/ }));
      await user.type(screen.getByRole("searchbox", { name: "Search submissions" }), "ada");
      const expected = { status: "new", starred: "true", q: "ada", from: "2026-01-01", to: "2026-01-31" };
      await waitFor(() => expect(Object.fromEntries(calls.at(-1)!.params)).toEqual({ ...expected, limit: "50" }));
      expect(screen.getByTestId("location")).toHaveTextContent("status=new");

      await user.click(screen.getByRole("button", { name: "Export" }));
      await user.click(await screen.findByRole("menuitem", { name: "CSV" }));
      await waitFor(() => expect(saved).toEqual(["contact-submissions.csv"]));
      const exported = calls.find((c) => c.path.endsWith("/submissions/export"))!;
      expect(Object.fromEntries(exported.params)).toEqual({ format: "csv", ...expected });
      expect(createObjectURL).toHaveBeenCalledOnce();
    });

    it("loads the next page from the cursor", async () => {
      const user = userEvent.setup();
      start("/forms/contact", ({ params }) =>
        json({
          form: FORM, counts: COUNTS, discoveredKeys: [],
          submissions: [submission(params.get("cursor") ? "s2" : "s1")],
          ...(params.get("cursor") ? { hasMore: false } : { hasMore: true, nextCursor: "next" }),
        }),
      );
      await user.click(await screen.findByRole("button", { name: "Load More" }));
      expect(await screen.findByText("s2@example.com")).toBeInTheDocument();
      expect(screen.getByText("s1@example.com")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Load More" })).not.toBeInTheDocument();
    });

    it("runs bulk actions on the selection and confirms deletes", async () => {
      const user = userEvent.setup();
      start(
        "/forms/contact",
        inbox([submission("s1"), submission("s2")], ({ path, body }) =>
          path.endsWith("/bulk") ? json({ affected: (body?.ids as string[]).length, action: body?.action }) : undefined,
        ),
      );
      await user.click(await screen.findByRole("checkbox", { name: "Select all loaded submissions" }));
      await user.click(await screen.findByRole("button", { name: "Mark unread" }));
      await waitFor(() => expect(screen.queryByRole("region", { name: "Bulk actions" })).not.toBeInTheDocument());
      expect(formCalls("POST")[0]?.body).toEqual({ action: "mark_new", ids: ["s1", "s2"] });

      await user.click(screen.getAllByRole("checkbox", { name: /^Select submission/ })[1]!);
      await user.click(await screen.findByRole("button", { name: "Delete" }));
      const dialog = within(await screen.findByRole("alertdialog"));
      expect(dialog.getByText("Delete 1 submission?")).toBeInTheDocument();
      expect(formCalls("POST")).toHaveLength(1);
      await user.click(dialog.getByRole("button", { name: "Delete" }));
      await waitFor(() => expect(formCalls("POST")[1]?.body).toEqual({ action: "delete", ids: ["s2"] }));
    });

    it("never selects more than Core accepts in one request", async () => {
      const user = userEvent.setup();
      start("/forms/contact", inbox(Array.from({ length: 201 }, (_, i) => submission(`s${i}`))));
      await user.click(await screen.findByRole("checkbox", { name: "Select all loaded submissions" }));
      expect(await screen.findByText("200 selected")).toBeInTheDocument();
    }, 20_000);

    it("saves notes with feedback and keeps unsaved ones from being lost", async () => {
      const user = userEvent.setup();
      let row = submission("s1");
      start(
        "/forms/contact",
        inbox([row], ({ method, body, path }) => {
          if (method === "PATCH") row = { ...row, ...body };
          return path.endsWith("/submissions/s1") ? json({ submission: row }) : undefined;
        }),
      );
      await user.click(await screen.findByRole("button", { name: /^Open submission/ }));
      const notes = await screen.findByLabelText("Notes");
      await user.type(notes, "Call back");
      await user.keyboard("{Escape}");
      expect(await screen.findByText("Discard your note?")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Keep Editing" }));
      await user.click(await screen.findByRole("button", { name: "Save Notes" }));
      expect(await screen.findByText("Notes saved")).toBeInTheDocument();
      expect(formCalls("PATCH")[0]?.body).toEqual({ notes: "Call back" });
    });

    it("is read-only for viewers", async () => {
      start("/forms/contact", inbox([submission("s1", { starred: true })]), { role: "viewer" });
      expect(await screen.findByText("s1@example.com")).toBeInTheDocument();
      expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Unstar/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Settings" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Export" })).toBeInTheDocument();
    });

    it("tells a deleted form apart from a Core without Forms", async () => {
      const first = start("/forms/gone", () => failure(404, "form_not_found"));
      expect(await screen.findByText("Form not found")).toBeInTheDocument();
      first.unmount();
      start("/forms/contact", () => undefined);
      expect(await screen.findByText("Update OvertCMS Core to use Forms")).toBeInTheDocument();
    });
  });
});
