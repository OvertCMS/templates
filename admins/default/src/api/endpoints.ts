import { apiFetch } from "./client";
import type {
  AgentPromptResult,
  APIKey,
  APIKeyPreset,
  APIKeyScope,
  AuditLog,
  AuthMeResponse,
  AuthResult,
  AuthStatus,
  BatchEntryItem,
  BatchItemResult,
  BeginWebAuthnChallengeResult,
  BodyPatch,
  CollabTokenResult,
  Component,
  ConfirmTOTPEnrollmentResult,
  CreateAPIKeyResult,
  CreateFormInput,
  CreateInvitationResult,
  DeliveryEntry,
  DiscoveryDocument,
  DriftReport,
  EditorPresence,
  Entry,
  EntryVersion,
  FieldDefinition,
  FocalPoint,
  Form,
  FormExportFormat,
  FormSubmission,
  FormSubmissionBulkAction,
  FormSubmissionFilters,
  FormSubmissionList,
  HealthStatus,
  HTMLWarning,
  MCPJsonRpcResponse,
  MediaAsset,
  MFAPolicy,
  NotificationSettings,
  Operation,
  Organization,
  PortableImportResult,
  PostType,
  PostTypeCapabilities,
  PostTypeSchemaVersion,
  PresignedUpload,
  Redirect,
  ReferenceOption,
  Role,
  RuntimeStatus,
  SchemaContract,
  SeatLimit,
  SchemaWarning,
  Site,
  SiteVisibilityView,
  StartOIDCLoginResult,
  StepUpMFAResult,
  TOTPEnrollment,
  UpdateFormInput,
  UpdateFormSubmissionInput,
  UpdateSiteVisibilityInput,
  User,
  UserInvitation,
  UserStatus,
  VerifySMTPResult,
  VisibilityArtifact,
  VisibilityPreviewResult,
  WebAuthnAssertionPayload,
  WebAuthnCredential,
  Webhook,
  WebhookDelivery,
} from "./types";

function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") {
      sp.set(k, String(v));
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : "";
}

// =============================================================================
// Health & Discovery
// =============================================================================

export const healthApi = {
  healthz: () => apiFetch<HealthStatus>("/healthz", { skipAuthRefresh: true }),
  readyz: () => apiFetch<HealthStatus>("/readyz", { skipAuthRefresh: true }),
  discovery: () => apiFetch<DiscoveryDocument>("/.well-known/agent-cms.json", { skipAuthRefresh: true }),
  llmsTxt: (apiKey?: string) =>
    apiFetch<string>("/llms.txt", {
      responseType: "text",
      skipAuthRefresh: true,
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined,
    }),
  agentPrompt: (apiKey: string, format: "markdown" | "json" = "markdown") => {
    const query = format === "json" ? "?format=json" : "";
    return apiFetch<string | AgentPromptResult>(`/agent/v1/prompt${query}`, {
      responseType: format === "json" ? "json" : "text",
      skipAuthRefresh: true,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: format === "json" ? "application/json" : "text/markdown",
      },
    });
  },
  mcpRpc: <T = unknown>(
    apiKey: string,
    payload: { jsonrpc: "2.0"; id: string | number; method: string; params?: Record<string, unknown> },
  ) =>
    apiFetch<MCPJsonRpcResponse<T>>("/mcp", {
      method: "POST",
      skipAuthRefresh: true,
      headers: { Authorization: `Bearer ${apiKey}` },
      body: payload,
    }),
};

// =============================================================================
// Auth, MFA, WebAuthn & OIDC
// =============================================================================

