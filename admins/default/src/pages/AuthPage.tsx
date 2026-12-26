import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Fingerprint, KeyRound, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { ApiError, issuesByField } from "@/api/client";
import { authApi } from "@/api/endpoints";
import { FieldError, FormErrorBanner } from "@/components/FormErrorBanner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { authStatusQuery } from "@/lib/auth-recovery";
import { getPasskeyAssertion, isWebAuthnSupported } from "@/lib/webauthn";
import { cn } from "@/lib/utils";

interface MfaChallengeState {
  token: string;
  methods: string[];
  email: string;
}

/** Product mark used across the unauthenticated screens. */
export function AuthBrandMark({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-xs font-semibold tracking-tight text-primary-foreground shadow-xs">
        OC
      </div>
      <span className="text-base font-semibold tracking-[-0.01em] text-foreground">OvertCMS</span>
    </div>
  );
}

/**
 * Decorative, theme-aware pattern: a fine 48px grid with "+" marks on every fourth
 * intersection, fading out from the centre. Drawn in currentColor.
 */
export function AuthPattern({ className }: { className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const grid = `${uid}-grid`;
  const plus = `${uid}-plus`;
  const fade = `${uid}-fade`;
  const mask = `${uid}-mask`;
  return (
    <svg
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0 h-full w-full text-foreground", className)}
    >
      <defs>
        <pattern id={grid} width="48" height="48" patternUnits="userSpaceOnUse" x="-0.5" y="-0.5">
          <path d="M48 0H0V48" fill="none" stroke="currentColor" strokeOpacity="0.08" strokeWidth="1" />
        </pattern>
        <pattern id={plus} width="192" height="192" patternUnits="userSpaceOnUse" x="-0.5" y="-0.5">
          <path d="M96 89v14M89 96h14" fill="none" stroke="currentColor" strokeOpacity="0.32" strokeWidth="1" />
        </pattern>
        <radialGradient id={fade} cx="50%" cy="46%" r="62%">
          <stop offset="0%" stopColor="#fff" stopOpacity="1" />
          <stop offset="55%" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <mask id={mask}>
          <rect width="100%" height="100%" fill={`url(#${fade})`} />
        </mask>
      </defs>
      <g mask={`url(#${mask})`}>
        <rect width="100%" height="100%" fill={`url(#${grid})`} />
        <rect width="100%" height="100%" fill={`url(#${plus})`} />
      </g>
    </svg>
  );
}

/** Left half of the auth screens: brand at the top, a footer line, and the pattern behind them. */
export function AuthPatternPanel() {
  return (
    <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-border bg-canvas p-10 lg:flex">
      <AuthPattern />
      <AuthBrandMark className="relative" />
      <p className="relative text-xs text-faint">OvertCMS &middot; Editorial &amp; agent workspace</p>
    </aside>
  );
}

/**
 * The unauthenticated page frame: the pattern panel on the left (desktop), and a centred 384px
 * column on the right with a faint band of the pattern above it on small screens.
 */
export function AuthScreen({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-2">
      <AuthPatternPanel />

      <main className="relative flex min-h-screen flex-col overflow-hidden px-5 py-10 sm:px-8">
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-56 [mask-image:linear-gradient(to_bottom,#000,transparent)] lg:hidden"
        >
          <AuthPattern />
        </div>

        <div className="relative m-auto w-full max-w-[384px] space-y-8">
          {/* The left panel carries the brand on desktop; show it above the form on small screens. */}
          <AuthBrandMark className="lg:hidden" />
          {children}
        </div>
      </main>
    </div>
  );
}

export function AuthPage() {
  const navigate = useNavigate();
  const { refetchMe, sessionExpired } = useAuth();

  const [tab, setTab] = useState<"signin" | "setup">("signin");
  const [setupAlreadyDoneNotice, setSetupAlreadyDoneNotice] = useState(false);

  const statusQuery = useQuery(authStatusQuery);

  const authStatus = statusQuery.data ?? null;
  const statusKnown = authStatus !== null;
  const setupRequired = authStatus?.setupRequired ?? false;
  const setupTokenRequired = authStatus?.setupTokenRequired === true;
  const setupTokenConfigured = authStatus?.setupTokenConfigured ?? true;
  const oidcEnabled = authStatus ? authStatus.oidcEnabled : true;
  const smtpVerified = authStatus?.smtpVerified ?? false;
  const passwordResetEnabled = authStatus?.passwordResetEnabled === true;
  const managedDashboardUrl = authStatus?.managed?.dashboardUrl;

  useEffect(() => {
    if (!authStatus) return;
    setTab(authStatus.setupRequired ? "setup" : "signin");
  }, [authStatus]);

  // Sign In state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState<unknown>(null);
  const [loginBusy, setLoginBusy] = useState(false);

  // Setup Owner state
  const [setupEmail, setSetupEmail] = useState("");
  const [setupDisplayName, setSetupDisplayName] = useState("");
  const [setupPassword, setSetupPassword] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [setupError, setSetupError] = useState<unknown>(null);
  const [setupBusy, setSetupBusy] = useState(false);

  // OIDC state
  const [oidcBusy, setOidcBusy] = useState(false);

  // Pre-auth MFA challenge state
  const [mfaChallenge, setMfaChallenge] = useState<MfaChallengeState | null>(null);
  const [mfaTab, setMfaTab] = useState<"totp" | "webauthn" | "recovery_code">("totp");
  const [totpCode, setTotpCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [mfaError, setMfaError] = useState<unknown>(null);
  const [mfaBusy, setMfaBusy] = useState(false);

  const finishAuthSuccess = async (enrollmentRequired?: boolean) => {
    await refetchMe();
    if (enrollmentRequired) {
      toast.warning("Your organization requires 2FA. Please set it up in Account & Security.");
      navigate("/account", { replace: true });
    } else {
      navigate("/", { replace: true });
    }
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginBusy(true);
    try {
      const res = await authApi.login({
        email: loginEmail.trim(),
        password: loginPassword,
      });
      if (res.mfaRequired && res.mfaChallengeToken) {
        const methods = res.mfaMethods ?? ["totp"];
        setMfaChallenge({
          token: res.mfaChallengeToken,
          methods,
          email: loginEmail.trim(),
        });
        setMfaTab(methods.includes("totp") ? "totp" : methods.includes("webauthn") ? "webauthn" : "recovery_code");
        setMfaError(null);
        setTotpCode("");
        setRecoveryCode("");
        return;
      }
      toast.success("Signed in");
      await finishAuthSuccess(res.mfaEnrollmentRequired);
    } catch (err) {
      setLoginError(err);
    } finally {
      setLoginBusy(false);
    }
  };

  const handleSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSetupError(null);
    setSetupBusy(true);
    try {
      const res = await authApi.setupOwner({
        email: setupEmail.trim(),
        displayName: setupDisplayName.trim() || undefined,
        password: setupPassword,
        ...(setupTokenRequired ? { setupToken: setupToken.trim() } : {}),
      });
      toast.success("Owner account created");
      await finishAuthSuccess(res.mfaEnrollmentRequired);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.code === "setup_already_completed") {
        setSetupAlreadyDoneNotice(true);
        setLoginEmail(setupEmail.trim());
        setTab("signin");
        toast.info("Workspace setup is already complete. Please sign in.");
        return;
      }
      setSetupError(err);
    } finally {
      setSetupBusy(false);
    }
  };

  const handleOidcLogin = async () => {
    setLoginError(null);
    setOidcBusy(true);
    try {
      const res = await authApi.startOidcLogin();
      if (res.authUrl) {
        window.location.assign(res.authUrl);
      }
    } catch (err) {
      setLoginError(err);
    } finally {
      setOidcBusy(false);
    }
  };

  const handleMfaCodeSubmit = async (e: FormEvent, method: "totp" | "recovery_code") => {
    e.preventDefault();
    if (!mfaChallenge) return;
    setMfaError(null);
    setMfaBusy(true);
    try {
      const res = await authApi.verifyMfaChallenge({
        mfaChallengeToken: mfaChallenge.token,
        method,
        totpCode: method === "totp" ? totpCode.trim() : undefined,
        recoveryCode: method === "recovery_code" ? recoveryCode.trim() : undefined,
      });
      toast.success("Two-factor verification complete");
      await finishAuthSuccess(res.mfaEnrollmentRequired);
    } catch (err) {
      setMfaError(err);
    } finally {
      setMfaBusy(false);
    }
  };

  const handleMfaPasskeyVerify = async () => {
    if (!mfaChallenge) return;
    setMfaError(null);
    setMfaBusy(true);
    try {
      const challenge = await authApi.beginWebAuthnLogin(mfaChallenge.token);
      const assertion = await getPasskeyAssertion(challenge);
      const res = await authApi.verifyMfaChallenge({
        mfaChallengeToken: mfaChallenge.token,
        method: "webauthn",
        webauthn: assertion,
      });
      toast.success("Passkey verified");
      await finishAuthSuccess(res.mfaEnrollmentRequired);
    } catch (err) {
      setMfaError(err);
    } finally {
      setMfaBusy(false);
    }
  };

  const setupIssues = issuesByField(setupError);
  const loginIssues = issuesByField(loginError);

  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-2">
      <AuthPatternPanel />

      <main className="relative flex min-h-screen flex-col overflow-hidden px-5 py-10 sm:px-8">
        {/* Narrow screens: a faint band of the same pattern behind the top of the page */}
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-56 [mask-image:linear-gradient(to_bottom,#000,transparent)] lg:hidden">
          <AuthPattern />
        </div>

        <div className="relative m-auto w-full max-w-[384px] space-y-8">
          {/* The left panel carries the brand on desktop; show it above the form on small screens. */}
          <AuthBrandMark className="lg:hidden" />
          <div>
            {mfaChallenge ? (
              <div className="space-y-6">
                <div className="space-y-3">
                  <Button
                    type="button"
                    variant="ghost-muted"
                    size="sm"
                    className="-ml-2"
                    onClick={() => {
                      setMfaChallenge(null);
                      setMfaError(null);
                    }}
                  >
                    <ArrowLeft />
                    Back to sign in
                  </Button>
                  <div className="space-y-1.5">
                    <h1 className="text-2xl font-semibold text-foreground">Two-Factor Verification</h1>
                    <p className="text-sm text-muted-foreground">
                      Confirm your identity for{" "}
                      <span className="break-all font-medium text-foreground">{mfaChallenge.email}</span> to continue.
                    </p>
                  </div>
                </div>

                <FormErrorBanner error={mfaError} title="Verification failed" />

                <Tabs value={mfaTab} onValueChange={(v) => setMfaTab(v as typeof mfaTab)}>
                  <TabsList className="grid h-10 w-full grid-cols-3">
                    <TabsTrigger value="totp" disabled={!mfaChallenge.methods.includes("totp")}>
                      Authenticator
                    </TabsTrigger>
                    <TabsTrigger value="webauthn" disabled={!mfaChallenge.methods.includes("webauthn")}>
                      Passkey
                    </TabsTrigger>
                    <TabsTrigger value="recovery_code">Recovery</TabsTrigger>
                  </TabsList>

                  <TabsContent value="totp" className="mt-5">
                    <form onSubmit={(e) => handleMfaCodeSubmit(e, "totp")} className="space-y-5">
                      <Field label="6-digit authenticator code" htmlFor="mfa-totp">
                        <Input
                          id="mfa-totp"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          placeholder="123456"
                          value={totpCode}
                          onChange={(e) => setTotpCode(e.target.value)}
                          className="h-10 font-mono tracking-[0.25em]"
                          autoFocus
                          required
                        />
                      </Field>
                      <Button
                        type="submit"
                        size="xl"
                        className="w-full"
                        loading={mfaBusy}
                        disabled={mfaBusy || totpCode.trim().length < 6}
                      >
                        {mfaBusy ? "Verifying…" : "Verify & Sign In"}
                      </Button>
                    </form>
                  </TabsContent>

                  <TabsContent value="webauthn" className="mt-5 space-y-4">
                    <p className="text-sm text-muted-foreground">
                      Press the button below and confirm with your device passkey or security key.
                    </p>
                    {!isWebAuthnSupported() && (
                      <p className="text-xs text-destructive">WebAuthn passkeys are not supported in this browser.</p>
                    )}
                    <Button
                      type="button"
                      size="xl"
                      className="w-full"
                      onClick={handleMfaPasskeyVerify}
                      loading={mfaBusy}
                      disabled={mfaBusy || !isWebAuthnSupported()}
                    >
                      {!mfaBusy && <Fingerprint />}
                      {mfaBusy ? "Waiting for passkey…" : "Sign in with Passkey"}
                    </Button>
                  </TabsContent>

                  <TabsContent value="recovery_code" className="mt-5">
                    <form onSubmit={(e) => handleMfaCodeSubmit(e, "recovery_code")} className="space-y-5">
                      <Field
                        label="Single-use recovery code"
                        htmlFor="mfa-recovery"
                        description="Each recovery code works once. Generate new ones in Account & Security."
                      >
                        <Input
                          id="mfa-recovery"
                          placeholder="XXXX-XXXX-XXXX"
                          value={recoveryCode}
                          onChange={(e) => setRecoveryCode(e.target.value)}
                          className="h-10 font-mono uppercase"
                          required
                        />
                      </Field>
                      <Button
                        type="submit"
                        size="xl"
                        className="w-full"
                        loading={mfaBusy}
                        disabled={mfaBusy || !recoveryCode.trim()}
                      >
                        {!mfaBusy && <KeyRound />}
                        {mfaBusy ? "Verifying…" : "Use Recovery Code"}
                      </Button>
                    </form>
                  </TabsContent>
                </Tabs>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="space-y-1.5">
                  <h1 className="text-2xl font-semibold text-foreground">
                    {tab === "signin" ? "Welcome back" : "Create your workspace"}
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    {tab === "signin"
                      ? "Sign in to your OvertCMS workspace to continue."
                      : "Set up the initial owner account for this workspace."}
                  </p>
                </div>

                <Tabs value={tab} onValueChange={(v) => setTab(v as "signin" | "setup")} className="space-y-5">
                  {!statusKnown && (
                    <TabsList className="grid h-10 w-full grid-cols-2">
                      <TabsTrigger value="signin">Sign In</TabsTrigger>
                      <TabsTrigger value="setup">First-Time Setup</TabsTrigger>
                    </TabsList>
                  )}

                  <TabsContent value="signin" className="mt-0 space-y-5">
                    {sessionExpired && (
                      <Alert variant="info">
                        <ShieldAlert />
                        <AlertTitle>Your session ended</AlertTitle>
                        <AlertDescription>
                          {managedDashboardUrl ? (
                            <>
                              Reopen Admin from your{" "}
                              <a
                                href={managedDashboardUrl}
                                className="font-medium text-foreground underline underline-offset-4 hover:text-brand"
                              >
                                OvertCMS Cloud dashboard
                              </a>
                              , or sign in below.
                            </>
                          ) : (
                            "Sign in again to continue."
                          )}
                        </AlertDescription>
                      </Alert>
                    )}

                    {setupAlreadyDoneNotice && (
                      <Alert variant="info">
                        <ShieldAlert />
                        <AlertTitle>Workspace already initialized</AlertTitle>
                        <AlertDescription>
                          An owner account already exists for this workspace. Sign in below to continue.
                        </AlertDescription>
                      </Alert>
                    )}

                    <FormErrorBanner error={loginError} title="Sign in failed" hideMatchedFieldIssues />

                    <form onSubmit={handleLoginSubmit} className="space-y-4">
                      <Field label="Email" htmlFor="login-email">
                        <Input
                          id="login-email"
                          type="email"
                          autoComplete="email"
                          placeholder="you@company.com"
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                          aria-invalid={Boolean(loginIssues.email?.length)}
                          className="h-10"
                          required
                        />
                        <FieldError issues={loginIssues.email} />
                      </Field>
                      <Field
                        label="Password"
                        htmlFor="login-password"
                        trailing={
                          passwordResetEnabled ? (
                            <Link
                              to="/forgot-password"
                              state={{ email: loginEmail.trim() }}
                              className="text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                            >
                              Forgot password?
                            </Link>
                          ) : null
                        }
                      >
                        <Input
                          id="login-password"
                          type="password"
                          autoComplete="current-password"
                          placeholder="••••••••"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          aria-invalid={Boolean(loginIssues.password?.length)}
                          className="h-10"
                          required
                        />
                        <FieldError issues={loginIssues.password} />
                      </Field>
                      <Button type="submit" size="xl" className="mt-1 w-full" loading={loginBusy} disabled={loginBusy}>
                        {loginBusy ? "Signing in…" : "Sign In"}
                      </Button>
                    </form>

                    {!passwordResetEnabled && managedDashboardUrl ? (
                      <p className="text-xs text-muted-foreground">
                        Can&apos;t sign in? Ask a workspace admin to send you a reset, or get help from your{" "}
                        <a
                          href={managedDashboardUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-foreground underline underline-offset-4 hover:text-brand"
                        >
                          OvertCMS Cloud dashboard
                        </a>
                        .
                      </p>
                    ) : null}

                    {oidcEnabled && (
                      <>
                        <div className="flex items-center gap-3 text-xs text-faint" role="separator">
                          <span className="h-px flex-1 bg-border" />
                          or
                          <span className="h-px flex-1 bg-border" />
                        </div>

                        <Button
                          type="button"
                          variant="outline"
                          size="xl"
                          className="w-full"
                          onClick={handleOidcLogin}
                          loading={oidcBusy}
                          disabled={oidcBusy}
                        >
                          {oidcBusy ? "Redirecting to SSO…" : "Sign in with Single Sign-On (OIDC)"}
                        </Button>
                      </>
                    )}
                  </TabsContent>

                  {(!statusKnown || setupRequired) && (
                    <TabsContent value="setup" className="mt-0 space-y-5">
                      <FormErrorBanner error={setupError} title="Setup failed" hideMatchedFieldIssues />

                      {setupTokenRequired && !setupTokenConfigured && (
                        <Alert variant="warning">
                          <ShieldAlert className="h-4 w-4" />
                          <AlertTitle>Operator setup token required</AlertTitle>
                          <AlertDescription>
                            Set a 32+ character <code className="font-mono text-xs">OVERTCMS_SETUP_TOKEN</code> on your
                            server and restart before claiming this workspace.
                          </AlertDescription>
                        </Alert>
                      )}

                      <form onSubmit={handleSetupSubmit} className="space-y-4">
                        {setupTokenRequired && (
                          <Field
                            label="Setup Token"
                            htmlFor="setup-token"
                            description="Must match OVERTCMS_SETUP_TOKEN configured on the server."
                          >
                            <Input
                              id="setup-token"
                              type="password"
                              autoComplete="off"
                              placeholder="Enter operator setup token"
                              value={setupToken}
                              onChange={(e) => setSetupToken(e.target.value)}
                              aria-invalid={Boolean(setupIssues.setupToken?.length)}
                              className="h-10 font-mono"
                              required
                            />
                            <FieldError issues={setupIssues.setupToken} />
                          </Field>
                        )}
                        <Field label="Full Name" htmlFor="setup-display-name">
                          <Input
                            id="setup-display-name"
                            type="text"
                            autoComplete="name"
                            placeholder="Alex Rivera"
                            value={setupDisplayName}
                            onChange={(e) => setSetupDisplayName(e.target.value)}
                            aria-invalid={Boolean(setupIssues.displayName?.length)}
                            className="h-10"
                          />
                          <FieldError issues={setupIssues.displayName} />
                        </Field>
                        <Field label="Owner Email" htmlFor="setup-email">
                          <Input
                            id="setup-email"
                            type="email"
                            autoComplete="email"
                            placeholder="owner@company.com"
                            value={setupEmail}
                            onChange={(e) => setSetupEmail(e.target.value)}
                            aria-invalid={Boolean(setupIssues.email?.length)}
                            className="h-10"
                            required
                          />
                          <FieldError issues={setupIssues.email} />
                        </Field>
                        <Field label="Password" htmlFor="setup-password">
                          <Input
                            id="setup-password"
                            type="password"
                            autoComplete="new-password"
                            placeholder="Minimum 8 characters"
                            value={setupPassword}
                            onChange={(e) => setSetupPassword(e.target.value)}
                            aria-invalid={Boolean(setupIssues.password?.length)}
                            className="h-10"
                            required
                          />
                          <FieldError issues={setupIssues.password} />
                        </Field>
                        <Button type="submit" size="xl" className="mt-1 w-full" loading={setupBusy} disabled={setupBusy}>
                          {setupBusy ? "Creating account…" : "Create Owner Account"}
                        </Button>
                      </form>
                    </TabsContent>
                  )}
                </Tabs>
              </div>
            )}
          </div>

          {!mfaChallenge && tab === "signin" && (
            <p className="text-sm text-muted-foreground">
              {smtpVerified ? "Have an invitation code or link?" : "Have an invitation link?"}{" "}
              <Link to="/accept-invite" className="font-medium text-foreground underline underline-offset-4 hover:text-brand">
                Accept invitation
              </Link>
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
