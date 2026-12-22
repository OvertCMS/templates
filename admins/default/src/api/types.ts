export type MFAPolicy = "optional" | "required_for_publishers_and_admins" | "required_for_all";

export type Role = "owner" | "admin" | "editor" | "writer" | "viewer";

export type UserStatus = "active" | "disabled";

export type ActorKind = "user" | "api_key" | "mcp" | "system";

export type APIKeyPreset = "public_read" | "agent_drafter" | "agent_publisher" | "schema_admin";

export type APIKeyScope =
  | "delivery:read"
  | "schema:read"
  | "schema:write"
  | "site:read"
  | "site:write"
  | "entries:read"
  | "entries:write"
  | "entries:publish"
  | "entries:delete"
  | "media:read"
  | "media:write"
  | "media:delete"
  | "forms:read"
  | "forms:write"
  | "forms:submit"
  | "form_submissions:read";

export type FieldType =
  | "string"
  | "text"
  | "slug"
  | "rich_html"
  | "number"
  | "boolean"
  | "date"
  | "datetime"
  | "time"
  | "url"
  | "select"
  | "reference"
  | "image"
  | "audio"
  | "video"
  | "file"
  | "object"
  | "list"
  | "json";

export type EntryStatus = "draft" | "scheduled" | "published" | "archived" | "trashed";

export type MediaStatus = "pending_upload" | "processing" | "ready" | "failed";

export type MediaKind = "image" | "audio" | "video" | "document";

export type WebhookDeliveryStatus = "pending" | "delivered" | "failed" | "dead_letter";

export interface Actor {
  kind: ActorKind;
  id: string;
  name: string;
}

export interface ValidationIssue {
  field?: string;
  label?: string;
  code: string;
  message: string;
  constraint?: Record<string, unknown>;
  instruction?: string;
  searchEndpoint?: string;
}

export interface APIErrorPayload {
  code: string;
  message: string;
  retryable: boolean;
  applied: boolean;
  issues?: ValidationIssue[];
  details?: Record<string, unknown>;
}

export interface APIErrorEnvelope {
  error: APIErrorPayload;
}

export interface HealthStatus {
  status: string;
  database: string;
  driver: string;
  planes: string[];
  version: string;
}

export interface NotificationSettings {
  sendInvitations: boolean;
  securityAlerts: boolean;
  agentKillSwitchAlerts: boolean;
}

export interface Organization {
  id: string;
  slug: string;
  name: string;
  mfaPolicy: MFAPolicy;
  notifications?: NotificationSettings;
  createdAt: string;
  updatedAt: string;
}