export const authApi = {
  status: () =>
    apiFetch<AuthStatus>("/admin-api/v1/auth/status", {
      skipAuthRefresh: true,
    }),

  /** Emails a reset link and one-time code when the account exists; always answers `{ sent: true }`. */
  forgotPassword: (email: string) =>
    apiFetch<{ sent: boolean }>("/admin-api/v1/auth/forgot-password", {
      method: "POST",
      body: { email },
      skipAuthRefresh: true,
    }),

  /** Sets a new password with a reset token; every existing session is signed out. */
  resetPassword: (token: string, newPassword: string) =>
    apiFetch<{ reset: boolean }>("/admin-api/v1/auth/reset-password", {
      method: "POST",
      body: { token, newPassword },
      skipAuthRefresh: true,
    }),

  me: () => apiFetch<AuthMeResponse>("/admin-api/v1/auth/me"),

  changePassword: (input: { currentPassword: string; newPassword: string }) =>
    apiFetch<{ user: User; passwordChanged: boolean }>("/admin-api/v1/auth/change-password", {
      method: "POST",
      body: input,
    }),

  dismissPasswordPrompt: () =>
    apiFetch<{ user: User; dismissed: boolean }>("/admin-api/v1/auth/dismiss-password-prompt", {
      method: "POST",
    }),

  setupOwner: (input: { email: string; password: string; displayName?: string; setupToken?: string }) =>
    apiFetch<AuthResult>("/admin-api/v1/auth/setup", {
      method: "POST",
      body: input,
      skipAuthRefresh: true,
    }),

  login: (input: { email: string; password: string; totpCode?: string; recoveryCode?: string }) =>
    apiFetch<AuthResult>("/admin-api/v1/auth/login", {
      method: "POST",
      body: input,
      skipAuthRefresh: true,
    }),

  verifyMfaChallenge: (input: {
    mfaChallengeToken: string;
    method?: "totp" | "recovery_code" | "webauthn";
    totpCode?: string;
    recoveryCode?: string;
    webauthn?: WebAuthnAssertionPayload;
  }) =>
    apiFetch<AuthResult>("/admin-api/v1/auth/mfa/verify", {
      method: "POST",
      body: input,
      skipAuthRefresh: true,
    }),

  refresh: () =>
    apiFetch<AuthResult>("/admin-api/v1/auth/refresh", {
      method: "POST",
      body: {},
      skipAuthRefresh: true,
    }),

  logout: () => apiFetch<{ loggedOut: boolean }>("/admin-api/v1/auth/logout", { method: "POST" }),

  logoutAll: () => apiFetch<{ loggedOutAll: boolean }>("/admin-api/v1/auth/logout-all", { method: "POST" }),

  stepUpMfa: (input: {
    method?: "totp" | "recovery_code" | "webauthn";
    totpCode?: string;
    recoveryCode?: string;
    webauthn?: WebAuthnAssertionPayload;
  }) =>
    apiFetch<StepUpMFAResult>("/admin-api/v1/auth/mfa/step-up", {
      method: "POST",
      body: input,
    }),

  enrollTotp: () =>
    apiFetch<TOTPEnrollment>("/admin-api/v1/auth/mfa/totp/enroll", {
      method: "POST",
    }),

  confirmTotp: (code: string) =>
    apiFetch<ConfirmTOTPEnrollmentResult>("/admin-api/v1/auth/mfa/totp/confirm", {
      method: "POST",
      body: { code },
    }),

  beginWebAuthnLogin: (mfaChallengeToken?: string) =>
    apiFetch<BeginWebAuthnChallengeResult>("/admin-api/v1/auth/webauthn/login/begin", {
      method: "POST",
      body: mfaChallengeToken ? { mfaChallengeToken } : {},
      skipAuthRefresh: Boolean(mfaChallengeToken),
    }),

  beginWebAuthnRegistration: () =>
    apiFetch<BeginWebAuthnChallengeResult>("/admin-api/v1/auth/webauthn/register/begin", {
      method: "POST",
    }),

  finishWebAuthnRegistration: (input: {
    label: string;
    credentialId: string;
    clientDataJson: string;
    authenticatorData: string;
    publicKeySpki: string;
  }) =>
    apiFetch<{ credential: WebAuthnCredential }>("/admin-api/v1/auth/webauthn/register/finish", {
      method: "POST",
      body: input,
    }),

  listWebAuthnCredentials: () =>
    apiFetch<{ credentials: WebAuthnCredential[] }>("/admin-api/v1/auth/webauthn/credentials"),

  deleteWebAuthnCredential: (id: string) =>
    apiFetch<{ deleted: boolean; id: string }>(`/admin-api/v1/auth/webauthn/credentials/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  startOidcLogin: () =>
    apiFetch<StartOIDCLoginResult>("/admin-api/v1/auth/oidc/login", {
      skipAuthRefresh: true,
    }),
};

// =============================================================================
// Organization & Sites
// =============================================================================

export const orgApi = {
  get: () => apiFetch<{ organization: Organization }>("/admin-api/v1/organization"),
  update: (input: { name?: string; mfaPolicy?: MFAPolicy; notifications?: NotificationSettings }) =>
    apiFetch<{ organization: Organization }>("/admin-api/v1/organization", {
      method: "PATCH",
      body: input,
    }),
};

export const sitesApi = {
  list: () => apiFetch<{ sites: Site[]; defaultSiteSlug?: string; maxSites?: number }>("/admin-api/v1/sites"),
  listTrash: () => apiFetch<{ sites: Site[] }>("/admin-api/v1/sites/trash"),
  create: (input: {
    name: string;
    slug?: string;
    baseUrl?: string;
    timezone?: string;
    defaultLocale?: string;
    locales?: string[];
  }) =>
    apiFetch<{ site: Site }>("/admin-api/v1/sites", {
      method: "POST",
      body: input,
    }),
  trash: (siteSlug: string) =>
    apiFetch<{ site: Site }>(`/admin-api/v1/sites/${encodeURIComponent(siteSlug)}`, {
      method: "DELETE",
    }),
  restore: (siteSlug: string) =>
    apiFetch<{ site: Site }>(`/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/restore`, {
      method: "POST",
    }),
  purge: (siteSlug: string) =>
    apiFetch<{ purged: boolean; slug: string }>(`/admin-api/v1/sites/${encodeURIComponent(siteSlug)}?permanent=true`, {
      method: "DELETE",
    }),
  get: (siteSlug: string) =>
    apiFetch<{ site: Site }>(`/admin-api/v1/sites/${encodeURIComponent(siteSlug)}`),
  update: (
    siteSlug: string,
    input: {
      name?: string;
      baseUrl?: string;
      timezone?: string;
      defaultLocale?: string;
      locales?: string[];
      instruction?: string;
      agentWritesPaused?: boolean;
      clearFields?: string[];
    },
    opts?: { ifSchemaFingerprint?: string; ifSchemaFingerprintMode?: "compatible" | "exact" },
  ) =>
    apiFetch<{ site: Site }>(`/admin-api/v1/sites/${encodeURIComponent(siteSlug)}`, {
      method: "PATCH",
      body: input,
      ifSchemaFingerprint: opts?.ifSchemaFingerprint,
      ifSchemaFingerprintMode: opts?.ifSchemaFingerprintMode,
    }),
  pauseAgentWrites: (siteSlug: string) =>
    apiFetch<{ site: Site }>(`/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/agent-writes/pause`, {
      method: "POST",
    }),
  resumeAgentWrites: (siteSlug: string) =>
    apiFetch<{ site: Site }>(`/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/agent-writes/resume`, {
      method: "POST",
    }),
};

// =============================================================================
// Visibility — Technical SEO & AEO
// =============================================================================

export const visibilityApi = {
  get: (siteSlug: string) =>
    apiFetch<SiteVisibilityView>(`/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/visibility`),
  /** Each provided section (`seo`, `aeo`, `models`) replaces the stored section wholesale. */
  update: (
    siteSlug: string,
    input: UpdateSiteVisibilityInput,
    opts?: { ifSchemaFingerprint?: string; ifSchemaFingerprintMode?: "compatible" | "exact" },
  ) =>
    apiFetch<SiteVisibilityView>(`/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/visibility`, {
      method: "PATCH",
      body: input,
      ifSchemaFingerprint: opts?.ifSchemaFingerprint,
      ifSchemaFingerprintMode: opts?.ifSchemaFingerprintMode,
    }),
  preview: (siteSlug: string, artifact: VisibilityArtifact) =>
    apiFetch<VisibilityPreviewResult>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/visibility/preview/${encodeURIComponent(artifact)}`,
    ),
};

