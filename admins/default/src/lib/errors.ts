/*
 * The Admin's single plain-language error translator. Banners, toasts, inline field errors and
 * fallback screens all read errors through here, so people see what happened and what to do next,
 * never raw transport, Go, JSON, SMTP or database text, HTTP status lines or API error codes.
 */
import { ApiError } from "@/api/client";
import type { ValidationIssue } from "@/api/types";

export const NETWORK_MESSAGE = "We couldn't reach the CMS right now. Check your connection and try again.";
export const SERVER_MESSAGE = "Something went wrong on the server. Try again in a moment.";
export const UNAVAILABLE_MESSAGE = "The CMS is temporarily unavailable. Try again in a moment.";
export const SESSION_MESSAGE = "Your session ended. Sign in again to continue.";
const TIMEOUT_MESSAGE = "That took too long to finish. Try again in a moment.";
const REQUEST_MESSAGE = "That didn't work. Check what you entered and try again.";

export const ENTRY_CONFLICT_MESSAGE =
  "Someone else updated this entry while you were editing. Reload to see the latest version before saving.";
export const SCHEMA_CHANGED_MESSAGE = "This collection's schema changed recently. Refresh the page and try again.";

/**
 * Text that comes from the plumbing rather than from us: browser fetch failures, Go and JSON
 * decoder errors, net/smtp, database drivers, TLS, HTTP status lines, HTML error pages, stacks.
 */
const TECHNICAL =
  /failed to fetch|networkerror|network ?error|load failed|network request failed|fetch failed|err_[a-z_]+|dial tcp|lookup [^ ]+ on|no such host|connection (refused|reset)|broken pipe|i\/o timeout|deadline exceeded|context canceled|unexpected eof|\beof\b|econn[a-z]+|enotfound|etimedout|x509|certificate|tls:|json: |cannot unmarshal|invalid character|unexpected end of json|unexpected token|in json at position|sql:|\bpq:|postgres|sqlite|smtp:|net\/smtp|\b5\d\d \d\.\d\.\d\b|docker|caddy|panic|goroutine|stack ?trace|runtime error|nil pointer|http\/\d|status code \d{3}|\bhttp_\d{3}\b|request failed with status|internal server error|bad gateway|gateway time-?out|service unavailable|<!doctype|<html|exception|syntaxerror|typeerror|referenceerror|undefined is not|cannot read propert|\.go:\d+|0x[0-9a-f]{6,}/i;

/** True when a message is plumbing rather than something a person should read. */
export const isTechnical = (s: string | undefined | null) => !!s && TECHNICAL.test(s);

const NETWORKISH = /failed to fetch|networkerror|network ?error|load failed|network request failed|fetch failed|err_internet|err_network|err_connection/i;

/** "must be at least 3 characters" → "Must be at least 3 characters." */
function sentence(s: string): string {
  const t = /^[a-z0-9_]+$/.test(s.trim()) ? s.trim().replace(/_/g, " ") : s.trim();
  if (!t) return t;
  const joined = t.replace(/;\s+([a-z])/g, (_m, c: string) => `. ${c.toUpperCase()}`);
  const first = joined.charAt(0).toUpperCase() + joined.slice(1);
  return /[.!?]$/.test(first) ? first : `${first}.`;
}

/** A server sentence made presentable, or undefined when it is plumbing nobody should read. */
export function plainText(s: string | undefined | null): string | undefined {
  if (!s || !s.trim() || isTechnical(s)) return undefined;
  return sentence(s);
}

const sessionEnded = SESSION_MESSAGE;
const blockedRequest = "Your browser blocked this request for security. Reload the page and try again.";
const tooLarge = "That file is too large to upload.";
const unsupportedType = "That file type isn't supported here.";
const badImport = "That import file couldn't be read. Check that it's an OvertCMS NDJSON export, then try again.";
const slugTaken = "That slug is already used. Choose a different one.";
const valueTaken = "That value is already used by another entry. Choose a different one.";
const sectionOff = "This is turned off in Visibility settings.";

/**
 * Wording per code. Names in the API contract and common aliases share an entry, so a renamed code
 * on the server still reads well here.
 */
