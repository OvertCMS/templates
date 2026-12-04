import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiFetch } from "@/api/client";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { FieldError, FormErrorBanner } from "@/components/FormErrorBanner";
import { StepUpMfaProvider } from "@/components/StepUpMfaDialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import { SiteProvider } from "@/contexts/SiteContext";
import {
  deliveryProblem,
  ENTRY_CONFLICT_MESSAGE,
  errorMessage,
  isCancelled,
  isTechnical,
  issueMessage,
  jsonErrorMessage,
  NETWORK_MESSAGE,
  plainText,
  SCHEMA_CHANGED_MESSAGE,
  SERVER_MESSAGE,
  smtpProblem,
  UNAVAILABLE_MESSAGE,
} from "@/lib/errors";
import { TeamPage } from "@/pages/TeamPage";

const api = (status: number, code: string, message = code, extra: Partial<ConstructorParameters<typeof ApiError>[0]> = {}) =>
  new ApiError({ status, code, message, ...extra });

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("errorMessage", () => {
  it("words sign-in and MFA codes, including the names used elsewhere for them", () => {
    expect(errorMessage(api(401, "invalid_credentials", "invalid email or password"))).toBe("Incorrect email or password.");
    expect(errorMessage(api(403, "user_disabled"))).toMatch(/^This account is disabled/);
    expect(errorMessage(api(403, "account_disabled"))).toMatch(/^This account is disabled/);
    expect(errorMessage(api(429, "rate_limited", "too many login attempts; retry after 60 seconds"))).toBe("Too many attempts. Wait a moment, then try again.");
    expect(errorMessage(api(401, "invalid_totp_code"))).toMatch(/That code didn't work/);
    expect(errorMessage(api(401, "invalid_mfa_code"))).toMatch(/That code didn't work/);
    expect(errorMessage(api(403, "step_up_mfa_required"))).toBe("Confirm it's you with two-factor authentication to continue.");
    expect(errorMessage(api(403, "mfa_enrollment_required"))).toMatch(/Account & Security/);
    expect(errorMessage(api(400, "invalid_reset_token"))).toMatch(/isn't valid or was already used/);
    expect(errorMessage(api(400, "password_reset_expired"))).toMatch(/has expired/);
    expect(errorMessage(api(503, "smtp_not_configured", "password reset via email requires a verified SMTP server"))).toMatch(/^Email isn't set up/);
    expect(errorMessage(api(400, "oidc_only_user"))).toMatch(/single sign-on/);
    expect(errorMessage(api(401, "session_expired"))).toBe("Your session ended. Sign in again to continue.");
    expect(errorMessage(api(401, "invalid_token"))).toBe("Your session ended. Sign in again to continue.");
    expect(errorMessage(api(400, "invalid_password"))).toMatch(/visible character/);
    expect(errorMessage(api(403, "oidc_domain_not_allowed"))).toMatch(/email domain isn't allowed/);
    expect(errorMessage(api(403, "oidc_provisioning_disabled"))).toMatch(/invite you first/);
    expect(errorMessage(api(409, "locale_in_use"))).toMatch(/entries still use it/);
    expect(errorMessage(api(503, "transient_db_conflict"))).toMatch(/busy updating/);
  });

  it("explains edit conflicts in the words the editor uses", () => {
    expect(errorMessage(api(409, "version_conflict", 'entry "ent-1" was modified concurrently'))).toBe(ENTRY_CONFLICT_MESSAGE);
    expect(errorMessage(api(412, "etag_mismatch"))).toBe(
      "Someone else updated this entry while you were editing. Reload to see the latest version before saving.",
    );
    expect(errorMessage(api(409, "schema_version_conflict", 'post type "posts" was concurrently modified'))).toBe(SCHEMA_CHANGED_MESSAGE);
    expect(errorMessage(api(409, "schema_fingerprint_mismatch"))).toBe("This collection's schema changed recently. Refresh the page and try again.");
    expect(errorMessage(api(409, "slug_already_exists"))).toBe("That slug is already used. Choose a different one.");
    expect(errorMessage(api(409, "live_takedown_confirmation_required", "taking down a published entry requires confirmUnpublish: true"))).not.toMatch(
      /confirmUnpublish/,
    );
    expect(errorMessage(api(409, "breaking_schema_change_confirmation_required", "pass confirmBreakingChange: true to apply"))).not.toMatch(
      /confirmBreakingChange/,
    );
  });

  it("summarises validation failures and keeps field messages readable", () => {
    const e = api(422, "validation_error", "entry validation failed", {
      issues: [{ field: "title", code: "min_length", message: "must be at least 5 characters" }],
    });
    expect(errorMessage(e)).toBe("Check the highlighted fields.");
    expect(issueMessage({ code: "min_length", message: "must be at least 5 characters" })).toBe("Must be at least 5 characters.");
    expect(issueMessage({ code: "invalid_json", message: "json: cannot unmarshal string into Go value of type int" })).toBe("Invalid json.");
    expect(issueMessage({ code: "", message: "sql: no rows" })).toBe("Check this value.");
  });

  it("words media, import and webhook failures", () => {
    expect(errorMessage(api(413, "media_too_large", "file exceeds 52428800 bytes"))).toBe("That file is too large to upload.");
    expect(errorMessage(api(415, "media_unsupported_type", "unsupported mime type application/x-msdownload"))).toBe("That file type isn't supported here.");
    expect(errorMessage(api(400, "import_read_error", "bufio.Scanner: token too long"))).toMatch(/NDJSON export/);
    expect(errorMessage(api(400, "webhook_ssrf_blocked", "destination resolves to private address 10.0.0.4"))).toBe(
      "That webhook address isn't allowed. Use a public HTTPS URL.",
    );
  });

  it("never shows network failures, server errors, status codes or plumbing text", () => {
    expect(errorMessage(api(0, "network_error", "TypeError: Failed to fetch"))).toBe(NETWORK_MESSAGE);
    expect(errorMessage(new TypeError("Failed to fetch"))).toBe(NETWORK_MESSAGE);
    expect(errorMessage(new TypeError("Load failed"))).toBe(NETWORK_MESSAGE);
    expect(errorMessage(new DOMException("The operation was aborted.", "AbortError"))).toBe("That took too long to finish. Try again in a moment.");
    expect(errorMessage(api(500, "internal_error", "sql: database is locked"))).toBe(SERVER_MESSAGE);
    expect(errorMessage(api(502, "http_502", "Bad Gateway"))).toBe(UNAVAILABLE_MESSAGE);
    expect(errorMessage(api(500, "http_panic_recovered", "runtime error: invalid memory address or nil pointer dereference"))).toBe(SERVER_MESSAGE);
    expect(errorMessage(api(400, "brand_new_code", "json: cannot unmarshal object into Go struct field"))).toBe(
      "That didn't work. Check what you entered and try again.",
    );
    expect(errorMessage(api(404, "http_404", "Not Found"))).toBe("We couldn't find that. It may have been moved or deleted.");
    expect(errorMessage(new Error("Unexpected token < in JSON at position 0"), "Couldn't load the library")).toBe("Couldn't load the library");
    expect(errorMessage(undefined)).toBe(SERVER_MESSAGE);
  });

  it("keeps a plain server sentence for codes it doesn't know", () => {
    expect(errorMessage(api(403, "forbidden", "only owners can delete a site"))).toBe("Only owners can delete a site.");
    expect(errorMessage(api(409, "something_new", "this collection is locked; try again later"))).toBe("This collection is locked. Try again later.");
  });

  it("explains seat_limit_reached cleanly with and without maxUsers", () => {
    expect(errorMessage(api(403, "seat_limit_reached", "raw", { details: { maxUsers: 5 } }))).toBe(
      "You've used all 5 team seats on this plan. Disable an inactive member or upgrade your plan to add more people.",
    );
    expect(errorMessage(api(403, "seat_limit_reached", "raw"))).toBe(
      "You've reached the team seat limit for this workspace. Disable an inactive member or upgrade your plan to add more people.",
    );
  });
});

describe("helpers", () => {
  it("spots plumbing text", () => {
    for (const s of ["Failed to fetch", "dial tcp 127.0.0.1:587: connect: connection refused", "x509: certificate signed by unknown authority", "<!DOCTYPE html><html>", "HTTP/1.1 502 Bad Gateway"]) {
      expect(isTechnical(s)).toBe(true);
    }
    expect(plainText("this entry is archived")).toBe("This entry is archived.");
  });

  it("points at where JSON broke without the engine's wording", () => {
    let err: unknown;
    try {
      JSON.parse('{"a": 1,}');
    } catch (e) {
      err = e;
    }
    expect(jsonErrorMessage(err)).toMatch(/^That isn't valid JSON( near (character \d+|line \d+, column \d+))?\. Check for a missing comma, quote or bracket\.$/);
    expect(jsonErrorMessage(new SyntaxError("JSON.parse: expected double-quoted property name at line 3 column 5 of the JSON data"))).toBe(
      "That isn't valid JSON near line 3, column 5. Check for a missing comma, quote or bracket.",
    );
  });

  it("turns SMTP replies and webhook responses into hints", () => {
    expect(smtpProblem("535 5.7.8 Username and Password not accepted")).toMatch(/rejected the username or password/);
    expect(smtpProblem("dial tcp: lookup smtp.example.test on 1.1.1.1:53: no such host")).toMatch(/couldn't connect to the mail server/);
    expect(smtpProblem("tls: first record does not look like a TLS handshake")).toMatch(/secure connection/);
    expect(smtpProblem("550 5.7.1 Sender address rejected: not owned by user")).toMatch(/sender address/);
    expect(smtpProblem(undefined)).toMatch(/Check the host, port, username and password/);
    expect(deliveryProblem('Post "https://hooks.example.test": context deadline exceeded')).toMatch(/took too long/);
    expect(deliveryProblem("endpoint responded 401")).toMatch(/signing secret/);
    expect(deliveryProblem("endpoint responded 503")).toMatch(/server error/);
  });

  it("recognises a cancelled step-up prompt", () => {
    expect(isCancelled(api(403, "step_up_cancelled"))).toBe(true);
    expect(isCancelled(api(403, "step_up_mfa_required"))).toBe(false);
  });
});

describe("apiFetch", () => {
  it("turns a request that never reaches the server into a connection error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    const err = await apiFetch("/admin-api/v1/users").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(0);
    expect((err as ApiError).code).toBe("network_error");
    expect(errorMessage(err)).toBe(NETWORK_MESSAGE);
  });

  it("never carries an HTML error page into the message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<!DOCTYPE html><html><body><h1>502 Bad Gateway</h1>nginx</body></html>", { status: 502, statusText: "Bad Gateway" })),
    );
    const err = (await apiFetch("/admin-api/v1/users").catch((e: unknown) => e)) as ApiError;
    expect(err.message).not.toMatch(/<html|nginx/);
    expect(errorMessage(err)).toBe(UNAVAILABLE_MESSAGE);
  });

  it("lets aborts through untouched", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new DOMException("aborted", "AbortError"))));
    const err = await apiFetch("/admin-api/v1/users").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DOMException);
  });
});

