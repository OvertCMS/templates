import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Link2,
  LogOut,
  Mail,
  MoreHorizontal,
  Pencil,
  Shield,
  ShieldOff,
  UserCog,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { issuesByField } from "@/api/client";
import { usersApi } from "@/api/endpoints";
import type { CreateInvitationResult, Entry, Role, User, UserStatus } from "@/api/types";
import { EmptyState } from "@/components/EmptyState";
import { EntryPickerDialog } from "@/components/EntryPickerDialog";
import { FieldError, FormErrorBanner } from "@/components/FormErrorBanner";
import { MediaPickerDialog } from "@/components/media/MediaPickerDialog";
import { PageHeader } from "@/components/PageHeader";
import { CodeBlock, CopyButton, ErrorState, ListSkeleton, StatusLabel } from "@/components/patterns";
import { useStepUpMfa } from "@/components/StepUpMfaDialog";
import { MemberRecoveryDialog, memberMfaState, type RecoveryAction } from "@/components/team/MemberRecoveryDialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsCount, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { useAuth } from "@/contexts/AuthContext";
import { useSite } from "@/contexts/SiteContext";
import { authStatusQuery } from "@/lib/auth-recovery";
import { ALL_ROLES, CAPABILITIES } from "@/lib/rbac";
import { cn, formatRelativeDate, formatTimeAgo, getInitials } from "@/lib/utils";
import { errorMessage, smtpProblem } from "@/lib/errors";

const PLAIN_ROLE_GUIDE: Record<Role, { label: string; summary: string }> = {
  owner: {
    label: "Owner",
    summary: "Full workspace control including security policy, billing, and ownership.",
  },
  admin: {
    label: "Admin",
    summary: "Manage content models, AI agents, team members, webhooks, and site settings.",
  },
  editor: {
    label: "Editor",
    summary: "Write, review, publish, and manage all content and media.",
  },
  writer: {
    label: "Writer",
    summary: "Create drafts, upload media, and edit their own entries.",
  },
  viewer: {
    label: "Viewer",
    summary: "Read-only access to browse content and media.",
  },
};

function roleBadgeVariant(role: Role): NonNullable<BadgeProps["variant"]> {
  switch (role) {
    case "owner":
      return "brand";
    case "admin":
      return "info";
    case "editor":
      return "default";
    case "writer":
      return "neutral";
    default:
      return "outline";
  }
}

type PostTypeOption = { slug: string; singularName?: string; pluralName?: string; kind?: string };

function postTypeName(pt: PostTypeOption) {
  return (pt.kind === "singleton" ? pt.singularName : pt.pluralName) || pt.slug;
}

