import { ApiError } from "@/api/client";
import type {
  CreateFormInput,
  Form,
  FormCaptchaProvider,
  FormField,
  FormFieldType,
  FormSettings,
  FormStatus,
  UpdateFormInput,
} from "@/api/types";

/*
 * Limits and defaults mirrored from Core (`internal/core/forms.go`). Core still validates every
 * request; these only let the Admin point at the right field before sending.
 */
export const FORM_SLUG_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
export const FORM_FIELD_KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/;
export const FORM_LIMITS = {
  name: 160,
  description: 2000,
  fields: 100,
  fieldLabel: 120,
  notes: 4000,
  notifyEmails: 10,
  allowedOrigins: 25,
  minSubmitMs: 60_000,
  rateLimitPerMinute: 600,
  successMessage: 500,
  captchaSiteKey: 256,
} as const;
export const DEFAULT_HONEYPOT_FIELD = "_gotcha";
export const DEFAULT_RATE_LIMIT = 10;

export const FORM_FIELD_TYPES: ReadonlyArray<{ value: FormFieldType; label: string }> = [
  { value: "text", label: "Text" },
  { value: "textarea", label: "Long text" },
  { value: "email", label: "Email" },
  { value: "url", label: "URL" },
  { value: "tel", label: "Phone" },
  { value: "number", label: "Number" },
  { value: "boolean", label: "Yes / no" },
  { value: "date", label: "Date" },
  { value: "select", label: "Select" },
  { value: "multi_select", label: "Multi-select" },
  { value: "json", label: "JSON" },
];

export const fieldTypeHasOptions = (type?: FormFieldType) => type === "select" || type === "multi_select";

export const formsKey = (siteSlug: string) => ["forms", siteSlug] as const;
export const submissionsKey = (siteSlug: string, formSlug: string) =>
  ["form-submissions", siteSlug, formSlug] as const;

// -----------------------------------------------------------------------------
// Errors
// -----------------------------------------------------------------------------

const KNOWN_NOT_FOUND = new Set([
  "form_not_found",
  "submission_not_found",
  "form_submission_not_found",
  "site_not_found",
]);

export const isFormNotFound = (err: unknown) => err instanceof ApiError && err.code === "form_not_found";

/**
 * A Core older than v0.4 has no Forms routes, so its router answers a bare 404. A current Core
 * names what is missing (`form_not_found`, `site_not_found`), which is a different situation.
 */
export function isFormsUnsupported(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404 && !KNOWN_NOT_FOUND.has(err.code);
}

export const isFormVersionConflict = (err: unknown) => err instanceof ApiError && err.code === "version_conflict";

/** Query retry rule: a 404 is an answer, not a hiccup. */
export const retryUnlessNotFound = (failureCount: number, err: unknown) =>
  !(err instanceof ApiError && err.status === 404) && failureCount < 1;

// -----------------------------------------------------------------------------
// Editor draft: every control's value, plus the request bodies built from it
// -----------------------------------------------------------------------------

export interface FormFieldDraft {
  /** Stable React key; never sent. */
  id: string;
  key: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  hidden: boolean;
  /** One option per line. */
  options: string;
}

export interface FormSettingsDraft {
  successMessage: string;
  redirectUrl: string;
  allowedOrigins: string;
  honeypotField: string;
  minSubmitMs: string;
  rateLimitPerMinute: string;
  maxSubmissions: string;
  requireApiKey: boolean;
  storeRawIp: boolean;
  strictFields: boolean;
  notifyEmails: string;
  captchaProvider: FormCaptchaProvider | "none";
  captchaSiteKey: string;
}

export interface FormDraft {
  name: string;
  slug: string;
  description: string;
  status: FormStatus;
  fields: FormFieldDraft[];
  settings: FormSettingsDraft;
  /** New secret typed by the user. Core never returns the stored one. */
  captchaSecret: string;
  clearCaptchaSecret: boolean;
}

let draftFieldId = 0;
const nextFieldId = () => `field-${(draftFieldId += 1)}`;

