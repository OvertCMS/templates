import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import {
  Download,
  FileText,
  Fingerprint,
  Image as ImageIcon,
  KeyRound,
  Link2,
  LogOut,
  Plus,
  ShieldCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { issuesByField } from "@/api/client";
import { authApi, usersApi } from "@/api/endpoints";
import type { Entry, TOTPEnrollment, WebAuthnCredential } from "@/api/types";
import { EmptyState } from "@/components/EmptyState";
import { EntryPickerDialog } from "@/components/EntryPickerDialog";
import { FieldError, FormErrorBanner } from "@/components/FormErrorBanner";
import { MediaPickerDialog } from "@/components/media/MediaPickerDialog";
import { PageHeader } from "@/components/PageHeader";
import {
  CodeBlock,
  CopyButton,
  ErrorState,
  KeyValueList,
  ListFrame,
  ListSkeleton,
  SaveChangesButton,
  SettingRow,
  SettingsSection,
  StatusLabel,
  UnsavedChangesHint,
} from "@/components/patterns";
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
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useSite } from "@/contexts/SiteContext";
import { ROLE_META } from "@/lib/rbac";
import { formatRelativeDate, formatTimeAgo, getInitials } from "@/lib/utils";
import { createPasskeyCredential, isWebAuthnSupported } from "@/lib/webauthn";
import { errorMessage, isCancelled } from "@/lib/errors";

