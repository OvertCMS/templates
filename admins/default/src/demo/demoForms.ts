/** In-memory Forms API for the static demo build. See installDemoFetch.ts. */
import type { Form, FormSubmission, FormSubmissionCounts } from "@/api/types";

const DAY = 86_400_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const json = (payload: unknown, status = 200) =>
  new Response(JSON.stringify(payload), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
const failure = (status: number, code: string, message: string) => json({ error: { code, message } }, status);

let sequence = 0;
const nextId = (prefix: string) => `demo-${prefix}-${String((sequence += 1)).padStart(4, "0")}`;

export function createDemoForms(siteId: string) {
  const makeForm = (input: Partial<Form>): Form => ({
    id: nextId("form"),
    siteId,
    slug: "form",
    name: "Form",
    status: "active",
    fields: [],
    version: 1,
    createdAt: ago(40 * DAY),
    updatedAt: ago(DAY),
    ...input,
    settings: {
      honeypotField: "_gotcha",
      rateLimitPerMinute: 10,
      successMessage: "Thank you for your submission.",
      ...input.settings,
    },
  });

  let forms: Form[] = [
    makeForm({
      slug: "contact",
      name: "Contact",
      description: "Questions from the documentation site.",
      fields: [
        { key: "name", label: "Name", type: "text", required: true },
        { key: "email", label: "Email", type: "email", required: true },
        { key: "message", label: "Message", type: "textarea" },
      ],
    }),
    makeForm({ slug: "newsletter", name: "Newsletter" }),
  ];

  const samples: Array<[string, Partial<FormSubmission>, Record<string, unknown>]> = [
    ["contact", { status: "new" }, { name: "Priya Shah", email: "priya@example.com", message: "Is there a guide for self-hosting behind a proxy?", company: "Northwind" }],
    ["contact", { status: "new", starred: true }, { name: "Tomás Rivera", email: "tomas@example.com", message: "We would like to move 40 sites over. Who can help us plan it?" }],
    ["contact", { status: "read" }, { name: "Mei Lin", email: "mei@example.com", message: "Thanks, the webhook docs were clear.", topics: ["docs", "webhooks"] }],
    ["contact", { status: "spam" }, { name: "Best Offers", email: "offers@example.net", message: "Limited time only" }],
    ["newsletter", { status: "new" }, { email: "reader@example.com" }],
  ];
  let submissions: FormSubmission[] = samples.map(([slug, extra, data], i) => {
    const form = forms.find((f) => f.slug === slug)!;
    const at = ago((i + 1) * 5 * 3_600_000);
    return {
      id: nextId("submission"),
      siteId,
      formId: form.id,
      formSlug: slug,
      status: "new",
      starred: false,
      data,
      meta: {
        origin: "https://docs.acme.dev",
        pageUrl: `https://docs.acme.dev/${slug}`,
        locale: "en",
        ...(extra.status === "spam" ? { spamReason: "honeypot" } : {}),
      },
      createdAt: at,
      updatedAt: at,
      ...extra,
    };
  });

  const countsFor = (formId: string): FormSubmissionCounts => {
    const own = submissions.filter((s) => s.formId === formId);
    const count = (status: FormSubmission["status"]) => own.filter((s) => s.status === status).length;
    return {
      total: own.length,
      new: count("new"),
      read: count("read"),
      spam: count("spam"),
      archived: count("archived"),
      starred: own.filter((s) => s.starred).length,
    };
  };
  const view = (form: Form): Form => ({
    ...form,
    submissionCounts: countsFor(form.id),
    lastSubmissionAt: submissions.find((s) => s.formId === form.id)?.createdAt,
  });

  const matching = (form: Form, params: URLSearchParams) => {
    const status = params.get("status");
    const starred = params.get("starred");
    const q = (params.get("q") ?? "").toLowerCase();
    const from = params.get("from") ?? "";
    const to = params.get("to") ?? "";
    return submissions.filter(
      (s) =>
        s.formId === form.id &&
        (!status || s.status === status) &&
        (!starred || String(s.starred) === starred) &&
        (!q || JSON.stringify(s.data).toLowerCase().includes(q)) &&
        (!from || s.createdAt.slice(0, 10) >= from) &&
        (!to || s.createdAt.slice(0, 10) <= to),
    );
  };

  /** Answers a Forms request, or returns null when the path belongs to another API. */
  return function handleForms(url: URL, method: string, body: Record<string, unknown>): Response | null {
    const match = /^\/admin-api\/v1\/sites\/[^/]+\/forms(?:\/([^/]+)(?:\/submissions(?:\/([^/]+))?)?)?$/.exec(url.pathname);
    if (!match) return null;
    const formRef = match[1] ? decodeURIComponent(match[1]) : "";
    const submissionRef = match[2];

    if (!formRef) {
      if (method !== "POST") return json({ forms: forms.map(view) });
      if (forms.some((f) => f.slug === body.slug)) return failure(409, "form_slug_exists", "Form slug already exists");
      const { captchaSecret, ...input } = body as Partial<Form> & { captchaSecret?: string };
      const created = makeForm({
        ...input,
        hasCaptchaSecret: Boolean(captchaSecret),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      forms = [created, ...forms];
      return json({ form: view(created) }, 201);
    }

    const form = forms.find((f) => f.id === formRef || f.slug === formRef);
    if (!form) return failure(404, "form_not_found", "Form not found");

    if (!url.pathname.includes("/submissions")) {
      if (method === "DELETE") {
        forms = forms.filter((f) => f !== form);
        submissions = submissions.filter((s) => s.formId !== form.id);
        return json({ deleted: true, id: form.id });
      }
      if (method === "PATCH") {
        const { settings, captchaSecret, clearCaptchaSecret, expectedVersion: _version, ...changes } = body;
        Object.assign(form, changes, {
          settings: { ...form.settings, ...(settings as Form["settings"] | undefined) },
          hasCaptchaSecret: clearCaptchaSecret ? false : Boolean(captchaSecret) || form.hasCaptchaSecret,
          version: form.version + 1,
          updatedAt: new Date().toISOString(),
        });
      }
      return json({ form: view(form) });
    }

    if (submissionRef === "bulk") {
      const ids = new Set(body.ids as string[]);
      const hit = submissions.filter((s) => s.formId === form.id && ids.has(s.id));
      if (body.action === "delete") submissions = submissions.filter((s) => !hit.includes(s));
      for (const s of hit) {
        if (body.action === "mark_new") s.status = "new";
        if (body.action === "mark_read") s.status = "read";
        if (body.action === "mark_spam") s.status = "spam";
        if (body.action === "archive") s.status = "archived";
        if (body.action === "star") s.starred = true;
        if (body.action === "unstar") s.starred = false;
      }
      return json({ affected: hit.length, action: body.action });
    }

    if (submissionRef === "export") {
      const rows = matching(form, url.searchParams);
      const format = url.searchParams.get("format");
      if (format === "json") return json(rows);
      if (format === "ndjson") return new Response(rows.map((r) => JSON.stringify(r)).join("\n"));
      const keys = [...new Set(rows.flatMap((r) => Object.keys(r.data)))];
      const cell = (v: unknown) => {
        const text = v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
        return `"${text.replace(/"/g, '""')}"`;
      };
      const lines = [["id", "status", "createdAt", ...keys], ...rows.map((r) => [r.id, r.status, r.createdAt, ...keys.map((k) => r.data[k])])];
      return new Response(lines.map((line) => line.map(cell).join(",")).join("\n"), { headers: { "Content-Type": "text/csv" } });
    }

    if (submissionRef) {
      const submission = submissions.find((s) => s.formId === form.id && s.id === submissionRef);
      if (!submission) return failure(404, "submission_not_found", "Submission not found");
      if (method === "DELETE") {
        submissions = submissions.filter((s) => s !== submission);
        return json({ deleted: true, id: submission.id });
      }
      if (method === "PATCH") Object.assign(submission, body, { updatedAt: new Date().toISOString() });
      return json({ submission });
    }

    const own = submissions.filter((s) => s.formId === form.id);
    return json({
      form: view(form),
      submissions: matching(form, url.searchParams),
      counts: countsFor(form.id),
      discoveredKeys: [...new Set(own.flatMap((s) => Object.keys(s.data)))].sort(),
      hasMore: false,
    });
  };
}
