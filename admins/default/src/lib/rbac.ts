import type { APIKeyPreset, Role } from "@/api/types";

export const CAPABILITIES = {
  ENTRY_READ: "entry:read",
  ENTRY_CREATE: "entry:create",
  ENTRY_EDIT_OWN: "entry:edit_own",
  ENTRY_EDIT_ALL: "entry:edit_all",
  ENTRY_PUBLISH: "entry:publish",
  ENTRY_DELETE: "entry:delete",
  MEDIA_READ: "media:read",
  MEDIA_UPLOAD: "media:upload",
  MEDIA_DELETE: "media:delete",
  SCHEMA_READ: "schema:read",
  SCHEMA_MANAGE: "schema:manage",
  FORM_READ: "form:read",
  FORM_MANAGE: "form:manage",
  FORM_SUBMISSION_READ: "form_submission:read",
  FORM_SUBMISSION_MANAGE: "form_submission:manage",
  API_KEY_MANAGE: "api_key:manage",
  USER_MANAGE: "user:manage",
  AUDIT_READ: "audit:read",
  SITE_MANAGE: "site:manage",
  ORG_MANAGE: "org:manage",
} as const;

export type Capability = (typeof CAPABILITIES)[keyof typeof CAPABILITIES];

const ROLE_CAPABILITY_MATRIX: Record<Role, ReadonlySet<Capability>> = {
  owner: new Set<Capability>([
    CAPABILITIES.ENTRY_READ,
    CAPABILITIES.ENTRY_CREATE,
    CAPABILITIES.ENTRY_EDIT_OWN,
    CAPABILITIES.ENTRY_EDIT_ALL,
    CAPABILITIES.ENTRY_PUBLISH,
    CAPABILITIES.ENTRY_DELETE,
    CAPABILITIES.MEDIA_READ,
    CAPABILITIES.MEDIA_UPLOAD,
    CAPABILITIES.MEDIA_DELETE,
    CAPABILITIES.SCHEMA_READ,
    CAPABILITIES.SCHEMA_MANAGE,
    CAPABILITIES.API_KEY_MANAGE,
    CAPABILITIES.USER_MANAGE,
    CAPABILITIES.AUDIT_READ,
    CAPABILITIES.SITE_MANAGE,
    CAPABILITIES.ORG_MANAGE,
    CAPABILITIES.FORM_READ,
    CAPABILITIES.FORM_MANAGE,
    CAPABILITIES.FORM_SUBMISSION_READ,
    CAPABILITIES.FORM_SUBMISSION_MANAGE,
  ]),
  admin: new Set<Capability>([
    CAPABILITIES.ENTRY_READ,
    CAPABILITIES.ENTRY_CREATE,
    CAPABILITIES.ENTRY_EDIT_OWN,
    CAPABILITIES.ENTRY_EDIT_ALL,
    CAPABILITIES.ENTRY_PUBLISH,
    CAPABILITIES.ENTRY_DELETE,
    CAPABILITIES.MEDIA_READ,
    CAPABILITIES.MEDIA_UPLOAD,
    CAPABILITIES.MEDIA_DELETE,
    CAPABILITIES.SCHEMA_READ,
    CAPABILITIES.SCHEMA_MANAGE,
    CAPABILITIES.API_KEY_MANAGE,
    CAPABILITIES.USER_MANAGE,
    CAPABILITIES.AUDIT_READ,
    CAPABILITIES.SITE_MANAGE,
    CAPABILITIES.FORM_READ,
    CAPABILITIES.FORM_MANAGE,
    CAPABILITIES.FORM_SUBMISSION_READ,
    CAPABILITIES.FORM_SUBMISSION_MANAGE,
  ]),
  editor: new Set<Capability>([
    CAPABILITIES.ENTRY_READ,
    CAPABILITIES.ENTRY_CREATE,
    CAPABILITIES.ENTRY_EDIT_OWN,
    CAPABILITIES.ENTRY_EDIT_ALL,
    CAPABILITIES.ENTRY_PUBLISH,
    CAPABILITIES.ENTRY_DELETE,
    CAPABILITIES.MEDIA_READ,
    CAPABILITIES.MEDIA_UPLOAD,
    CAPABILITIES.MEDIA_DELETE,
    CAPABILITIES.SCHEMA_READ,
    CAPABILITIES.FORM_READ,
    CAPABILITIES.FORM_SUBMISSION_READ,
    CAPABILITIES.FORM_SUBMISSION_MANAGE,
  ]),
  writer: new Set<Capability>([
    CAPABILITIES.ENTRY_READ,
    CAPABILITIES.ENTRY_CREATE,
    CAPABILITIES.ENTRY_EDIT_OWN,
    CAPABILITIES.MEDIA_READ,
    CAPABILITIES.MEDIA_UPLOAD,
    CAPABILITIES.SCHEMA_READ,
    CAPABILITIES.FORM_READ,
    CAPABILITIES.FORM_SUBMISSION_READ,
  ]),
  viewer: new Set<Capability>([
    CAPABILITIES.ENTRY_READ,
    CAPABILITIES.MEDIA_READ,
    CAPABILITIES.SCHEMA_READ,
    CAPABILITIES.FORM_READ,
    CAPABILITIES.FORM_SUBMISSION_READ,
  ]),
};