/** Checkbox well for choosing which post types a member can touch. */
function PostTypeChecklist({
  postTypes,
  value,
  onToggle,
}: {
  postTypes: PostTypeOption[];
  value: string[];
  onToggle: (slug: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-2.5 rounded-lg border border-border bg-muted/30 p-3.5 sm:grid-cols-2">
      {postTypes.map((pt) => (
        <label key={pt.slug} className="flex cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox checked={value.includes(pt.slug)} onCheckedChange={() => onToggle(pt.slug)} />
          <span className="truncate font-medium text-foreground">{postTypeName(pt)}</span>
        </label>
      ))}
    </div>
  );
}

export function TeamPage() {
  const { user: currentUser, can, refetchMe, isManagedMode, managed } = useAuth();
  const { schema } = useSite();
  const { withStepUp } = useStepUpMfa();
  const queryClient = useQueryClient();

  const isOwner = can(CAPABILITIES.ORG_MANAGE);
  const assignableRoles: Role[] = isOwner ? [...ALL_ROLES] : ALL_ROLES.filter((r) => r !== "owner");
  const allPostTypes = schema?.postTypes ?? [];

  // Invite Dialog state
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("writer");
  const [invitePostTypes, setInvitePostTypes] = useState<string[]>([]);
  const [createdInvite, setCreatedInvite] = useState<CreateInvitationResult | null>(null);

  // Edit Role Dialog state
  const [editUser, setEditUser] = useState<User | null>(null);
  const [editRole, setEditRole] = useState<Role>("writer");
  const [editStatus, setEditStatus] = useState<UserStatus>("active");
  const [editPostTypes, setEditPostTypes] = useState<string[]>([]);

  // Edit Profile Sheet state
  const [profileUser, setProfileUser] = useState<User | null>(null);
  const [profileDisplayName, setProfileDisplayName] = useState("");
  const [profileTitle, setProfileTitle] = useState("");
  const [profileBio, setProfileBio] = useState("");
  const [profileTimezone, setProfileTimezone] = useState("UTC");
  const [profileLocale, setProfileLocale] = useState("en");
  const [profileAvatarAssetId, setProfileAvatarAssetId] = useState("");
  const [profileLinkedAuthorEntryId, setProfileLinkedAuthorEntryId] = useState("");
  const [profileLinkedAuthorEntry, setProfileLinkedAuthorEntry] = useState<Pick<
    Entry,
    "id" | "displayLabel" | "slug" | "postTypeSlug"
  > | null>(null);
  const [profileAvatarPickerOpen, setProfileAvatarPickerOpen] = useState(false);
  const [profileEntryPickerOpen, setProfileEntryPickerOpen] = useState(false);
  const [profileShowManualAuthorId, setProfileShowManualAuthorId] = useState(false);

  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: () => usersApi.list(),
  });

  // Recovery for locked-out teammates: password reset email, 2FA reset, sign out everywhere.
  const passwordResetEnabled = useQuery(authStatusQuery).data?.passwordResetEnabled === true;
  const [recovery, setRecovery] = useState<RecoveryAction | null>(null);

  const invitesQuery = useQuery({
    queryKey: ["invitations"],
    queryFn: () => usersApi.listInvitations(),
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      withStepUp(() =>
        usersApi.createInvitation({
          email: inviteEmail.trim(),
          role: inviteRole,
          allowedPostTypes: invitePostTypes.length > 0 ? invitePostTypes : undefined,
        }),
      ),
    onSuccess: async (res) => {
      setCreatedInvite(res);
      setInviteEmail("");
      setInvitePostTypes([]);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["invitations"] }),
        queryClient.invalidateQueries({ queryKey: ["users"] }),
      ]);
      toast.success(
        res.emailSent
          ? `Invitation emailed to ${res.invitation.email}`
          : `Invitation created for ${res.invitation.email}`,
      );
    },
  });

  const updateRoleMutation = useMutation({
    mutationFn: () => {
      if (!editUser) throw new Error("No user selected");
      return withStepUp(() =>
        usersApi.updateRole(editUser.id, {
          role: editRole,
          status: editStatus,
          allowedPostTypes: editPostTypes,
        }),
      );
    },
    onSuccess: async () => {
      setEditUser(null);
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      toast.success("Member permissions updated");
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: () => {
      if (!profileUser) throw new Error("No user selected");
      return withStepUp(() =>
        usersApi.updateProfile(profileUser.id, {
          displayName: profileDisplayName.trim(),
          title: profileTitle.trim(),
          bio: profileBio,
          timezone: profileTimezone.trim(),
          locale: profileLocale.trim(),
          avatarAssetId: profileAvatarAssetId.trim(),
          linkedAuthorEntryId: profileLinkedAuthorEntryId.trim(),
        }),
      );
    },
    onSuccess: async () => {
      const wasSelf = profileUser?.id === currentUser?.id;
      setProfileUser(null);
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      if (wasSelf) {
        await refetchMe();
      }
      toast.success("Member profile updated");
    },
  });

  const openProfileSheet = (u: User) => {
    setProfileUser(u);
    setProfileDisplayName(u.displayName || "");
    setProfileTitle(u.title || "");
    setProfileBio(u.bio || "");
    setProfileTimezone(u.timezone || "UTC");
    setProfileLocale(u.locale || "en");
    setProfileAvatarAssetId(u.avatarAssetId || "");
    setProfileLinkedAuthorEntryId(u.linkedAuthorEntryId || "");
    setProfileLinkedAuthorEntry(null);
    setProfileShowManualAuthorId(false);
    updateProfileMutation.reset();
  };

  const openEditDialog = (u: User) => {
    setEditUser(u);
    setEditRole(u.role);
    setEditStatus(u.status);
    setEditPostTypes(u.allowedPostTypes ?? []);
    updateRoleMutation.reset();
  };

  const openInviteDialog = () => {
    setCreatedInvite(null);
    setInviteEmail("");
    setInviteRole("writer");
    setInvitePostTypes([]);
    inviteMutation.reset();
    setInviteOpen(true);
  };

  const togglePostType = (slug: string, list: string[], setter: (next: string[]) => void) => {
    if (list.includes(slug)) {
      setter(list.filter((s) => s !== slug));
    } else {
      setter([...list, slug]);
    }
  };

  const inviteUrl = createdInvite
    ? `${window.location.origin}/accept-invite?token=${encodeURIComponent(createdInvite.inviteToken)}`
    : "";

  const friendlyPostTypeLabel = (slug: string) => {
    const pt = allPostTypes.find((p) => p.slug === slug);
    return pt ? (pt.kind === "singleton" ? pt.singularName : pt.pluralName) || pt.slug : slug;
  };

  const users = usersQuery.data?.users ?? [];
  const seatLimit = usersQuery.data?.seatLimit;
  const seatsUsed = seatLimit ? Math.min(seatLimit.maxUsers, seatLimit.activeUsers + seatLimit.pendingInvites) : 0;
  const seatsFull = Boolean(seatLimit && seatLimit.remaining <= 0);
  const invitations = invitesQuery.data?.invitations ?? [];
  const pendingInvitations = invitations.filter(
    (inv) => !inv.acceptedAt && new Date(inv.expiresAt).getTime() >= Date.now(),
  );
  const pendingInvitesCount = pendingInvitations.length;
  const inviteIssues = issuesByField(inviteMutation.error);
  const editIssues = issuesByField(updateRoleMutation.error);
  const profileIssues = issuesByField(updateProfileMutation.error);
  const profileAvatarPreviewUrl = profileAvatarAssetId
    ? `/delivery/v1/media/${encodeURIComponent(profileAvatarAssetId)}`
    : undefined;

  const accessBadges = (allowed: string[] | undefined) =>
    !allowed || allowed.length === 0 ? (
      <span className="text-sm text-muted-foreground">All content</span>
    ) : (
      <div className="flex flex-wrap gap-1">
        {allowed.map((pt) => (
          <Badge key={pt} variant="neutral">
            {friendlyPostTypeLabel(pt)}
          </Badge>
        ))}
      </div>
    );

  return (
    <Tabs defaultValue="members">
      <PageHeader
        title="Team"
        description="Invite teammates, assign roles, and control which content collections each person can access."
        actions={
          <div className="flex items-center gap-2.5">
            {seatLimit ? (
              <Badge variant={seatsFull ? "destructive" : "neutral"} className="font-normal">
                {seatsUsed} of {seatLimit.maxUsers} {seatLimit.maxUsers === 1 ? "seat" : "seats"} used
              </Badge>
            ) : null}
            <Button onClick={openInviteDialog} disabled={seatsFull}>
              <UserPlus />
              Invite Teammate
            </Button>
          </div>
        }
      >
        <TabsList aria-label="Team sections">
          <TabsTrigger value="members" className="gap-1.5">
            Members
            {!usersQuery.isLoading ? <TabsCount>{users.length}</TabsCount> : null}
          </TabsTrigger>
          <TabsTrigger value="invitations" className="gap-1.5">
            Pending Invitations
            {pendingInvitesCount > 0 && <TabsCount>{pendingInvitesCount}</TabsCount>}
          </TabsTrigger>
        </TabsList>
      </PageHeader>

      {/* ===================== MEMBERS TAB ===================== */}
      <TabsContent value="members" className="mt-0">
        {seatLimit && seatsFull ? (
          <Alert variant="warning" className="mb-4">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Team seat limit reached</AlertTitle>
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              <span>
                All {seatLimit.maxUsers} team {seatLimit.maxUsers === 1 ? "seat is" : "seats are"} currently in use
                {seatLimit.pendingInvites > 0
                  ? ` (${seatLimit.activeUsers} active, ${seatLimit.pendingInvites} pending)`
                  : ""}
                . Disable an inactive member{seatLimit.pendingInvites > 0 ? ", wait for or revoke a pending invite," : ""} or upgrade your plan to add more teammates.
              </span>
              {managed?.dashboardUrl ? (
                <a
                  href={managed.dashboardUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium underline underline-offset-4"
                >
                  Manage plan
                </a>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}
        {usersQuery.isLoading ? (
          <ListSkeleton rows={4} />
        ) : usersQuery.isError ? (
          <ErrorState
            title="Unable to load team members"
            description={errorMessage(usersQuery.error)}
            onRetry={() => void usersQuery.refetch()}
            retrying={usersQuery.isFetching}
          />
        ) : users.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No team members yet"
            description="Invite writers, editors, or admins to collaborate in this workspace."
            action={
              <Button size="sm" onClick={openInviteDialog}>
                <UserPlus />
                Invite Teammate
              </Button>
            }
          />
        ) : (
          <TableFrame>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Member</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Content access</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead className="w-12 text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((u) => {
                  const isSelf = u.id === currentUser?.id;
                  const targetIsOwner = u.role === "owner";
                  const canEditProfile = isSelf || !targetIsOwner || isOwner;
                  const canEditPermissions = !isSelf && (!targetIsOwner || isOwner);
                  // Only an Owner acts on another Owner; never on your own row; only active members.
                  const canRecover = canEditPermissions && u.status === "active";
                  const showMfaReset = canRecover && memberMfaState(u) !== "off";
                  const avatarUrl = u.avatarAssetId
                    ? `/delivery/v1/media/${encodeURIComponent(u.avatarAssetId)}`
                    : undefined;

                  return (
                    <TableRow key={u.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Avatar className="h-8 w-8">
                            {avatarUrl && <AvatarImage src={avatarUrl} alt={u.displayName} />}
                            <AvatarFallback>{getInitials(u.displayName, u.email)}</AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate font-medium text-foreground">{u.displayName}</span>
                              {isSelf && (
                                <Badge variant="outline" size="sm">
                                  You
                                </Badge>
                              )}
                            </div>
                            <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={roleBadgeVariant(u.role)}>
                          {PLAIN_ROLE_GUIDE[u.role]?.label ?? u.role}
                        </Badge>
                      </TableCell>
                      <TableCell>{accessBadges(u.allowedPostTypes)}</TableCell>
                      <TableCell>
                        <StatusLabel
                          tone={u.status === "active" ? "success" : "neutral"}
                          className="font-normal"
                        >
                          <span className="capitalize">{u.status}</span>
                        </StatusLabel>
                      </TableCell>
                      <TableCell
                        className="whitespace-nowrap text-muted-foreground"
                        title={formatRelativeDate(u.createdAt)}
                      >
                        {formatTimeAgo(u.createdAt)}
                      </TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <SimpleTooltip content="Member actions">
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost-muted"
                                size="icon-sm"
                                disabled={!canEditProfile && !canEditPermissions}
                                aria-label={`Actions for ${u.displayName || u.email}`}
                              >
                                <MoreHorizontal />
                              </Button>
                            </DropdownMenuTrigger>
                          </SimpleTooltip>
                          <DropdownMenuContent align="end">
                            {canEditProfile && (
                              <DropdownMenuItem onSelect={() => openProfileSheet(u)}>
                                <UserCog />
                                Edit Profile
                              </DropdownMenuItem>
                            )}
                            {canEditPermissions && (
                              <DropdownMenuItem onSelect={() => openEditDialog(u)}>
                                <Pencil />
                                Edit permissions
                              </DropdownMenuItem>
                            )}
                            {canRecover && (
                              <>
                                <DropdownMenuSeparator />
                                {passwordResetEnabled && (
                                  <DropdownMenuItem onSelect={() => setRecovery({ kind: "password", user: u })}>
                                    <KeyRound />
                                    Send password reset
                                  </DropdownMenuItem>
                                )}
                                {showMfaReset && (
                                  <DropdownMenuItem onSelect={() => setRecovery({ kind: "mfa", user: u })}>
                                    <ShieldOff />
                                    Reset 2FA / passkeys
                                  </DropdownMenuItem>
                                )}
                                <DropdownMenuItem onSelect={() => setRecovery({ kind: "sessions", user: u })}>
                                  <LogOut />
                                  Sign out all devices
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableFrame>
        )}
      </TabsContent>

      {/* ===================== INVITATIONS TAB ===================== */}
      <TabsContent value="invitations" className="mt-0">
        {invitesQuery.isLoading ? (
          <ListSkeleton rows={3} />
        ) : invitesQuery.isError ? (
          <ErrorState
            title="Unable to load invitations"
            description={errorMessage(invitesQuery.error)}
            onRetry={() => void invitesQuery.refetch()}
            retrying={invitesQuery.isFetching}
          />
        ) : pendingInvitations.length === 0 ? (
          <EmptyState
            icon={Mail}
            title="No pending invitations"
            description="Everyone you've invited has already joined, or no invitations are currently waiting to be accepted."
            action={
              <Button variant="outline" size="sm" onClick={openInviteDialog} disabled={seatsFull}>
                <UserPlus />
                Invite Teammate
              </Button>
            }
          />
        ) : (
          <TableFrame>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Content access</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Expires</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pendingInvitations.map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell className="font-medium">{inv.email}</TableCell>
                    <TableCell>
                      <Badge variant={roleBadgeVariant(inv.role)}>
                        {PLAIN_ROLE_GUIDE[inv.role]?.label ?? inv.role}
                      </Badge>
                    </TableCell>
                    <TableCell>{accessBadges(inv.allowedPostTypes)}</TableCell>
                    <TableCell>
                      <StatusLabel tone="warning" className="font-normal">
                        Pending
                      </StatusLabel>
                    </TableCell>
                    <TableCell
                      className="whitespace-nowrap text-muted-foreground"
                      title={formatRelativeDate(inv.expiresAt)}
                    >
                      {formatTimeAgo(inv.expiresAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableFrame>
        )}
      </TabsContent>

      {/* Invite Teammate Dialog */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Invite Teammate</DialogTitle>
            <DialogDescription>
              Create a one-time invitation link and choose what they can access.
            </DialogDescription>
          </DialogHeader>

          {createdInvite ? (
            <>
              <DialogBody className="space-y-4">
                {createdInvite.emailSent === true ? (
                  <Alert variant="success">
                    <Mail />
                    <AlertTitle>Invitation emailed to {createdInvite.invitation.email}</AlertTitle>
                    <AlertDescription>
                      We sent their one-time invitation link and code via SMTP. You can also copy the link
                      below as a backup.
                    </AlertDescription>
                  </Alert>
                ) : (
                  <>
                    <Alert variant="success">
                      <Shield />
                      <AlertTitle>Invitation link ready</AlertTitle>
                      <AlertDescription>
                        Send this link to <strong>{createdInvite.invitation.email}</strong>. For security, it
                        can&apos;t be viewed again after you close this window.
                      </AlertDescription>
                    </Alert>

                    {createdInvite.emailError && (
                      <Alert variant="warning">
                        <AlertTriangle />
                        <AlertTitle>The invitation email wasn&apos;t sent</AlertTitle>
                        <AlertDescription>
                          {smtpProblem(createdInvite.emailError)} Meanwhile, share the one-time link below yourself.
                        </AlertDescription>
                      </Alert>
                    )}
                  </>
                )}

                <CodeBlock
                  title="Invite Link"
                  code={inviteUrl}
                  wrap
                  copyable={false}
                  actions={
                    <CopyButton
                      value={inviteUrl}
                      label="Copy invite link"
                      toastMessage="Invitation link copied"
                      size="icon-xs"
                    />
                  }
                />

                {!isManagedMode && createdInvite.emailSent !== true && !createdInvite.emailError && (
                  <p className="text-xs text-muted-foreground">
                    Want invitations emailed automatically?{" "}
                    <Link
                      to="/settings?tab=infrastructure"
                      onClick={() => setInviteOpen(false)}
                      className="font-medium text-foreground underline underline-offset-4"
                    >
                      Set up email
                    </Link>{" "}
                    in Site Settings.
                  </p>
                )}
              </DialogBody>

              <DialogFooter>
                <Button onClick={() => setInviteOpen(false)}>Done</Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogBody>
                <form
                  id="invite-teammate-form"
                  onSubmit={(e: FormEvent) => {
                    e.preventDefault();
                    inviteMutation.mutate();
                  }}
                >
                  <FieldGroup>
                    <FormErrorBanner
                      error={inviteMutation.error}
                      title="Unable to create invitation"
                      hideMatchedFieldIssues
                    />

                    <Field label="Email Address" htmlFor="invite-email">
                      <Input
                        id="invite-email"
                        type="email"
                        placeholder="teammate@company.com"
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        required
                      />
                      <FieldError issues={inviteIssues.email} />
                    </Field>

                    <div className="grid gap-1.5">
                      <span id="invite-role-label" className="text-sm font-medium text-foreground">
                        Role
                      </span>
                      <div
                        role="radiogroup"
                        aria-labelledby="invite-role-label"
                        aria-label="Role"
                        className="divide-y divide-border overflow-hidden rounded-lg border border-border"
                      >
                        {assignableRoles.map((r) => {
                          const selected = inviteRole === r;
                          return (
                            <button
                              key={r}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              onClick={() => setInviteRole(r)}
                              className={cn(
                                "flex w-full items-start gap-3 px-3.5 py-2.5 text-left outline-none transition-colors focus-visible:bg-accent",
                                selected ? "bg-brand/[0.05]" : "hover:bg-muted/50",
                              )}
                            >
                              <span
                                className={cn(
                                  "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
                                  selected ? "border-brand" : "border-border-strong",
                                )}
                              >
                                {selected && <span className="h-2 w-2 rounded-full bg-brand" />}
                              </span>
                              <span className="min-w-0">
                                <span className="block text-sm font-medium text-foreground">
                                  {PLAIN_ROLE_GUIDE[r].label}
                                </span>
                                <span className="block text-xs text-muted-foreground">
                                  {PLAIN_ROLE_GUIDE[r].summary}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      <FieldError issues={inviteIssues.role} />
                    </div>

                    {allPostTypes.length > 0 && (
                      <div className="grid gap-1.5">
                        <span className="text-sm font-medium text-foreground">
                          Content Access <span className="font-normal text-faint">Optional</span>
                        </span>
                        <PostTypeChecklist
                          postTypes={allPostTypes}
                          value={invitePostTypes}
                          onToggle={(slug) => togglePostType(slug, invitePostTypes, setInvitePostTypes)}
                        />
                        <p className="text-xs text-muted-foreground">
                          Leave all unchecked to grant access to all content.
                        </p>
                      </div>
                    )}
                  </FieldGroup>
                </form>
              </DialogBody>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" form="invite-teammate-form" loading={inviteMutation.isPending}>
                  {inviteMutation.isPending ? "Creating…" : "Create Invite Link"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit User Permissions Dialog */}
      <Dialog open={editUser !== null} onOpenChange={(o) => !o && setEditUser(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Permissions</DialogTitle>
            <DialogDescription>
              Update role, status, and content access for{" "}
              <span className="font-medium text-foreground">{editUser?.displayName || editUser?.email}</span>.
            </DialogDescription>
          </DialogHeader>

          <DialogBody>
            <form
              id="edit-member-form"
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                updateRoleMutation.mutate();
              }}
            >
              <FieldGroup className="gap-4">
                <FormErrorBanner
                  error={updateRoleMutation.error}
                  title="Unable to update member"
                  hideMatchedFieldIssues
                />

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Role" htmlFor="edit-member-role">
                    <Select value={editRole} onValueChange={(v) => setEditRole(v as Role)}>
                      <SelectTrigger id="edit-member-role">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {assignableRoles.map((r) => (
                          <SelectItem key={r} value={r}>
                            {PLAIN_ROLE_GUIDE[r].label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FieldError issues={editIssues.role} />
                  </Field>

                  <Field label="Account Status" htmlFor="edit-member-status">
                    <Select value={editStatus} onValueChange={(v) => setEditStatus(v as UserStatus)}>
                      <SelectTrigger id="edit-member-status">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="active">Active</SelectItem>
                        <SelectItem value="disabled">Disabled</SelectItem>
                      </SelectContent>
                    </Select>
                    <FieldError issues={editIssues.status} />
                  </Field>
                </div>

                <p className="-mt-1 text-xs text-muted-foreground">{PLAIN_ROLE_GUIDE[editRole].summary}</p>

                {allPostTypes.length > 0 && (
                  <div className="grid gap-1.5">
                    <span className="text-sm font-medium text-foreground">Content Access</span>
                    <PostTypeChecklist
                      postTypes={allPostTypes}
                      value={editPostTypes}
                      onToggle={(slug) => togglePostType(slug, editPostTypes, setEditPostTypes)}
                    />
                    <p className="text-xs text-muted-foreground">
                      Leave empty to allow access to all content models.
                    </p>
                  </div>
                )}
              </FieldGroup>
            </form>
          </DialogBody>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditUser(null)}>
              Cancel
            </Button>
            <Button type="submit" form="edit-member-form" loading={updateRoleMutation.isPending}>
              {updateRoleMutation.isPending ? "Saving…" : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Recovery: password reset email, 2FA reset, sign out everywhere */}
      <MemberRecoveryDialog action={recovery} onClose={() => setRecovery(null)} />

      {/* Edit Member Profile Sheet */}
      <Sheet open={profileUser !== null} onOpenChange={(o) => !o && setProfileUser(null)}>
        <SheetContent className="sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Edit Profile</SheetTitle>
            <SheetDescription>
              Update profile metadata, avatar, and linked author entry for{" "}
              <span className="font-medium text-foreground">
                {profileUser?.displayName || profileUser?.email}
              </span>
              .
            </SheetDescription>
          </SheetHeader>

          <SheetBody>
            <form
              id="edit-member-profile-form"
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                updateProfileMutation.mutate();
              }}
            >
              <FieldGroup>
                <FormErrorBanner
                  error={updateProfileMutation.error}
                  title="Unable to update profile"
                  hideMatchedFieldIssues
                />

                {/* Avatar Picker */}
                <div className="flex flex-wrap items-center gap-4">
                  <Avatar className="h-14 w-14 rounded-xl">
                    {profileAvatarPreviewUrl && (
                      <AvatarImage
                        src={profileAvatarPreviewUrl}
                        alt={profileDisplayName || "Member avatar"}
                      />
                    )}
                    <AvatarFallback className="rounded-xl text-sm">
                      {getInitials(profileDisplayName || profileUser?.displayName, profileUser?.email)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setProfileAvatarPickerOpen(true)}
                      >
                        <ImageIcon />
                        Choose from Media Library
                      </Button>
                      {profileAvatarAssetId && (
                        <Button
                          type="button"
                          variant="ghost-muted"
                          size="sm"
                          onClick={() => setProfileAvatarAssetId("")}
                        >
                          <X />
                          Remove
                        </Button>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {profileAvatarAssetId ? (
                        <>
                          Asset <code className="code-chip">{profileAvatarAssetId}</code>
                        </>
                      ) : (
                        "Select an image from Media Library."
                      )}
                    </p>
                  </div>
                </div>

                <div className="grid gap-4 border-t border-border pt-5 sm:grid-cols-2">
                  <Field label="Display Name" htmlFor="member-profile-display-name">
                    <Input
                      id="member-profile-display-name"
                      value={profileDisplayName}
                      onChange={(e) => setProfileDisplayName(e.target.value)}
                      required
                    />
                    <FieldError issues={profileIssues.displayName} />
                  </Field>

                  <Field label="Title" htmlFor="member-profile-title">
                    <Input
                      id="member-profile-title"
                      placeholder="Managing Editor"
                      value={profileTitle}
                      onChange={(e) => setProfileTitle(e.target.value)}
                    />
                    <FieldError issues={profileIssues.title} />
                  </Field>

                  <Field label="Timezone" htmlFor="member-profile-timezone">
                    <Input
                      id="member-profile-timezone"
                      placeholder="UTC"
                      value={profileTimezone}
                      onChange={(e) => setProfileTimezone(e.target.value)}
                    />
                    <FieldError issues={profileIssues.timezone} />
                  </Field>

                  <Field label="Locale" htmlFor="member-profile-locale">
                    <Input
                      id="member-profile-locale"
                      placeholder="en"
                      value={profileLocale}
                      onChange={(e) => setProfileLocale(e.target.value)}
                    />
                    <FieldError issues={profileIssues.locale} />
                  </Field>
                </div>

                <Field label="Bio" htmlFor="member-profile-bio">
                  <Textarea
                    id="member-profile-bio"
                    rows={3}
                    placeholder="Short editorial bio…"
                    value={profileBio}
                    onChange={(e) => setProfileBio(e.target.value)}
                  />
                  <FieldError issues={profileIssues.bio} />
                </Field>

                {/* Linked Author Entry */}
                <div className="space-y-2.5 border-t border-border pt-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="text-sm font-medium text-foreground">Linked Author Entry</p>
                      <p className="text-xs text-muted-foreground">
                        Link this teammate to a public author or people entry.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost-muted"
                      size="xs"
                      onClick={() => setProfileShowManualAuthorId((prev) => !prev)}
                    >
                      {profileShowManualAuthorId ? "Hide manual ID" : "Enter ID manually"}
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-card text-muted-foreground">
                        {profileLinkedAuthorEntryId ? (
                          <Link2 className="h-4 w-4 text-foreground" />
                        ) : (
                          <FileText className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        {profileLinkedAuthorEntryId ? (
                          <>
                            <p className="truncate text-sm font-medium text-foreground">
                              {profileLinkedAuthorEntry?.id === profileLinkedAuthorEntryId
                                ? profileLinkedAuthorEntry.displayLabel ||
                                  profileLinkedAuthorEntry.slug ||
                                  profileLinkedAuthorEntry.id
                                : "Linked Entry"}
                            </p>
                            <p className="truncate font-mono text-xs text-muted-foreground">
                              {profileLinkedAuthorEntry?.id === profileLinkedAuthorEntryId &&
                              profileLinkedAuthorEntry.postTypeSlug
                                ? `${profileLinkedAuthorEntry.postTypeSlug} · ${profileLinkedAuthorEntryId}`
                                : profileLinkedAuthorEntryId}
                            </p>
                          </>
                        ) : (
                          <p className="text-sm text-muted-foreground">No linked entry</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setProfileEntryPickerOpen(true)}
                      >
                        <FileText />
                        Choose Entry
                      </Button>
                      {profileLinkedAuthorEntryId && (
                        <Button
                          type="button"
                          variant="ghost-muted"
                          size="sm"
                          onClick={() => {
                            setProfileLinkedAuthorEntryId("");
                            setProfileLinkedAuthorEntry(null);
                          }}
                        >
                          <X />
                          Clear
                        </Button>
                      )}
                    </div>
                  </div>

                  {profileShowManualAuthorId && (
                    <Input
                      id="member-profile-linked-author-id"
                      aria-label="Linked Author Entry ID"
                      placeholder="Entry UUID (optional)"
                      className="font-mono text-xs"
                      value={profileLinkedAuthorEntryId}
                      onChange={(e) => {
                        setProfileLinkedAuthorEntryId(e.target.value);
                        if (profileLinkedAuthorEntry && e.target.value !== profileLinkedAuthorEntry.id) {
                          setProfileLinkedAuthorEntry(null);
                        }
                      }}
                    />
                  )}
                  <FieldError issues={profileIssues.linkedAuthorEntryId} />
                </div>
              </FieldGroup>
            </form>
          </SheetBody>

          <SheetFooter>
            <Button type="button" variant="outline" onClick={() => setProfileUser(null)}>
              Cancel
            </Button>
            <Button type="submit" form="edit-member-profile-form" loading={updateProfileMutation.isPending}>
              {updateProfileMutation.isPending ? "Saving…" : "Save Profile"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <MediaPickerDialog
        open={profileAvatarPickerOpen}
        onOpenChange={setProfileAvatarPickerOpen}
        acceptKinds={["image"]}
        title="Choose Member Avatar"
        onSelect={(asset) => setProfileAvatarAssetId(asset.id)}
      />

      <EntryPickerDialog
        open={profileEntryPickerOpen}
        onOpenChange={setProfileEntryPickerOpen}
        selectedEntryId={profileLinkedAuthorEntryId || undefined}
        title="Choose Linked Author Entry"
        description="Pick a collection entry to link to this team member's profile."
        onSelect={(entry) => {
          setProfileLinkedAuthorEntryId(entry.id);
          setProfileLinkedAuthorEntry({
            id: entry.id,
            displayLabel: entry.displayLabel,
            slug: entry.slug,
            postTypeSlug: entry.postTypeSlug,
          });
        }}
      />
    </Tabs>
  );
}