// =============================================================================
// Users & Invitations
// =============================================================================

export const usersApi = {
  list: () => apiFetch<{ users: User[]; seatLimit?: SeatLimit }>("/admin-api/v1/users"),
  get: (id: string) => apiFetch<{ user: User }>(`/admin-api/v1/users/${encodeURIComponent(id)}`),
  updateProfile: (
    id: string,
    input: {
      displayName?: string;
      avatarAssetId?: string;
      bio?: string;
      title?: string;
      timezone?: string;
      locale?: string;
      linkedAuthorEntryId?: string;
    },
  ) =>
    apiFetch<{ user: User }>(`/admin-api/v1/users/${encodeURIComponent(id)}/profile`, {
      method: "PATCH",
      body: input,
    }),
  updateRole: (
    id: string,
    input: { role?: Role; allowedPostTypes?: string[]; status?: UserStatus },
  ) =>
    apiFetch<{ user: User }>(`/admin-api/v1/users/${encodeURIComponent(id)}/role`, {
      method: "PATCH",
      body: input,
    }),
  /** Clears a member's authenticator app, recovery codes and passkeys and signs them out. Needs step-up 2FA. */
  resetMfa: (id: string) =>
    apiFetch<{ user?: User; mfaCleared: boolean }>(`/admin-api/v1/users/${encodeURIComponent(id)}/reset-mfa`, {
      method: "POST",
    }),
  /** Ends every session for a member. */
  revokeSessions: (id: string) =>
    apiFetch<{ revoked: boolean }>(`/admin-api/v1/users/${encodeURIComponent(id)}/revoke-sessions`, {
      method: "POST",
    }),
  /** Emails a member a single-use password reset link (needs verified SMTP). */
  sendPasswordReset: (id: string) =>
    apiFetch<{ sent: boolean }>(`/admin-api/v1/users/${encodeURIComponent(id)}/send-password-reset`, {
      method: "POST",
    }),
  listInvitations: () => apiFetch<{ invitations: UserInvitation[] }>("/admin-api/v1/invitations"),
  createInvitation: (input: { email: string; role: Role; allowedPostTypes?: string[] }) =>
    apiFetch<CreateInvitationResult>("/admin-api/v1/invitations", {
      method: "POST",
      body: input,
    }),
  acceptInvitation: (input: { token: string; password: string; displayName?: string }) =>
    apiFetch<AuthResult>("/admin-api/v1/invitations/accept", {
      method: "POST",
      body: input,
      skipAuthRefresh: true,
    }),
};

// =============================================================================
// API Keys
// =============================================================================

