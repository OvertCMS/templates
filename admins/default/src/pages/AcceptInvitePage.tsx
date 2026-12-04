import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { issuesByField } from "@/api/client";
import { usersApi } from "@/api/endpoints";
import { FieldError, FormErrorBanner } from "@/components/FormErrorBanner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useAuth } from "@/contexts/AuthContext";
import { extractLinkToken } from "@/lib/auth-recovery";
import { AuthBrandMark, AuthPattern, AuthPatternPanel } from "@/pages/AuthPage";

/** Invitation links carry `?token=`, like reset links; paste either the link or the code. */
export const extractInviteToken = extractLinkToken;

export function AcceptInvitePage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { refetchMe } = useAuth();

  const urlToken = searchParams.get("token")?.trim() ?? "";
  const hasUrlToken = Boolean(urlToken);
  const emailFromUrl = searchParams.get("email")?.trim() ?? "";

  const [manualToken, setManualToken] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const issues = issuesByField(error);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const resolvedToken = hasUrlToken ? urlToken : extractInviteToken(manualToken);
      const res = await usersApi.acceptInvitation({
        token: resolvedToken,
        displayName: displayName.trim() || undefined,
        password,
      });
      await refetchMe();
      toast.success("Invitation accepted. Welcome to OvertCMS!");
      if (res.mfaEnrollmentRequired) {
        toast.warning("Your organization requires 2FA enrollment for your role.");
        navigate("/account", { replace: true });
      } else {
        navigate("/", { replace: true });
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const tokenLooksPasted = !hasUrlToken && manualToken.length > 0;

  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-2">
      <AuthPatternPanel />

      <main className="relative flex min-h-screen flex-col overflow-hidden px-5 py-10 sm:px-8">
        {/* Narrow screens: a faint band of the same pattern behind the top of the page */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-56 [mask-image:linear-gradient(to_bottom,#000,transparent)] lg:hidden"
        >
          <AuthPattern />
        </div>

        <div className="relative m-auto w-full max-w-[384px] space-y-8">
          {/* The left panel carries the brand on desktop; show it above the form on small screens. */}
          <AuthBrandMark className="lg:hidden" />
          <div className="space-y-6">
            <div className="space-y-1.5">
              <h1 className="text-2xl font-semibold text-foreground">Join your workspace</h1>
              <p className="text-sm text-muted-foreground">
                Choose your display name and password to activate your invitation.
              </p>
            </div>

            <FormErrorBanner error={error} title="Unable to accept invitation" hideMatchedFieldIssues />

            <form onSubmit={handleSubmit} className="space-y-4">
              {hasUrlToken ? (
                <div>
                  <Alert variant="success">
                    <CheckCircle2 />
                    <AlertDescription>Invitation link detected &mdash; complete your account below.</AlertDescription>
                  </Alert>
                  <FieldError issues={issues.token} />
                </div>
              ) : (
                <Field
                  label="Invitation Link or Code"
                  htmlFor="invite-token"
                  description={
                    tokenLooksPasted ? "Code extracted from your invitation." : "Paste the full link or just the code."
                  }
                >
                  <Input
                    id="invite-token"
                    value={manualToken}
                    onChange={(e) => setManualToken(extractInviteToken(e.target.value))}
                    placeholder="Invitation link or code"
                    aria-invalid={Boolean(issues.token?.length)}
                    className="h-10 font-mono"
                    required
                  />
                  <FieldError issues={issues.token} />
                </Field>
              )}

              <Field label="Full Name" htmlFor="invite-display-name">
                <Input
                  id="invite-display-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Jordan Taylor"
                  autoComplete="name"
                  aria-invalid={Boolean(issues.displayName?.length)}
                  className="h-10"
                />
                <FieldError issues={issues.displayName} />
              </Field>

              {emailFromUrl ? (
                <Field label="Email" htmlFor="invite-email" description="Set by your invitation.">
                  <Input
                    id="invite-email"
                    type="email"
                    autoComplete="email"
                    value={emailFromUrl}
                    readOnly
                    className="h-10"
                  />
                </Field>
              ) : null}

              <Field label="Password" htmlFor="invite-password">
                <Input
                  id="invite-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  autoComplete="new-password"
                  aria-invalid={Boolean(issues.password?.length)}
                  className="h-10"
                  required
                />
                <FieldError issues={issues.password} />
              </Field>

              <Button type="submit" size="xl" className="mt-1 w-full" loading={busy} disabled={busy}>
                {busy ? "Activating account…" : "Accept & Sign In"}
              </Button>
            </form>
          </div>

          <p className="text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link to="/auth" className="font-medium text-foreground underline underline-offset-4 hover:text-brand">
              Sign in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