export interface Site {
  id: string;
  organizationId: string;
  slug: string;
  name: string;
  baseUrl: string;
  timezone: string;
  defaultLocale: string;
  locales: string[];
  instruction: string;
  /** SEO & AEO settings (Core ≥ visibility engine). Manage via `visibilityApi`. */
  visibility?: VisibilitySettings;
  agentWritesPaused: boolean;
  schemaVersion: number;
  schemaFingerprint: string;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  organizationId: string;
  email: string;
  displayName: string;
  avatarAssetId?: string;
  bio?: string;
  title?: string;
  timezone: string;
  locale: string;
  role: Role;
  allowedPostTypes: string[];
  linkedAuthorEntryId?: string;
  oidcSubject?: string;
  status: UserStatus;
  passwordChangeRecommended?: boolean;
  /**
   * Two-factor hints for a member, when the API includes them. Core's user list doesn't report
   * them today, so all three may be absent; the Team page then still offers "Reset 2FA / passkeys".
   */
  totpEnabled?: boolean;
  hasMfaEnabled?: boolean;
  passkeyCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserInvitation {
  id: string;
  organizationId: string;
  email: string;
  role: Role;
  allowedPostTypes: string[];
  expiresAt: string;
  acceptedAt?: string;
  createdBy: string;
  createdAt: string;
}

export interface UserSession {
  id: string;
  userId: string;
  familyId: string;
  mfaVerifiedAt?: string;
  ipAddress?: string;
  userAgent?: string;
  expiresAt: string;
  rotatedAt?: string;
  revokedAt?: string;
  createdAt: string;
}

export interface WebAuthnCredential {
  id: string;
  userId: string;
  credentialId: string;
  label: string;
  signCount: number;
  createdAt: string;
  lastUsedAt?: string;
}

export interface SeatLimit {
  maxUsers: number;
  activeUsers: number;
  pendingInvites: number;
  remaining: number;
}

export interface APIKey {
  id: string;
  siteId: string;
  name: string;
  keyPrefix: string;
  preset: APIKeyPreset;
  scopes: APIKeyScope[];
  allowedPostTypes: Record<string, "read" | "write">;
  allowedIps: string[];
  rateLimitRpm: number;
  dailyWriteCap: number;
  dailyMediaBytesCap: number;
  expiresAt?: string;
  lastUsedAt?: string;
  revokedAt?: string;
  createdBy: string;
  createdAt: string;
}

export interface FieldUI {
  group?: string;
  order?: number;
  placeholder?: string;
  width?: string;
}

export interface SelectOption {
  value: string;
  label: string;
  instruction?: string;
}

export interface ListVariant {
  type: string;
  componentRef?: string;
  label?: string;
  instruction?: string;
  fields?: FieldDefinition[];
}

export interface ListItemSpec {
  type?: FieldType;
  componentRef?: string;
  fields?: FieldDefinition[];
  constraints?: FieldConstraints;
  variants?: ListVariant[];
}

export interface FieldConstraints {
  minLength?: number;
  maxLength?: number;
  lengthUnit?: "graphemes" | "utf16";
  format?: "plain" | "email" | "color";
  pattern?: string;
  trim?: boolean;
  maxLines?: number;
  disallowHtml?: boolean;

  minWords?: number;
  maxWords?: number;
  maxBytes?: number;
  allowedBlocks?: string[];
  allowedMarks?: string[];
  allowedComponents?: string[];
  disallowH1?: boolean;
  allowInlineMedia?: boolean;
  allowEmbeds?: boolean;
  allowChecklists?: boolean;
  strictness?: "strict" | "sanitize";

  integer?: boolean;
  min?: number;
  max?: number;
  step?: number;
  precision?: number;

  minDate?: string;
  maxDate?: string;
  minDateTime?: string;
  maxDateTime?: string;
  minTime?: string;
  maxTime?: string;

  allowedSchemes?: string[];
  allowedHosts?: string[];
  allowRelative?: boolean;

  multiple?: boolean;
  minItems?: number;
  maxItems?: number;
  options?: SelectOption[];
  allowCustom?: boolean;

  targets?: string[];
  integrity?: "strong" | "weak";

  requireAlt?: boolean;
  allowedMimeTypes?: string[];
  minWidth?: number;
  minHeight?: number;
  aspectRatio?: string;
  maxDurationMs?: number;

  componentRef?: string;
  fields?: FieldDefinition[];

  uniqueItems?: boolean;
  of?: ListItemSpec;

