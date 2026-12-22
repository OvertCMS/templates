import type { Form, FormCaptchaProvider } from "@/api/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  DEFAULT_HONEYPOT_FIELD,
  DEFAULT_RATE_LIMIT,
  FORM_LIMITS,
  type FormDraft,
  type FormDraftErrors,
  type FormSettingsDraft,
} from "@/lib/forms";

export function FormProtectionFields({
  draft,
  form,
  onChange,
  errors,
}: {
  draft: FormDraft;
  form?: Form | null;
  onChange: (changes: Partial<FormDraft>) => void;
  errors: FormDraftErrors;
}) {
  const s = draft.settings;
  const set = (changes: Partial<FormSettingsDraft>) => onChange({ settings: { ...s, ...changes } });
  const hasStoredSecret = Boolean(form?.hasCaptchaSecret);

  return (
    <div className="space-y-8">
      <FieldSet legend="After sending">
        <Field
          label="Success message"
          htmlFor="form-success-message"
          description="Returned to your site after a submission is accepted."
        >
          <Input
            id="form-success-message"
            maxLength={FORM_LIMITS.successMessage}
            placeholder="Thank you for your submission."
            value={s.successMessage}
            onChange={(e) => set({ successMessage: e.target.value })}
          />
        </Field>
        <Field
          label="Redirect URL"
          htmlFor="form-redirect-url"
          optional
          description="Where plain HTML forms send visitors next. A path starting with / uses the site's public URL."
          error={errors["settings.redirectUrl"]}
        >
          <Input
            id="form-redirect-url"
            placeholder="/thank-you"
            value={s.redirectUrl}
            aria-invalid={Boolean(errors["settings.redirectUrl"])}
            onChange={(e) => set({ redirectUrl: e.target.value })}
          />
        </Field>
        <Field
          label="Notify by email"
          htmlFor="form-notify-emails"
          optional
          description="One address per line, up to 10. Needs email to be set up in Site Settings."
          error={errors["settings.notifyEmails"]}
        >
          <Textarea
            id="form-notify-emails"
            className="min-h-20"
            placeholder="hello@example.com"
            value={s.notifyEmails}
            aria-invalid={Boolean(errors["settings.notifyEmails"])}
            onChange={(e) => set({ notifyEmails: e.target.value })}
          />
        </Field>
      </FieldSet>

      <FieldSet legend="Who can submit" className="border-t border-border pt-6">
        <Field
          label="Allowed origins"
          htmlFor="form-allowed-origins"
          optional
          description="Websites that may send this form from a browser, one per line. Leave empty to allow any."
          error={errors["settings.allowedOrigins"]}
        >
          <Textarea
            id="form-allowed-origins"
            className="min-h-20 font-mono text-xs"
            placeholder="https://example.com"
            value={s.allowedOrigins}
            aria-invalid={Boolean(errors["settings.allowedOrigins"])}
            onChange={(e) => set({ allowedOrigins: e.target.value })}
          />
        </Field>
        <Field
          orientation="horizontal"
          label="Require an API key"
          htmlFor="form-require-api-key"
          description="Only accept submissions from your server, sent with a key that has the forms:submit scope."
        >
          <Switch
            id="form-require-api-key"
            checked={s.requireApiKey}
            onCheckedChange={(v) => set({ requireApiKey: v })}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Limit per minute"
            htmlFor="form-rate-limit"
            description={`Per visitor, 1 to ${FORM_LIMITS.rateLimitPerMinute}. Default ${DEFAULT_RATE_LIMIT}.`}
            error={errors["settings.rateLimitPerMinute"]}
          >
            <Input
              id="form-rate-limit"
              type="number"
              min={1}
              max={FORM_LIMITS.rateLimitPerMinute}
              placeholder={String(DEFAULT_RATE_LIMIT)}
              value={s.rateLimitPerMinute}
              aria-invalid={Boolean(errors["settings.rateLimitPerMinute"])}
              onChange={(e) => set({ rateLimitPerMinute: e.target.value })}
            />
          </Field>
          <Field
            label="Maximum submissions"
            htmlFor="form-max-submissions"
            description="Stops accepting after this many. Empty means no limit."
            error={errors["settings.maxSubmissions"]}
          >
            <Input
              id="form-max-submissions"
              type="number"
              min={0}
              placeholder="No limit"
              value={s.maxSubmissions}
              aria-invalid={Boolean(errors["settings.maxSubmissions"])}
              onChange={(e) => set({ maxSubmissions: e.target.value })}
            />
          </Field>
        </div>
      </FieldSet>

      <FieldSet legend="Spam protection" className="border-t border-border pt-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Honeypot field"
            htmlFor="form-honeypot"
            description="A hidden field only bots fill in. Those submissions go to Spam."
          >
            <Input
              id="form-honeypot"
              className="font-mono text-xs"
              placeholder={DEFAULT_HONEYPOT_FIELD}
              value={s.honeypotField}
              onChange={(e) => set({ honeypotField: e.target.value })}
            />
          </Field>
          <Field
            label="Minimum fill time (ms)"
            htmlFor="form-min-submit"
            description="Faster submissions go to Spam. Needs the JavaScript integration."
            error={errors["settings.minSubmitMs"]}
          >
            <Input
              id="form-min-submit"
              type="number"
              min={0}
              max={FORM_LIMITS.minSubmitMs}
              placeholder="Off"
              value={s.minSubmitMs}
              aria-invalid={Boolean(errors["settings.minSubmitMs"])}
              onChange={(e) => set({ minSubmitMs: e.target.value })}
            />
          </Field>
        </div>

        <Field label="CAPTCHA provider" htmlFor="form-captcha-provider">
          <Select
            value={s.captchaProvider}
            onValueChange={(v) => set({ captchaProvider: v as FormCaptchaProvider | "none" })}
          >
            <SelectTrigger id="form-captcha-provider">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">None</SelectItem>
              <SelectItem value="turnstile">Cloudflare Turnstile</SelectItem>
              <SelectItem value="hcaptcha">hCaptcha</SelectItem>
            </SelectContent>
          </Select>
        </Field>

        {s.captchaProvider !== "none" || hasStoredSecret ? (
          <FieldGroup>
            {s.captchaProvider !== "none" ? (
              <Field label="CAPTCHA site key" htmlFor="form-captcha-site-key" description="Public. Used by the widget on your page.">
                <Input
                  id="form-captcha-site-key"
                  className="font-mono text-xs"
                  maxLength={FORM_LIMITS.captchaSiteKey}
                  value={s.captchaSiteKey}
                  onChange={(e) => set({ captchaSiteKey: e.target.value })}
                />
              </Field>
            ) : null}
            <Field
              label="CAPTCHA secret key"
              htmlFor="form-captcha-secret"
              description={
                draft.clearCaptchaSecret
                  ? "The saved secret will be deleted when you save."
                  : hasStoredSecret
                    ? "A secret is saved. It can't be shown again; enter a new one to replace it."
                    : "Stored encrypted and never shown again."
              }
              error={errors.captchaSecret}
              trailing={
                hasStoredSecret ? (
                  draft.clearCaptchaSecret ? (
                    <Badge variant="warning" size="sm">
                      Will be cleared
                    </Badge>
                  ) : (
                    <Badge variant="success" size="sm" dot>
                      Saved
                    </Badge>
                  )
                ) : undefined
              }
            >
              <div className="flex items-center gap-2">
                <Input
                  id="form-captcha-secret"
                  type="password"
                  autoComplete="new-password"
                  className="font-mono text-xs"
                  placeholder={hasStoredSecret && !draft.clearCaptchaSecret ? "••••••••••••" : undefined}
                  value={draft.captchaSecret}
                  aria-invalid={Boolean(errors.captchaSecret)}
                  onChange={(e) => onChange({ captchaSecret: e.target.value })}
                />
                {hasStoredSecret ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="shrink-0"
                    onClick={() => onChange({ clearCaptchaSecret: !draft.clearCaptchaSecret, captchaSecret: "" })}
                  >
                    {draft.clearCaptchaSecret ? "Keep Secret" : "Clear Secret"}
                  </Button>
                ) : null}
              </div>
            </Field>
          </FieldGroup>
        ) : null}
      </FieldSet>

      <FieldSet legend="Privacy" className="border-t border-border pt-6">
        <Field
          orientation="horizontal"
          label="Store visitor IP addresses"
          htmlFor="form-store-raw-ip"
          description="Off by default: only a one-way hash is kept. Turn this on only if your privacy policy covers it."
        >
          <Switch id="form-store-raw-ip" checked={s.storeRawIp} onCheckedChange={(v) => set({ storeRawIp: v })} />
        </Field>
      </FieldSet>
    </div>
  );
}
