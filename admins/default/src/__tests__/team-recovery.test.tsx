import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role, User } from "@/api/types";
import { StepUpMfaProvider } from "@/components/StepUpMfaDialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import { SiteProvider } from "@/contexts/SiteContext";
import { TeamPage } from "@/pages/TeamPage";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const SITE = {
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
  schemaVersion: 1,
  schemaFingerprint: "sha256:s1",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

const member = (id: string, name: string, role: Role, over: Partial<User> = {}): User => ({
  id,
  organizationId: "org-1",
  email: `${name.split(" ")[0]!.toLowerCase()}@acme.test`,
  displayName: name,
  timezone: "UTC",
  locale: "en",
  role,
  allowedPostTypes: [],
  status: "active",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  ...over,
});

const TEAM = (me: Role) => [
  member("u-1", "Ada Me", me),
  member("u-2", "Olu Owner", "owner"),
  member("u-3", "Eve Editor", "editor"),
  member("u-4", "Wes Writer", "writer", { status: "disabled" }),
  member("u-5", "Nia Newcomer", "writer", { totpEnabled: false, hasMfaEnabled: false, passkeyCount: 0 }),
];

interface Call {
  method: string;
  url: string;
  body: unknown;
}

function stubApi({ role = "owner" as Role, passwordResetEnabled = true, routes = {} as Record<string, () => Response> } = {}) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = (init?.method ?? "GET").toUpperCase();
      calls.push({ method, url, body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined });
      const handler = routes[`${method} ${url}`];
      if (handler) return handler();
      if (url === "/admin-api/v1/auth/me") return jsonResponse({ user: TEAM(role)[0], hasMfaEnabled: true });
      if (url === "/admin-api/v1/auth/status") return jsonResponse({ setupRequired: false, oidcEnabled: false, smtpVerified: passwordResetEnabled, passwordResetEnabled });
      if (url === "/admin-api/v1/users") return jsonResponse({ users: TEAM(role) });
      if (url === "/admin-api/v1/invitations") return jsonResponse({ invitations: [] });
      if (url === "/admin-api/v1/sites") return jsonResponse({ sites: [SITE] });
      if (url === "/admin-api/v1/sites/default/schema") {
        return jsonResponse({ site: SITE, components: [], postTypes: [], schemaVersion: 1, schemaFingerprint: "sha256:s1" });
      }
      return jsonResponse({}, 404);
    }),
  );
  return {
    calls,
    posts: (url: string) => calls.filter((c) => c.method === "POST" && c.url === url),
    gets: (url: string) => calls.filter((c) => c.method === "GET" && c.url === url),
  };
}

function renderTeam() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <TooltipProvider>
        <MemoryRouter initialEntries={["/team"]}>
          <AuthProvider>
            <SiteProvider>
              <StepUpMfaProvider>
                <TeamPage />
              </StepUpMfaProvider>
            </SiteProvider>
          </AuthProvider>
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  );
}

async function openMenu(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByRole("button", { name: `Actions for ${name}` }));
  return screen.findByRole("menu");
}

const RECOVERY = ["Send password reset", "Reset 2FA / passkeys", "Sign out all devices"];
const itemNames = (menu: HTMLElement) => within(menu).getAllByRole("menuitem").map((i) => i.textContent);