  jsonSchema?: Record<string, unknown>;
}

export interface FieldDefinition {
  fieldId: string;
  key: string;
  label: string;
  type: FieldType;
  instruction?: string;
  description?: string;
  required: boolean;
  requiredOn: "draft" | "publish";
  writable?: boolean;
  readOnly: boolean;
  aiWritable?: boolean;
  filterable: boolean;
  sortable: boolean;
  unique: boolean;
  localized: boolean;
  deprecated: boolean;
  replacedBy?: string;
  defaultValue?: unknown;
  constraints?: FieldConstraints;
  ui?: FieldUI;
  searchEndpoint?: string;
}

export interface Component {
  id: string;
  siteId: string;
  slug: string;
  label: string;
  instruction: string;
  aiWritable?: boolean;
  fields: FieldDefinition[];
  schemaVersion: number;
  schemaFingerprint: string;
  createdAt: string;
  updatedAt: string;
}

export interface PostTypeCapabilities {
  draft: boolean;
  publish: boolean;
  schedule: boolean;
  delete: boolean;
  localize: boolean;
}

export interface PostType {
  id: string;
  siteId: string;
  slug: string;
  singularName: string;
  pluralName: string;
  kind: "collection" | "singleton";
  instruction: string;
  capabilities: PostTypeCapabilities;
  urlTemplate: string;
  displayField: string;
  slugSourceField: string;
  fields: FieldDefinition[];
  schemaVersion: number;
  schemaFingerprint: string;
  createdAt: string;
  updatedAt: string;
}

export interface PostTypeSchemaVersion {
  id: string;
  postTypeId: string;
  siteId: string;
  version: number;
  schemaFingerprint: string;
  snapshot: unknown;
  createdAt: string;
}

export interface InstructionCoverage {
  totalItems: number;
  documentedItems: number;
  undocumentedItems: number;
  coveragePercent: number;
  missingPaths: string[];
}

export interface SiteSchemaInfo {
  slug: string;
  name: string;
  baseUrl: string;
  timezone: string;
  defaultLocale: string;
  locales: string[];
  instruction: string;
}

export interface SchemaContract {
  site: SiteSchemaInfo;
  components: Component[];
  postTypes: PostType[];
  instructionCoverage: InstructionCoverage;
  schemaVersion: number;
  schemaFingerprint: string;
}

export interface DriftChange {
  field: string;
  kind: string;
  breaking: boolean;
  message: string;
  oldValue?: unknown;
  newValue?: unknown;
}

export interface DriftReport {
  breaking: boolean;
  breakingChanges: DriftChange[];
  nonBreakingChanges: DriftChange[];
}

export interface SchemaWarning {
  code: string;
  message: string;
  expectedFingerprint: string;
  currentFingerprint: string;
  changes?: DriftChange[];
}

export interface HTMLWarning {
  code: string;
  message: string;
  tag?: string;
  attr?: string;
}

export type BodyPatchOp = "replace_exact" | "append_after" | "prepend_before";

export interface BodyPatch {
  op: BodyPatchOp;
  oldHtml?: string;
  newHtml?: string;
  anchorHtml?: string;
  insertHtml?: string;
}

export interface BatchEntryItem {
  op: "create" | "update" | "publish" | "schedule" | "unpublish" | "archive" | "trash";
  id?: string;
  slug?: string;
  locale?: string;
  expectedVersion?: number;
  expectedEtag?: string;
  data?: Record<string, unknown>;
  clearFields?: string[];
  bodyPatches?: Record<string, BodyPatch[]>;
  nullClears?: boolean;
  status?: string;
  scheduledAt?: string;
  unpublishAt?: string;
  clearUnpublishAt?: boolean;
  confirmUnpublish?: boolean;
  commitMessage?: string;
}

export interface BatchItemResult {
  index: number;
  op: string;
  id?: string;
  status?: string;
  version?: number;
  changed?: boolean;
  error?: APIErrorPayload;
}

export interface DeliveryEntry {
  id: string;
  postType: string;
  locale: string;
  slug: string;
  publicUrl: string;
  publishedAt?: string;
  updatedAt: string;
  data: Record<string, unknown>;
  projections?: Record<string, Record<string, unknown>>;
  children?: DeliveryEntry[];
}

export interface Entry {
  id: string;
  siteId: string;
  postTypeId: string;
  postTypeSlug: string;
  locale: string;
  translationGroupId?: string;
  status: EntryStatus;
  slug: string;
  publicUrl: string;
  version: number;
  etag: string;
  schemaVersionAtWrite: number;
  draftData: Record<string, unknown>;
  publishedData?: Record<string, unknown>;
  displayLabel: string;
  labelKey: string;
  searchKey: string;
  publishedAt?: string;
  scheduledAt?: string;
  unpublishAt?: string;
  createdAt: string;
  updatedAt: string;
  trashedAt?: string;
  createdBy: Actor;
  updatedBy: Actor;
}

export interface EntryVersion {
  id: string;
  entryId: string;
  siteId: string;
  version: number;
  status: EntryStatus;
  dataSnapshot: Record<string, unknown>;
  diffSummary?: string;
  commitMessage?: string;
  actor: Actor;
  idempotencyKey?: string;
  createdAt: string;
}

export interface FocalPoint {
  x: number;
  y: number;
}

export interface MediaAsset {
  id: string;
  siteId: string;
  sha256?: string;
  kind: MediaKind;
  mimeType: string;
  extension: string;
  filename: string;
  byteSize: number;
  width?: number;
  height?: number;
  durationMs?: number;
  focalPoint?: FocalPoint;
  storageKey: string;
  url: string;
  status: MediaStatus;
  defaultAlt?: string;
  defaultCaption?: string;
  defaultTitle?: string;
  credit?: string;
  isEphemeral: boolean;
  expiresAt?: string;
  createdBy: Actor;
  createdAt: string;
  updatedAt: string;
}

export interface PresignedUpload {
  method: string;
  url: string;
  headers?: Record<string, string>;
  expiresAt: string;
}

export interface Webhook {
  id: string;
  siteId: string;
  name: string;
  url: string;
  headerKeys?: string[];
  payloadTemplate?: string;
  events: string[];
  enabled: boolean;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookDelivery {
  id: string;
  webhookId: string;
  outboxEventId: string;
  eventType: string;
  requestUrl: string;
  payload: unknown;
  status: WebhookDeliveryStatus;
  httpStatus?: number;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string;
  lastError?: string;
  deliveredAt?: string;
  createdAt: string;
}

export interface Redirect {
  id: string;
  siteId: string;
  fromPath: string;
  toPath: string;
  entryId?: string;
  statusCode: number;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  organizationId: string;
  siteId?: string;
  actorKind: ActorKind;
  actorId: string;
  actorName: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  diffSummary: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
  idempotencyKey?: string;
  createdAt: string;
}

export interface Operation {
  id: string;
  siteId: string;
  idempotencyKey: string;
  actorId?: string;
  method: string;
  path: string;
  requestHash: string;
  status: "in_progress" | "completed" | "failed";
  responseStatus: number;
  responseBody?: unknown;
  createdAt: string;
  expiresAt: string;
}

export interface ReferenceOption {
  id: string;
  postType: string;
  slug: string;
  displayLabel: string;
  status: EntryStatus;
}

export interface DiscoveryDocument {
  protocolVersion: string;
  cms: string;
  version: string;
  schemaVersion: number;
  schemaFingerprint: string;
  agentWritesPaused: boolean;
  capabilities: {
    discovery: boolean;
    mcp: boolean;
    batch: boolean;
    dryRun: boolean;
  };
  endpoints: {
    discovery: string;
    llmsTxt: string;
    prompt: string;
    mcp: string;
    health: string;
    schema: string;
    site?: string;
    visibility?: string;
    redirects?: string;
    collections: string;
    singletons: string;
    operations: string;
    media: string;
  };
}

// --- Auth & MFA DTOs ---

export interface ManagedRuntimeInfo {
  enabled: boolean;
  plan?: string;
  dashboardUrl?: string;
}

/** Public, non-secret sign-in bootstrap state from `GET /admin-api/v1/auth/status`. */
export interface AuthStatus {
  setupRequired: boolean;
  setupTokenRequired?: boolean;
  setupTokenConfigured?: boolean;
  oidcEnabled: boolean;
  smtpVerified?: boolean;
  /** Email-based self-serve password reset works (SMTP is verified). */
  passwordResetEnabled?: boolean;
  managed?: ManagedRuntimeInfo;
}

export interface AuthMeResponse {
  user: User | null;
  session?: UserSession;
  hasMfaEnabled?: boolean;
  mfaVerifiedAt?: string | null;
  managed?: ManagedRuntimeInfo;
}

export interface AuthResult {
  user?: User;
  session?: UserSession;
  accessToken?: string;
  expiresAt?: string;
  mfaRequired?: boolean;
  mfaMethods?: string[];
  mfaChallengeToken?: string;
  mfaEnrollmentRequired?: boolean;
}

export interface WebAuthnAssertionPayload {
  credentialId: string;
  clientDataJson: string;
  authenticatorData: string;
  signature: string;
}

export interface StepUpMFAResult {
  accessToken: string;
  mfaVerifiedAt: string;
}

export interface TOTPEnrollment {
  secret: string;
  otpauthUrl: string;
}

export interface ConfirmTOTPEnrollmentResult {
  enabled: boolean;
  recoveryCodes: string[];
}

export interface BeginWebAuthnChallengeResult {
  challenge: string;
  rpId: string;
  origin: string;
  allowCredentialIds?: string[];
}

export interface StartOIDCLoginResult {
  authUrl: string;
  state: string;
}

export interface CreateInvitationResult {
  invitation: UserInvitation;
  inviteToken: string;
  emailSent?: boolean;
  emailError?: string;
}

export interface CreateAPIKeyResult {
  apiKey: APIKey;
  plaintextKey: string;
}

export interface AgentPromptResult {
  prompt: string;
  schemaVersion: number;
  schemaFingerprint: string;
}

export interface MCPToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface MCPJsonRpcResponse<T = unknown> {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: T;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export interface SMTPStatus {
  configured: boolean;
  verified: boolean;
  verifiedAt?: string | null;
  lastError?: string;
  host?: string;
  port?: number;
  from?: string;
  tlsMode?: string;
  hasAuth?: boolean;
  adminBaseUrl?: string;
}

export interface VerifySMTPResult {
  verified: boolean;
  testEmailSent: boolean;
  smtp?: SMTPStatus;
}

export interface RuntimeStatus {
  version: string;
  planes: string[];
  splitMode: boolean;
  database: {
    driver: string;
  };
  media: {
    driver: "local" | "s3" | string;
    localDir?: string;
    s3Endpoint?: string;
    s3Region?: string;
    s3Bucket?: string;
    s3ForcePathStyle?: boolean;
    cdnUrlTemplate?: string;
    maxDirectBytes: number;
    maxPresignedBytes: number;
    maxConcurrentStreams?: number;
  };
  cache: {
    redisEnabled: boolean;
  };
  cdnPurge: {
    enabled: boolean;
    webhookHost?: string;
    signed: boolean;
  };
  auth: {
    authRequired: boolean;
    deliveryRequireApiKey: boolean;
    cookieSecure: boolean;
    accessTokenTtlSeconds: number;
    refreshTokenTtlSeconds: number;
    stepUpMfaTtlSeconds: number;
    webauthnRpId: string;
    webauthnRpOrigin: string;
    oidcEnabled: boolean;
    oidcIssuer?: string;
  };
  worker: {
    enabled: boolean;
    pollIntervalSeconds: number;
    webhookAllowPrivateIps: boolean;
  };
  collab?: {
    enabled: boolean;
    protocol: string;
  };
  smtp?: SMTPStatus;
  managed?: ManagedRuntimeInfo;
}

export interface EditorPresence {
  userId: string;
  name: string;
  email?: string;
  role: string;
  avatarAssetId?: string;
  color: string;
  canEdit: boolean;
  activeField?: string;
  tabs: number;
  connectedAt: string;
  lastSeenAt: string;
}

export interface CollabTokenResult {
  ticket: string;
  expiresAt: string;
  canEdit: boolean;
  wsPath: string;
}

export interface EntrySavedCollabEvent {
  type: "entry.saved";
  entryId: string;
  postType: string;
  version: number;
  etag: string;
  status: string;
  actor: {
    kind: string;
    id: string;
    name: string;
  };
  updatedAt: string;
}

export interface ImportSummary {
  dryRun: boolean;
  siteSlug: string;
  siteUpdated: boolean;
  components: number;
  postTypes: number;
  media: number;
  entries: number;
  redirects: number;
  warnings?: string[];
  errors?: string[];
}

export interface PortableImportResult {
  valid: boolean;
  summary: ImportSummary;
}

// =============================================================================
// Visibility — Technical SEO & AEO (AI visibility)
// =============================================================================

export type SitemapChangeFreq = "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
export type AICrawlerPolicy = "allow_all" | "search_only" | "block_all" | "custom";
export type AICrawlerRole = "search" | "training";
export type AICrawlerRule = "allow" | "disallow";
export type VisibilityEntityType = "Organization" | "Person";
export type VisibilityArtifact = "robots.txt" | "sitemap.xml" | "rss.xml" | "llms.txt" | "llms-full.txt";

export interface RobotsConfig {
  includeSitemapDirective: boolean;
  disallowPaths: string[];
  customRules: string;
}

export interface SitemapConfig {
  enabled: boolean;
  defaultChangeFreq: SitemapChangeFreq;
  defaultPriority: number;
}

export interface RSSConfig {
  enabled: boolean;
  title: string;
  description: string;
  maxItems: number;
}

export interface SEOVisibilitySettings {
  allowIndexing: boolean;
  titleTemplate: string;
  defaultDescription: string;
  defaultOgImageAssetId: string;
  twitterHandle: string;
  robots: RobotsConfig;
  sitemap: SitemapConfig;
  rss: RSSConfig;
}

export interface EntityIdentitySettings {
  type: VisibilityEntityType;
  name: string;
  logoAssetId: string;
  sameAs: string[];
}

export interface AEOVisibilitySettings {
  enabled: boolean;
  summary: string;
  customMarkdown: string;
  llmsTxtEnabled: boolean;
  llmsFullEnabled: boolean;
  maxFullEntries: number;
  crawlerPolicy: AICrawlerPolicy;
  /** User-agent → rule; only applied when `crawlerPolicy` is `custom`. */
  customBotRules: Record<string, AICrawlerRule>;
  entity: EntityIdentitySettings;
}

/** Per-model overrides. Omitted keys inherit Core's defaults (see `ModelVisibilityEffective`). */
export interface ModelVisibilitySettings {
  includeInSitemap?: boolean;
  changeFreq?: SitemapChangeFreq | "";
  priority?: number;
  includeInRss?: boolean;
  summaryField?: string;
  bodyField?: string;
  includeInLlmsTxt?: boolean;
  includeInLlmsFull?: boolean;
}

export interface VisibilitySettings {
  seo: SEOVisibilitySettings;
  aeo: AEOVisibilitySettings;
  models: Record<string, ModelVisibilitySettings>;
}

export interface ModelVisibilityEffective {
  includeInSitemap: boolean;
  changeFreq: SitemapChangeFreq;
  priority: number;
  includeInRss: boolean;
  summaryField: string;
  bodyField: string;
  includeInLlmsTxt: boolean;
  includeInLlmsFull: boolean;
}

export interface ModelVisibilityOverview {
  slug: string;
  singularName: string;
  pluralName: string;
  kind: "collection" | "singleton";
  urlTemplate: string;
  displayField?: string;
  summaryCandidates: string[];
  bodyCandidates: string[];
  effective: ModelVisibilityEffective;
  override: ModelVisibilitySettings;
}

export interface AICrawlerInfo {
  userAgent: string;
  vendor: string;
  role: AICrawlerRole;
  description: string;
}

export interface VisibilityEndpoints {
  robotsTxt: string;
  sitemapXml: string;
  sitemapJson: string;
  rssXml: string;
  llmsTxt: string;
  llmsFullTxt: string;
  visibility: string;
  redirects: string;
}

export interface SiteVisibilityView {
  siteSlug: string;
  siteName: string;
  baseUrl: string;
  visibility: VisibilitySettings;
  models: ModelVisibilityOverview[];
  crawlers: AICrawlerInfo[];
  endpoints: VisibilityEndpoints;
  redirectsCount: number;
}

/**
 * PATCH body. Each top-level key REPLACES that whole section in Core, so always send
 * complete `seo` / `aeo` objects and the full `models` override map.
 */
export interface UpdateSiteVisibilityInput {
  seo?: SEOVisibilitySettings;
  aeo?: AEOVisibilitySettings;
  models?: Record<string, ModelVisibilitySettings>;
}

export interface VisibilityPreviewResult {
  artifact: VisibilityArtifact;
  contentType: string;
  enabled: boolean;
  content: string;
  etag?: string;
}

// =============================================================================
// Forms & submissions (Core v0.4+)
// =============================================================================

export type FormStatus = "active" | "paused" | "closed";
export type FormSubmissionStatus = "new" | "read" | "spam" | "archived";
export type FormCaptchaProvider = "turnstile" | "hcaptcha";
export type FormFieldType =
  | "text"
  | "textarea"
  | "email"
  | "url"
  | "tel"
  | "number"
  | "boolean"
  | "date"
  | "select"
  | "multi_select"
  | "json";

/** Optional hint about an expected field. A form accepts any field with no hints at all. */
export interface FormField {
  key: string;
  label?: string;
  type?: FormFieldType;
  required?: boolean;
  hidden?: boolean;
  options?: string[];
}

export interface FormSettings {
  honeypotField?: string;
  minSubmitMs?: number;
  strictFields?: boolean;
  allowedOrigins?: string[];
  redirectUrl?: string;
  successMessage?: string;
  rateLimitPerMinute?: number;
  /** 0 or absent means unlimited. */
  maxSubmissions?: number;
  storeRawIp?: boolean;
  requireApiKey?: boolean;
  notifyEmails?: string[];
  captchaProvider?: FormCaptchaProvider | "";
  captchaSiteKey?: string;
}

export interface FormSubmissionCounts {
  total: number;
  new: number;
  read: number;
  spam: number;
  archived: number;
  starred: number;
}

export interface Form {
  id: string;
  siteId: string;
  slug: string;
  name: string;
  description?: string;
  status: FormStatus;
  fields: FormField[] | null;
  settings: FormSettings;
  /** The secret itself is write-only; Core reports only whether one is stored. */
  hasCaptchaSecret?: boolean;
  version: number;
  createdBy?: Actor;
  createdAt: string;
  updatedAt: string;
  submissionCounts?: FormSubmissionCounts;
  lastSubmissionAt?: string;
}

export interface CreateFormInput {
  slug: string;
  name?: string;
  description?: string;
  status?: FormStatus;
  fields?: FormField[];
  settings?: FormSettings;
  captchaSecret?: string;
}

export interface UpdateFormInput {
  slug?: string;
  name?: string;
  description?: string;
  status?: FormStatus;
  fields?: FormField[];
  /** Partial patch: only the keys present change. */
  settings?: Partial<FormSettings>;
  captchaSecret?: string;
  clearCaptchaSecret?: boolean;
  expectedVersion?: number;
}

export interface FormSubmissionMeta {
  origin?: string;
  referer?: string;
  userAgent?: string;
  pageUrl?: string;
  locale?: string;
  contentType?: string;
  source?: string;
  spamReason?: string;
  idempotencyKey?: string;
}

export interface FormSubmission {
  id: string;
  siteId: string;
  formId: string;
  formSlug?: string;
  status: FormSubmissionStatus;
  starred: boolean;
  data: Record<string, unknown>;
  meta: FormSubmissionMeta;
  ipHash?: string;
  rawIp?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FormSubmissionFilters {
  status?: FormSubmissionStatus;
  starred?: boolean;
  q?: string;
  /** YYYY-MM-DD or RFC 3339. A plain `to` date covers that whole day, in UTC. */
  from?: string;
  to?: string;
}

export interface FormSubmissionList {
  form: Form;
  submissions: FormSubmission[];
  /** Totals for the whole form, not for the active filter. */
  counts: FormSubmissionCounts;
  /** Every key seen in recent submissions, declared ones included. */
  discoveredKeys: string[];
  nextCursor?: string;
  hasMore: boolean;
}

export interface UpdateFormSubmissionInput {
  status?: FormSubmissionStatus;
  starred?: boolean;
  notes?: string;
}

export type FormSubmissionBulkAction =
  | "mark_new"
  | "mark_read"
  | "mark_spam"
  | "archive"
  | "star"
  | "unstar"
  | "delete";

export type FormExportFormat = "csv" | "json" | "ndjson";