export const apiKeysApi = {
  list: (siteSlug: string) =>
    apiFetch<{ apiKeys: APIKey[] }>(`/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/api-keys`),
  create: (
    siteSlug: string,
    input: {
      name: string;
      env?: "live" | "test";
      preset: APIKeyPreset;
      scopes?: APIKeyScope[];
      allowedPostTypes?: Record<string, "read" | "write">;
      allowedIps?: string[];
      rateLimitRpm?: number;
      dailyWriteCap?: number;
      dailyMediaBytesCap?: number;
      expiresAt?: string;
    },
  ) =>
    apiFetch<CreateAPIKeyResult>(`/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/api-keys`, {
      method: "POST",
      body: input,
    }),
  revoke: (siteSlug: string, id: string) =>
    apiFetch<{ revoked: boolean; id: string }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/api-keys/${encodeURIComponent(id)}`,
      { method: "DELETE" },
    ),
};

// =============================================================================
// Schema: Site Schema, Components, Post Types
// =============================================================================

export const schemaApi = {
  getSiteSchema: (siteSlug: string) =>
    apiFetch<SchemaContract>(`/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/schema`),

  listComponents: (siteSlug: string) =>
    apiFetch<{ components: Component[] }>(`/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/components`),
  getComponent: (siteSlug: string, componentSlug: string) =>
    apiFetch<{ component: Component }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/components/${encodeURIComponent(componentSlug)}`,
    ),
  createComponent: (
    siteSlug: string,
    input: { slug: string; label: string; instruction?: string; aiWritable?: boolean; fields: FieldDefinition[] },
  ) =>
    apiFetch<{ component: Component }>(`/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/components`, {
      method: "POST",
      body: input,
    }),
  updateComponent: (
    siteSlug: string,
    componentSlug: string,
    input: {
      label?: string;
      instruction?: string;
      aiWritable?: boolean;
      fields?: FieldDefinition[];
      clearFields?: string[];
      confirmBreakingChange?: boolean;
    },
  ) =>
    apiFetch<{ component: Component }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/components/${encodeURIComponent(componentSlug)}`,
      { method: "PATCH", body: input },
    ),
  deleteComponent: (siteSlug: string, componentSlug: string) =>
    apiFetch<{ deleted: boolean; slug: string }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/components/${encodeURIComponent(componentSlug)}`,
      { method: "DELETE" },
    ),

  listPostTypes: (siteSlug: string) =>
    apiFetch<{ postTypes: PostType[] }>(`/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/post-types`),
  getPostType: (siteSlug: string, postTypeSlug: string) =>
    apiFetch<{ postType: PostType }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/post-types/${encodeURIComponent(postTypeSlug)}`,
    ),
  createPostType: (
    siteSlug: string,
    input: {
      slug: string;
      singularName: string;
      pluralName: string;
      kind?: "collection" | "singleton";
      instruction?: string;
      capabilities?: PostTypeCapabilities;
      urlTemplate?: string;
      displayField?: string;
      slugSourceField?: string;
      fields: FieldDefinition[];
    },
  ) =>
    apiFetch<{ postType: PostType }>(`/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/post-types`, {
      method: "POST",
      body: input,
    }),
  updatePostType: (
    siteSlug: string,
    postTypeSlug: string,
    input: {
      singularName?: string;
      pluralName?: string;
      kind?: "collection" | "singleton";
      instruction?: string;
      capabilities?: PostTypeCapabilities;
      urlTemplate?: string;
      displayField?: string;
      slugSourceField?: string;
      fields?: FieldDefinition[];
      clearFields?: string[];
      confirmBreakingChange?: boolean;
    },
  ) =>
    apiFetch<{ postType: PostType; drift: DriftReport }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/post-types/${encodeURIComponent(postTypeSlug)}`,
      { method: "PATCH", body: input },
    ),
  deletePostType: (siteSlug: string, postTypeSlug: string, confirmBreakingChange = false) =>
    apiFetch<{ deleted: boolean; slug: string }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/post-types/${encodeURIComponent(postTypeSlug)}${buildQuery({
        confirmBreakingChange: confirmBreakingChange || undefined,
      })}`,
      { method: "DELETE" },
    ),
  listPostTypeSchemaVersions: (siteSlug: string, postTypeSlug: string) =>
    apiFetch<{ schemaVersions: PostTypeSchemaVersion[] }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/post-types/${encodeURIComponent(postTypeSlug)}/schema-versions`,
    ),
};

// =============================================================================
// Entries, Singletons, Batch, Versions & Preview Tokens
// =============================================================================

