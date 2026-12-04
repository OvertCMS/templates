import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthStatus } from "@/api/types";
import { AuthProvider } from "@/contexts/AuthContext";
import { extractLinkToken } from "@/lib/auth-recovery";
import { AuthPage } from "@/pages/AuthPage";
import { ForgotPasswordPage } from "@/pages/ForgotPasswordPage";
import { ResetPasswordPage } from "@/pages/ResetPasswordPage";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

interface Call {
  method: string;
  url: string;
  body: unknown;
}

/** Signed out, with the given sign-in status; `extra` answers "METHOD /path" keys. */
function stubApi(status: Partial<AuthStatus>, extra: Record<string, (body: unknown) => Response> = {}) {
  const calls: Call[] = [];
  const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, body });
    if (url === "/admin-api/v1/auth/me" || url === "/admin-api/v1/auth/refresh") {
      return jsonResponse({ error: { code: "unauthorized", message: "auth required" } }, 401);
    }
    if (url === "/admin-api/v1/auth/status") {
      return jsonResponse({ setupRequired: false, oidcEnabled: false, ...status });
    }
    const handler = extra[`${method} ${url}`];
    if (handler) return handler(body);
    return jsonResponse({}, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { calls, posts: (url: string) => calls.filter((c) => c.method === "POST" && c.url === url) };
}

function renderAt(path: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const state = { location: "" };
  function Probe() {
    const l = useLocation();
    state.location = l.pathname + l.search;
    return null;
  }
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <Probe />
          <Routes>
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { location: () => state.location };
}

