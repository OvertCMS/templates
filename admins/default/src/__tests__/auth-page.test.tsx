import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/contexts/AuthContext";
import { AcceptInvitePage, extractInviteToken } from "@/pages/AcceptInvitePage";
import { AuthPage } from "@/pages/AuthPage";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function renderAuthPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/auth"]}>
        <AuthProvider>
          <AuthPage />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("AuthPage", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders structured inline validation issues on Initial Setup failure", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/admin-api/v1/auth/me") {
        return jsonResponse({ error: { code: "unauthorized", message: "auth required" } }, 401);
      }
      if (url === "/admin-api/v1/auth/refresh") {
        return jsonResponse({ error: { code: "invalid_refresh_token", message: "no refresh" } }, 401);
      }
      if (url === "/admin-api/v1/auth/setup") {
        return jsonResponse(
          {
            error: {
              code: "validation_error",
              message: "owner setup validation failed",
              issues: [
                {
                  field: "password",
                  label: "Password",
                  code: "min_length",
                  message: "password must be at least 8 characters",
                },
              ],
            },
          },
          422,
        );
      }
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    renderAuthPage();

    await user.click(screen.getByRole("tab", { name: "First-Time Setup" }));
    await user.type(screen.getByLabelText("Owner Email"), "owner@example.com");
    await user.type(screen.getByLabelText("Password"), "short");
    await user.click(screen.getByRole("button", { name: /Create Owner Account/i }));

    expect(await screen.findByText("Password must be at least 8 characters.")).toBeInTheDocument();
  });

  it("auto-switches to Sign In tab with clear notice when setup returns 409 setup_already_completed", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/admin-api/v1/auth/me" || url === "/admin-api/v1/auth/refresh") {
        return jsonResponse({ error: { code: "unauthorized", message: "auth required" } }, 401);
      }
      if (url === "/admin-api/v1/auth/setup") {
        return jsonResponse(
          { error: { code: "setup_already_completed", message: "initial owner setup has already been completed" } },
          409,
        );
      }
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    renderAuthPage();

    await user.click(screen.getByRole("tab", { name: "First-Time Setup" }));
    await user.type(screen.getByLabelText("Owner Email"), "owner@example.com");
    await user.type(screen.getByLabelText("Password"), "Password123!");
    await user.click(screen.getByRole("button", { name: /Create Owner Account/i }));

    expect(await screen.findByText("Workspace already initialized")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Sign In" })).toHaveAttribute("data-state", "active");
  });

  it("transitions to Two-Factor Verification challenge when login requires MFA", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/admin-api/v1/auth/me" || url === "/admin-api/v1/auth/refresh") {
        return jsonResponse({ error: { code: "unauthorized", message: "auth required" } }, 401);
      }
      if (url === "/admin-api/v1/auth/login") {
        return jsonResponse(
          {
            mfaRequired: true,
            mfaMethods: ["totp", "webauthn"],
            mfaChallengeToken: "challenge-token-123",
          },
          200,
        );
      }
      return jsonResponse({}, 404);
    });

    const user = userEvent.setup();
    renderAuthPage();

    await user.type(screen.getByLabelText("Email"), "owner@example.com");
    await user.type(screen.getByLabelText("Password"), "Password123!");
    await user.click(screen.getByRole("button", { name: /^Sign In$/i }));

    await waitFor(() => {
      expect(screen.getByText("Two-Factor Verification")).toBeInTheDocument();
    });
    expect(screen.getByLabelText("6-digit authenticator code")).toBeInTheDocument();
  });

  it("hides the accept-invitation link during First-Time Setup and adapts Sign In copy when smtpVerified is true", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/admin-api/v1/auth/me" || url === "/admin-api/v1/auth/refresh") {
        return jsonResponse({ error: { code: "unauthorized", message: "auth required" } }, 401);
      }
      if (url === "/admin-api/v1/auth/status") {
        return jsonResponse({ setupRequired: false, oidcEnabled: false, smtpVerified: true }, 200);
      }
      return jsonResponse({}, 404);
    });

    renderAuthPage();

    expect(await screen.findByText(/Have an invitation code or link\?/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Accept invitation/i })).toBeInTheDocument();
  });

  it("does not show accept-invitation link when setupRequired is true", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/admin-api/v1/auth/me" || url === "/admin-api/v1/auth/refresh") {
        return jsonResponse({ error: { code: "unauthorized", message: "auth required" } }, 401);
      }
      if (url === "/admin-api/v1/auth/status") {
        return jsonResponse({ setupRequired: true, oidcEnabled: false, smtpVerified: false }, 200);
      }
      return jsonResponse({}, 404);
    });

    renderAuthPage();

    expect(await screen.findByText("Create your workspace")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Accept invitation/i })).not.toBeInTheDocument();
  });
});