export const entriesApi = {
  list: (
    siteSlug: string,
    postType: string,
    params: {
      status?: string;
      includeTrashed?: boolean;
      locale?: string;
      q?: string;
      sort?: string;
      limit?: number;
      cursor?: string;
      filters?: Record<string, Record<string, string>>;
    } = {},
  ) => {
    const sp = new URLSearchParams();
    if (params.status) sp.set("status", params.status);
    if (params.includeTrashed) sp.set("includeTrashed", "true");
    if (params.locale) sp.set("locale", params.locale);
    if (params.q) sp.set("q", params.q);
    if (params.sort) sp.set("sort", params.sort);
    if (params.limit) sp.set("limit", String(params.limit));
    if (params.cursor) sp.set("cursor", params.cursor);
    if (params.filters) {
      for (const [fieldKey, ops] of Object.entries(params.filters)) {
        for (const [op, val] of Object.entries(ops)) {
          if (val !== undefined && val !== "") {
            sp.set(`filter[${fieldKey}][${op || "eq"}]`, val);
          }
        }
      }
    }
    const qs = sp.toString();
    return apiFetch<{ entries: Entry[]; nextCursor?: string; hasMore: boolean }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/collections/${encodeURIComponent(postType)}/entries${qs ? `?${qs}` : ""}`,
    );
  },

  get: (siteSlug: string, postType: string, idOrSlug: string, locale?: string) =>
    apiFetch<{ entry: Entry }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/collections/${encodeURIComponent(postType)}/entries/${encodeURIComponent(idOrSlug)}${buildQuery({ locale })}`,
    ),

  create: (
    siteSlug: string,
    postType: string,
    input: {
      locale?: string;
      translationGroupId?: string;
      status?: string;
      slug?: string;
      data: Record<string, unknown>;
      scheduledAt?: string;
      unpublishAt?: string;
      commitMessage?: string;
      dryRun?: boolean;
    },
    opts?: { idempotencyKey?: string },
  ) =>
    apiFetch<{
      entry?: Entry;
      dryRun?: boolean;
      valid?: boolean;
      normalizedData?: Record<string, unknown>;
      warnings?: HTMLWarning[];
      schemaWarnings?: SchemaWarning[];
      publicUrl?: string;
    }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/collections/${encodeURIComponent(postType)}/entries`,
      { method: "POST", body: input, idempotencyKey: opts?.idempotencyKey },
    ),

  update: (
    siteSlug: string,
    postType: string,
    idOrSlug: string,
    input: {
      expectedVersion?: number;
      expectedEtag?: string;
      slug?: string;
      data?: Record<string, unknown>;
      clearFields?: string[];
      bodyPatches?: Record<string, BodyPatch[]>;
      unpublishAt?: string;
      clearUnpublishAt?: boolean;
      commitMessage?: string;
    },
    opts?: { locale?: string; ifMatch?: string; idempotencyKey?: string; nullSemantics?: "clear" | "ignore" },
  ) =>
    apiFetch<{ changed: boolean; entry: Entry; warnings?: HTMLWarning[]; schemaWarnings?: SchemaWarning[] }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/collections/${encodeURIComponent(postType)}/entries/${encodeURIComponent(idOrSlug)}${buildQuery({ locale: opts?.locale })}`,
      {
        method: "PATCH",
        body: input,
        ifMatch: opts?.ifMatch,
        idempotencyKey: opts?.idempotencyKey,
        nullSemantics: opts?.nullSemantics,
      },
    ),

  delete: (
    siteSlug: string,
    postType: string,
    idOrSlug: string,
    opts?: {
      permanent?: boolean;
      confirmUnpublish?: boolean;
      force?: boolean;
      expectedVersion?: number;
      ifMatch?: string;
      idempotencyKey?: string;
    },
  ) =>
    apiFetch<{ entry?: Entry; purged?: boolean; id?: string }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/collections/${encodeURIComponent(postType)}/entries/${encodeURIComponent(idOrSlug)}${buildQuery({
        permanent: opts?.permanent || undefined,
        confirmUnpublish: opts?.confirmUnpublish || undefined,
        force: opts?.force || undefined,
        expectedVersion: opts?.expectedVersion,
      })}`,
      { method: "DELETE", ifMatch: opts?.ifMatch, idempotencyKey: opts?.idempotencyKey },
    ),

  publish: (
    siteSlug: string,
    postType: string,
    id: string,
    input?: { expectedVersion?: number; expectedEtag?: string; unpublishAt?: string; commitMessage?: string },
    opts?: { idempotencyKey?: string },
  ) =>
    apiFetch<{ entry: Entry }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/collections/${encodeURIComponent(postType)}/entries/${encodeURIComponent(id)}/publish`,
      { method: "POST", body: input ?? {}, idempotencyKey: opts?.idempotencyKey },
    ),

  schedule: (
    siteSlug: string,
    postType: string,
    id: string,
    input: { scheduledAt: string; unpublishAt?: string; expectedVersion?: number; expectedEtag?: string; commitMessage?: string },
    opts?: { idempotencyKey?: string },
  ) =>
    apiFetch<{ entry: Entry }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/collections/${encodeURIComponent(postType)}/entries/${encodeURIComponent(id)}/schedule`,
      { method: "POST", body: input, idempotencyKey: opts?.idempotencyKey },
    ),

  unpublish: (
    siteSlug: string,
    postType: string,
    id: string,
    input?: { confirmUnpublish?: boolean; expectedVersion?: number; expectedEtag?: string; commitMessage?: string },
    opts?: { idempotencyKey?: string },
  ) =>
    apiFetch<{ entry: Entry }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/collections/${encodeURIComponent(postType)}/entries/${encodeURIComponent(id)}/unpublish`,
      { method: "POST", body: input ?? {}, idempotencyKey: opts?.idempotencyKey },
    ),

  archive: (
    siteSlug: string,
    postType: string,
    id: string,
    input?: { confirmUnpublish?: boolean; expectedVersion?: number; expectedEtag?: string; commitMessage?: string },
    opts?: { idempotencyKey?: string },
  ) =>
    apiFetch<{ entry: Entry }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/collections/${encodeURIComponent(postType)}/entries/${encodeURIComponent(id)}/archive`,
      { method: "POST", body: input ?? {}, idempotencyKey: opts?.idempotencyKey },
    ),

  restore: (
    siteSlug: string,
    postType: string,
    id: string,
    input?: { expectedVersion?: number; expectedEtag?: string; commitMessage?: string },
    opts?: { idempotencyKey?: string },
  ) =>
    apiFetch<{ entry: Entry }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/collections/${encodeURIComponent(postType)}/entries/${encodeURIComponent(id)}/restore`,
      { method: "POST", body: input ?? {}, idempotencyKey: opts?.idempotencyKey },
    ),

  listVersions: (siteSlug: string, postType: string, id: string, limit?: number) =>
    apiFetch<{ versions: EntryVersion[] }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/collections/${encodeURIComponent(postType)}/entries/${encodeURIComponent(id)}/versions${buildQuery({ limit })}`,
    ),

  restoreVersion: (
    siteSlug: string,
    postType: string,
    id: string,
    version: number,
    input?: { expectedVersion?: number; expectedEtag?: string; commitMessage?: string },
    opts?: { idempotencyKey?: string },
  ) =>
    apiFetch<{ entry: Entry }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/collections/${encodeURIComponent(postType)}/entries/${encodeURIComponent(id)}/versions/${version}/restore`,
      { method: "POST", body: input ?? {}, idempotencyKey: opts?.idempotencyKey },
    ),

  createPreviewToken: (siteSlug: string, postType: string, id: string, ttlSeconds?: number) =>
    apiFetch<{ token: string; entryId: string; expiresAt: string }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/collections/${encodeURIComponent(postType)}/entries/${encodeURIComponent(id)}/preview-token`,
      { method: "POST", body: ttlSeconds ? { ttlSeconds } : {} },
    ),

  searchReferenceOptions: (
    siteSlug: string,
    postType: string,
    fieldKey: string,
    params: { q?: string; target?: string; limit?: number; cursor?: string } = {},
  ) =>
    apiFetch<{
      field: string;
      targets: string[];
      items: ReferenceOption[];
      nextCursor?: string;
      hasMore: boolean;
      totalEligible: number;
      suggestedOptions?: ReferenceOption[];
    }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/collections/${encodeURIComponent(postType)}/fields/${encodeURIComponent(fieldKey)}/options${buildQuery(params)}`,
    ),

  batch: (siteSlug: string, postType: string, items: BatchEntryItem[], idempotencyKey?: string) =>
    apiFetch<{ results: BatchItemResult[] }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/collections/${encodeURIComponent(postType)}/batch`,
      { method: "POST", body: { items }, idempotencyKey },
    ),

  getSingleton: (siteSlug: string, slug: string, locale?: string) =>
    apiFetch<{ entry: Entry }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/singletons/${encodeURIComponent(slug)}${buildQuery({ locale })}`,
    ),

  updateSingleton: (
    siteSlug: string,
    slug: string,
    input: {
      expectedVersion?: number;
      expectedEtag?: string;
      data?: Record<string, unknown>;
      clearFields?: string[];
      bodyPatches?: Record<string, BodyPatch[]>;
      commitMessage?: string;
    },
    opts?: { locale?: string; ifMatch?: string; idempotencyKey?: string },
  ) =>
    apiFetch<{ changed: boolean; entry: Entry; warnings?: HTMLWarning[]; schemaWarnings?: SchemaWarning[] }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/singletons/${encodeURIComponent(slug)}${buildQuery({ locale: opts?.locale })}`,
      { method: "PATCH", body: input, ifMatch: opts?.ifMatch, idempotencyKey: opts?.idempotencyKey },
    ),

  getOperation: (siteSlug: string, idempotencyKey: string) =>
    apiFetch<{ operation: Operation }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/operations/${encodeURIComponent(idempotencyKey)}`,
    ),
};

