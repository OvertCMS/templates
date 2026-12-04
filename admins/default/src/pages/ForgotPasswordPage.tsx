import { useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { MailCheck, ShieldAlert } from "lucide-react";
import { issuesByField } from "@/api/client";
import { authApi } from "@/api/endpoints";
import { FieldError, FormErrorBanner } from "@/components/FormErrorBanner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authStatusQuery, isEmailUnavailable } from "@/lib/auth-recovery";
import { AuthScreen } from "@/pages/AuthPage";

const LINK = "font-medium text-foreground underline underline-offset-4 hover:text-brand";

/** Explains that reset emails can't be sent here, and where to get help instead. */
function ResetUnavailable({ dashboardUrl }: { dashboardUrl?: string }) {
  return (
    <Alert variant="info">
      <ShieldAlert />
      <AlertTitle>Password reset by email isn&apos;t available</AlertTitle>
      <AlertDescription>
        Email isn&apos;t set up for this workspace yet. Ask a workspace owner or admin to reset your password from the
        Team page.
        {dashboardUrl ? (
          <>
            {" "}
            You can also get help from your{" "}
            <a href={dashboardUrl} target="_blank" rel="noopener noreferrer" className={LINK}>
              OvertCMS Cloud dashboard
            </a>
            .
          </>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

/** `/forgot-password`: request a reset link and one-time code by email. */
export function ForgotPasswordPage() {
  const location = useLocation();
  const fromSignIn = (location.state as { email?: string } | null)?.email ?? "";

  const status = useQuery(authStatusQuery).data ?? null;
  const resetDisabled = status?.passwordResetEnabled === false;

  const [email, setEmail] = useState(fromSignIn);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [sent, setSent] = useState(false);

  const issues = issuesByField(error);
  const unavailable = resetDisabled || isEmailUnavailable(error);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await authApi.forgotPassword(email.trim());
      setSent(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthScreen>
      {sent ? (
        <div className="space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold text-foreground">Check your email</h1>
            <p className="text-sm text-muted-foreground">
              If an account exists for that email, we sent a password reset link and one-time code.
            </p>
          </div>
          <Alert variant="success">
            <MailCheck />
            <AlertDescription>
              The link works once and expires in 30 minutes. Open it, or paste the code on the next screen.
            </AlertDescription>
          </Alert>
          <Button asChild size="xl" className="w-full">
            <Link to="/reset-password">Enter reset code</Link>
          </Button>
          <p className="text-sm text-muted-foreground">
            Didn&apos;t get it?{" "}
            <button type="button" className={LINK} onClick={() => setSent(false)}>
              Try another email
            </button>
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold text-foreground">Reset your password</h1>
            <p className="text-sm text-muted-foreground">
              Enter the email you sign in with. We&apos;ll send you a reset link and a one-time code.
            </p>
          </div>

          {unavailable ? (
            <ResetUnavailable dashboardUrl={status?.managed?.dashboardUrl} />
          ) : (
            <>
              <FormErrorBanner error={error} title="Couldn't send a reset link" hideMatchedFieldIssues />
              <form onSubmit={handleSubmit} className="space-y-4">
                <Field label="Email" htmlFor="forgot-email">
                  <Input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    aria-invalid={Boolean(issues.email?.length)}
                    className="h-10"
                    autoFocus={!fromSignIn}
                    required
                  />
                  <FieldError issues={issues.email} />
                </Field>
                <Button type="submit" size="xl" className="mt-1 w-full" loading={busy} disabled={busy || !email.trim()}>
                  {busy ? "Sending…" : "Send reset link"}
                </Button>
              </form>
            </>
          )}
        </div>
      )}

      <p className="text-sm text-muted-foreground">
        Remembered it?{" "}
        <Link to="/auth" className={LINK}>
          Back to sign in
        </Link>
      </p>
    </AuthScreen>
  );
}