const FRIENDLY: Record<string, string | ((e: ApiError) => string)> = {
  // Sign-in, sessions and MFA
  invalid_credentials: "Incorrect email or password.",
  invalid_current_password: "Your current password is incorrect.",
  user_disabled: "This account is disabled. Ask a workspace owner or admin to reactivate it.",
  account_disabled: "This account is disabled. Ask a workspace owner or admin to reactivate it.",
  mfa_required: "Enter the code from your authenticator app to finish signing in.",
  invalid_totp_code: "That code didn't work. Check your authenticator app and try again.",
  invalid_mfa_code: "That code didn't work. Check your authenticator app and try again.",
  invalid_recovery_code: "That recovery code didn't work, or it was already used.",
  invalid_mfa_challenge: "This sign-in attempt expired. Sign in again.",
  invalid_mfa_method: "That verification method isn't available for this account.",
  step_up_mfa_required: "Confirm it's you with two-factor authentication to continue.",
  step_up_cancelled: "Verification was cancelled, so nothing changed.",
  mfa_enrollment_required: "Set up two-factor authentication in Account & Security before doing this.",
  mfa_not_enabled: "Two-factor authentication isn't turned on for this account.",
  totp_enrollment_expired: "That setup session expired. Start setting up your authenticator app again.",
  totp_not_initiated: "That setup session expired. Start setting up your authenticator app again.",
  no_webauthn_credentials: "There are no passkeys on this account yet.",
  webauthn_assertion_failed: "Your passkey couldn't be verified. Try again, or use another sign-in method.",
  webauthn_challenge_missing: "That passkey request expired. Try again.",
  webauthn_registration_failed: "That passkey couldn't be added. Try again.",
  webauthn_credential_exists: "This passkey is already registered on your account.",
  webauthn_credential_not_found: "That passkey is no longer registered on this account.",
  webauthn_cloned_credential: "This passkey was blocked because it looks like a copy. Remove it and add it again.",
  invalid_webauthn_credential: "That passkey couldn't be verified. Try again.",
  invalid_reset_token: "This reset link isn't valid or was already used. Request a new one.",
  password_reset_invalid: "This reset link isn't valid or was already used. Request a new one.",
  expired_reset_token: "This reset link has expired. Request a new one.",
  password_reset_expired: "This reset link has expired. Request a new one.",
  password_auth_not_configured: "This account signs in with single sign-on and has no password.",
  oidc_only_user: "This account signs in with single sign-on and has no password.",
  same_password: "Choose a password you haven't used on this account.",
  invalid_password: "Password must contain at least one visible character (not just spaces).",
  password_too_short: "Password must be at least 8 characters.",
  password_too_long: "That password is too long.",
  smtp_not_configured: "Email isn't set up for this workspace yet. An owner can set it up in Settings.",
  smtp_send_failed: "The email couldn't be sent. Check the email settings in Settings, then try again.",
  smtp_verification_failed: "We couldn't verify the email settings. Check the host, port, username and password.",
  session_expired: sessionEnded,
  invalid_session: sessionEnded,
  session_revoked: sessionEnded,
  invalid_token: sessionEnded,
  invalid_refresh_token: sessionEnded,
  managed_sso_non_refreshable: "Your Admin session ended. Reopen Admin from OvertCMS Cloud to continue.",
  unauthorized: sessionEnded,
  unauth: sessionEnded,
  session_compromised: "For your security we signed you out everywhere. Sign in again to continue.",
  permissions_changed: "Your permissions changed. Reload the page to continue.",
  setup_already_completed: "This workspace is already set up. Sign in instead.",
  setup_required: "This workspace isn't set up yet. Create the owner account first.",
  setup_token_required: "The setup token didn't match. Check OVERTCMS_SETUP_TOKEN on your server and try again.",
  ip_not_allowed: "Signing in isn't allowed from your network. Contact a workspace admin.",
  csrf_origin_mismatch: blockedRequest,
  csrf_origin_missing: blockedRequest,
  csrf_cross_site: blockedRequest,
  origin_missing: blockedRequest,
  origin_not_allowed: blockedRequest,
  oidc_not_configured: "Single sign-on isn't set up for this workspace.",
  oidc_email_unverified: "Your single sign-on account needs a verified email address first.",
  oidc_account_conflict: "This email already belongs to another account. Sign in with your password instead.",
  oidc_domain_not_allowed: "Your email domain isn't allowed for single sign-on in this workspace.",
  oidc_provisioning_disabled: "Automatic sign-in isn't enabled. Ask a workspace admin to invite you first.",
  oidc_verification_failed: "Single sign-on didn't finish. Try signing in again.",
  invalid_oidc_state: "Single sign-on didn't finish. Try signing in again.",
  invalid_oidc_callback: "Single sign-on didn't finish. Try signing in again.",

  // Team and invitations
  invitation_expired: "This invitation has expired. Ask a workspace admin to send a new one.",
  invitation_revoked: "This invitation was cancelled. Ask a workspace admin to send a new one.",
  invitation_not_found: "This invitation no longer exists. Ask a workspace admin to send a new one.",
  invitation_already_accepted: "This invitation has already been used. Sign in instead.",
  invalid_invitation: "This invitation link isn't valid. Check you copied the whole link.",
  user_already_exists: "A member with this email already exists.",
  seat_limit_reached: (e) => {
    const max = typeof e.details?.maxUsers === "number" ? e.details.maxUsers : undefined;
    if (max && max > 0) {
      return `You've used all ${max} team ${max === 1 ? "seat" : "seats"} on this plan. Disable an inactive member or upgrade your plan to add more people.`;
    }
    return "You've reached the team seat limit for this workspace. Disable an inactive member or upgrade your plan to add more people.";
  },
  last_owner_protected: "A workspace needs at least one owner. Make someone else an owner first.",
  self_role_modification_forbidden: "You can't change your own role. Ask another owner.",
  self_mfa_reset_forbidden: "Reset your own two-factor authentication from Account & Security.",
  forbidden: (e) => plainText(e.message) ?? "You don't have permission to do that. Ask a workspace admin.",
  forbidden_not_owner: "Only workspace owners can do that.",
  insufficient_permissions: (e) => plainText(e.message) ?? "You don't have permission to do that. Ask a workspace admin.",
  insufficient_scope: "This key doesn't have permission to do that.",
  post_type_not_allowed: "You don't have access to that collection. Ask a workspace admin.",
  publish_permission_required: "You don't have permission to publish in this collection.",
  publish_scope_required: "You don't have permission to publish in this collection.",

  // Content and schema conflicts
  etag_mismatch: ENTRY_CONFLICT_MESSAGE,
  version_conflict: ENTRY_CONFLICT_MESSAGE,
  precondition_required: "Reload the entry to get its latest version, then save again.",
  schema_fingerprint_mismatch: SCHEMA_CHANGED_MESSAGE,
  schema_version_conflict: SCHEMA_CHANGED_MESSAGE,
  schema_drift_detected: SCHEMA_CHANGED_MESSAGE,
  site_version_conflict: "Site settings changed while you were editing. Refresh the page and try again.",
  site_conflict: "Site settings changed while you were editing. Refresh the page and try again.",
  locale_in_use: "This locale can't be removed while entries still use it.",
  transient_db_conflict: "The workspace was busy updating at the same time. Please try again.",
  breaking_schema_change_confirmation_required: "This change affects existing content. Review what changes, then confirm to apply it.",
  component_in_use: "Other models still use this component. Remove it from them first.",
  post_type_in_use: "Other models still link to this collection. Remove those reference fields first.",
  post_type_already_exists: "A collection with that slug already exists. Choose a different slug.",
  component_already_exists: "A component with that slug already exists. Choose a different slug.",
  singleton_already_exists: "This singleton already has its entry.",
  entry_conflict: "An entry with these details already exists.",
  slug_already_exists: slugTaken,
  slug_conflict: slugTaken,
  unique_violation: valueTaken,
  unique_field_conflict: valueTaken,
  conflict: "That conflicts with a recent change. Refresh the page and try again.",
  entry_trashed: "This entry is in the Trash. Restore it to edit it.",
  live_takedown_confirmation_required: "This entry is live. Confirming removes it from your public site right away.",
  entry_purge_conflict: "This entry changed before it could be deleted. Refresh and try again.",
  reference_in_use: "Other entries still link to this entry.",
  reference_cycle_detected: "These references would loop back on themselves. Remove one of the links.",
  reference_target_not_found: "A linked entry no longer exists. Choose another one.",
  invalid_reference_target: "That entry can't be linked here. Choose one from the allowed collections.",
  invalid_status_transition: "This entry can't do that in its current state. Refresh and try again.",
  invalid_entry_state: "This entry can't do that in its current state. Refresh and try again.",
  publish_disabled: "Publishing is turned off for this collection.",
  capability_disabled: "That isn't turned on for this collection.",
  schedule_in_past: "Choose a time in the future.",
  agent_writes_paused: "Agent writes are paused for this site. Resume them from the banner or the Agents page.",
  idempotency_key_conflict: "That request is already being processed. Wait a moment, then refresh.",
  operation_in_progress: "That request is already being processed. Wait a moment, then refresh.",
  invalid_preview_token: "This preview link has expired. Open a new preview from the editor.",

  // Not found
  not_found: "We couldn't find that. It may have been moved or deleted.",
  entry_not_found: "This entry no longer exists. It may have been deleted.",
  post_type_not_found: "This collection no longer exists.",
  component_not_found: "This component no longer exists.",
  singleton_not_found: "This singleton hasn't been created yet.",
  media_not_found: "That file no longer exists in the media library.",
  user_not_found: "That member no longer exists.",
  site_not_found: "This site no longer exists.",
  redirect_not_found: "That redirect no longer exists.",
  webhook_not_found: "That webhook no longer exists.",
  webhook_delivery_not_found: "That delivery is no longer available.",
  api_key_not_found: "That key no longer exists.",
  version_not_found: "That version is no longer available.",
  operation_not_found: "That operation is no longer available.",

  // Forms
  form_not_found: "This form no longer exists. It may have been deleted.",
  submission_not_found: "This submission no longer exists. It may have been deleted.",
  form_submission_not_found: "This submission no longer exists. It may have been deleted.",
  form_slug_exists: "Another form already uses that form ID. Choose a different one.",

  // Media and uploads
  media_too_large: tooLarge,
  body_too_large: tooLarge,
  payload_too_large: tooLarge,
  media_unsupported_type: unsupportedType,
  unsupported_media_type: unsupportedType,
  media_mime_not_allowed: unsupportedType,
  media_empty: "That file is empty. Choose another file.",
  media_upload_missing: "The upload didn't finish. Try again.",
  missing_file: "Choose a file to upload.",
  media_processing: "This file is still processing. Try again in a moment.",
  media_in_use: "This file is still used in entries. Remove it from them first.",
  media_unreachable: "We couldn't download a file from that address. Check the URL is public, then try again.",
  media_ssrf_blocked: "That address can't be used for imports. Use a public URL.",
  media_content_mismatch: "The file's contents don't match its type. Export it again and retry.",
  media_kind_mismatch: "That kind of file can't be used here.",
  inline_media_invalid: "An image in this content couldn't be used. Remove it and add it again from the media library.",
  invalid_upload_token: "This upload expired. Start it again.",
  upload_already_processing_or_completed: "This upload already finished. Refresh the media library.",
  invalid_file: "That file couldn't be read. Choose another file.",

  // Webhooks, imports and exports
  webhook_ssrf_blocked: "That webhook address isn't allowed. Use a public HTTPS URL.",
  webhook_disabled: "This webhook is turned off. Turn it on to send deliveries.",
  webhook_conflict: "A webhook with that address already exists.",
  invalid_payload_template: "Custom JSON body must be a valid JSON object or array.",
  import_too_large: "That import file is too large.",
  import_limit_exceeded: "That import has more items than allowed in one go. Split it into smaller files.",
  import_line_too_long: badImport,
  import_read_error: badImport,
  invalid_multipart: badImport,
  site_export_stream_failed: "The export stopped before it finished. Try again.",
  audit_log_export_stream_failed: "The export stopped before it finished. Try again.",
  llms_txt_disabled: sectionOff,
  llms_full_disabled: sectionOff,
  sitemap_disabled: sectionOff,
  rss_disabled: sectionOff,

  // Requests the browser sent badly
  invalid_json: "That request couldn't be read. Reload the page and try again.",
  invalid_body: "That request couldn't be read. Reload the page and try again.",
  empty_body: "That request couldn't be read. Reload the page and try again.",
  method_not_allowed: REQUEST_MESSAGE,
  internal_error: SERVER_MESSAGE,
  service_unavailable: UNAVAILABLE_MESSAGE,
};