// =============================================================================
// Real-Time Collaboration & Live Presence
// =============================================================================

export const collabApi = {
  mintEntryToken: (siteSlug: string, postType: string, id: string, locale?: string) =>
    apiFetch<CollabTokenResult>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/collections/${encodeURIComponent(postType)}/entries/${encodeURIComponent(id)}/collab-token${buildQuery({ locale })}`,
      { method: "POST" },
    ),

  mintSingletonToken: (siteSlug: string, slug: string, locale?: string) =>
    apiFetch<CollabTokenResult>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/singletons/${encodeURIComponent(slug)}/collab-token${buildQuery({ locale })}`,
      { method: "POST" },
    ),

  getEntryPresence: (siteSlug: string, postType: string, id: string, locale?: string) =>
    apiFetch<{ entryId: string; editors: EditorPresence[] }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/collections/${encodeURIComponent(postType)}/entries/${encodeURIComponent(id)}/presence${buildQuery({ locale })}`,
    ),

  getSingletonPresence: (siteSlug: string, slug: string, locale?: string) =>
    apiFetch<{ entryId: string; editors: EditorPresence[] }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/singletons/${encodeURIComponent(slug)}/presence${buildQuery({ locale })}`,
    ),
};

export const deliveryApi = {
  previewEntry: (postType: string, idOrSlug: string, previewToken: string, locale?: string) =>
    apiFetch<{ entry: DeliveryEntry; preview?: boolean }>(
      `/delivery/v1/${encodeURIComponent(postType)}/${encodeURIComponent(idOrSlug)}${buildQuery({ locale })}`,
      {
        headers: { "X-Preview-Token": previewToken },
        skipAuthRefresh: true,
      },
    ),

  previewSingleton: (slug: string, previewToken: string, locale?: string) =>
    apiFetch<{ entry: DeliveryEntry; preview?: boolean }>(
      `/delivery/v1/singletons/${encodeURIComponent(slug)}${buildQuery({ locale })}`,
      {
        headers: { "X-Preview-Token": previewToken },
        skipAuthRefresh: true,
      },
    ),

  inspect: async (
    path: string,
    opts?: { apiKey?: string; previewToken?: string },
  ): Promise<{
    url: string;
    status: number;
    statusText: string;
    durationMs: number;
    headers: Record<string, string>;
    body: unknown;
    rawText: string;
  }> => {
    const headers: Record<string, string> = { Accept: "application/json, text/plain, */*" };
    if (opts?.apiKey?.trim()) {
      headers.Authorization = `Bearer ${opts.apiKey.trim()}`;
    }
    if (opts?.previewToken?.trim()) {
      headers["X-Preview-Token"] = opts.previewToken.trim();
    }
    const start = performance.now();
    const resp = await fetch(path, { method: "GET", headers });
    const rawText = await resp.text();
    const durationMs = Math.round(performance.now() - start);
    const outHeaders: Record<string, string> = {};
    resp.headers.forEach((value, key) => {
      outHeaders[key] = value;
    });
    let body: unknown = rawText;
    try {
      body = rawText ? JSON.parse(rawText) : null;
    } catch {
      body = rawText;
    }
    return {
      url: path,
      status: resp.status,
      statusText: resp.statusText,
      durationMs,
      headers: outHeaders,
      body,
      rawText,
    };
  },
};

