import { fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SiteMark, siteIconCandidates } from "@/components/layout/SiteMark";

const CACHE_KEY = "overtcms_site_icon:https://acme.example";
const cache = (src: string | null, at = Date.now()) => window.localStorage.setItem(CACHE_KEY, JSON.stringify({ src, at }));

describe("SiteMark", () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it("tries the common icon locations on the site's own origin, http(s) only", () => {
    const list = siteIconCandidates("https://acme.example");
    expect(list.slice(0, 3)).toEqual([
      "https://acme.example/favicon.ico",
      "https://acme.example/favicon.svg",
      "https://acme.example/icon.svg",
    ]);
    for (const path of ["/apple-touch-icon.png", "/apple-icon.png", "/favicon-32x32.png", "/android-chrome-192x192.png", "/logo.svg"]) {
      expect(list).toContain(`https://acme.example${path}`);
    }
    expect(list.every((u) => u.startsWith("https://acme.example/"))).toBe(true);
    expect(new Set(list).size).toBe(list.length);
    expect(siteIconCandidates("http://localhost:3000")[0]).toBe("http://localhost:3000/favicon.ico");
    expect(siteIconCandidates("")).toEqual([]);
    expect(siteIconCandidates("acme.example")).toEqual([]);
    expect(siteIconCandidates("ftp://acme.example")).toEqual([]);
  });

  it("also checks a site's sub-path", () => {
    const list = siteIconCandidates("https://acme.example/docs/");
    expect(list[0]).toBe("https://acme.example/favicon.ico");
    expect(list).toContain("https://acme.example/docs/favicon.ico");
    expect(list).toContain("https://acme.example/docs/icon.svg");
  });

  it("puts the icon that worked last time first, and skips lookups for an hour after a miss", () => {
    cache("https://acme.example/icon.svg");
    const list = siteIconCandidates("https://acme.example");
    expect(list[0]).toBe("https://acme.example/icon.svg");
    expect(list.filter((u) => u.endsWith("/icon.svg"))).toHaveLength(1);

    cache("https://evil.example/x.png"); // other origin: ignored
    expect(siteIconCandidates("https://acme.example")[0]).toBe("https://acme.example/favicon.ico");

    const now = Date.now();
    cache(null, now);
    expect(siteIconCandidates("https://acme.example", now + 60_000)).toEqual([]);
    expect(siteIconCandidates("https://acme.example", now + 2 * 60 * 60 * 1000)[0]).toBe("https://acme.example/favicon.ico");
  });

  it("falls through missing icons, shows the first that loads, and remembers it", () => {
    const { container } = render(<SiteMark name="Acme" baseUrl="https://acme.example/" />);
    const img = () => container.querySelector("img");

    // /favicon.ico and /favicon.svg are missing: the monogram stays, the next candidate loads invisibly.
    expect(img()).toHaveAttribute("src", "https://acme.example/favicon.ico");
    expect(img()).toHaveClass("invisible");
    fireEvent.error(img()!);
    fireEvent.error(img()!);
    expect(img()).toHaveAttribute("src", "https://acme.example/icon.svg");
    expect(container).toHaveTextContent("A");

    // An SVG without intrinsic size still counts as loaded.
    Object.defineProperty(img()!, "naturalWidth", { configurable: true, value: 0 });
    fireEvent.load(img()!);
    expect(img()).not.toHaveClass("invisible");
    expect(container).not.toHaveTextContent("A");
    expect(JSON.parse(window.localStorage.getItem(CACHE_KEY)!).src).toBe("https://acme.example/icon.svg");
  });

  it("treats zero-pixel raster images as missing and keeps the monogram when nothing loads", () => {
    const { container } = render(<SiteMark name="Acme" baseUrl="https://acme.example" />);
    const img = () => container.querySelector("img");

    Object.defineProperty(img()!, "naturalWidth", { configurable: true, value: 0 });
    fireEvent.load(img()!); // favicon.ico with no pixels → next
    expect(img()).toHaveAttribute("src", "https://acme.example/favicon.svg");

    while (img()) fireEvent.error(img()!);
    expect(container).toHaveTextContent("A");
    expect(JSON.parse(window.localStorage.getItem(CACHE_KEY)!).src).toBeNull();
  });

  it("starts over when baseUrl changes and shows only the monogram without a usable URL", () => {
    const { container, rerender } = render(<SiteMark name="Acme" baseUrl="https://acme.example" />);
    const img = () => container.querySelector("img");
    fireEvent.error(img()!);
    expect(img()).toHaveAttribute("src", "https://acme.example/favicon.svg");

    rerender(<SiteMark name="Gamma" baseUrl="https://gamma.example" />);
    expect(img()).toHaveAttribute("src", "https://gamma.example/favicon.ico");
    expect(container).toHaveTextContent("G");

    rerender(<SiteMark name="Delta" baseUrl="" />);
    expect(img()).toBeNull();
    expect(container).toHaveTextContent("D");
  });

  it("forgets a cached icon that stops loading and looks again", () => {
    cache("https://acme.example/icon.png");
    const { container } = render(<SiteMark name="Acme" baseUrl="https://acme.example" />);
    const img = container.querySelector("img")!;
    expect(img).toHaveAttribute("src", "https://acme.example/icon.png");
    fireEvent.error(img);
    expect(window.localStorage.getItem(CACHE_KEY)).toBeNull();
    expect(container.querySelector("img")).toHaveAttribute("src", "https://acme.example/favicon.ico");
  });
});
