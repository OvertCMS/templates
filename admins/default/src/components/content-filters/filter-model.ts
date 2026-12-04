import type { FieldDefinition, FieldType, SelectOption } from "@/api/types";

/**
 * Pure model for the content-list filter bar: which fields can be filtered, how
 * a user-facing filter is described on a chip, and how it serialises to Core's
 * `filter[key][op]=value` contract (ops: eq, in, contains, gte, lte).
 */

export type FilterKind =
  | "text"
  | "number"
  | "boolean"
  | "date"
  | "time"
  | "datetime"
  | "select"
  | "reference"
  | "locale";

/** User-facing operators (several map to a gte+lte pair on the wire). */
export type FilterOp =
  | "contains"
  | "is"
  | "any_of"
  | "between"
  | "at_least"
  | "at_most"
  | "on"
  | "before"
  | "after";

export const LOCALE_FILTER_ID = "__locale__";
export const SLUG_FILTER_ID = "slug";
export const MAX_IN_VALUES = 100;

export interface FilterTarget {
  /** Unique id in the filter bar (field key; `__locale__` for the built-in locale filter). */
  id: string;
  /** Key sent to Core (`filter[key][op]`). Locale is sent as the `locale` query param instead. */
  key: string;
  label: string;
  kind: FilterKind;
  options?: SelectOption[];
  locales?: string[];
  builtin?: "locale" | "slug";
}

export interface ActiveFilter {
  id: string;
  op: FilterOp;
  /** Primary value (also the lower bound of `between`). */
  value: string;
  /** Upper bound of `between`. */
  value2?: string;
  /** Selected values for `any_of`. */
  values?: string[];
  /** id → label, so reference chips can show titles instead of ids. */
  labels?: Record<string, string>;
}

export interface WireFilters {
  filters?: Record<string, Record<string, string>>;
  locale?: string;
}

const TEXT_TYPES = new Set<FieldType>(["string", "text", "slug", "url"]);

function kindForType(
  type: FieldType | undefined,
  options: SelectOption[] | undefined,
): FilterKind | null {
  if (!type) return null;
  if (TEXT_TYPES.has(type)) return "text";
  switch (type) {
    case "number":
    case "boolean":
    case "date":
    case "time":
    case "datetime":
    case "reference":
      return type;
    case "select":
      // A select without declared options can only be matched as text.
      return options && options.length > 0 ? "select" : "text";
    default:
      return null;
  }
}

/** The filter kind Core can serve for a field, or null when the field isn't filterable here. */
export function filterKindForField(field: FieldDefinition): FilterKind | null {
  if (!field.filterable) return null;
  if (field.type === "list") {
    const of = field.constraints?.of;
    const itemType = of?.type;
    if (!itemType || itemType === "list") return null;
    return kindForType(itemType, of?.constraints?.options);
  }
  return kindForType(field.type, field.constraints?.options);
}

export function buildFilterTargets(
  fields: FieldDefinition[],
  site: { locales?: string[] } | null | undefined,
): FilterTarget[] {
  const targets: FilterTarget[] = [];
  for (const field of fields) {
    const kind = filterKindForField(field);
    if (!kind) continue;
    const options =
      field.type === "list" ? field.constraints?.of?.constraints?.options : field.constraints?.options;
    targets.push({
      id: field.key,
      key: field.key,
      label: field.label || field.key,
      kind,
      options: kind === "select" ? options : undefined,
    });
  }

  const locales = site?.locales ?? [];
  if (locales.length > 1) {
    targets.push({
      id: LOCALE_FILTER_ID,
      key: "locale",
      label: "Locale",
      kind: "locale",
      locales,
      builtin: "locale",
    });
  }
  // Core always filters `slug` as a system field; offer it unless the model already lists a filterable slug.
  if (!targets.some((t) => t.key === SLUG_FILTER_ID)) {
    targets.push({
      id: SLUG_FILTER_ID,
      key: SLUG_FILTER_ID,
      label: "Slug",
      kind: "text",
      builtin: "slug",
    });
  }
  return targets;
}

export interface OperatorOption {
  value: FilterOp;
  label: string;
}