describe("error UI", () => {
  it("FormErrorBanner shows the plain sentence, not the server's raw text", () => {
    render(<FormErrorBanner error={api(500, "internal_error", "failed to query: pq: relation \"entries\" does not exist")} title="Couldn't save" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't save");
    expect(screen.getByRole("alert")).toHaveTextContent(SERVER_MESSAGE);
    expect(screen.getByRole("alert")).not.toHaveTextContent(/pq:|relation/);
  });

  it("FieldError drops technical instructions", () => {
    render(<FieldError issues={[{ field: "body", code: "invalid_html", message: "contains a disallowed tag", instruction: "json: cannot unmarshal" }]} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Contains a disallowed tag.");
    expect(screen.getByRole("alert")).not.toHaveTextContent(/json:/);
  });

  it("ErrorBoundary catches a crashing screen and offers a reload without the error text", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    function Boom(): never {
      throw new TypeError("Cannot read properties of undefined (reading 'fields')");
    }
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Something went wrong on this page")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Reload page/ })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Cannot read properties/);
  });

  it("a failed Team list reads as plain words, not a status line", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url === "/admin-api/v1/auth/me") {
          return jsonResponse({
            user: { id: "u-1", organizationId: "o", email: "ada@acme.test", displayName: "Ada", timezone: "UTC", locale: "en", role: "owner", allowedPostTypes: [], status: "active", createdAt: "", updatedAt: "" },
            hasMfaEnabled: true,
          });
        }
        if (url === "/admin-api/v1/users") return new Response("upstream connect error or disconnect/reset before headers", { status: 503 });
        if (url === "/admin-api/v1/sites") return jsonResponse({ sites: [] });
        return jsonResponse({}, 404);
      }),
    );
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <TooltipProvider>
          <MemoryRouter>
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
    expect(await screen.findByText(UNAVAILABLE_MESSAGE)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/upstream connect|503/);
  });
});