export const emptyFieldDraft = (): FormFieldDraft => ({
  id: nextFieldId(),
  key: "",
  label: "",
  type: "text",
  required: false,
  hidden: false,
  options: "",
});

const settingsToDraft = (s: FormSettings): FormSettingsDraft => ({
  successMessage: s.successMessage ?? "",
  redirectUrl: s.redirectUrl ?? "",
  allowedOrigins: (s.allowedOrigins ?? []).join("\n"),
  honeypotField: s.honeypotField ?? "",
  minSubmitMs: s.minSubmitMs ? String(s.minSubmitMs) : "",
  rateLimitPerMinute: s.rateLimitPerMinute ? String(s.rateLimitPerMinute) : "",
  maxSubmissions: s.maxSubmissions ? String(s.maxSubmissions) : "",
  requireApiKey: Boolean(s.requireApiKey),
  storeRawIp: Boolean(s.storeRawIp),
  strictFields: Boolean(s.strictFields),
  notifyEmails: (s.notifyEmails ?? []).join("\n"),
  captchaProvider: s.captchaProvider || "none",
  captchaSiteKey: s.captchaSiteKey ?? "",
});

export function formToDraft(form?: Form | null): FormDraft {
  return {
    name: form?.name ?? "",
    slug: form?.slug ?? "",
    description: form?.description ?? "",
    status: form?.status ?? "active",
    fields: (form?.fields ?? []).map((f) => ({
      id: nextFieldId(),
      key: f.key,
      label: f.label ?? "",
      type: f.type || "text",
      required: Boolean(f.required),
      hidden: Boolean(f.hidden),
      options: (f.options ?? []).join("\n"),
    })),
    settings: settingsToDraft(form?.settings ?? {}),
    captchaSecret: "",
    clearCaptchaSecret: false,
  };
}

/** Splits a textarea into trimmed, non-empty, unique entries (one per line, commas also work). */
export function parseList(raw: string, separator: RegExp = /[\n,]+/): string[] {
  return [...new Set(raw.split(separator).map((v) => v.trim()).filter(Boolean))];
}

const parseOptions = (raw: string) => parseList(raw, /\n+/);

function draftToFields(fields: FormFieldDraft[]): FormField[] {
  return fields.map((f) => {
    const out: FormField = { key: f.key.trim(), type: f.type };
    if (f.label.trim()) out.label = f.label.trim();
    if (f.required) out.required = true;
    if (f.hidden) out.hidden = true;
    if (fieldTypeHasOptions(f.type)) {
      const options = parseOptions(f.options);
      if (options.length > 0) out.options = options;
    }
    return out;
  });
}

const toInt = (raw: string) => (raw.trim() === "" ? 0 : Number(raw));

