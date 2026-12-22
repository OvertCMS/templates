import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";
import { formsApi } from "@/api/endpoints";
import type { Form } from "@/api/types";
import {
  buildCreateInput,
  buildFetchSnippet,
  buildHtmlSnippet,
  buildUpdateInput,
  describeValue,
  emptyFieldDraft,
  formSubmitUrl,
  formToDraft,
  htmlFormLimitations,
  isFormNotFound,
  isFormsUnsupported,
  submissionColumns,
  tabForError,
  validateDraft,
  valuePreview,
} from "@/lib/forms";
import { API_KEY_PRESETS, CAPABILITIES, hasCap, isUnrestrictedAccount } from "@/lib/rbac";

const FORM: Form = {
  id: "form-1",
  siteId: "site-1",
  slug: "contact",
  name: "Contact",
  description: "Main form",
  status: "active",
  fields: [{ key: "email", label: "Email", type: "email", required: true }],
  settings: { honeypotField: "_gotcha", rateLimitPerMinute: 10, successMessage: "Thanks", allowedOrigins: ["https://a.example"] },
  version: 4,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

const HOME = { siteSlug: "default", defaultSiteSlug: "default", origin: "https://cms.example" };

const apiError = (status: number, code: string) => new ApiError({ status, code, message: "x" });

describe("formsApi", () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => new Response("{}", { headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("calls Core's admin routes with the right method and body", async () => {
    await formsApi.list("my site");
    await formsApi.create("default", { slug: "contact", name: "Contact" });
    await formsApi.get("default", "contact");
    await formsApi.update("default", "form-1", { name: "New", expectedVersion: 4 });
    await formsApi.delete("default", "form-1");
    await formsApi.listSubmissions("default", "contact", {
      status: "new",
      starred: true,
      q: " ada ",
      from: "2026-01-01",
      to: "2026-01-31",
      limit: 50,
      cursor: "abc",
    });
    await formsApi.getSubmission("default", "contact", "s1");
    await formsApi.updateSubmission("default", "contact", "s1", { notes: "" });
    await formsApi.deleteSubmission("default", "contact", "s1");
    await formsApi.bulkSubmissions("default", "contact", "mark_new", ["s1", "s2"]);

    const calls = fetchMock.mock.calls.map(([url, init]) => [init?.method ?? "GET", String(url), init?.body ?? null]);
    const base = "/admin-api/v1/sites/default/forms";
    expect(calls).toEqual([
      ["GET", "/admin-api/v1/sites/my%20site/forms", null],
      ["POST", base, JSON.stringify({ slug: "contact", name: "Contact" })],
      ["GET", `${base}/contact`, null],
      ["PATCH", `${base}/form-1`, JSON.stringify({ name: "New", expectedVersion: 4 })],
      ["DELETE", `${base}/form-1`, null],
      ["GET", `${base}/contact/submissions?status=new&starred=true&q=ada&from=2026-01-01&to=2026-01-31&limit=50&cursor=abc`, null],
      ["GET", `${base}/contact/submissions/s1`, null],
      ["PATCH", `${base}/contact/submissions/s1`, JSON.stringify({ notes: "" })],
      ["DELETE", `${base}/contact/submissions/s1`, null],
      ["POST", `${base}/contact/submissions/bulk`, JSON.stringify({ action: "mark_new", ids: ["s1", "s2"] })],
    ]);
  });

  it("keeps active filters in the export URL", () => {
    expect(formsApi.exportUrl("default", "contact", "csv")).toBe(
      "/admin-api/v1/sites/default/forms/contact/submissions/export?format=csv",
    );
    expect(formsApi.exportUrl("default", "contact", "ndjson", { status: "spam", starred: true, q: "R&D", to: "2026-01-31" })).toBe(
      "/admin-api/v1/sites/default/forms/contact/submissions/export?format=ndjson&status=spam&starred=true&q=R%26D&to=2026-01-31",
    );
  });
});

describe("form permissions", () => {
  it("matches Core's role matrix", () => {
    const { FORM_READ, FORM_MANAGE, FORM_SUBMISSION_READ, FORM_SUBMISSION_MANAGE } = CAPABILITIES;
    const all = [FORM_READ, FORM_MANAGE, FORM_SUBMISSION_READ, FORM_SUBMISSION_MANAGE];
    const granted = (role: string) => all.filter((cap) => hasCap(role, cap));
    expect(granted("owner")).toEqual(all);
    expect(granted("admin")).toEqual(all);
    expect(granted("editor")).toEqual([FORM_READ, FORM_SUBMISSION_READ, FORM_SUBMISSION_MANAGE]);
    expect(granted("writer")).toEqual([FORM_READ, FORM_SUBMISSION_READ]);
    expect(granted("viewer")).toEqual([FORM_READ, FORM_SUBMISSION_READ]);
  });

  it("treats accounts limited to specific collections as restricted", () => {
    expect(isUnrestrictedAccount({ allowedPostTypes: [] })).toBe(true);
    expect(isUnrestrictedAccount({ allowedPostTypes: null })).toBe(true);
    expect(isUnrestrictedAccount({ allowedPostTypes: ["*"] })).toBe(true);
    expect(isUnrestrictedAccount({ allowedPostTypes: ["posts"] })).toBe(false);
    expect(isUnrestrictedAccount(null)).toBe(false);
  });

  it("lists the form scopes Core adds to each API key preset", () => {
    const forms = (preset: keyof typeof API_KEY_PRESETS) => API_KEY_PRESETS[preset].scopes.filter((s) => s.startsWith("form"));
    expect(forms("public_read")).toEqual([]);
    expect(forms("agent_drafter")).toEqual(["forms:read", "forms:submit"]);
    expect(forms("agent_publisher")).toEqual(["forms:read", "forms:submit"]);
    expect(forms("schema_admin")).toEqual(["forms:read", "forms:write", "forms:submit", "form_submissions:read"]);
  });
});

describe("telling an older Core from a missing form", () => {
  it("only treats an unnamed 404 as unsupported", () => {
    expect(isFormsUnsupported(apiError(404, "http_404"))).toBe(true);
    expect(isFormsUnsupported(apiError(404, "not_found"))).toBe(true);
    expect(isFormsUnsupported(apiError(404, "form_not_found"))).toBe(false);
    expect(isFormsUnsupported(apiError(404, "site_not_found"))).toBe(false);
    expect(isFormsUnsupported(apiError(500, "internal_error"))).toBe(false);
    expect(isFormNotFound(apiError(404, "form_not_found"))).toBe(true);
  });
});

describe("request bodies", () => {
  it("creates with only what was filled in", () => {
    const draft = { ...formToDraft(), name: " Contact ", slug: "contact" };
    expect(buildCreateInput(draft)).toEqual({ name: "Contact", slug: "contact", status: "active" });
  });

  it("patches only the settings that changed, with the version being edited", () => {
    const draft = formToDraft(FORM);
    expect(buildUpdateInput(FORM, draft)).toBeNull();
    draft.settings = { ...draft.settings, requireApiKey: true, allowedOrigins: "https://a.example\nhttps://b.example" };
    expect(buildUpdateInput(FORM, draft)).toEqual({
      settings: { requireApiKey: true, allowedOrigins: ["https://a.example", "https://b.example"] },
      expectedVersion: 4,
    });
  });

  it("can turn settings back off", () => {
    const form = { ...FORM, settings: { ...FORM.settings, maxSubmissions: 5, captchaProvider: "turnstile" as const }, hasCaptchaSecret: true };
    const draft = formToDraft(form);
    draft.settings = { ...draft.settings, maxSubmissions: "", captchaProvider: "none", allowedOrigins: "" };
    draft.clearCaptchaSecret = true;
    expect(buildUpdateInput(form, draft)).toEqual({
      settings: { maxSubmissions: 0, captchaProvider: "", allowedOrigins: [] },
      clearCaptchaSecret: true,
      expectedVersion: 4,
    });
  });

  it("sends the whole field list when any hint changes, and drops options from other types", () => {
    const draft = formToDraft(FORM);
    draft.fields = [
      { ...emptyFieldDraft(), key: "topic", type: "select", options: "Sales, EU\nSupport\n" },
      { ...draft.fields[0]!, options: "ignored" },
    ];
    expect(buildUpdateInput(FORM, draft)).toEqual({
      fields: [
        { key: "topic", type: "select", options: ["Sales, EU", "Support"] },
        { key: "email", label: "Email", type: "email", required: true },
      ],
      expectedVersion: 4,
    });
  });
});

describe("validateDraft", () => {
  it("accepts a schemaless form", () => {
    expect(validateDraft({ ...formToDraft(), name: "Contact", slug: "contact" })).toEqual({});
  });

  it("flags bad values and knows which tab they are on", () => {
    const draft = { ...formToDraft(), name: "", slug: "Not Valid" };
    const a = { ...emptyFieldDraft(), key: "email" };
    const b = { ...emptyFieldDraft(), key: "email" };
    const c = { ...emptyFieldDraft(), key: "_gotcha" };
    const d = { ...emptyFieldDraft(), key: "bait" };
    draft.fields = [a, b, c, d];
    draft.settings = {
      ...draft.settings,
      honeypotField: "bait",
      redirectUrl: "//evil.example",
      allowedOrigins: "example.com",
      notifyEmails: "nope",
      rateLimitPerMinute: "0",
      minSubmitMs: "60001",
    };
    const errors = validateDraft(draft);
    expect(Object.keys(errors).sort()).toEqual(
      [
        "name",
        "slug",
        `fields.${b.id}`,
        `fields.${c.id}`,
        `fields.${d.id}`,
        "settings.redirectUrl",
        "settings.allowedOrigins",
        "settings.notifyEmails",
        "settings.rateLimitPerMinute",
        "settings.minSubmitMs",
      ].sort(),
    );
    expect(tabForError("slug")).toBe("basics");
    expect(tabForError(`fields.${b.id}`)).toBe("fields");
    expect(tabForError("captchaSecret")).toBe("protection");
  });

  it("requires a secret while a CAPTCHA provider is on", () => {
    const draft = formToDraft(FORM);
    draft.settings = { ...draft.settings, captchaProvider: "hcaptcha" };
    expect(validateDraft(draft, FORM).captchaSecret).toBeTruthy();
    expect(validateDraft({ ...draft, captchaSecret: "new" }, FORM).captchaSecret).toBeUndefined();
    const stored = { ...FORM, hasCaptchaSecret: true };
    expect(validateDraft(draft, stored).captchaSecret).toBeUndefined();
    expect(validateDraft({ ...draft, clearCaptchaSecret: true }, stored).captchaSecret).toMatch(/set the CAPTCHA provider to None/);
  });
});

describe("integration snippets", () => {
  it("names the site only when it isn't the default one", () => {
    expect(formSubmitUrl({ ...HOME, slug: "contact" })).toBe("https://cms.example/delivery/v1/forms/contact/submissions");
    expect(formSubmitUrl({ ...HOME, slug: "contact", siteSlug: "blog" })).toBe(
      "https://cms.example/delivery/v1/forms/contact/submissions?site=blog",
    );
  });

  it("escapes user-written labels and options in HTML", () => {
    const html = buildHtmlSnippet(
      {
        ...FORM,
        fields: [
          { key: "topic", label: '"><script>alert(1)</script>', type: "select", options: ["A & B", '"x"'] },
          { key: "utm", type: "text", hidden: true },
        ],
      },
      { ...HOME, siteSlug: "blog" },
    );
    const dom = new DOMParser().parseFromString(html, "text/html");
    expect(html).not.toContain("<script>");
    expect(dom.querySelector("form")?.getAttribute("action")).toBe(
      "https://cms.example/delivery/v1/forms/contact/submissions?site=blog",
    );
    expect(dom.querySelector("form")?.method).toBe("post");
    expect([...dom.querySelectorAll("option")].map((o) => o.value)).toEqual(["", "A & B", '"x"']);
    expect(dom.querySelector<HTMLInputElement>("[name=utm]")?.type).toBe("hidden");
    expect(dom.querySelector("[name=_gotcha]")?.closest("[aria-hidden=true]")).toBeTruthy();
  });

  it("adds a token, CAPTCHA and key to the fetch snippet only when the form needs them", () => {
    const plain = buildFetchSnippet(FORM, HOME);
    expect(plain).toContain('"Idempotency-Key": idempotencyKey');
    expect(plain).not.toContain("_token");
    expect(plain).not.toContain("Authorization");
    expect(htmlFormLimitations(FORM.settings)).toEqual([]);

    const settings = { ...FORM.settings, minSubmitMs: 500, captchaProvider: "turnstile" as const, requireApiKey: true };
    const guarded = buildFetchSnippet({ ...FORM, settings }, HOME);
    expect(guarded).toContain('fetch("https://cms.example/delivery/v1/forms/contact")');
    expect(guarded).toContain("_token: submitToken, _captchaToken: captchaToken");
    expect(guarded).toContain("Authorization");
    expect(htmlFormLimitations(settings)).toHaveLength(3);
  });
});

describe("inbox columns and values", () => {
  it("puts declared fields first, then undeclared keys in the order given", () => {
    const columns = submissionColumns(
      [{ key: "name", label: "Full name" }, { key: "utm", hidden: true }],
      ["company", "name", "utm", "zip"],
    );
    expect(columns.map((c) => c.key)).toEqual(["name", "utm", "company", "zip"]);
    expect(columns.map((c) => c.label)).toEqual(["Full name", "utm", "company", "zip"]);
    expect(columns.filter((c) => c.hidden).map((c) => c.key)).toEqual(["utm"]);
    expect(submissionColumns(null, ["a"]).map((c) => c.key)).toEqual(["a"]);
  });

  it("describes scalars, lists and nested data", () => {
    expect(describeValue(null)).toEqual({ kind: "empty" });
    expect(describeValue(0)).toEqual({ kind: "text", text: "0" });
    expect(describeValue(false)).toEqual({ kind: "text", text: "No" });
    expect(describeValue(["a", 2])).toEqual({ kind: "list", items: ["a", "2"] });
    expect(describeValue([{ a: 1 }]).kind).toBe("json");
    expect(valuePreview("a\n b")).toBe("a b");
    expect(valuePreview({ city: "Lagos" })).toBe('{"city":"Lagos"}');
  });
});