export function operatorsFor(kind: FilterKind): OperatorOption[] {
  switch (kind) {
    case "text":
      return [
        { value: "contains", label: "contains" },
        { value: "is", label: "is" },
      ];
    case "number":
      return [
        { value: "is", label: "is" },
        { value: "between", label: "between" },
        { value: "at_least", label: "at least" },
        { value: "at_most", label: "at most" },
      ];
    // Core's gte/lte are inclusive, so the labels say so.
    case "date":
    case "datetime":
      return [
        { value: "on", label: "on" },
        { value: "before", label: "on or before" },
        { value: "after", label: "on or after" },
        { value: "between", label: "between" },
      ];
    case "time":
      return [
        { value: "is", label: "at" },
        { value: "before", label: "at or before" },
        { value: "after", label: "at or after" },
        { value: "between", label: "between" },
      ];
    case "select":
    case "reference":
      return [
        { value: "is", label: "is" },
        { value: "any_of", label: "is any of" },
      ];
    case "boolean":
    case "locale":
      return [{ value: "is", label: "is" }];
  }
}

export function defaultOperator(kind: FilterKind): FilterOp {
  return operatorsFor(kind)[0]!.value;
}

export function operatorLabel(kind: FilterKind, op: FilterOp): string {
  return operatorsFor(kind).find((o) => o.value === op)?.label ?? op;
}

function trimmed(value: string | undefined): string {
  return (value ?? "").trim();
}

/** True when the filter has everything its operator needs. */
export function isFilterComplete(filter: ActiveFilter): boolean {
  if (filter.op === "any_of") {
    const n = (filter.values ?? []).length;
    return n > 0 && n <= MAX_IN_VALUES;
  }
  if (filter.op === "between") return trimmed(filter.value) !== "" && trimmed(filter.value2) !== "";
  return trimmed(filter.value) !== "";
}

const startOfDay = (day: string) => `${day}T00:00:00Z`;
const endOfDay = (day: string) => `${day}T23:59:59Z`;

/** Operator → wire ops for one target. Returns null when incomplete. */
export function serializeFilter(
  target: FilterTarget,
  filter: ActiveFilter,
): Record<string, string> | null {
  if (!isFilterComplete(filter)) return null;
  const v = trimmed(filter.value);
  const v2 = trimmed(filter.value2);

  if (filter.op === "any_of") return { in: (filter.values ?? []).join(",") };
  if (filter.op === "contains") return { contains: v };

  if (target.kind === "datetime") {
    // Core indexes datetimes as timestamps; days are widened to inclusive RFC3339 bounds (UTC).
    switch (filter.op) {
      case "on":
        return { gte: startOfDay(v), lte: endOfDay(v) };
      case "before":
        return { lte: endOfDay(v) };
      case "after":
        return { gte: startOfDay(v) };
      case "between":
        return { gte: startOfDay(v), lte: endOfDay(v2) };
    }
  }

  switch (filter.op) {
    case "is":
    case "on":
      return { eq: v };
    case "at_least":
    case "after":
      return { gte: v };
    case "at_most":
    case "before":
      return { lte: v };
    case "between":
      return { gte: v, lte: v2 };
    default:
      return null;
  }
}

/** Serialise all active filters; locale becomes the dedicated `locale` param. */
export function serializeFilters(targets: FilterTarget[], active: ActiveFilter[]): WireFilters {
  const out: WireFilters = {};
  const filters: Record<string, Record<string, string>> = {};
  for (const filter of active) {
    const target = targets.find((t) => t.id === filter.id);
    if (!target) continue;
    const wire = serializeFilter(target, filter);
    if (!wire) continue;
    if (target.kind === "locale") {
      out.locale = wire.eq;
    } else {
      filters[target.key] = wire;
    }
  }
  if (Object.keys(filters).length > 0) out.filters = filters;
  return out;
}

function labelForValue(target: FilterTarget, filter: ActiveFilter, value: string): string {
  if (target.kind === "boolean") return value === "true" ? "Yes" : value === "false" ? "No" : value;
  if (target.kind === "select") return target.options?.find((o) => o.value === value)?.label ?? value;
  if (target.kind === "reference") return filter.labels?.[value] ?? value;
  if (target.kind === "locale") return value.toUpperCase();
  return value;
}

/** Operator word + value text for a chip. */
export function describeFilter(
  target: FilterTarget,
  filter: ActiveFilter,
): { operator: string; value: string } {
  const operator = operatorLabel(target.kind, filter.op);
  if (filter.op === "any_of") {
    return {
      operator,
      value: (filter.values ?? []).map((v) => labelForValue(target, filter, v)).join(", "),
    };
  }
  if (filter.op === "between") {
    return { operator, value: `${filter.value} – ${filter.value2 ?? ""}` };
  }
  return { operator, value: labelForValue(target, filter, trimmed(filter.value)) };
}
