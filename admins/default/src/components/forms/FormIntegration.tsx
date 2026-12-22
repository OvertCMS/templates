import { AlertTriangle, Info } from "lucide-react";
import type { Form } from "@/api/types";
import { Code, CodeBlock, CopyButton } from "@/components/patterns";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useSite } from "@/contexts/SiteContext";
import { buildFetchSnippet, buildHtmlSnippet, formSubmitUrl, htmlFormLimitations } from "@/lib/forms";

/** Endpoint address and copy-paste snippets for a saved form. */
export function FormIntegration({ form }: { form: Form }) {
  const { siteSlug, defaultSiteSlug } = useSite();
  const target = { siteSlug, defaultSiteSlug };
  const endpoint = formSubmitUrl({ ...target, slug: form.slug });
  const limitations = htmlFormLimitations(form.settings);

  return (
    <div className="space-y-6">
      {form.status !== "active" ? (
        <Alert variant="warning">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>This form is {form.status}</AlertTitle>
          <AlertDescription>It turns submissions away until you set its status to Active.</AlertDescription>
        </Alert>
      ) : null}

      <Field
        label="Submission URL"
        htmlFor="form-endpoint"
        description="Send any fields you like as JSON or as a normal HTML form post."
      >
        <div className="flex items-center gap-2">
          <Input id="form-endpoint" readOnly value={endpoint} className="font-mono text-xs" onFocus={(e) => e.target.select()} />
          <CopyButton value={endpoint} label="Copy submission URL" variant="outline" size="icon" />
        </div>
      </Field>

      <section className="space-y-3">
        <div className="space-y-0.5">
          <h3 className="text-sm font-medium text-foreground">HTML form</h3>
          <p className="text-sm text-muted-foreground">
            Works on any page with no JavaScript. Visitors go to your redirect URL after sending, if you set one.
          </p>
        </div>
        {limitations.length > 0 ? (
          <Alert variant="warning">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Use the JavaScript version for this form</AlertTitle>
            <AlertDescription>
              <ul className="list-disc space-y-1 pl-4">
                {limitations.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}
        <CodeBlock title="Form markup" language="html" code={buildHtmlSnippet(form, target)} copyLabel="Copy HTML form" />
      </section>

      <section className="space-y-3">
        <div className="space-y-0.5">
          <h3 className="text-sm font-medium text-foreground">JavaScript</h3>
          <p className="text-sm text-muted-foreground">
            Sends JSON with an <Code>Idempotency-Key</Code>, so a retry is never stored twice.
          </p>
        </div>
        <CodeBlock title="Fetch request" language="js" code={buildFetchSnippet(form, target)} copyLabel="Copy fetch code" />
      </section>

      {!form.fields?.length ? (
        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Name, email and message are only examples. This form accepts whatever fields you send.
        </p>
      ) : null}
    </div>
  );
}