const RATE_LIMITED = new Set(["rate_limited", "rate_limit", "rate_limit_exceeded"]);

const BY_STATUS: Record<number, string> = {
  401: SESSION_MESSAGE,
  403: "You don't have permission to do that. Ask a workspace admin.",
  404: "We couldn't find that. It may have been moved or deleted.",
  408: TIMEOUT_MESSAGE,
  409: "That conflicts with a recent change. Refresh the page and try again.",
  413: tooLarge,
  415: unsupportedType,
};

const isAbort = (e: unknown) =>
  typeof e === "object" && e !== null && "name" in e && (e.name === "AbortError" || e.name === "TimeoutError");

/**
 * One readable sentence for any error. `fallback` is used when the error says nothing useful
 * (a non-error value, or our own technical text) and you can name the action that failed.
 */
export function errorMessage(err: unknown, fallback?: string): string {
  if (isAbort(err)) return TIMEOUT_MESSAGE;
  if (!(err instanceof ApiError)) {
    const raw = err instanceof Error ? err.message : typeof err === "string" ? err : "";
    if (NETWORKISH.test(raw)) return NETWORK_MESSAGE;
    return plainText(raw) ?? fallback ?? SERVER_MESSAGE;
  }
  if (err.status === 0 || err.code === "network_error") return NETWORK_MESSAGE;
  if (RATE_LIMITED.has(err.code) || err.status === 429) return "Too many attempts. Wait a moment, then try again.";
  if (err.code === "validation_error" || err.status === 422) {
    if (err.issues.length) return "Check the highlighted fields.";
    return plainText(err.message) ?? REQUEST_MESSAGE;
  }
  const friendly = FRIENDLY[err.code];
  if (friendly) return typeof friendly === "function" ? friendly(err) : friendly;
  if (err.status >= 500) {
    if (err.status === 504) return TIMEOUT_MESSAGE;
    return err.status === 502 || err.status === 503 ? UNAVAILABLE_MESSAGE : SERVER_MESSAGE;
  }
  if (!/^http_\d{3}$/.test(err.code)) {
    const plain = plainText(err.message);
    if (plain) return plain;
  }
  return BY_STATUS[err.status] ?? fallback ?? REQUEST_MESSAGE;
}

