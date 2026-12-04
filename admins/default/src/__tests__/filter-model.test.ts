import { describe, expect, it } from "vitest";
import type { FieldDefinition } from "@/api/types";
import {
  buildFilterTargets,
  describeFilter,
  filterKindForField,
  isFilterComplete,
  serializeFilters,
  type ActiveFilter,
} from "@/components/content-filters/filter-model";

function field(partial: Partial<FieldDefinition> & Pick<FieldDefinition, "key" | "type">): FieldDefinition {
  return {
    fieldId: `fid-${partial.key}`,
    label: partial.key,
    required: false,
    requiredOn: "publish",
    readOnly: false,
    filterable: true,
    sortable: false,
    unique: false,
    localized: false,
    deprecated: false,
    ...partial,
  };
}

describe("filter-model", () => {
  it("only offers field types Core can filter", () => {
    expect(filterKindForField(field({ key: "a", type: "rich_html" }))).toBeNull();
    expect(filterKindForField(field({ key: "a", type: "image" }))).toBeNull();
    expect(filterKindForField(field({ key: "a", type: "string", filterable: false }))).toBeNull();
    expect(filterKindForField(field({ key: "a", type: "url" }))).toBe("text");
    expect(filterKindForField(field({ key: "a", type: "time" }))).toBe("time");
    expect(
      filterKindForField(field({ key: "a", type: "list", constraints: { of: { type: "number" } } })),
    ).toBe("number");
    expect(filterKindForField(field({ key: "a", type: "list", constraints: { of: { type: "object" } } }))).toBeNull();
  });

  it("adds Slug always (unless the model owns `slug`) and Locale only for multi-locale sites", () => {
    expect(buildFilterTargets([], { locales: ["en"] }).map((t) => t.id)).toEqual(["slug"]);
    expect(buildFilterTargets([], { locales: ["en", "fr"] }).map((t) => t.id)).toEqual(["__locale__", "slug"]);
    expect(buildFilterTargets([field({ key: "slug", type: "slug" })], { locales: ["en"] }).map((t) => t.id)).toEqual([
      "slug",
    ]);
  });

  const targets = buildFilterTargets(
    [
      field({ key: "title", type: "string" }),
      field({ key: "rating", type: "number" }),
      field({ key: "published_on", type: "date" }),
      field({ key: "starts", type: "datetime" }),
      field({ key: "tag", type: "select", constraints: { options: [{ value: "a", label: "Alpha" }, { value: "b", label: "Beta" }] } }),
    ],
    { locales: ["en", "fr"] },
  );

  const serialize = (f: ActiveFilter) => serializeFilters(targets, [f]);

  it("serialises operators to Core's filter contract", () => {
    expect(serialize({ id: "title", op: "contains", value: " hi " }).filters).toEqual({ title: { contains: "hi" } });
    expect(serialize({ id: "title", op: "is", value: "hi" }).filters).toEqual({ title: { eq: "hi" } });
    expect(serialize({ id: "rating", op: "between", value: "1", value2: "5" }).filters).toEqual({
      rating: { gte: "1", lte: "5" },
    });
    expect(serialize({ id: "rating", op: "at_least", value: "3" }).filters).toEqual({ rating: { gte: "3" } });
    expect(serialize({ id: "rating", op: "at_most", value: "3" }).filters).toEqual({ rating: { lte: "3" } });
    expect(serialize({ id: "published_on", op: "on", value: "2026-01-02" }).filters).toEqual({
      published_on: { eq: "2026-01-02" },
    });
    expect(serialize({ id: "published_on", op: "before", value: "2026-01-02" }).filters).toEqual({
      published_on: { lte: "2026-01-02" },
    });
    expect(serialize({ id: "starts", op: "on", value: "2026-01-02" }).filters).toEqual({
      starts: { gte: "2026-01-02T00:00:00Z", lte: "2026-01-02T23:59:59Z" },
    });
    // Inclusive day bounds, matching the "on or before / on or after" labels.
    expect(serialize({ id: "starts", op: "before", value: "2026-01-02" }).filters).toEqual({
      starts: { lte: "2026-01-02T23:59:59Z" },
    });
    expect(serialize({ id: "starts", op: "after", value: "2026-01-02" }).filters).toEqual({
      starts: { gte: "2026-01-02T00:00:00Z" },
    });
    expect(serialize({ id: "tag", op: "any_of", value: "", values: ["a", "b"] }).filters).toEqual({
      tag: { in: "a,b" },
    });
  });

  it("sends locale as the dedicated param and skips incomplete filters", () => {
    expect(serialize({ id: "__locale__", op: "is", value: "fr" })).toEqual({ locale: "fr" });
    expect(serialize({ id: "rating", op: "between", value: "1" })).toEqual({});
    expect(isFilterComplete({ id: "tag", op: "any_of", value: "", values: [] })).toBe(false);
  });

  it("describes chips with labels", () => {
    const tag = targets.find((t) => t.id === "tag")!;
    expect(describeFilter(tag, { id: "tag", op: "any_of", value: "", values: ["a", "b"] })).toEqual({
      operator: "is any of",
      value: "Alpha, Beta",
    });
    const rating = targets.find((t) => t.id === "rating")!;
    expect(describeFilter(rating, { id: "rating", op: "between", value: "1", value2: "5" })).toEqual({
      operator: "between",
      value: "1 – 5",
    });
  });
});
