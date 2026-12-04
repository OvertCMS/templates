import { useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "@/api/client";
import { usersApi } from "@/api/endpoints";
import type { User } from "@/api/types";
import { useStepUpMfa } from "@/components/StepUpMfaDialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { errorMessage, isCancelled } from "@/lib/errors";

/** What an admin can do for a teammate who is locked out or whose device was lost. */
export type RecoveryKind = "password" | "mfa" | "sessions";

export interface RecoveryAction {
  kind: RecoveryKind;
  user: User;
}

/**
 * Whether a member has two-factor set up: "unknown" when the API doesn't report it (Core's user
 * list doesn't today), in which case the reset is still offered.
 */
export function memberMfaState(u: User): "on" | "off" | "unknown" {
  const known = u.totpEnabled !== undefined || u.hasMfaEnabled !== undefined || u.passkeyCount !== undefined;
  if (!known) return "unknown";
  return u.totpEnabled || u.hasMfaEnabled || (u.passkeyCount ?? 0) > 0 ? "on" : "off";
}

const nameOf = (u: User) => u.displayName?.trim() || u.email;

function failureMessage(err: unknown, action: RecoveryAction): string {
  const name = nameOf(action.user);
  if (err instanceof ApiError) {
    switch (err.code) {
      case "smtp_not_configured":
        return "Email isn't set up yet. Verify SMTP in Settings to send password reset emails.";
      case "smtp_send_failed":
        return "The reset email couldn't be sent. Check your SMTP settings and try again.";
      case "password_auth_not_configured":
        return `${name} signs in with single sign-on and has no password to reset.`;
      case "user_disabled":
        return `${name}'s account is disabled. Reactivate it first.`;
    }
  }
  return errorMessage(err, "That didn't work. Try again.");
}

const COPY: Record<
  RecoveryKind,
  { title: (name: string) => string; body: (name: string, email: string) => string; confirm: string; destructive: boolean }
> = {
  password: {
    title: (name) => `Send ${name} a password reset?`,
    body: (_name, email) =>
      `We'll email ${email} a single-use link and code to choose a new password. It expires in 30 minutes, and their current password keeps working until they use it.`,
    confirm: "Send reset email",
    destructive: false,
  },
  mfa: {
    title: (name) => `Reset 2FA and passkeys for ${name}?`,
    body: (name) =>
      `This removes ${name}'s authenticator app, recovery codes and passkeys, and signs them out on every device. They'll set up two-factor again after signing in. You may be asked to confirm with your own 2FA first.`,
    confirm: "Reset 2FA",
    destructive: true,
  },
  sessions: {
    title: (name) => `Sign ${name} out of all devices?`,
    body: (name) => `Every active session for ${name} ends immediately. They can sign in again with their password.`,
    confirm: "Sign out everywhere",
    destructive: true,
  },
};

/**
 * Confirms and runs one recovery action for a teammate. Kept mounted while closed so a request
 * (and a step-up 2FA prompt) can finish after the dialog closes.
 */
export function MemberRecoveryDialog({ action, onClose }: { action: RecoveryAction | null; onClose: () => void }) {
  const { withStepUp } = useStepUpMfa();
  const queryClient = useQueryClient();

  const run = useMutation({
    mutationFn: async (a: RecoveryAction) => {
      if (a.kind === "password") await withStepUp(() => usersApi.sendPasswordReset(a.user.id));
      else if (a.kind === "mfa") await withStepUp(() => usersApi.resetMfa(a.user.id));
      else await withStepUp(() => usersApi.revokeSessions(a.user.id));
      return a;
    },
    onSuccess: async (a) => {
      const name = nameOf(a.user);
      if (a.kind === "password") {
        toast.success(`Password reset email sent to ${a.user.email}`);
      } else if (a.kind === "mfa") {
        await queryClient.invalidateQueries({ queryKey: ["users"] });
        toast.success(`2FA and passkeys reset for ${name}`, { description: "They've been signed out on every device." });
      } else {
        toast.success(`${name} was signed out of all devices`);
      }
    },
    onError: (err, a) => {
      if (isCancelled(err)) return;
      toast.error(failureMessage(err, a));
    },
  });

  // Keep showing the last action while the dialog animates closed.
  const last = useRef<RecoveryAction | null>(null);
  if (action) last.current = action;
  const shown = action ?? last.current;
  const copy = shown ? COPY[shown.kind] : null;
  const name = shown ? nameOf(shown.user) : "";

  return (
    <AlertDialog open={action !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        {shown && copy ? (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>{copy.title(name)}</AlertDialogTitle>
              <AlertDialogDescription>{copy.body(name, shown.user.email)}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => run.mutate(shown)}
                className={copy.destructive ? buttonVariants({ variant: "destructive" }) : undefined}
              >
                {copy.confirm}
              </AlertDialogAction>
            </AlertDialogFooter>
          </>
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}