function draftToSettings(s: FormSettingsDraft): Required<FormSettings> {
  return {
    successMessage: s.successMessage.trim(),
    redirectUrl: s.redirectUrl.trim(),
    allowedOrigins: parseList(s.allowedOrigins),
    honeypotField: s.honeypotField.trim(),
    minSubmitMs: toInt(s.minSubmitMs),
    rateLimitPerMinute: toInt(s.rateLimitPerMinute),
    maxSubmissions: toInt(s.maxSubmissions),
    requireApiKey: s.requireApiKey,
    storeRawIp: s.storeRawIp,
    strictFields: s.strictFields,
    notifyEmails: parseList(s.notifyEmails),
    captchaProvider: s.captchaProvider === "none" ? "" : s.captchaProvider,
    captchaSiteKey: s.captchaSiteKey.trim(),
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Only the settings that differ from `base`, so concurrent changes to other keys survive. */
export function settingsPatch(base: FormSettingsDraft, next: FormSettingsDraft): Partial<FormSettings> {
  const before = draftToSettings(base);
  const after = draftToSettings(next);
  const changed = (Object.keys(after) as Array<keyof FormSettings>).filter((k) => !same(before[k], after[k]));
  return Object.fromEntries(changed.map((k) => [k, after[k]])) as Partial<FormSettings>;
}

export function buildCreateInput(draft: FormDraft): CreateFormInput {
  const input: CreateFormInput = {
    slug: draft.slug.trim(),
    name: draft.name.trim(),
    status: draft.status,
  };
  if (draft.description.trim()) input.description = draft.description.trim();
  if (draft.fields.length > 0) input.fields = draftToFields(draft.fields);
  const settings = settingsPatch(formToDraft().settings, draft.settings);
  if (Object.keys(settings).length > 0) input.settings = settings;
  if (draft.captchaSecret.trim()) input.captchaSecret = draft.captchaSecret.trim();
  return input;
}

/** PATCH body holding only what changed, or null when nothing did. */
export function buildUpdateInput(form: Form, draft: FormDraft): UpdateFormInput | null {
  const base = formToDraft(form);
  const input: UpdateFormInput = {};
  if (draft.name.trim() !== base.name) input.name = draft.name.trim();
  if (draft.slug.trim() !== base.slug) input.slug = draft.slug.trim();
  if (draft.description.trim() !== base.description) input.description = draft.description.trim();
  if (draft.status !== base.status) input.status = draft.status;
  const fields = draftToFields(draft.fields);
  if (!same(fields, draftToFields(base.fields))) input.fields = fields;
  const settings = settingsPatch(base.settings, draft.settings);
  if (Object.keys(settings).length > 0) input.settings = settings;
  if (draft.captchaSecret.trim()) input.captchaSecret = draft.captchaSecret.trim();
  else if (draft.clearCaptchaSecret) input.clearCaptchaSecret = true;
  if (Object.keys(input).length === 0) return null;
  input.expectedVersion = form.version;
  return input;
}

export type FormEditorTab = "basics" | "fields" | "protection" | "integration";

/** Messages keyed by control: `name`, `settings.redirectUrl`, `fields.<draft id>`… */
export type FormDraftErrors = Record<string, string>;

function wholeNumberError(raw: string, min: number, max: number | null): string | undefined {
  if (raw.trim() === "") return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || (max !== null && n > max)) {
    return max === null ? `Enter a whole number, ${min} or more.` : `Enter a whole number from ${min} to ${max}.`;
  }
  return undefined;
}

function isHttpOrigin(raw: string): boolean {
  if (raw === "*") return true;
  try {
    const url = new URL(raw);
    return (url.protocol === "https:" || url.protocol === "http:") && Boolean(url.host);
  } catch {
    return false;
  }
}

export function validateDraft(draft: FormDraft, form?: Form | null): FormDraftErrors {
  const errors: FormDraftErrors = {};
  const add = (key: string, message: string | undefined) => {
    if (message && !errors[key]) errors[key] = message;
  };
  const s = draft.settings;

  if (!draft.name.trim()) add("name", "Give the form a name.");
  if (!FORM_SLUG_PATTERN.test(draft.slug.trim())) {
    add(
      "slug",
      draft.slug.trim()
        ? "Use up to 64 lowercase letters, numbers, hyphens or underscores, starting with a letter or number."
        : "Give the form an ID.",
    );
  }

  const honeypot = s.honeypotField.trim() || DEFAULT_HONEYPOT_FIELD;
  const seen = new Set<string>();
  for (const field of draft.fields) {
    const key = field.key.trim();
    if (!key) add(`fields.${field.id}`, "Enter the field's key: the name your site sends it under.");
    else if (!FORM_FIELD_KEY_PATTERN.test(key)) {
      add(`fields.${field.id}`, "Start with a letter or number, then use only letters, numbers, dots, hyphens or underscores.");
    } else if (seen.has(key)) add(`fields.${field.id}`, `Another hint already uses “${key}”.`);
    else if (key === honeypot) add(`fields.${field.id}`, `“${key}” is the honeypot field, so it can't also be a real field.`);
    seen.add(key);
  }

  const redirect = s.redirectUrl.trim();
  if (redirect && !(redirect.startsWith("/") && !redirect.startsWith("//")) && !(redirect !== "*" && isHttpOrigin(redirect))) {
    add("settings.redirectUrl", "Enter a full https:// address, or a path that starts with /.");
  }
  const origins = parseList(s.allowedOrigins);
  const badOrigin = origins.find((o) => !isHttpOrigin(o));
  if (badOrigin) add("settings.allowedOrigins", `“${badOrigin}” isn't a website origin. Use something like https://example.com.`);
  if (origins.length > FORM_LIMITS.allowedOrigins) {
    add("settings.allowedOrigins", `Use at most ${FORM_LIMITS.allowedOrigins} origins.`);
  }
  const emails = parseList(s.notifyEmails);
  const badEmail = emails.find((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  if (badEmail) add("settings.notifyEmails", `“${badEmail}” isn't an email address.`);
  if (emails.length > FORM_LIMITS.notifyEmails) {
    add("settings.notifyEmails", `Use at most ${FORM_LIMITS.notifyEmails} addresses.`);
  }
  add("settings.minSubmitMs", wholeNumberError(s.minSubmitMs, 0, FORM_LIMITS.minSubmitMs));
  add("settings.rateLimitPerMinute", wholeNumberError(s.rateLimitPerMinute, 1, FORM_LIMITS.rateLimitPerMinute));
  add("settings.maxSubmissions", wholeNumberError(s.maxSubmissions, 0, null));

  // Core rejects a CAPTCHA provider without a secret, so catch it beside the control.
  if (s.captchaProvider !== "none" && !draft.captchaSecret.trim()) {
    if (draft.clearCaptchaSecret) {
      add("captchaSecret", "Enter a new secret, or set the CAPTCHA provider to None.");
    } else if (!form?.hasCaptchaSecret) {
      add("captchaSecret", "Enter the provider's secret key.");
    }
  }
  return errors;
}

/** The editor tab that holds an error key, so a failed save can open the right one. */
export function tabForError(key: string): FormEditorTab {
  if (key.startsWith("fields.")) return "fields";
  if (key.startsWith("settings.") || key === "captchaSecret") return "protection";
  return "basics";
}

// -----------------------------------------------------------------------------
// Public endpoint and integration snippets
// -----------------------------------------------------------------------------

export interface FormEndpointTarget {
  slug: string;
  siteSlug: string;
  defaultSiteSlug: string;
  /** Public origin of Core. The Admin proxies `/delivery`, so its own origin is right. */
  origin?: string;
}

const pageOrigin = () => (typeof window === "undefined" ? "http://localhost:8080" : window.location.origin);

/** `/delivery/v1/forms/{slug}`, naming the site unless it's the one Core serves by default. */
export function formConfigUrl({ slug, siteSlug, defaultSiteSlug, origin = pageOrigin() }: FormEndpointTarget): string {
  const query = siteSlug && siteSlug !== defaultSiteSlug ? `?site=${encodeURIComponent(siteSlug)}` : "";
  return `${origin}/delivery/v1/forms/${encodeURIComponent(slug)}${query}`;
}

export function formSubmitUrl(target: FormEndpointTarget): string {
  const [path, query] = formConfigUrl(target).split("?");
  return `${path}/submissions${query ? `?${query}` : ""}`;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** A JS string literal that is also safe inside an inline `<script>`. */
const jsString = (raw: string) => JSON.stringify(raw).replace(/</g, "\\u003c");

const SAMPLE_FIELDS: FormField[] = [
  { key: "name", label: "Name", type: "text", required: true },
  { key: "email", label: "Email", type: "email", required: true },
  { key: "message", label: "Message", type: "textarea", required: true },
];

const snippetFields = (form: Pick<Form, "fields">) => (form.fields?.length ? form.fields : SAMPLE_FIELDS);

const INPUT_TYPES: Partial<Record<FormFieldType, string>> = {
  email: "email",
  url: "url",
  tel: "tel",
  number: "number",
  date: "date",
};

function htmlControl(field: FormField): string[] {
  const name = escapeHtml(field.key);
  const label = escapeHtml(field.label || field.key);
  const required = field.required ? " required" : "";
  if (field.hidden) return [`  <input type="hidden" name="${name}" value="">`];
  if (field.type === "boolean") {
    return [`  <label><input type="checkbox" name="${name}" value="true"${required}> ${label}</label>`];
  }
  if (field.type === "multi_select" && field.options?.length) {
    return [
      "  <fieldset>",
      `    <legend>${label}</legend>`,
      ...field.options.map((opt) => {
        const value = escapeHtml(opt);
        return `    <label><input type="checkbox" name="${name}" value="${value}"> ${value}</label>`;
      }),
      "  </fieldset>",
    ];
  }
  if (field.type === "select" && field.options?.length) {
    return [
      `  <label>${label}`,
      `    <select name="${name}"${required}>`,
      '      <option value="">Choose…</option>',
      ...field.options.map((opt) => `      <option value="${escapeHtml(opt)}">${escapeHtml(opt)}</option>`),
      "    </select>",
      "  </label>",
    ];
  }
  if (field.type === "textarea" || field.type === "json") {
    return [`  <label>${label}`, `    <textarea name="${name}" rows="5"${required}></textarea>`, "  </label>"];
  }
  const type = (field.type && INPUT_TYPES[field.type]) || "text";
  const step = type === "number" ? ' step="any"' : "";
  return [`  <label>${label}`, `    <input type="${type}" name="${name}"${step}${required}>`, "  </label>"];
}

type SnippetForm = Pick<Form, "slug" | "fields" | "settings">;

/** A plain `<form>` that needs no JavaScript. Every user-written value is HTML-escaped. */
export function buildHtmlSnippet(form: SnippetForm, target: Omit<FormEndpointTarget, "slug">): string {
  const honeypot = escapeHtml(form.settings.honeypotField || DEFAULT_HONEYPOT_FIELD);
  return [
    `<form action="${escapeHtml(formSubmitUrl({ ...target, slug: form.slug }))}" method="post">`,
    ...snippetFields(form).flatMap(htmlControl),
    "",
    "  <!-- Honeypot: people never see it, bots fill it in. Keep it empty. -->",
    '  <div aria-hidden="true" style="position: absolute; left: -9999px">',
    `    <input type="text" name="${honeypot}" tabindex="-1" autocomplete="off">`,
    "  </div>",
    "",
    '  <button type="submit">Send</button>',
    "</form>",
  ].join("\n");
}

function sampleValue(field: FormField): unknown {
  switch (field.type) {
    case "email":
      return "ada@example.com";
    case "url":
      return "https://example.com";
    case "tel":
      return "+1 555 0100";
    case "number":
      return 1;
    case "boolean":
      return true;
    case "date":
      return "2026-01-31";
    case "select":
      return field.options?.[0] ?? "";
    case "multi_select":
      return field.options?.slice(0, 1) ?? [];
    case "json":
      return {};
    default:
      return field.hidden ? "" : field.key === "name" ? "Ada Lovelace" : "Hello";
  }
}

export function buildFetchSnippet(form: SnippetForm, target: Omit<FormEndpointTarget, "slug">): string {
  const full = { ...target, slug: form.slug };
  const needsToken = (form.settings.minSubmitMs ?? 0) > 0;
  const needsCaptcha = Boolean(form.settings.captchaProvider);
  const needsKey = Boolean(form.settings.requireApiKey);
  const reserved = [needsToken ? "_token: submitToken" : "", needsCaptcha ? "_captchaToken: captchaToken" : ""].filter(Boolean);
  const args = ["data", "idempotencyKey", needsCaptcha ? "captchaToken" : ""].filter(Boolean).join(", ");
  const body = reserved.length > 0 ? `{ ...data, ${reserved.join(", ")} }` : "data";

  const lines: string[] = [];
  if (needsKey) lines.push("// This form requires an API key with forms:submit. Run this on your server, never in the browser.");
  if (needsToken) {
    lines.push(
      "// Get a token when the form appears, not when it's sent: it proves how long the visitor took.",
      `const config = await fetch(${jsString(formConfigUrl(full))}).then((r) => r.json());`,
      "const submitToken = config.form.submitToken;",
      "",
    );
  }
  lines.push(
    `async function submitForm(${args}) {`,
    `  const response = await fetch(${jsString(formSubmitUrl(full))}, {`,
    '    method: "POST",',
    "    headers: {",
    '      "Content-Type": "application/json",',
    ...(needsKey ? ["      Authorization: `Bearer ${process.env.OVERTCMS_API_KEY}`,"] : []),
    '      "Idempotency-Key": idempotencyKey,',
    "    },",
    `    body: JSON.stringify(${body}),`,
    "  });",
    "  const result = await response.json();",
    '  if (!response.ok) throw new Error(result.error?.message ?? "The form could not be sent");',
    "  return result; // { submission, message, duplicate, redirectUrl? }",
    "}",
    "",
    "// Reuse the same key when you retry, so a submission is never stored twice.",
    "await submitForm(",
    "  {",
    ...snippetFields(form).map((f) => `    ${jsString(f.key)}: ${JSON.stringify(sampleValue(f)).replace(/</g, "\\u003c")},`),
    "  },",
    "  crypto.randomUUID(),",
    ...(needsCaptcha ? ["  captchaToken, // from the CAPTCHA widget on your page"] : []),
    ");",
  );
  return lines.join("\n");
}

/** Why the zero-JavaScript form can't work with these settings, if it can't. */
export function htmlFormLimitations(settings: FormSettings): string[] {
  const reasons: string[] = [];
  if ((settings.minSubmitMs ?? 0) > 0) {
    reasons.push("Minimum fill time needs a token that only JavaScript can fetch. Without it, submissions go to Spam.");
  }
  if (settings.captchaProvider) reasons.push("CAPTCHA needs the provider's script to create a token.");
  if (settings.requireApiKey) reasons.push("This form requires an API key, which must stay on your server.");
  return reasons;
}

// -----------------------------------------------------------------------------
// Inbox columns and values
// -----------------------------------------------------------------------------

export interface SubmissionColumn {
  key: string;
  label: string;
  declared: boolean;
  /** Marked hidden in the field hints: off by default in the table, always shown in the detail. */
  hidden: boolean;
}

/** Declared fields first, in their order, then keys Core found in submissions that no hint covers. */
export function submissionColumns(fields: FormField[] | null | undefined, discoveredKeys: string[]): SubmissionColumn[] {
  const seen = new Set<string>();
  const out: SubmissionColumn[] = [];
  for (const f of fields ?? []) {
    if (seen.has(f.key)) continue;
    seen.add(f.key);
    out.push({ key: f.key, label: f.label || f.key, declared: true, hidden: Boolean(f.hidden) });
  }
  for (const key of discoveredKeys) {
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, label: key, declared: false, hidden: false });
  }
  return out;
}

const isScalar = (v: unknown): v is string | number | boolean =>
  typeof v === "string" || typeof v === "number" || typeof v === "boolean";

export type SubmissionValue =
  | { kind: "empty" }
  | { kind: "text"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "json"; text: string };

const scalarText = (v: string | number | boolean) => (typeof v === "boolean" ? (v ? "Yes" : "No") : String(v));

/** How to show one submitted value: text, a list of scalars, or pretty-printed JSON. */
export function describeValue(value: unknown): SubmissionValue {
  if (value === null || value === undefined || value === "") return { kind: "empty" };
  if (isScalar(value)) return { kind: "text", text: scalarText(value) };
  if (Array.isArray(value)) {
    if (value.length === 0) return { kind: "empty" };
    if (value.every(isScalar)) return { kind: "list", items: value.map(scalarText) };
  }
  return { kind: "json", text: JSON.stringify(value, null, 2) };
}

/** One-line version for a table cell. */
export function valuePreview(value: unknown): string {
  const v = describeValue(value);
  if (v.kind === "empty") return "";
  if (v.kind === "list") return v.items.join(", ");
  if (v.kind === "json") return JSON.stringify(value);
  return v.text.replace(/\s+/g, " ").trim().slice(0, 300);
}

/** Saves a downloaded Blob under a file name. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