/** A field-level validation message, kept when it reads as plain language. */
export function issueMessage(issue: Pick<ValidationIssue, "message" | "code">): string {
  return plainText(issue.message) ?? plainText(issue.code) ?? "Check this value.";
}

/** The step-up 2FA prompt was closed: nothing changed, so there is nothing to report. */
export const isCancelled = (err: unknown) => err instanceof ApiError && err.code === "step_up_cancelled";

/** A JSON.parse failure for someone typing JSON: where it broke, without the engine's wording. */
export function jsonErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : "";
  const lineCol = raw.match(/line (\d+) column (\d+)/i);
  const position = raw.match(/position (\d+)/i);
  const where = lineCol ? ` near line ${lineCol[1]}, column ${lineCol[2]}` : position ? ` near character ${Number(position[1]) + 1}` : "";
  return `That isn't valid JSON${where}. Check for a missing comma, quote or bracket.`;
}

/** Why a webhook delivery failed, in plain words; the raw response stays in "Endpoint response". */
export function deliveryProblem(lastError: string | undefined | null): string {
  const raw = lastError ?? "";
  const status = raw.match(/\b([45]\d\d)\b/);
  if (/timeout|timed out|deadline/i.test(raw)) return "Your endpoint took too long to answer. Make it respond within a few seconds, then replay the delivery.";
  if (/no such host|lookup|dial|refused|unreachable|reset|eof|tls|x509|certificate/i.test(raw)) {
    return "We couldn't connect to your endpoint. Check the URL is public and its HTTPS certificate is valid, then replay the delivery.";
  }
  if (status) {
    const code = Number(status[1]);
    if (code === 401 || code === 403) {
      return "Your endpoint refused the delivery. Check its custom Authorization header or signing secret.";
    }
    if (code === 422 || code === 400) {
      return "Your endpoint rejected the request body. Check your custom JSON body and required fields, then replay.";
    }
    if (code >= 500) return "Your endpoint returned a server error. Check its logs, then replay the delivery.";
    return "Your endpoint didn't accept the delivery. Check it answers with a 2xx status, then replay it.";
  }
  return plainText(raw) ?? "Your endpoint didn't accept the delivery. Check it's reachable, then replay it.";
}

/**
 * Why an SMTP check failed, as an actionable hint. The mail server's own reply (an SMTP status
 * line or a Go net error) is read for the cause but never shown as is.
 */
export function smtpProblem(lastError: string | undefined | null): string {
  const raw = lastError ?? "";
  if (/\b535\b|\b534\b|auth|username|password|credential/i.test(raw)) {
    return "The mail server rejected the username or password. Check the SMTP username and password.";
  }
  if (/tls|ssl|x509|certificate|starttls|handshake/i.test(raw)) {
    return "The secure connection to the mail server failed. Check the encryption setting (STARTTLS or SSL/TLS) matches the port.";
  }
  if (/no such host|lookup|dial|refused|timeout|timed out|unreachable|deadline|reset|eof/i.test(raw)) {
    return "We couldn't connect to the mail server. Check the host and port, and that the server accepts connections from this CMS.";
  }
  if (/\b55[0-4]\b|sender|from address|not permitted|relay/i.test(raw)) {
    return "The mail server didn't accept the sender address. Use a From address your email provider allows.";
  }
  return plainText(raw) ?? "We couldn't verify the email settings. Check the host, port, username and password, then try again.";
}
