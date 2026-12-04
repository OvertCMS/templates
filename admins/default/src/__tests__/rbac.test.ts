import { describe, expect, it } from "vitest";
import { API_KEY_PRESETS, CAPABILITIES, hasCap } from "@/lib/rbac";

describe("RBAC 5-role capability matrix", () => {
  it("grants Owner every capability including org:manage", () => {
    for (const cap of Object.values(CAPABILITIES)) {
      expect(hasCap("owner", cap)).toBe(true);
    }
  });

  it("grants Admin everything except org:manage", () => {
    expect(hasCap("admin", CAPABILITIES.ORG_MANAGE)).toBe(false);
    expect(hasCap("admin", CAPABILITIES.SITE_MANAGE)).toBe(true);
    expect(hasCap("admin", CAPABILITIES.USER_MANAGE)).toBe(true);
    expect(hasCap("admin", CAPABILITIES.API_KEY_MANAGE)).toBe(true);
    expect(hasCap("admin", CAPABILITIES.SCHEMA_MANAGE)).toBe(true);
    expect(hasCap("admin", CAPABILITIES.AUDIT_READ)).toBe(true);
  });

  it("grants Editor content and media management without admin/schema-manage capabilities", () => {
    expect(hasCap("editor", CAPABILITIES.ENTRY_PUBLISH)).toBe(true);
    expect(hasCap("editor", CAPABILITIES.ENTRY_DELETE)).toBe(true);
    expect(hasCap("editor", CAPABILITIES.ENTRY_EDIT_ALL)).toBe(true);
    expect(hasCap("editor", CAPABILITIES.MEDIA_DELETE)).toBe(true);
    expect(hasCap("editor", CAPABILITIES.SCHEMA_READ)).toBe(true);
    expect(hasCap("editor", CAPABILITIES.SCHEMA_MANAGE)).toBe(false);
    expect(hasCap("editor", CAPABILITIES.USER_MANAGE)).toBe(false);
    expect(hasCap("editor", CAPABILITIES.API_KEY_MANAGE)).toBe(false);
  });

  it("grants Writer draft/own-edit and media upload only", () => {
    expect(hasCap("writer", CAPABILITIES.ENTRY_CREATE)).toBe(true);
    expect(hasCap("writer", CAPABILITIES.ENTRY_EDIT_OWN)).toBe(true);
    expect(hasCap("writer", CAPABILITIES.MEDIA_UPLOAD)).toBe(true);
    expect(hasCap("writer", CAPABILITIES.ENTRY_EDIT_ALL)).toBe(false);
    expect(hasCap("writer", CAPABILITIES.ENTRY_PUBLISH)).toBe(false);
    expect(hasCap("writer", CAPABILITIES.ENTRY_DELETE)).toBe(false);
    expect(hasCap("writer", CAPABILITIES.MEDIA_DELETE)).toBe(false);
  });

  it("grants Viewer read-only capabilities", () => {
    expect(hasCap("viewer", CAPABILITIES.ENTRY_READ)).toBe(true);
    expect(hasCap("viewer", CAPABILITIES.MEDIA_READ)).toBe(true);
    expect(hasCap("viewer", CAPABILITIES.SCHEMA_READ)).toBe(true);
    expect(hasCap("viewer", CAPABILITIES.ENTRY_CREATE)).toBe(false);
    expect(hasCap("viewer", CAPABILITIES.MEDIA_UPLOAD)).toBe(false);
  });

  it("returns false for unknown or empty roles", () => {
    expect(hasCap(undefined, CAPABILITIES.ENTRY_READ)).toBe(false);
    expect(hasCap("superadmin", CAPABILITIES.ENTRY_READ)).toBe(false);
  });
});

describe("API key preset scopes", () => {
  it("grants site:write only to schema_admin while granting site:read to all presets", () => {
    expect(API_KEY_PRESETS.public_read.scopes).toContain("site:read");
    expect(API_KEY_PRESETS.public_read.scopes).not.toContain("site:write");
    expect(API_KEY_PRESETS.agent_drafter.scopes).toContain("site:read");
    expect(API_KEY_PRESETS.agent_drafter.scopes).not.toContain("site:write");
    expect(API_KEY_PRESETS.agent_publisher.scopes).toContain("site:read");
    expect(API_KEY_PRESETS.agent_publisher.scopes).not.toContain("site:write");
    expect(API_KEY_PRESETS.schema_admin.scopes).toContain("site:read");
    expect(API_KEY_PRESETS.schema_admin.scopes).toContain("site:write");
  });
});
