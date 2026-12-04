import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Fingerprint, KeyRound, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { ApiError, isMfaEnrollmentRequired, isStepUpRequired } from "@/api/client";
import { authApi } from "@/api/endpoints";
import { FormErrorBanner } from "@/components/FormErrorBanner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useAuth } from "@/contexts/AuthContext";
import { getPasskeyAssertion, isWebAuthnSupported } from "@/lib/webauthn";

interface StepUpContextValue {
  withStepUp: <T>(fn: () => Promise<T>) => Promise<T>;
}

const StepUpContext = createContext<StepUpContextValue | null>(null);

interface PendingRequest {
  resolve: () => void;
  reject: (err: unknown) => void;
}

export function StepUpMfaProvider({ children }: { children: ReactNode }) {
  const { refetchMe } = useAuth();
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<"totp" | "recovery_code" | "webauthn">("totp");
  const [totpCode, setTotpCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const pendingRef = useRef<PendingRequest | null>(null);

  const requestStepUp = useCallback(() => {
    return new Promise<void>((resolve, reject) => {
      pendingRef.current = { resolve, reject };
      setError(null);
      setTotpCode("");
      setRecoveryCode("");
      setMethod("totp");
      setOpen(true);
    });
  }, []);

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      setOpen(false);
      if (pendingRef.current) {
        pendingRef.current.reject(
          new ApiError({
            status: 403,
            code: "step_up_cancelled",
            message: "Step-up 2FA verification was cancelled.",
          }),
        );
        pendingRef.current = null;
      }
    }
  };

  const withStepUp = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T> => {
      try {
        return await fn();
      } catch (err) {
        if (isMfaEnrollmentRequired(err)) {
          toast.error(
            "Set up two-factor authentication in Account & Security before doing this.",
          );
          throw err;
        }
        if (!isStepUpRequired(err)) {
          throw err;
        }
        await requestStepUp();
        return await fn();
      }
    },
    [requestStepUp],
  );

  const completeVerification = async () => {
    await refetchMe();
    const pending = pendingRef.current;
    pendingRef.current = null;
    setOpen(false);
    toast.success("Identity verified");
    pending?.resolve();
  };

  const handleTotpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await authApi.stepUpMfa({
        method: "totp",
        totpCode: totpCode.trim(),
      });
      await completeVerification();
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecoverySubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await authApi.stepUpMfa({
        method: "recovery_code",
        recoveryCode: recoveryCode.trim(),
      });
      await completeVerification();
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasskeyVerify = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const challenge = await authApi.beginWebAuthnLogin();
      const assertion = await getPasskeyAssertion(challenge);
      await authApi.stepUpMfa({
        method: "webauthn",
        webauthn: assertion,
      });
      await completeVerification();
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <StepUpContext.Provider value={{ withStepUp }}>
      {children}
      <Dialog open={open} onOpenChange={handleClose}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-muted-foreground" />
              Confirm your identity
            </DialogTitle>
            <DialogDescription>
              This sensitive action requires fresh 2FA verification. Once verified, your action will proceed
              automatically.
            </DialogDescription>
          </DialogHeader>

          <DialogBody className="space-y-4">
            <FormErrorBanner error={error} title="Verification failed" />

            <SegmentedControl
              aria-label="Verification method"
              value={method}
              onValueChange={setMethod}
              className="flex w-full [&>button]:flex-1"
              options={[
                { value: "totp", label: "Authenticator" },
                { value: "webauthn", label: "Passkey" },
                { value: "recovery_code", label: "Recovery" },
              ]}
            />

            {method === "totp" && (
              <form id="step-up-totp-form" onSubmit={handleTotpSubmit}>
                <Field label="6-digit authenticator code" htmlFor="step-up-totp">
                  <Input
                    id="step-up-totp"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="123456"
                    maxLength={6}
                    autoFocus
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    className="h-11 text-center font-mono text-md tracking-[0.4em]"
                    required
                  />
                </Field>
              </form>
            )}

            {method === "webauthn" && (
              <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-muted/40 px-4 py-6 text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground shadow-xs">
                  <Fingerprint className="h-[18px] w-[18px]" />
                </div>
                <p className="max-w-xs text-sm text-muted-foreground">
                  Use your registered FIDO2 passkey or hardware security key to verify your session.
                </p>
                {!isWebAuthnSupported() && (
                  <p className="text-xs text-destructive">
                    WebAuthn passkeys are not supported by this browser.
                  </p>
                )}
              </div>
            )}

            {method === "recovery_code" && (
              <form id="step-up-recovery-form" onSubmit={handleRecoverySubmit}>
                <Field
                  label="Single-use recovery code"
                  htmlFor="step-up-recovery"
                  description="Each recovery code can only be used once."
                >
                  <Input
                    id="step-up-recovery"
                    placeholder="XXXX-XXXX-XXXX"
                    autoFocus
                    value={recoveryCode}
                    onChange={(e) => setRecoveryCode(e.target.value)}
                    className="font-mono uppercase"
                    required
                  />
                </Field>
              </form>
            )}
          </DialogBody>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => handleClose(false)} disabled={submitting}>
              Cancel
            </Button>
            {method === "totp" && (
              <Button
                type="submit"
                form="step-up-totp-form"
                loading={submitting}
                disabled={totpCode.trim().length < 6}
              >
                {submitting ? "Verifying…" : "Verify & Continue"}
              </Button>
            )}
            {method === "webauthn" && (
              <Button
                type="button"
                onClick={handlePasskeyVerify}
                loading={submitting}
                disabled={!isWebAuthnSupported()}
              >
                {!submitting ? <Fingerprint /> : null}
                {submitting ? "Waiting for passkey…" : "Verify with Passkey"}
              </Button>
            )}
            {method === "recovery_code" && (
              <Button
                type="submit"
                form="step-up-recovery-form"
                loading={submitting}
                disabled={!recoveryCode.trim()}
              >
                {!submitting ? <KeyRound /> : null}
                {submitting ? "Verifying…" : "Verify Recovery Code"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </StepUpContext.Provider>
  );
}

export function useStepUpMfa(): StepUpContextValue {
  const ctx = useContext(StepUpContext);
  if (!ctx) {
    throw new Error("useStepUpMfa must be used within StepUpMfaProvider");
  }
  return ctx;
}
