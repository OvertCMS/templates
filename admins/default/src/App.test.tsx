import { describe, expect, it } from "vitest";
import { detectAdminBasename } from "@/App";

describe("detectAdminBasename", () => {
  it("uses root basename on root admin domains", () => {
    expect(detectAdminBasename("/")).toBe("");
    expect(detectAdminBasename("/auth")).toBe("");
    expect(detectAdminBasename("/content/posts")).toBe("");
    expect(detectAdminBasename("/administration")).toBe("");
  });

  it("uses /admin basename when mounted under /admin alongside a client", () => {
    expect(detectAdminBasename("/admin")).toBe("/admin");
    expect(detectAdminBasename("/admin/")).toBe("/admin");
    expect(detectAdminBasename("/admin/auth")).toBe("/admin");
    expect(detectAdminBasename("/admin/content/posts/123")).toBe("/admin");
  });
});