describe("password recovery", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("sign in", () => {
    it("shows Forgot password? beside the password label when reset is enabled, carrying the typed email", async () => {
      stubApi({ passwordResetEnabled: true });
      const user = userEvent.setup();
      const ui = renderAt("/auth");

      const link = await screen.findByRole("link", { name: "Forgot password?" });
      expect(link).toHaveAttribute("href", "/forgot-password");
      await user.type(screen.getByLabelText("Email"), "ada@acme.test");
      await user.click(link);

      expect(await screen.findByRole("heading", { name: "Reset your password" })).toBeInTheDocument();
      expect(ui.location()).toBe("/forgot-password");
      // The email typed on sign-in comes along in router state, never in the URL.
      expect(screen.getByLabelText("Email")).toHaveValue("ada@acme.test");
    });

    it("keeps sign-in clean when reset is off, with a Cloud dashboard hint only on Managed", async () => {
      stubApi({ passwordResetEnabled: false, managed: { enabled: true, dashboardUrl: "https://app.overtcms.com/orgs/o1" } });
      renderAt("/auth");
      const hint = await screen.findByRole("link", { name: "OvertCMS Cloud dashboard" });
      expect(hint).toHaveAttribute("href", "https://app.overtcms.com/orgs/o1");
      expect(screen.queryByRole("link", { name: "Forgot password?" })).not.toBeInTheDocument();
    });

    it("shows neither link nor hint on a self-hosted workspace without email", async () => {
      stubApi({ passwordResetEnabled: false });
      renderAt("/auth");
      expect(await screen.findByRole("button", { name: "Sign In" })).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole("link", { name: "Forgot password?" })).not.toBeInTheDocument());
      expect(screen.queryByText(/Can't sign in\?/)).not.toBeInTheDocument();
    });
  });

  describe("forgot password", () => {
    it("requests a reset link and confirms without saying whether the account exists", async () => {
      const api = stubApi(
        { passwordResetEnabled: true },
        { "POST /admin-api/v1/auth/forgot-password": () => jsonResponse({ sent: true }) },
      );
      const user = userEvent.setup();
      renderAt("/forgot-password");

      await user.type(await screen.findByLabelText("Email"), "ada@acme.test");
      await user.click(screen.getByRole("button", { name: "Send reset link" }));

      expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
      expect(
        screen.getByText("If an account exists for that email, we sent a password reset link and one-time code."),
      ).toBeInTheDocument();
      expect(api.posts("/admin-api/v1/auth/forgot-password").map((c) => c.body)).toEqual([{ email: "ada@acme.test" }]);
      expect(screen.getByRole("link", { name: "Enter reset code" })).toHaveAttribute("href", "/reset-password");
      expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/auth");
    });

    it("explains who can help when the workspace can't send reset email", async () => {
      const api = stubApi({ passwordResetEnabled: false });
      renderAt("/forgot-password");
      expect(await screen.findByText("Password reset by email isn't available")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Send reset link" })).not.toBeInTheDocument();
      expect(api.posts("/admin-api/v1/auth/forgot-password")).toHaveLength(0);
    });

    it("switches to the same explanation when the server reports SMTP isn't configured", async () => {
      stubApi(
        {},
        {
          "POST /admin-api/v1/auth/forgot-password": () =>
            jsonResponse({ error: { code: "smtp_not_configured", message: "password reset via email requires a verified SMTP server" } }, 503),
        },
      );
      const user = userEvent.setup();
      renderAt("/forgot-password");
      await user.type(await screen.findByLabelText("Email"), "ada@acme.test");
      await user.click(screen.getByRole("button", { name: "Send reset link" }));
      expect(await screen.findByText("Password reset by email isn't available")).toBeInTheDocument();
    });
  });

  describe("reset password", () => {
    it("uses the token from the link, takes it out of the address, checks length and match, then resets", async () => {
      const api = stubApi({}, { "POST /admin-api/v1/auth/reset-password": () => jsonResponse({ reset: true }) });
      const user = userEvent.setup();
      const ui = renderAt("/reset-password?token=tok_123");

      expect(await screen.findByText("Reset link detected. Choose your new password below.")).toBeInTheDocument();
      expect(screen.queryByLabelText("Reset code")).not.toBeInTheDocument();
      await waitFor(() => expect(ui.location()).toBe("/reset-password"));

      // Too short: nothing is sent.
      await user.type(screen.getByLabelText("New password"), "short");
      await user.click(screen.getByRole("button", { name: "Update password" }));
      expect(screen.getByText("Use at least 10 characters.")).toBeInTheDocument();
      expect(api.posts("/admin-api/v1/auth/reset-password")).toHaveLength(0);

      // Long enough but not matching.
      await user.clear(screen.getByLabelText("New password"));
      await user.type(screen.getByLabelText("New password"), "correct-horse-9");
      await user.type(screen.getByLabelText("Confirm new password"), "correct-horse-8");
      expect(screen.getByText("The passwords don't match.")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Update password" }));
      expect(api.posts("/admin-api/v1/auth/reset-password")).toHaveLength(0);

      await user.clear(screen.getByLabelText("Confirm new password"));
      await user.type(screen.getByLabelText("Confirm new password"), "correct-horse-9");
      await user.click(screen.getByRole("button", { name: "Update password" }));

      expect(await screen.findByRole("heading", { name: "Password updated" })).toBeInTheDocument();
      expect(api.posts("/admin-api/v1/auth/reset-password").map((c) => c.body)).toEqual([
        { token: "tok_123", newPassword: "correct-horse-9" },
      ]);
      expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/auth");
    });

    it("takes a pasted reset link or code when the address has none", async () => {
      const api = stubApi({}, { "POST /admin-api/v1/auth/reset-password": () => jsonResponse({ reset: true }) });
      const user = userEvent.setup();
      renderAt("/reset-password");

      const code = await screen.findByLabelText("Reset code");
      await user.click(code);
      await user.paste("https://cms.acme.test/reset-password?token=pasted_456");
      expect(code).toHaveValue("pasted_456");
      await user.type(screen.getByLabelText("New password"), "correct-horse-9");
      await user.type(screen.getByLabelText("Confirm new password"), "correct-horse-9");
      await user.click(screen.getByRole("button", { name: "Update password" }));

      expect(await screen.findByRole("heading", { name: "Password updated" })).toBeInTheDocument();
      expect(api.posts("/admin-api/v1/auth/reset-password")[0]?.body).toEqual({ token: "pasted_456", newPassword: "correct-horse-9" });
    });

    it("offers a new link when the token has expired", async () => {
      stubApi(
        {},
        {
          "POST /admin-api/v1/auth/reset-password": () =>
            jsonResponse({ error: { code: "expired_reset_token", message: "password reset token has expired; please request a new one" } }, 400),
        },
      );
      const user = userEvent.setup();
      renderAt("/reset-password?token=old");
      await user.type(await screen.findByLabelText("New password"), "correct-horse-9");
      await user.type(screen.getByLabelText("Confirm new password"), "correct-horse-9");
      await user.click(screen.getByRole("button", { name: "Update password" }));

      expect(await screen.findByText("This reset link has expired")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Request a new reset link" })).toHaveAttribute("href", "/forgot-password");
      expect(screen.queryByRole("heading", { name: "Password updated" })).not.toBeInTheDocument();
    });

    it("names an invalid or already used token", async () => {
      stubApi(
        {},
        {
          "POST /admin-api/v1/auth/reset-password": () =>
            jsonResponse({ error: { code: "invalid_reset_token", message: "password reset token is invalid or has already been used" } }, 400),
        },
      );
      const user = userEvent.setup();
      renderAt("/reset-password?token=used");
      await user.type(await screen.findByLabelText("New password"), "correct-horse-9");
      await user.type(screen.getByLabelText("Confirm new password"), "correct-horse-9");
      await user.click(screen.getByRole("button", { name: "Update password" }));
      expect(await screen.findByText("This reset link isn't valid")).toBeInTheDocument();
    });
  });

  it("extracts tokens from reset links and leaves bare codes alone", () => {
    expect(extractLinkToken(" https://cms.acme.test/admin/reset-password?token=abc%2Bdef ")).toBe("abc+def");
    expect(extractLinkToken("plain-code")).toBe("plain-code");
    expect(extractLinkToken("")).toBe("");
  });
});