describe("Team member recovery", () => {
  beforeEach(() => {
    vi.spyOn(toast, "success").mockImplementation(() => "t");
    vi.spyOn(toast, "error").mockImplementation(() => "t");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("offers recovery for other active members, including other Owners when you are an Owner, never on your own row", async () => {
    stubApi({ role: "owner" });
    const user = userEvent.setup();
    renderTeam();

    expect(itemNames(await openMenu(user, "Eve Editor"))).toEqual(expect.arrayContaining(RECOVERY));
    await user.keyboard("{Escape}");
    expect(itemNames(await openMenu(user, "Olu Owner"))).toEqual(expect.arrayContaining(RECOVERY));
    await user.keyboard("{Escape}");

    const own = itemNames(await openMenu(user, "Ada Me"));
    expect(own).toEqual(["Edit Profile"]);
    await user.keyboard("{Escape}");

    // Disabled members get no recovery actions.
    const disabled = itemNames(await openMenu(user, "Wes Writer"));
    for (const name of RECOVERY) expect(disabled).not.toContain(name);
    await user.keyboard("{Escape}");

    // A member known to have no 2FA gets no 2FA reset.
    const noMfa = itemNames(await openMenu(user, "Nia Newcomer"));
    expect(noMfa).toContain("Sign out all devices");
    expect(noMfa).not.toContain("Reset 2FA / passkeys");
  });

  it("keeps Admins off Owners and hides Send password reset when reset email is off", async () => {
    stubApi({ role: "admin", passwordResetEnabled: false });
    const user = userEvent.setup();
    renderTeam();

    expect(await screen.findByRole("button", { name: "Actions for Olu Owner" })).toBeDisabled();
    const editor = itemNames(await openMenu(user, "Eve Editor"));
    expect(editor).toContain("Reset 2FA / passkeys");
    expect(editor).toContain("Sign out all devices");
    expect(editor).not.toContain("Send password reset");
  });

  it("sends a password reset after confirming", async () => {
    const api = stubApi({ routes: { "POST /admin-api/v1/users/u-3/send-password-reset": () => jsonResponse({ sent: true }) } });
    const user = userEvent.setup();
    renderTeam();

    await user.click(within(await openMenu(user, "Eve Editor")).getByRole("menuitem", { name: "Send password reset" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Send Eve Editor a password reset?" });
    expect(dialog).toHaveTextContent("eve@acme.test");
    await user.click(within(dialog).getByRole("button", { name: "Send reset email" }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Password reset email sent to eve@acme.test"));
    expect(api.posts("/admin-api/v1/users/u-3/send-password-reset")).toHaveLength(1);
  });

  it("resets 2FA through step-up verification, then refreshes the team", async () => {
    let stepped = false;
    const api = stubApi({
      routes: {
        "POST /admin-api/v1/users/u-3/reset-mfa": () =>
          stepped
            ? jsonResponse({ mfaCleared: true })
            : jsonResponse({ error: { code: "step_up_mfa_required", message: "recent 2FA verification required" } }, 403),
        "POST /admin-api/v1/auth/mfa/step-up": () => {
          stepped = true;
          return jsonResponse({ verified: true, mfaVerifiedAt: "2026-11-30T10:00:00Z" });
        },
      },
    });
    const user = userEvent.setup();
    renderTeam();
    await screen.findByRole("button", { name: "Actions for Eve Editor" });
    const listReads = api.gets("/admin-api/v1/users").length;

    await user.click(within(await openMenu(user, "Eve Editor")).getByRole("menuitem", { name: "Reset 2FA / passkeys" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Reset 2FA and passkeys for Eve Editor?" });
    expect(confirm).toHaveTextContent("signs them out on every device");
    await user.click(within(confirm).getByRole("button", { name: "Reset 2FA" }));

    // The server asks for a fresh 2FA check; the shared step-up dialog takes it and the request retries.
    await user.type(await screen.findByLabelText("6-digit authenticator code"), "123456");
    await user.click(screen.getByRole("button", { name: "Verify & Continue" }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("2FA and passkeys reset for Eve Editor", expect.anything()));
    expect(api.posts("/admin-api/v1/users/u-3/reset-mfa")).toHaveLength(2);
    expect(api.posts("/admin-api/v1/auth/mfa/step-up")[0]?.body).toEqual({ method: "totp", totpCode: "123456" });
    await waitFor(() => expect(api.gets("/admin-api/v1/users").length).toBeGreaterThan(listReads));
  });

  it("signs a member out of all devices", async () => {
    const api = stubApi({ routes: { "POST /admin-api/v1/users/u-2/revoke-sessions": () => jsonResponse({ revoked: true }) } });
    const user = userEvent.setup();
    renderTeam();

    await user.click(within(await openMenu(user, "Olu Owner")).getByRole("menuitem", { name: "Sign out all devices" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Sign Olu Owner out of all devices?" });
    await user.click(within(dialog).getByRole("button", { name: "Sign out everywhere" }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Olu Owner was signed out of all devices"));
    expect(api.posts("/admin-api/v1/users/u-2/revoke-sessions")).toHaveLength(1);
  });

  it("explains a reset email that can't be sent because SMTP isn't set up", async () => {
    stubApi({
      routes: {
        "POST /admin-api/v1/users/u-3/send-password-reset": () =>
          jsonResponse({ error: { code: "smtp_not_configured", message: "sending password reset emails requires a verified SMTP server" } }, 503),
      },
    });
    const user = userEvent.setup();
    renderTeam();

    await user.click(within(await openMenu(user, "Eve Editor")).getByRole("menuitem", { name: "Send password reset" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Send reset email" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Email isn't set up yet. Verify SMTP in Settings to send password reset emails."),
    );
  });
});
