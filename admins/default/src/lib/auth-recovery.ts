import { ApiError } from "@/api/client";
import { authApi } from "@/api/endpoints";

/**
 * The public sign-in bootstrap (`GET /admin-api/v1/auth/status`), shared by the sign-in, password
 * reset and Team screens so they read one cache entry. A failed read resolves to `null` (unknown).
 */
export const authStatusQuery = {
  queryKey: ["auth", "status"] as const,
  queryFn: async () => {
    try {
      return await authApi.status();
    } catch {
      return null;
    }
  },
  retry: false,
  staleTime: 60_000,
};

/** New passwords chosen through a reset must be at least this long. */
export const RESET_PASSWORD_MIN_LENGTH = 10;

/**
 * Pulls the token out of a pasted link (`…/reset-password?token=abc`) or returns the pasted code
 * as is. Used for invitation links and password reset links alike.
 */
export function extractLinkToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  if (trimmed.includes("token=")) {
    try {
      const parsed = new URL(trimmed, "https://overtcms.local");
      const fromQuery = parsed.searchParams.get("token")?.trim();
      if (fromQuery) return fromQuery;
    } catch {
      const match = trimmed.match(/[?&]token=([^&#\s]+)/i);
      if (match?.[1]) {
        try {
          return decodeURIComponent(match[1]).trim();
        } catch {
          return match[1].trim();
        }
      }
    }
  }

  return trimmed;
}

/** True when a reset token was rejected because it is expired, used or unknown. */
export function resetTokenProblem(err: unknown): "expired" | "invalid" | null {
  if (!(err instanceof ApiError)) return null;
  if (err.code === "expired_reset_token") return "expired";
  if (err.code === "invalid_reset_token") return "invalid";
  return null;
}

/** Email isn't set up on this server, so reset links can't be sent. */
export const isEmailUnavailable = (err: unknown) =>
  err instanceof ApiError && (err.code === "smtp_not_configured" || err.code === "smtp_send_failed");
