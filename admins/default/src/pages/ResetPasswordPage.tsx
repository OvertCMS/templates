import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { ApiError, issuesByField } from "@/api/client";
import { authApi } from "@/api/endpoints";
import { FieldError, FormErrorBanner } from "@/components/FormErrorBanner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { extractLinkToken, RESET_PASSWORD_MIN_LENGTH, resetTokenProblem } from "@/lib/auth-recovery";
import { AuthScreen } from "@/pages/AuthPage";

const LINK = "font-medium text-foreground underline underline-offset-4 hover:text-brand";

/**
 * `/reset-password`: choose a new password with the token from the reset email. The emailed link
 * carries `?token=`; without it, the one-time code (or the whole link) can be pasted. The token is
 * taken out of the address bar once read, so it doesn't linger in history or screenshots.
 */
export function ResetPasswordPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { refetchMe } = useAuth();

  const [linkToken] = useState(() => searchParams.get("token")?.trim() ?? "");
  const [pastedToken, setPastedToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!searchParams.has("token")) return;
    setSearchParams(
      (p) => {
        p.delete("token");
        return p;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams]);

  const token = linkToken || extractLinkToken(pastedToken);
  const issues = issuesByField(error);
  const tokenProblem = resetTokenProblem(error);

  const tooShort = password.length > 0 && password.length < RESET_PASSWORD_MIN_LENGTH;
  const mismatch = confirm.length > 0 && confirm !== password;
  const ready = Boolean(token) && password.length >= RESET_PASSWORD_MIN_LENGTH && confirm === password;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!ready) return;
    setError(null);
    setBusy(true);
    try {
      await authApi.resetPassword(token, password);
      setDone(true);
      setPassword("");
      setConfirm("");
      // The server ended every session, including any in this browser.
      void refetchMe().catch(() => undefined);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <AuthScreen>
        <div className="space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold text-foreground">Password updated</h1>
            <p className="text-sm text-muted-foreground">
              Your password was changed and every session was signed out. Sign in with your new password.
            </p>
          </div>
          <Alert variant="success">
            <CheckCircle2 />
            <AlertDescription>Use your new password the next time you sign in.</AlertDescription>
          </Alert>
          <Button asChild size="xl" className="w-full">
            <Link to="/auth">Sign in</Link>
          </Button>
        </div>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen>
      <div className="space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold text-foreground">Choose a new password</h1>
          <p className="text-sm text-muted-foreground">
            Pick a password of at least {RESET_PASSWORD_MIN_LENGTH} characters. Every session is signed out once it
            changes.
          </p>
        </div>

        {tokenProblem ? (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertTitle>{tokenProblem === "expired" ? "This reset link has expired" : "This reset link isn't valid"}</AlertTitle>
            <AlertDescription>
              Reset links and codes work once and expire after 30 minutes.{" "}
              <Link to="/forgot-password" className={LINK}>
                Request a new reset link
              </Link>
              .
            </AlertDescription>
          </Alert>
        ) : error instanceof ApiError && error.code === "user_disabled" ? (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertTitle>This account is disabled</AlertTitle>
            <AlertDescription>Ask a workspace owner or admin to reactivate it.</AlertDescription>
          </Alert>
        ) : (
          <FormErrorBanner error={error} title="Couldn't reset your password" hideMatchedFieldIssues />
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {linkToken ? (
            <Alert variant="success">
              <CheckCircle2 />
              <AlertDescription>Reset link detected. Choose your new password below.</AlertDescription>
            </Alert>
          ) : (
            <Field
              label="Reset code"
              htmlFor="reset-token"
              description={pastedToken ? "Code taken from what you pasted." : "Paste the code from the email, or the whole link."}
            >
              <Input
                id="reset-token"
                value={pastedToken}
                onChange={(e) => setPastedToken(extractLinkToken(e.target.value))}
                placeholder="One-time reset code"
                autoComplete="one-time-code"
                spellCheck={false}
                aria-invalid={Boolean(issues.token?.length) || (touched && !token)}
                className="h-10 font-mono"
                required
              />
              <FieldError issues={issues.token} />
              {touched && !token ? <p className="text-xs font-medium text-destructive">Enter the reset code.</p> : null}
            </Field>
          )}

          <Field label="New password" htmlFor="reset-password">
            <Input
              id="reset-password"
              type="password"
              autoComplete="new-password"
              placeholder={`Minimum ${RESET_PASSWORD_MIN_LENGTH} characters`}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={Boolean(issues.newPassword?.length) || (touched && tooShort)}
              className="h-10"
              required
            />
            <FieldError issues={issues.newPassword} />
            {(touched || confirm.length > 0) && tooShort ? (
              <p className="text-xs font-medium text-destructive">
                Use at least {RESET_PASSWORD_MIN_LENGTH} characters.
              </p>
            ) : null}
          </Field>

          <Field label="Confirm new password" htmlFor="reset-password-confirm">
            <Input
              id="reset-password-confirm"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              aria-invalid={mismatch}
              className="h-10"
              required
            />
            {mismatch ? <p className="text-xs font-medium text-destructive">The passwords don&apos;t match.</p> : null}
          </Field>

          <Button type="submit" size="xl" className="mt-1 w-full" loading={busy} disabled={busy}>
            {busy ? "Updating password…" : "Update password"}
          </Button>
        </form>
      </div>

      <p className="text-sm text-muted-foreground">
        Need a new code?{" "}
        <Link to="/forgot-password" className={LINK}>
          Request another
        </Link>{" "}
        or{" "}
        <Link to="/auth" className={LINK}>
          sign in
        </Link>
        .
      </p>
    </AuthScreen>
  );
}