export function AccountSecurityPage() {
  const { user, session, hasMfaEnabled, mfaVerifiedAt, refetchMe, logoutAll } = useAuth();
  const { site } = useSite();
  const { withStepUp } = useStepUpMfa();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  type AccountTab = "profile" | "password" | "two-factor" | "passkeys";
  const validTabs: AccountTab[] = ["profile", "password", "two-factor", "passkeys"];
  const requestedTab = searchParams.get("tab") as AccountTab | null;
  const activeTab: AccountTab =
    requestedTab && validTabs.includes(requestedTab) ? requestedTab : "profile";

  const handleTabChange = (next: string) => {
    const nextTab = validTabs.includes(next as AccountTab) ? (next as AccountTab) : "profile";
    if (nextTab === "profile") {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ tab: nextTab }, { replace: true });
    }
  };

  // Change password state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordMismatch, setPasswordMismatch] = useState<string | null>(null);

  // Profile form state
  const [displayName, setDisplayName] = useState("");
  const [title, setTitle] = useState("");
  const [bio, setBio] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [locale, setLocale] = useState("en");
  const [avatarAssetId, setAvatarAssetId] = useState("");
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [linkedAuthorEntryId, setLinkedAuthorEntryId] = useState("");
  const [linkedAuthorEntry, setLinkedAuthorEntry] = useState<Pick<
    Entry,
    "id" | "displayLabel" | "slug" | "postTypeSlug"
  > | null>(null);
  const [entryPickerOpen, setEntryPickerOpen] = useState(false);
  const [showManualAuthorId, setShowManualAuthorId] = useState(false);

  // TOTP enrollment dialog state
  const [totpDialogOpen, setTotpDialogOpen] = useState(false);
  const [totpEnrollment, setTotpEnrollment] = useState<TOTPEnrollment | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [totpConfirmCode, setTotpConfirmCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  // Passkey registration state
  const [registerPasskeyOpen, setRegisterPasskeyOpen] = useState(false);
  const [passkeyLabel, setPasskeyLabel] = useState("");
  const [passkeyError, setPasskeyError] = useState<unknown>(null);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<WebAuthnCredential | null>(null);

  // Logout all confirmation
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);

  useEffect(() => {
    if (user) {
      setDisplayName(user.displayName || "");
      setTitle(user.title || "");
      setBio(user.bio || "");
      setTimezone(user.timezone || "UTC");
      setLocale(user.locale || "en");
      setAvatarAssetId(user.avatarAssetId || "");
      setLinkedAuthorEntryId(user.linkedAuthorEntryId || "");
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    if (!totpEnrollment?.otpauthUrl) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(totpEnrollment.otpauthUrl, { width: 200, margin: 1 })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [totpEnrollment]);

  const credsQuery = useQuery({
    queryKey: ["webauthn-credentials"],
    queryFn: () => authApi.listWebAuthnCredentials(),
  });

  // Save Profile stays disabled until something differs from the saved profile.
  const profileDirty = Boolean(
    user &&
      (displayName.trim() !== (user.displayName || "") ||
        title.trim() !== (user.title || "") ||
        bio !== (user.bio || "") ||
        timezone.trim() !== (user.timezone || "UTC") ||
        locale.trim() !== (user.locale || "en") ||
        avatarAssetId.trim() !== (user.avatarAssetId || "") ||
        linkedAuthorEntryId.trim() !== (user.linkedAuthorEntryId || "")),
  );

  const profileMutation = useMutation({
    mutationFn: () => {
      if (!user) throw new Error("Not authenticated");
      return usersApi.updateProfile(user.id, {
        displayName: displayName.trim(),
        title: title.trim(),
        bio,
        timezone: timezone.trim(),
        locale: locale.trim(),
        avatarAssetId: avatarAssetId.trim(),
        linkedAuthorEntryId: linkedAuthorEntryId.trim(),
      });
    },
    onSuccess: async () => {
      await refetchMe();
      toast.success("Profile updated");
    },
  });

  const changePasswordMutation = useMutation({
    mutationFn: () =>
      authApi.changePassword({
        currentPassword,
        newPassword,
      }),
    onSuccess: async () => {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordMismatch(null);
      await refetchMe();
      toast.success("Password updated. Other active sessions were signed out.");
    },
  });

  const handlePasswordSubmit = (e: FormEvent) => {
    e.preventDefault();
    setPasswordMismatch(null);
    if (newPassword.length < 8) {
      setPasswordMismatch("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMismatch("New passwords do not match.");
      return;
    }
    changePasswordMutation.mutate();
  };

  const beginTotpMutation = useMutation({
    mutationFn: () => withStepUp(() => authApi.enrollTotp()),
    onSuccess: (res) => {
      setTotpEnrollment(res);
      setTotpConfirmCode("");
      setRecoveryCodes(null);
      setTotpDialogOpen(true);
    },
  });

  const confirmTotpMutation = useMutation({
    mutationFn: () => withStepUp(() => authApi.confirmTotp(totpConfirmCode.trim())),
    onSuccess: async (res) => {
      setRecoveryCodes(res.recoveryCodes);
      setTotpEnrollment(null);
      setTotpConfirmCode("");
      setTotpDialogOpen(false);
      await refetchMe();
      toast.success("Two-factor authentication enabled");
    },
  });

  const deleteCredMutation = useMutation({
    mutationFn: (id: string) => withStepUp(() => authApi.deleteWebAuthnCredential(id)),
    onSuccess: async () => {
      setDeleteTarget(null);
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["webauthn-credentials"] }), refetchMe()]);
      toast.success("Passkey removed");
    },
    onError: (err) => {
      setDeleteTarget(null);
      if (isCancelled(err)) return;
      toast.error(errorMessage(err, "Failed to remove passkey"));
    },
  });

  const handleRegisterPasskey = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setPasskeyError(null);
    setPasskeyBusy(true);
    try {
      const challenge = await withStepUp(() => authApi.beginWebAuthnRegistration());
      const created = await createPasskeyCredential(challenge, user);
      await withStepUp(() =>
        authApi.finishWebAuthnRegistration({
          label: passkeyLabel.trim() || "Passkey",
          ...created,
        }),
      );
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["webauthn-credentials"] }), refetchMe()]);
      setRegisterPasskeyOpen(false);
      setPasskeyLabel("");
      toast.success("Passkey registered");
    } catch (err) {
      setPasskeyError(err);
    } finally {
      setPasskeyBusy(false);
    }
  };

  const handleDownloadRecoveryCodes = () => {
    if (!recoveryCodes) return;
    const content = [
      "OvertCMS Single-Use 2FA Recovery Codes",
      `Account: ${user?.email ?? ""}`,
      `Generated: ${new Date().toISOString()}`,
      "",
      ...recoveryCodes,
      "",
      "Store these codes in a password manager. Each code can be used once.",
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "overtcms-recovery-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLogoutAllConfirm = async () => {
    await logoutAll();
    setConfirmLogoutAll(false);
    toast.success("Signed out of all devices");
    navigate("/auth", { replace: true });
  };

  const profileIssues = issuesByField(profileMutation.error);
  const passwordIssues = issuesByField(changePasswordMutation.error);
  const passwordFormDirty = Boolean(currentPassword || newPassword || confirmPassword);
  const credentials = credsQuery.data?.credentials ?? [];
  const hasMultipleLocales = (site?.locales?.length ?? 1) > 1;
  const avatarPreviewUrl = avatarAssetId
    ? `/delivery/v1/media/${encodeURIComponent(avatarAssetId)}`
    : undefined;
  const roleLabel = user?.role ? (ROLE_META[user.role]?.label ?? user.role) : "";

  return (
    <Tabs value={activeTab} onValueChange={handleTabChange}>
      <PageHeader
        title="Account & Security"
        description="Manage your profile details, password, two-factor authentication, passkeys, and active sessions."
        badge={
          <Badge variant={hasMfaEnabled ? "success" : "warning"}>
            <ShieldCheck />
            {hasMfaEnabled ? "2FA Enabled" : "2FA Not Set Up"}
          </Badge>
        }
      >
        <TabsList aria-label="Account sections">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="password">Password</TabsTrigger>
          <TabsTrigger value="two-factor">Two-Factor Auth</TabsTrigger>
          <TabsTrigger value="passkeys">Passkeys &amp; Sessions</TabsTrigger>
        </TabsList>
      </PageHeader>

      {/* ===================== TAB 1: PROFILE ===================== */}
      <TabsContent value="profile" className="mt-0">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!profileDirty || profileMutation.isPending) return;
            profileMutation.mutate();
          }}
        >
          <SettingsSection
            title="Your Profile"
            description={
              <>
                Signed in as <span className="font-medium text-foreground">{user?.email}</span>
                {roleLabel ? <> · {roleLabel}</> : null}
              </>
            }
            footerHint={
              profileDirty ? (
                <UnsavedChangesHint />
              ) : (
                "Your name and avatar appear in the editor and on entries you author."
              )
            }
            footer={
              <SaveChangesButton type="submit" dirty={profileDirty} saving={profileMutation.isPending}>
                Save Profile
              </SaveChangesButton>
            }
          >
            <FieldGroup>
              <FormErrorBanner
                error={profileMutation.error}
                title="Profile update failed"
                hideMatchedFieldIssues
              />

              {/* Avatar */}
              <div className="flex flex-wrap items-center gap-4">
                <Avatar className="h-16 w-16 rounded-xl">
                  {avatarPreviewUrl && (
                    <AvatarImage src={avatarPreviewUrl} alt={displayName || "Profile avatar"} />
                  )}
                  <AvatarFallback className="rounded-xl text-base">
                    {getInitials(displayName || user?.displayName, user?.email)}
                  </AvatarFallback>
                </Avatar>
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setAvatarPickerOpen(true)}
                    >
                      <ImageIcon />
                      Choose from Media Library
                    </Button>
                    {avatarAssetId && (
                      <Button
                        type="button"
                        variant="ghost-muted"
                        size="sm"
                        onClick={() => setAvatarAssetId("")}
                      >
                        <X />
                        Remove
                      </Button>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {avatarAssetId ? (
                      <>
                        Selected asset <code className="code-chip">{avatarAssetId}</code>
                      </>
                    ) : (
                      "Pick an image from your Media Library for your avatar."
                    )}
                  </p>
                </div>
              </div>

              <div className="grid gap-5 border-t border-border pt-5 sm:grid-cols-2">
                <Field label="Display Name" htmlFor="profile-display-name">
                  <Input
                    id="profile-display-name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                  />
                  <FieldError issues={profileIssues.displayName} />
                </Field>

                <Field label="Title" htmlFor="profile-title">
                  <Input
                    id="profile-title"
                    placeholder="Managing Editor"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                  <FieldError issues={profileIssues.title} />
                </Field>

                <Field label="Timezone" htmlFor="profile-timezone">
                  <Input
                    id="profile-timezone"
                    placeholder="UTC"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                  />
                  <FieldError issues={profileIssues.timezone} />
                </Field>

                {hasMultipleLocales && (
                  <Field label="Preferred Language" htmlFor="profile-locale">
                    <Input
                      id="profile-locale"
                      placeholder="en"
                      value={locale}
                      onChange={(e) => setLocale(e.target.value)}
                    />
                    <FieldError issues={profileIssues.locale} />
                  </Field>
                )}
              </div>

              <Field label="Bio" htmlFor="profile-bio">
                <Textarea
                  id="profile-bio"
                  rows={3}
                  placeholder="Short editorial bio…"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                />
                <FieldError issues={profileIssues.bio} />
              </Field>

              {/* Linked Author Entry */}
              <div className="space-y-2.5 border-t border-border pt-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-foreground">Linked Author Entry</p>
                    <p className="text-xs text-muted-foreground">
                      Connect your account to a public author or team profile entry.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost-muted"
                    size="xs"
                    onClick={() => setShowManualAuthorId((prev) => !prev)}
                  >
                    {showManualAuthorId ? "Hide manual ID" : "Enter ID manually"}
                  </Button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-card text-muted-foreground">
                      {linkedAuthorEntryId ? (
                        <Link2 className="h-4 w-4 text-foreground" />
                      ) : (
                        <FileText className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      {linkedAuthorEntryId ? (
                        <>
                          <p className="truncate text-sm font-medium text-foreground">
                            {linkedAuthorEntry?.id === linkedAuthorEntryId
                              ? linkedAuthorEntry.displayLabel ||
                                linkedAuthorEntry.slug ||
                                linkedAuthorEntry.id
                              : "Linked Entry"}
                          </p>
                          <p className="truncate font-mono text-xs text-muted-foreground">
                            {linkedAuthorEntry?.id === linkedAuthorEntryId && linkedAuthorEntry.postTypeSlug
                              ? `${linkedAuthorEntry.postTypeSlug} · ${linkedAuthorEntryId}`
                              : linkedAuthorEntryId}
                          </p>
                        </>
                      ) : (
                        <p className="text-sm text-muted-foreground">No linked author entry</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEntryPickerOpen(true)}
                    >
                      <FileText />
                      Choose Entry
                    </Button>
                    {linkedAuthorEntryId && (
                      <Button
                        type="button"
                        variant="ghost-muted"
                        size="sm"
                        onClick={() => {
                          setLinkedAuthorEntryId("");
                          setLinkedAuthorEntry(null);
                        }}
                      >
                        <X />
                        Clear
                      </Button>
                    )}
                  </div>
                </div>

                {showManualAuthorId && (
                  <Input
                    id="profile-linked-author-id"
                    aria-label="Linked Author Entry ID"
                    placeholder="Entry UUID (optional)"
                    className="font-mono text-xs"
                    value={linkedAuthorEntryId}
                    onChange={(e) => {
                      setLinkedAuthorEntryId(e.target.value);
                      if (linkedAuthorEntry && e.target.value !== linkedAuthorEntry.id) {
                        setLinkedAuthorEntry(null);
                      }
                    }}
                  />
                )}
                <FieldError issues={profileIssues.linkedAuthorEntryId} />
              </div>
            </FieldGroup>
          </SettingsSection>
        </form>
      </TabsContent>

      {/* ===================== TAB 2: PASSWORD ===================== */}
      <TabsContent value="password" className="mt-0">
        <form onSubmit={handlePasswordSubmit}>
          <SettingsSection
            title="Change Password"
            description="Choose a strong, memorable password (at least 8 characters). Updating your password signs out other active sessions while keeping this browser signed in."
            footerHint={
              user?.passwordChangeRecommended
                ? "Recommended: replace your generated initial password with one you'll remember."
                : "Your password is stored securely and is never visible to anyone, including workspace admins."
            }
            footer={
              <SaveChangesButton
                type="submit"
                dirty={passwordFormDirty}
                saving={changePasswordMutation.isPending}
                disabled={
                  !currentPassword || !newPassword || !confirmPassword || changePasswordMutation.isPending
                }
              >
                Update Password
              </SaveChangesButton>
            }
          >
            <FieldGroup>
              <FormErrorBanner
                error={changePasswordMutation.error}
                title="Could not update password"
                hideMatchedFieldIssues
              />

              <div className="max-w-md space-y-4">
                <Field label="Current Password" htmlFor="account-current-password">
                  <Input
                    id="account-current-password"
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    disabled={changePasswordMutation.isPending}
                    required
                  />
                  <FieldError issues={passwordIssues.currentPassword} />
                </Field>

                <Field
                  label="New Password"
                  htmlFor="account-new-password"
                  description="Use at least 8 characters. A passphrase or password manager works best."
                >
                  <Input
                    id="account-new-password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      setPasswordMismatch(null);
                    }}
                    disabled={changePasswordMutation.isPending}
                    required
                  />
                  <FieldError issues={passwordIssues.newPassword} />
                </Field>

                <Field label="Confirm New Password" htmlFor="account-confirm-password">
                  <Input
                    id="account-confirm-password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      setPasswordMismatch(null);
                    }}
                    disabled={changePasswordMutation.isPending}
                    required
                  />
                  {passwordMismatch ? (
                    <p className="text-xs font-medium text-destructive">{passwordMismatch}</p>
                  ) : null}
                </Field>
              </div>
            </FieldGroup>
          </SettingsSection>
        </form>
      </TabsContent>

      {/* ===================== TAB 3: TWO-FACTOR AUTH ===================== */}
      <TabsContent value="two-factor" className="mt-0 space-y-6">
        <SettingsSection
          title="Authenticator App"
          description="Use 1Password, Authy, or Google Authenticator for sign-in and sensitive security actions."
          footerHint="You'll be asked to confirm with your current factor before changes."
          footer={
            <Button
              variant={hasMfaEnabled ? "outline" : "default"}
              onClick={() => beginTotpMutation.mutate()}
              loading={beginTotpMutation.isPending}
            >
              {!beginTotpMutation.isPending ? <KeyRound /> : null}
              {beginTotpMutation.isPending
                ? "Preparing…"
                : hasMfaEnabled
                  ? "Reconfigure Authenticator"
                  : "Set Up Authenticator"}
            </Button>
          }
        >
          <FormErrorBanner error={beginTotpMutation.error} title="Unable to start authenticator setup" />
          <div className="divide-y divide-border">
            <SettingRow
              title="Status"
              control={
                <StatusLabel tone={hasMfaEnabled ? "success" : "warning"}>
                  {hasMfaEnabled ? "Active" : "Not configured"}
                </StatusLabel>
              }
            />
          </div>
        </SettingsSection>

        {recoveryCodes && recoveryCodes.length > 0 && (
          <SettingsSection
            title="Save your recovery codes"
            description={
              <>
                These single-use codes are shown <strong className="font-medium text-foreground">once</strong>
                . Keep them in a safe place in case you lose access to your authenticator app.
              </>
            }
            footerHint="Store them in a password manager."
            footer={
              <>
                <CopyButton
                  value={recoveryCodes.join("\n")}
                  variant="outline"
                  toastMessage="Recovery codes copied"
                >
                  Copy All
                </CopyButton>
                <Button type="button" size="sm" variant="outline" onClick={handleDownloadRecoveryCodes}>
                  <Download />
                  Download .txt
                </Button>
              </>
            }
          >
            <ul className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg border border-border bg-muted/50 p-3.5 font-mono text-xs sm:grid-cols-4">
              {recoveryCodes.map((code) => (
                <li key={code} className="select-all text-center font-medium text-foreground">
                  {code}
                </li>
              ))}
            </ul>
          </SettingsSection>
        )}
      </TabsContent>

      {/* ===================== TAB 3: PASSKEYS & SESSIONS ===================== */}
      <TabsContent value="passkeys" className="mt-0 space-y-6">
        <SettingsSection
          title="Passkeys & Security Keys"
          description="Sign in and verify sensitive actions using Touch ID, Face ID, or a hardware security key."
          headerAction={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setPasskeyLabel("");
                setPasskeyError(null);
                setRegisterPasskeyOpen(true);
              }}
              disabled={!isWebAuthnSupported()}
            >
              <Plus />
              Add Passkey
            </Button>
          }
          footerHint={!isWebAuthnSupported() ? "This browser doesn't support passkeys." : undefined}
        >
          {credsQuery.isLoading ? (
            <ListSkeleton rows={2} />
          ) : credsQuery.isError ? (
            <ErrorState
              title="Unable to load passkeys"
              description={errorMessage(credsQuery.error)}
              onRetry={() => void credsQuery.refetch()}
              retrying={credsQuery.isFetching}
              className="py-8"
            />
          ) : credentials.length === 0 ? (
            <EmptyState
              icon={Fingerprint}
              size="sm"
              title="No passkeys registered"
              description="Add a passkey for faster sign-in and one-touch security confirmations."
            />
          ) : (
            <ListFrame className="shadow-none">
              {credentials.map((cred) => (
                <div key={cred.id} className="flex items-center gap-3 px-3.5 py-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted/50 text-muted-foreground">
                    <Fingerprint className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{cred.label || "Passkey"}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      <span title={formatRelativeDate(cred.createdAt)}>
                        Added {formatTimeAgo(cred.createdAt)}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span title={formatRelativeDate(cred.lastUsedAt)}>
                        Last used {formatTimeAgo(cred.lastUsedAt)}
                      </span>
                    </p>
                  </div>
                  <Button
                    variant="ghost-muted"
                    size="sm"
                    className="hover:text-destructive"
                    aria-label={`Remove passkey ${cred.label || "Passkey"}`}
                    onClick={() => setDeleteTarget(cred)}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </ListFrame>
          )}
        </SettingsSection>

        <SettingsSection
          title="Active Sessions"
          description="Sign out everywhere to immediately revoke all active browser sessions."
          footerHint="This also signs you out of this browser."
          footer={
            <Button variant="destructive-outline" onClick={() => setConfirmLogoutAll(true)}>
              <LogOut />
              Sign Out All Devices
            </Button>
          }
        >
          <KeyValueList
            items={[
              {
                key: "started",
                label: "Current session started",
                value: formatRelativeDate(session?.createdAt),
              },
              { key: "mfa", label: "Last 2FA check", value: formatRelativeDate(mfaVerifiedAt) },
              { key: "expires", label: "Session expires", value: formatRelativeDate(session?.expiresAt) },
            ]}
          />
        </SettingsSection>
      </TabsContent>

      {/* TOTP QR Setup Dialog */}
      <Dialog
        open={totpDialogOpen && Boolean(totpEnrollment)}
        onOpenChange={(open) => {
          setTotpDialogOpen(open);
          if (!open) setTotpEnrollment(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Set up Authenticator App</DialogTitle>
            <DialogDescription>
              Scan the QR code below with your authenticator app, then enter the 6-digit code to verify.
            </DialogDescription>
          </DialogHeader>

          {totpEnrollment && (
            <>
              <DialogBody className="space-y-5">
                <div className="flex justify-center">
                  <div className="rounded-lg border border-border bg-white p-2.5 shadow-xs">
                    {qrDataUrl ? (
                      <img src={qrDataUrl} alt="Authenticator QR code" className="h-44 w-44" />
                    ) : (
                      <Skeleton className="h-44 w-44" />
                    )}
                  </div>
                </div>

                <CodeBlock
                  title="Setup key"
                  code={totpEnrollment.secret}
                  copyable={false}
                  wrap
                  actions={
                    <CopyButton
                      value={totpEnrollment.secret}
                      label="Copy setup key"
                      toastMessage="Setup key copied"
                      size="icon-xs"
                    />
                  }
                />

                <form
                  id="totp-confirm-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    confirmTotpMutation.mutate();
                  }}
                >
                  <FieldGroup className="gap-4">
                    <FormErrorBanner error={confirmTotpMutation.error} title="Verification failed" />

                    <Field label="6-digit verification code" htmlFor="totp-confirm-code">
                      <Input
                        id="totp-confirm-code"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        placeholder="123456"
                        value={totpConfirmCode}
                        onChange={(e) => setTotpConfirmCode(e.target.value)}
                        className="font-mono text-base tracking-[0.25em]"
                        required
                      />
                    </Field>
                  </FieldGroup>
                </form>
              </DialogBody>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setTotpDialogOpen(false);
                    setTotpEnrollment(null);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  form="totp-confirm-form"
                  loading={confirmTotpMutation.isPending}
                  disabled={totpConfirmCode.trim().length < 6}
                >
                  {confirmTotpMutation.isPending ? "Activating…" : "Verify & Enable"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Avatar Media Picker Dialog */}
      <MediaPickerDialog
        open={avatarPickerOpen}
        onOpenChange={setAvatarPickerOpen}
        acceptKinds={["image"]}
        title="Choose Profile Photo"
        onSelect={(asset) => setAvatarAssetId(asset.id)}
      />

      {/* Linked Author Entry Picker Dialog */}
      <EntryPickerDialog
        open={entryPickerOpen}
        onOpenChange={setEntryPickerOpen}
        selectedEntryId={linkedAuthorEntryId || undefined}
        title="Choose Linked Author Entry"
        description="Pick an entry to associate with your user profile."
        onSelect={(entry) => {
          setLinkedAuthorEntryId(entry.id);
          setLinkedAuthorEntry({
            id: entry.id,
            displayLabel: entry.displayLabel,
            slug: entry.slug,
            postTypeSlug: entry.postTypeSlug,
          });
        }}
      />

      {/* Register Passkey Dialog */}
      <Dialog open={registerPasskeyOpen} onOpenChange={setRegisterPasskeyOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add a Passkey</DialogTitle>
            <DialogDescription>
              Give this device a recognizable name (for example, &ldquo;MacBook Touch ID&rdquo;).
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <FieldGroup className="gap-4">
              <FormErrorBanner error={passkeyError} title="Passkey registration failed" />
              <form id="register-passkey-form" onSubmit={handleRegisterPasskey}>
                <Field label="Device Name" htmlFor="passkey-label">
                  <Input
                    id="passkey-label"
                    placeholder="MacBook Pro Touch ID"
                    value={passkeyLabel}
                    onChange={(e) => setPasskeyLabel(e.target.value)}
                    required
                  />
                </Field>
              </form>
            </FieldGroup>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setRegisterPasskeyOpen(false)}
              disabled={passkeyBusy}
            >
              Cancel
            </Button>
            <Button type="submit" form="register-passkey-form" loading={passkeyBusy}>
              {!passkeyBusy ? <Fingerprint /> : null}
              {passkeyBusy ? "Waiting for device…" : "Continue"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Passkey Confirm */}
      <AlertDialog open={deleteTarget !== null} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove &ldquo;{deleteTarget?.label}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              This passkey will no longer work for signing in or confirming security actions.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteTarget && deleteCredMutation.mutate(deleteTarget.id)}
              className={buttonVariants({ variant: "destructive" })}
            >
              Remove Passkey
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Logout All Confirm */}
      <AlertDialog open={confirmLogoutAll} onOpenChange={setConfirmLogoutAll}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out of all devices?</AlertDialogTitle>
            <AlertDialogDescription>
              Every active session for your account will be ended immediately, including this browser.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleLogoutAllConfirm}
              className={buttonVariants({ variant: "destructive" })}
            >
              Sign Out Everywhere
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Tabs>
  );
}
