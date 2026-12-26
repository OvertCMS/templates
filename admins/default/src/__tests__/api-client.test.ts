import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  apiFetch,
  isMfaEnrollmentRequired,
  isStepUpRequired,
  issuesByField,
  resetRefreshFlightForTests,
  subscribeSessionExpired,
} from "@/api/client";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("ApiError & helpers", () => {
  it("groups validation issues by field and falls back to _form", () => {
    const err = new ApiError({
      status: 422,
      code: "validation_error",
      message: "validation failed",
      issues: [
        { field: "email", label: "Email", code: "invalid_email", message: "invalid email address" },
        {
          field: "password",
          label: "Password",
          code: "min_length",
          message: "password must be at least 8 characters",
          instruction: "Use a passphrase",
        },
        { code: "general", message: "missing context" },
      ],
    });

    const grouped = issuesByField(err);
    expect(grouped.email).toHaveLength(1);
    expect(grouped.email?.[0]?.message).toBe("invalid email address");
    expect(grouped.password?.[0]?.instruction).toBe("Use a passphrase");
    expect(grouped._form?.[0]?.code).toBe("general");
  });

  it("detects step_up_mfa_required and mfa_enrollment_required accurately", () => {
    const stepUp = new ApiError({ status: 403, code: "step_up_mfa_required", message: "step up" });
    const enroll = new ApiError({ status: 403, code: "mfa_enrollment_required", message: "enroll" });
    const other = new ApiError({ status: 403, code: "forbidden", message: "nope" });

    expect(isStepUpRequired(stepUp)).toBe(true);
    expect(isStepUpRequired(enroll)).toBe(false);
    expect(isStepUpRequired(other)).toBe(false);
    expect(isMfaEnrollmentRequired(enroll)).toBe(true);
    expect(isMfaEnrollmentRequired(stepUp)).toBe(false);
  });
});

describe("apiFetch", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    resetRefreshFlightForTests();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("parses canonical Core ErrorEnvelope into ApiError with issues", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          error: {
            code: "validation_error",
            message: "site update validation failed",
            retryable: false,
            applied: false,
            issues: [
              {
                field: "instruction",
                label: "Site Instruction",
                code: "max_length",
                message: "site instruction must be at most 8000 characters",
                instruction: "Keep site instructions concise.",
              },
            ],
          },
        },
        422,
      ),
    );

    await expect(
      apiFetch("/admin-api/v1/sites/default", { method: "PATCH", body: { instruction: "x" } }),
    ).rejects.toMatchObject({
      name: "ApiError",
      status: 422,
      code: "validation_error",
      applied: false,
      retryable: false,
      issues: [
        {
          field: "instruction",
          code: "max_length",
          instruction: "Keep site instructions concise.",
        },
      ],
    });
  });

  it("performs single-flight refresh on concurrent 401 responses and retries both requests", async () => {
    let refreshCount = 0;
    let sitesCalls = 0;
    let orgCalls = 0;

    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();

      if (url === "/admin-api/v1/auth/refresh") {
        refreshCount += 1;
        await new Promise((r) => setTimeout(r, 15));
        return jsonResponse({ accessToken: "new-token" }, 200);
      }

      if (url === "/admin-api/v1/sites") {
        sitesCalls += 1;
        if (sitesCalls === 1) {
          return jsonResponse({ error: { code: "invalid_token", message: "expired" } }, 401);
        }
        return jsonResponse({ sites: [{ slug: "default" }] }, 200);
      }

      if (url === "/admin-api/v1/organization") {
        orgCalls += 1;
        if (orgCalls === 1) {
          return jsonResponse({ error: { code: "invalid_token", message: "expired" } }, 401);
        }
        return jsonResponse({ organization: { slug: "default" } }, 200);
      }

      return jsonResponse({}, 404);
    });

    const [sitesRes, orgRes] = await Promise.all([
      apiFetch<{ sites: Array<{ slug: string }> }>("/admin-api/v1/sites"),
      apiFetch<{ organization: { slug: string } }>("/admin-api/v1/organization"),
    ]);

    expect(refreshCount).toBe(1);
    expect(sitesCalls).toBe(2);
    expect(orgCalls).toBe(2);
    expect(sitesRes.sites[0]?.slug).toBe("default");
    expect(orgRes.organization.slug).toBe("default");
  });

  it("does not attempt token refresh on /admin-api/v1/auth/login 401", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: { code: "invalid_credentials", message: "invalid email or password" } }, 401),
    );

    await expect(
      apiFetch("/admin-api/v1/auth/login", { method: "POST", body: { email: "a@b.com", password: "wrong" } }),
    ).rejects.toMatchObject({ status: 401, code: "invalid_credentials" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("notifies session-expired subscribers when refresh fails after a 401, and skips login 401s", async () => {
    const onExpired = vi.fn();
    const unsub = subscribeSessionExpired(onExpired);
    try {
      fetchMock.mockImplementation(async (input) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url === "/admin-api/v1/auth/refresh") {
          return jsonResponse({ error: { code: "session_expired", message: "expired" } }, 401);
        }
        return jsonResponse({ error: { code: "invalid_token", message: "expired" } }, 401);
      });

      await expect(apiFetch("/admin-api/v1/sites")).rejects.toMatchObject({ status: 401 });
      expect(onExpired).toHaveBeenCalledTimes(1);

      onExpired.mockClear();
      await expect(
        apiFetch("/admin-api/v1/auth/login", { method: "POST", body: { email: "a@b.com", password: "wrong" } }),
      ).rejects.toMatchObject({ status: 401 });
      expect(onExpired).not.toHaveBeenCalled();
    } finally {
      unsub();
    }
  });

  it("sends Idempotency-Key, If-Schema-Fingerprint, If-Match, and same-origin credentials", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }, 200));

    await apiFetch("/admin-api/v1/sites/default/collections/posts/entries", {
      method: "POST",
      body: { data: { title: "Hello" } },
      idempotencyKey: "idem-123",
      ifSchemaFingerprint: "fp-abc",
      ifSchemaFingerprintMode: "exact",
      ifMatch: '"etag-1"',
    });

    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(init?.credentials).toBe("same-origin");
    const headers = init?.headers as Headers;
    expect(headers.get("Idempotency-Key")).toBe("idem-123");
    expect(headers.get("If-Schema-Fingerprint")).toBe("fp-abc");
    expect(headers.get("If-Schema-Fingerprint-Mode")).toBe("exact");
    expect(headers.get("If-Match")).toBe('"etag-1"');
    expect(headers.get("Content-Type")).toBe("application/json");
  });
});
