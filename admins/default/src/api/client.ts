import type { APIErrorEnvelope, ValidationIssue } from "./types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;
  readonly applied: boolean;
  readonly issues: ValidationIssue[];
  readonly details?: Record<string, unknown>;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    retryable?: boolean;
    applied?: boolean;
    issues?: ValidationIssue[];
    details?: Record<string, unknown>;
  }) {
    super(params.message || params.code);
    this.name = "ApiError";
    this.status = params.status;
    this.code = params.code;
    this.retryable = Boolean(params.retryable);
    this.applied = Boolean(params.applied);
    this.issues = params.issues ?? [];
    this.details = params.details;
  }
}

export function issuesByField(err: unknown): Record<string, ValidationIssue[]> {
  const map: Record<string, ValidationIssue[]> = {};
  if (!(err instanceof ApiError)) return map;
  for (const issue of err.issues) {
    const key = issue.field?.trim() || "_form";
    const list = map[key] ?? [];
    list.push(issue);
    map[key] = list;
  }
  return map;
}

export function isStepUpRequired(err: unknown): boolean {
  return err instanceof ApiError && err.status === 403 && err.code === "step_up_mfa_required";
}

export function isMfaEnrollmentRequired(err: unknown): boolean {
  return err instanceof ApiError && err.status === 403 && err.code === "mfa_enrollment_required";
}

export interface ApiFetchOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  idempotencyKey?: string;
  ifSchemaFingerprint?: string;
  ifSchemaFingerprintMode?: "compatible" | "exact";
  ifMatch?: string;
  nullSemantics?: "clear" | "ignore";
  responseType?: "json" | "text" | "blob";
  skipAuthRefresh?: boolean;
  signal?: AbortSignal;
}

const NO_REFRESH_PATHS = [
  "/admin-api/v1/auth/login",
  "/admin-api/v1/auth/setup",
  "/admin-api/v1/auth/refresh",
  "/admin-api/v1/auth/mfa/verify",
  "/admin-api/v1/invitations/accept",
];

let refreshInFlight: Promise<boolean> | null = null;
const sessionExpiredListeners = new Set<() => void>();

export function subscribeSessionExpired(listener: () => void): () => void {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

function notifySessionExpired(): void {
  for (const listener of sessionExpiredListeners) {
    try {
      listener();
    } catch {
      // Listener errors must never mask the API error.
    }
  }
}

async function performSingleFlightRefresh(): Promise<boolean> {
  if (refreshInFlight) {
    return refreshInFlight;
  }
  refreshInFlight = (async () => {
    try {
      const resp = await fetch("/admin-api/v1/auth/refresh", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: "{}",
      });
      return resp.ok;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

export function resetRefreshFlightForTests(): void {
  refreshInFlight = null;
}

function shouldAttemptRefresh(path: string, options: ApiFetchOptions): boolean {
  if (options.skipAuthRefresh) return false;
  if (!path.startsWith("/admin-api/")) return false;
  const cleanPath = path.split("?")[0] ?? path;
  return !NO_REFRESH_PATHS.includes(cleanPath);
}

async function parseErrorResponse(resp: Response): Promise<ApiError> {
  let rawText = "";
  try {
    rawText = await resp.text();
  } catch {
    return new ApiError({
      status: resp.status,
      code: "network_error",
      message: resp.statusText || `Request failed with status ${resp.status}`,
      retryable: resp.status >= 500,
    });
  }

  if (rawText) {
    try {
      const parsed = JSON.parse(rawText) as Partial<APIErrorEnvelope>;
      if (parsed && typeof parsed === "object" && parsed.error && typeof parsed.error === "object") {
        const e = parsed.error;
        return new ApiError({
          status: resp.status,
          code: e.code || `http_${resp.status}`,
          message: e.message || resp.statusText || "Request failed",
          retryable: Boolean(e.retryable),
          applied: Boolean(e.applied),
          issues: Array.isArray(e.issues) ? e.issues : [],
          details: e.details,
        });
      }
    } catch {
      // Fall through to plain-text error
    }
  }

  // A non-JSON body (a proxy's HTML page, a plain-text panic) is never a message for people; the
  // translator in lib/errors words these by status instead.
  return new ApiError({
    status: resp.status,
    code: `http_${resp.status}`,
    message: resp.statusText || `Request failed with status ${resp.status}`,
    retryable: resp.status >= 500,
  });
}

/** The request never reached the server (offline, DNS, CORS, connection reset). Aborts pass through. */
async function send(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(path, init);
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError({
      status: 0,
      code: "network_error",
      message: "We couldn't reach the CMS right now. Check your connection and try again.",
      retryable: true,
    });
  }
}

function buildRequestInit(options: ApiFetchOptions): RequestInit {
  const headers = new Headers(options.headers);
  if (!headers.has("Accept")) {
    headers.set("Accept", options.responseType === "text" ? "text/plain, text/markdown, */*" : "application/json");
  }
  if (options.idempotencyKey) {
    headers.set("Idempotency-Key", options.idempotencyKey);
  }
  if (options.ifSchemaFingerprint) {
    headers.set("If-Schema-Fingerprint", options.ifSchemaFingerprint);
  }
  if (options.ifSchemaFingerprintMode) {
    headers.set("If-Schema-Fingerprint-Mode", options.ifSchemaFingerprintMode);
  }
  if (options.ifMatch) {
    headers.set("If-Match", options.ifMatch);
  }
  if (options.nullSemantics) {
    headers.set("X-Null-Semantics", options.nullSemantics);
  }

  let body: BodyInit | undefined;
  if (options.body !== undefined) {
    if (
      options.body instanceof FormData ||
      options.body instanceof Blob ||
      options.body instanceof ArrayBuffer ||
      typeof options.body === "string"
    ) {
      body = options.body;
    } else {
      if (!headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }
      body = JSON.stringify(options.body);
    }
  }

  return {
    method: options.method ?? "GET",
    credentials: "same-origin",
    headers,
    body,
    signal: options.signal,
  };
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const init = buildRequestInit(options);
  let resp = await send(path, init);

  if (resp.status === 401 && shouldAttemptRefresh(path, options)) {
    const refreshed = await performSingleFlightRefresh();
    if (refreshed) {
      resp = await send(path, init);
    }
    if (resp.status === 401) {
      notifySessionExpired();
    }
  }

  if (!resp.ok) {
    throw await parseErrorResponse(resp);
  }

  if (resp.status === 204) {
    return undefined as T;
  }

  if (options.responseType === "text") {
    return (await resp.text()) as T;
  }
  if (options.responseType === "blob") {
    return (await resp.blob()) as T;
  }

  const text = await resp.text();
  if (!text) {
    return undefined as T;
  }
  return JSON.parse(text) as T;
}
