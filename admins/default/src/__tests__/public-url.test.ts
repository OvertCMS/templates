import { describe, expect, it } from "vitest";
import { buildPreviewUrl, entryPublicUrl, isAbsoluteHttpUrl } from "@/lib/public-url";

describe("entryPublicUrl", () => {
  it("rebuilds the full URL from the current site URL, like Core's computePublicURL", () => {
    expect(
      entryPublicUrl({ baseUrl: "https://example.com/", urlTemplate: "/blog/{slug}", slug: "hello", storedUrl: "/blog/hello" }),
    ).toBe("https://example.com/blog/hello");
    expect(
      entryPublicUrl({ baseUrl: "https://example.com", urlTemplate: "{locale}/docs/{slug}", slug: "intro", locale: "fr" }),
    ).toBe("https://example.com/fr/docs/intro");
  });

  it("ignores an outdated stored URL when the site URL changed", () => {
    expect(
      entryPublicUrl({
        baseUrl: "https://new.example",
        urlTemplate: "/blog/{slug}",
        slug: "hello",
        storedUrl: "https://old.example/blog/hello",
      }),
    ).toBe("https://new.example/blog/hello");
  });

  it("returns the path when the site has no public URL yet", () => {
    expect(entryPublicUrl({ baseUrl: "", urlTemplate: "/blog/{slug}", slug: "hello" })).toBe("/blog/hello");
  });

  it("completes a stored bare path when there is no template to rebuild from", () => {
    expect(entryPublicUrl({ baseUrl: "https://example.com", storedUrl: "/about" })).toBe("https://example.com/about");
    expect(entryPublicUrl({ baseUrl: "https://example.com", storedUrl: "https://example.com/about" })).toBe(
      "https://example.com/about",
    );
    expect(entryPublicUrl({ baseUrl: "https://example.com" })).toBe("");
  });

  it("builds singleton URLs whose pattern has no {slug}", () => {
    expect(entryPublicUrl({ baseUrl: "https://example.com", urlTemplate: "/", slug: "" })).toBe("https://example.com/");
    expect(entryPublicUrl({ baseUrl: "https://example.com", urlTemplate: "/about" })).toBe("https://example.com/about");
  });

  it("detects absolute http(s) URLs", () => {
    expect(isAbsoluteHttpUrl("https://example.com/a")).toBe(true);
    expect(isAbsoluteHttpUrl("/a")).toBe(false);
  });
});

describe("buildPreviewUrl", () => {
  it("adds ?preview=<token> to the public URL", () => {
    expect(buildPreviewUrl("https://example.com/blog/hello", "pv_abc")).toBe("https://example.com/blog/hello?preview=pv_abc");
  });

  it("keeps existing query parameters and the hash", () => {
    expect(buildPreviewUrl("https://example.com/blog/hello?ref=nav#intro", "pv_abc")).toBe(
      "https://example.com/blog/hello?ref=nav&preview=pv_abc#intro",
    );
  });

  it("replaces an existing preview parameter and encodes the token", () => {
    expect(buildPreviewUrl("https://example.com/a?preview=old", "pv_a+b/c")).toBe("https://example.com/a?preview=pv_a%2Bb%2Fc");
  });

  it("rejects relative URLs", () => {
    expect(() => buildPreviewUrl("/blog/hello", "pv_abc")).toThrow();
  });
});