// =============================================================================
// Media
// =============================================================================

export const mediaApi = {
  list: (
    siteSlug: string,
    params: { kind?: string; status?: string; q?: string; limit?: number; cursor?: string } = {},
  ) =>
    apiFetch<{ assets: MediaAsset[]; nextCursor?: string; hasMore: boolean }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/media${buildQuery(params)}`,
    ),
  get: (siteSlug: string, id: string) =>
    apiFetch<{ asset: MediaAsset }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/media/${encodeURIComponent(id)}`,
    ),
  uploadDirect: (siteSlug: string, formData: FormData) =>
    apiFetch<{ asset: MediaAsset; deduplicated: boolean }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/media`,
      { method: "POST", body: formData },
    ),
  sideloadUrl: (
    siteSlug: string,
    input: { url: string; filename?: string; alt?: string; caption?: string; title?: string; credit?: string },
  ) =>
    apiFetch<{ asset: MediaAsset; deduplicated: boolean }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/media`,
      { method: "POST", body: input },
    ),
  createUploadIntent: (
    siteSlug: string,
    input: { filename: string; contentType: string; byteSize: number; alt?: string; caption?: string; title?: string; credit?: string },
  ) =>
    apiFetch<{ asset: MediaAsset; upload: PresignedUpload }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/media/upload-intent`,
      { method: "POST", body: input },
    ),
  completeUploadIntent: (siteSlug: string, id: string) =>
    apiFetch<{ asset: MediaAsset; deduplicated: boolean }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/media/${encodeURIComponent(id)}/complete`,
      { method: "POST" },
    ),
  updateMetadata: (
    siteSlug: string,
    id: string,
    input: { defaultAlt?: string; defaultCaption?: string; defaultTitle?: string; credit?: string; focalPoint?: FocalPoint; clearFields?: string[] },
  ) =>
    apiFetch<{ asset: MediaAsset }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/media/${encodeURIComponent(id)}`,
      { method: "PATCH", body: input },
    ),
  delete: (siteSlug: string, id: string, force = false) =>
    apiFetch<{ deleted: boolean; id: string }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/media/${encodeURIComponent(id)}${buildQuery({ force: force || undefined })}`,
      { method: "DELETE" },
    ),
};

// =============================================================================
// Webhooks, Redirects & Audit Logs
// =============================================================================

export const webhooksApi = {
  list: (siteSlug: string) =>
    apiFetch<{ webhooks: Webhook[] }>(`/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/webhooks`),
  get: (siteSlug: string, id: string) =>
    apiFetch<{ webhook: Webhook }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/webhooks/${encodeURIComponent(id)}`,
    ),
  create: (
    siteSlug: string,
    input: {
      name: string;
      url: string;
      events: string[];
      headers?: Record<string, string>;
      payloadTemplate?: string;
      enabled?: boolean;
    },
  ) =>
    apiFetch<{ webhook: Webhook; signingSecret: string }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/webhooks`,
      { method: "POST", body: input },
    ),
  update: (
    siteSlug: string,
    id: string,
    input: {
      name?: string;
      url?: string;
      events?: string[];
      headers?: Record<string, string>;
      payloadTemplate?: string;
      enabled?: boolean;
      rotateSecret?: boolean;
    },
  ) =>
    apiFetch<{ webhook: Webhook; signingSecret?: string }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/webhooks/${encodeURIComponent(id)}`,
      { method: "PATCH", body: input },
    ),
  test: (siteSlug: string, id: string) =>
    apiFetch<{ delivery: WebhookDelivery }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/webhooks/${encodeURIComponent(id)}/test`,
      { method: "POST" },
    ),
  delete: (siteSlug: string, id: string) =>
    apiFetch<{ deleted: boolean; id: string }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/webhooks/${encodeURIComponent(id)}`,
      { method: "DELETE" },
    ),
  listDeliveries: (
    siteSlug: string,
    id: string,
    params: { status?: string; limit?: number; cursor?: string } = {},
  ) =>
    apiFetch<{ deliveries: WebhookDelivery[]; nextCursor?: string; hasMore: boolean }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/webhooks/${encodeURIComponent(id)}/deliveries${buildQuery(params)}`,
    ),
  replayDelivery: (siteSlug: string, id: string, deliveryId: string) =>
    apiFetch<{ delivery: WebhookDelivery }>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/webhooks/${encodeURIComponent(id)}/deliveries/${encodeURIComponent(deliveryId)}/replay`,
      { method: "POST" },
    ),
};

export const redirectsApi = {
  list: (siteSlug: string) =>
    apiFetch<{ redirects: Redirect[] }>(`/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/redirects`),
};

export const auditApi = {
  list: (
    params: {
      siteId?: string;
      action?: string;
      actorId?: string;
      resourceType?: string;
      resourceId?: string;
      limit?: number;
      cursor?: string;
    } = {},
  ) =>
    apiFetch<{ logs: AuditLog[]; nextCursor?: string; hasMore: boolean }>(
      `/admin-api/v1/audit-logs${buildQuery(params)}`,
    ),
  exportUrl: (
    params: { siteId?: string; action?: string; actorId?: string; resourceType?: string; resourceId?: string } = {},
  ) => `/admin-api/v1/audit-logs/export${buildQuery(params)}`,
};

// =============================================================================
// System Runtime Status & Portable Site Export / Import
// =============================================================================

export const systemApi = {
  runtime: () => apiFetch<{ runtime: RuntimeStatus }>("/admin-api/v1/system/runtime"),
  verifySmtp: (testEmail?: string) => {
    const trimmed = testEmail?.trim();
    return apiFetch<VerifySMTPResult>("/admin-api/v1/system/smtp/verify", {
      method: "POST",
      body: trimmed ? { testEmail: trimmed } : {},
    });
  },
};

export const portableApi = {
  exportUrl: (siteSlug: string) =>
    `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/export`,

  exportBlob: (siteSlug: string) =>
    apiFetch<Blob>(`/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/export`, {
      responseType: "blob",
      headers: { Accept: "application/x-ndjson" },
    }),

  importArchive: (siteSlug: string, file: File | string, dryRun: boolean) => {
    const query = buildQuery({ dryRun: dryRun ? "true" : undefined });
    if (typeof file === "string") {
      return apiFetch<PortableImportResult>(
        `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/import${query}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/x-ndjson" },
          body: file,
        },
      );
    }
    const formData = new FormData();
    formData.append("file", file);
    return apiFetch<PortableImportResult>(
      `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/import${query}`,
      {
        method: "POST",
        body: formData,
      },
    );
  },
};