export const ALL_ROLES: readonly Role[] = ["owner", "admin", "editor", "writer", "viewer"];

export const ROLE_META: Record<Role, { label: string; description: string }> = {
  owner: {
    label: "Owner",
    description: "Full organization control including MFA policy, billing/security, and team ownership.",
  },
  admin: {
    label: "Admin",
    description: "Manage schema, sites, API keys, webhooks, users, and audit logs.",
  },
  editor: {
    label: "Editor",
    description: "Create, edit, publish, archive, and delete any content and media.",
  },
  writer: {
    label: "Writer",
    description: "Create drafts, upload media, and edit own content entries.",
  },
  viewer: {
    label: "Viewer",
    description: "Read-only access to schemas, entries, and media.",
  },
};

export const API_KEY_PRESETS: Record<
  APIKeyPreset,
  { label: string; summary: string; scopes: string[]; elevated?: boolean }
> = {
  public_read: {
    label: "Public Read",
    summary: "Read-only access to delivery endpoints, schemas, entries, and media.",
    scopes: ["delivery:read", "schema:read", "site:read", "entries:read", "media:read"],
  },
  agent_drafter: {
    label: "Agent Drafter",
    summary: "AI agent can inspect schemas and site settings, create/update drafts, and upload media, but cannot publish or delete.",
    scopes: [
      "delivery:read",
      "schema:read",
      "site:read",
      "entries:read",
      "entries:write",
      "media:read",
      "media:write",
      "forms:read",
      "forms:submit",
    ],
  },
  agent_publisher: {
    label: "Agent Publisher",
    summary: "Full content lifecycle: create, edit, publish, schedule, delete entries and media.",
    scopes: [
      "delivery:read",
      "schema:read",
      "site:read",
      "entries:read",
      "entries:write",
      "entries:publish",
      "entries:delete",
      "media:read",
      "media:write",
      "media:delete",
      "forms:read",
      "forms:submit",
    ],
  },
  schema_admin: {
    label: "Schema Admin",
    summary: "Elevated key with full content publishing, schema management, site settings, SEO/AEO visibility, and redirects.",
    scopes: [
      "delivery:read",
      "schema:read",
      "schema:write",
      "site:read",
      "site:write",
      "entries:read",
      "entries:write",
      "entries:publish",
      "entries:delete",
      "media:read",
      "media:write",
      "media:delete",
      "forms:read",
      "forms:write",
      "forms:submit",
      "form_submissions:read",
    ],
    elevated: true,
  },
};

export function hasCap(role: Role | string | undefined | null, cap: Capability): boolean {
  if (!role) return false;
  const set = ROLE_CAPABILITY_MATRIX[role as Role];
  return set ? set.has(cap) : false;
}

/**
 * True when the account is not limited to specific collections. Core serves site-wide areas such
 * as Forms only to these accounts, whatever their role.
 */
export function isUnrestrictedAccount(user: { allowedPostTypes?: string[] | null } | null | undefined): boolean {
  if (!user) return false;
  const allowed = user.allowedPostTypes ?? [];
  return allowed.length === 0 || allowed.includes("*");
}