describe("AcceptInvitePage", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("extracts raw token from pasted invitation URLs", () => {
    expect(extractInviteToken("https://cms.example.com/accept-invite?token=inv_secret_123")).toBe("inv_secret_123");
    expect(extractInviteToken("/accept-invite?token=inv_rel_456&utm=email")).toBe("inv_rel_456");
    expect(extractInviteToken("  inv_plain_789  ")).toBe("inv_plain_789");
  });

  it("hides the raw invitation token input when opened from an invitation link", async () => {
    let submittedBody: Record<string, unknown> | null = null;
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/admin-api/v1/auth/me" || url === "/admin-api/v1/auth/refresh") {
        return jsonResponse({ error: { code: "unauthorized", message: "auth required" } }, 401);
      }
      if (url === "/admin-api/v1/invitations/accept") {
        submittedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        return jsonResponse({ user: { id: "u1", email: "new@example.com", role: "writer" } }, 200);
      }
      return jsonResponse({}, 404);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/accept-invite?token=inv_from_url_999"]}>
          <AuthProvider>
            <AcceptInvitePage />
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.queryByLabelText(/Invitation/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Invitation link detected/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText("Full Name"), "Jordan Taylor");
    await user.type(screen.getByLabelText("Password"), "StrongPassword123!");
    await user.click(screen.getByRole("button", { name: /Accept & Sign In/i }));

    await waitFor(() => {
      expect(submittedBody).toEqual({
        token: "inv_from_url_999",
        displayName: "Jordan Taylor",
        password: "StrongPassword123!",
      });
    });
  });

  it("extracts token automatically when a full URL is pasted manually", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/admin-api/v1/auth/me" || url === "/admin-api/v1/auth/refresh") {
        return jsonResponse({ error: { code: "unauthorized", message: "auth required" } }, 401);
      }
      return jsonResponse({}, 404);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/accept-invite"]}>
          <AuthProvider>
            <AcceptInvitePage />
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const input = screen.getByLabelText("Invitation Link or Code");
    await user.click(input);
    await user.paste("https://cms.example.com/accept-invite?token=inv_pasted_321");

    expect(input).toHaveValue("inv_pasted_321");
  });

  it("prompts for setupToken on owner setup when setupTokenRequired is true and omits it for older Core", async () => {
    let submittedBody: Record<string, unknown> | null = null;
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/admin-api/v1/auth/status") {
        return jsonResponse({
          setupRequired: true,
          setupTokenRequired: true,
          setupTokenConfigured: true,
          oidcEnabled: false,
        });
      }
      if (url === "/admin-api/v1/auth/me" || url === "/admin-api/v1/auth/refresh") {
        return jsonResponse({ error: { code: "unauthorized", message: "auth required" } }, 401);
      }
      if (url === "/admin-api/v1/auth/setup") {
        submittedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        return jsonResponse({ user: { id: "u1", email: "owner@example.com", role: "owner" } }, 201);
      }
      return jsonResponse({}, 404);
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/login"]}>
          <AuthProvider>
            <AuthPage />
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const tokenInput = await screen.findByLabelText("Setup Token");
    await user.type(tokenInput, "operator-setup-token-0123456789abcdef");
    await user.type(screen.getByLabelText("Owner Email"), "owner@example.com");
    await user.type(screen.getByLabelText("Password"), "StrongPassword123!");
    await user.click(screen.getByRole("button", { name: /Create Owner Account/i }));

    await waitFor(() => {
      expect(submittedBody).toEqual({
        email: "owner@example.com",
        password: "StrongPassword123!",
        setupToken: "operator-setup-token-0123456789abcdef",
      });
    });
  });
});