// =============================================================================
// Forms & submissions (Core v0.4+). An older Core answers 404 on every route here;
// see `isFormsUnsupported` in "@/lib/forms".
// =============================================================================
const formsBase = (siteSlug: string) => `/admin-api/v1/sites/${encodeURIComponent(siteSlug)}/forms`;
const formPath = (siteSlug: string, idOrSlug: string) => `${formsBase(siteSlug)}/${encodeURIComponent(idOrSlug)}`;
const submissionsPath = (siteSlug: string, idOrSlug: string) => `${formPath(siteSlug, idOrSlug)}/submissions`;

const submissionFilterParams = (filters: FormSubmissionFilters) => ({
  status: filters.status,
  starred: filters.starred,
  q: filters.q?.trim(),
  from: filters.from,
  to: filters.to,
});

const EXPORT_ACCEPT: Record<FormExportFormat, string> = {
  csv: "text/csv",
  json: "application/json",
  ndjson: "application/x-ndjson",
};

/** Most submissions Core accepts in one bulk request. */
export const MAX_BULK_SUBMISSIONS = 200;

export const formsApi = {
  list: (siteSlug: string) => apiFetch<{ forms: Form[] | null }>(formsBase(siteSlug)),

  create: (siteSlug: string, input: CreateFormInput) =>
    apiFetch<{ form: Form }>(formsBase(siteSlug), { method: "POST", body: input }),

  get: (siteSlug: string, idOrSlug: string) => apiFetch<{ form: Form }>(formPath(siteSlug, idOrSlug)),

  update: (siteSlug: string, idOrSlug: string, input: UpdateFormInput) =>
    apiFetch<{ form: Form }>(formPath(siteSlug, idOrSlug), { method: "PATCH", body: input }),

  delete: (siteSlug: string, idOrSlug: string) =>
    apiFetch<{ deleted: boolean; id: string }>(formPath(siteSlug, idOrSlug), { method: "DELETE" }),

  listSubmissions: (
    siteSlug: string,
    idOrSlug: string,
    params: FormSubmissionFilters & { limit?: number; cursor?: string } = {},
    signal?: AbortSignal,
  ) =>
    apiFetch<FormSubmissionList>(
      `${submissionsPath(siteSlug, idOrSlug)}${buildQuery({
        ...submissionFilterParams(params),
        limit: params.limit,
        cursor: params.cursor,
      })}`,
      { signal },
    ),

  getSubmission: (siteSlug: string, idOrSlug: string, submissionId: string) =>
    apiFetch<{ submission: FormSubmission }>(
      `${submissionsPath(siteSlug, idOrSlug)}/${encodeURIComponent(submissionId)}`,
    ),

  updateSubmission: (siteSlug: string, idOrSlug: string, submissionId: string, input: UpdateFormSubmissionInput) =>
    apiFetch<{ submission: FormSubmission }>(
      `${submissionsPath(siteSlug, idOrSlug)}/${encodeURIComponent(submissionId)}`,
      { method: "PATCH", body: input },
    ),

  deleteSubmission: (siteSlug: string, idOrSlug: string, submissionId: string) =>
    apiFetch<{ deleted: boolean; id: string }>(
      `${submissionsPath(siteSlug, idOrSlug)}/${encodeURIComponent(submissionId)}`,
      { method: "DELETE" },
    ),

  bulkSubmissions: (siteSlug: string, idOrSlug: string, action: FormSubmissionBulkAction, ids: string[]) =>
    apiFetch<{ affected: number; action: FormSubmissionBulkAction }>(
      `${submissionsPath(siteSlug, idOrSlug)}/bulk`,
      { method: "POST", body: { action, ids } },
    ),

  exportUrl: (siteSlug: string, idOrSlug: string, format: FormExportFormat, filters: FormSubmissionFilters = {}) =>
    `${submissionsPath(siteSlug, idOrSlug)}/export${buildQuery({ format, ...submissionFilterParams(filters) })}`,

  exportBlob: (siteSlug: string, idOrSlug: string, format: FormExportFormat, filters: FormSubmissionFilters = {}) =>
    apiFetch<Blob>(formsApi.exportUrl(siteSlug, idOrSlug, format, filters), {
      responseType: "blob",
      headers: { Accept: EXPORT_ACCEPT[format] },
    }),
};
