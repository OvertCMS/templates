import {
  AlignLeft,
  BookOpenText,
  Braces,
  Calendar,
  CalendarClock,
  Clock,
  File as FileIcon,
  Film,
  Hash,
  Image as ImageIcon,
  Link as LinkIcon,
  Link2,
  List as ListIcon,
  ListFilter,
  Music,
  Package,
  Tag,
  ToggleLeft,
  Type,
  type LucideIcon,
} from "lucide-react";
import type {
  Component,
  FieldConstraints,
  FieldDefinition,
  FieldType,
  PostTypeCapabilities,
} from "@/api/types";

export interface FieldTypeMeta {
  type: FieldType;
  label: string;
  shortLabel: string;
  description: string;
  category: "text" | "data" | "relation" | "media" | "structure";
}

export const FIELD_TYPES: readonly FieldTypeMeta[] = [
  { type: "string", label: "Short Text", shortLabel: "String", description: "A single line: titles, names, emails, hex colors.", category: "text" },
  { type: "text", label: "Long Text", shortLabel: "Text", description: "Multi-line plain text such as excerpts and summaries.", category: "text" },
  { type: "slug", label: "URL Slug", shortLabel: "Slug", description: "A URL-safe identifier, usually unique per entry.", category: "text" },
  { type: "url", label: "URL", shortLabel: "URL", description: "A validated web link with scheme and host rules.", category: "text" },
  { type: "rich_html", label: "Rich HTML", shortLabel: "Rich HTML", description: "Formatted article body with allowed blocks, marks and embedded components.", category: "text" },
  { type: "select", label: "Select", shortLabel: "Select", description: "Pick one or many from options, each with agent guidance.", category: "relation" },
  { type: "boolean", label: "Boolean", shortLabel: "Boolean", description: "A true / false toggle.", category: "data" },
  { type: "number", label: "Number", shortLabel: "Number", description: "An integer or decimal value with min, max and step.", category: "data" },
  { type: "date", label: "Date", shortLabel: "Date", description: "A calendar date (YYYY-MM-DD).", category: "data" },
  { type: "datetime", label: "Date & Time", shortLabel: "DateTime", description: "An RFC3339 timestamp with timezone.", category: "data" },
  { type: "time", label: "Time", shortLabel: "Time", description: "A time of day (HH:mm or HH:mm:ss).", category: "data" },
  { type: "image", label: "Image", shortLabel: "Image", description: "An image asset with alt-text, size and ratio rules.", category: "media" },
  { type: "audio", label: "Audio", shortLabel: "Audio", description: "An audio asset with MIME and duration limits.", category: "media" },
  { type: "video", label: "Video", shortLabel: "Video", description: "A video asset with MIME and duration limits.", category: "media" },
  { type: "file", label: "File / Document", shortLabel: "File", description: "A downloadable document or attachment.", category: "media" },
  { type: "reference", label: "Reference", shortLabel: "Reference", description: "A typed link to entries of one or more content models.", category: "relation" },
  { type: "object", label: "Object", shortLabel: "Object", description: "A group of sub-fields, inline or from a reusable block.", category: "structure" },
  { type: "list", label: "List / Repeater", shortLabel: "List", description: "An ordered list of values, blocks, objects or flexible sections.", category: "structure" },
  { type: "json", label: "Raw JSON", shortLabel: "JSON", description: "Arbitrary JSON data with an optional JSON Schema.", category: "structure" },
] as const;

/** Icon per field type, used by the field list, type picker and summaries. */
export const FIELD_TYPE_ICONS: Record<FieldType, LucideIcon> = {
  string: Type,
  text: AlignLeft,
  slug: Tag,
  url: LinkIcon,
  rich_html: BookOpenText,
  select: ListFilter,
  boolean: ToggleLeft,
  number: Hash,
  date: Calendar,
  datetime: CalendarClock,
  time: Clock,
  image: ImageIcon,
  audio: Music,
  video: Film,
  file: FileIcon,
  reference: Link2,
  object: Package,
  list: ListIcon,
  json: Braces,
};

export interface FieldTypeGroup {
  id: string;
  label: string;
  types: readonly FieldType[];
}

/** Presentation grouping and order for the field-type picker. */
export const FIELD_TYPE_GROUPS: readonly FieldTypeGroup[] = [
  { id: "text", label: "Text", types: ["string", "text", "slug", "url"] },
  { id: "rich", label: "Rich content", types: ["rich_html"] },
  { id: "choice", label: "Choice", types: ["select", "boolean"] },
  { id: "number-date", label: "Number & date", types: ["number", "date", "datetime", "time"] },
  { id: "media", label: "Media & references", types: ["image", "audio", "video", "file", "reference"] },
  { id: "structure", label: "Structure", types: ["object", "list", "json"] },
];

export const PRIMITIVE_LIST_ITEM_TYPES: readonly FieldType[] = [
  "string",
  "text",
  "slug",
  "rich_html",
  "number",
  "boolean",
  "date",
  "datetime",
  "time",
  "url",
  "select",
  "reference",
  "image",
  "audio",
  "video",
  "file",
  "json",
];

export const FIELD_TYPE_MAP: Record<FieldType, FieldTypeMeta> = Object.fromEntries(
  FIELD_TYPES.map((ft) => [ft.type, ft]),
) as Record<FieldType, FieldTypeMeta>;

export const MAX_FIELD_DESCRIPTION = 500;
export const MAX_FIELD_INSTRUCTION = 2000;
export const MAX_COMPONENT_INSTRUCTION = 2000;
export const MAX_POST_TYPE_INSTRUCTION = 4000;
export const MAX_POST_TYPE_DEPTH = 4;
export const MAX_COMPONENT_DEPTH = 2;

export const DEFAULT_CAPABILITIES: PostTypeCapabilities = {
  draft: true,
  publish: true,
  schedule: true,
  delete: true,
  localize: false,
};

export function labelToFieldKey(label: string): string {
  const words = label
    .trim()
    .replace(/[^a-zA-Z0-9\s_-]+/g, " ")
    .split(/[\s_-]+/)
    .filter(Boolean);
  if (words.length === 0) return "";
  const camel = words
    .map((w, idx) => {
      const lower = w.toLowerCase();
      if (idx === 0) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join("");
  const cleaned = camel.replace(/^[^a-z]+/, "");
  return cleaned.slice(0, 64);
}

export function labelToSlug(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^[^a-z]+/, "")
    .slice(0, 64);
}

export function createEmptyField(type: FieldType = "string"): FieldDefinition {
  const base: FieldDefinition = {
    fieldId: "",
    key: "",
    label: "",
    type,
    instruction: "",
    description: "",
    required: false,
    requiredOn: "publish",
    writable: true,
    readOnly: false,
    aiWritable: true,
    filterable: false,
    sortable: false,
    unique: type === "slug",
    localized: false,
    deprecated: false,
    constraints: defaultConstraintsForType(type),
  };
  return base;
}

export function defaultConstraintsForType(type: FieldType): FieldConstraints {
  switch (type) {
    case "string":
      return { lengthUnit: "graphemes", format: "plain" };
    case "text":
      return { lengthUnit: "graphemes" };
    case "slug":
      return { lengthUnit: "graphemes" };
    case "rich_html":
      return { strictness: "strict", allowInlineMedia: true, allowEmbeds: false, allowChecklists: false };
    case "select":
      return { options: [{ value: "option_1", label: "Option 1", instruction: "" }] };
    case "reference":
      return { targets: [], integrity: "strong" };
    case "image":
      return { requireAlt: true };
    case "object":
      return { fields: [] };
    case "list":
      return { of: { type: "string" } };
    default:
      return {};
  }
}

function cleanArray(arr?: string[]): string[] | undefined {
  if (!arr) return undefined;
  const cleaned = arr.map((s) => s.trim()).filter(Boolean);
  return cleaned.length > 0 ? cleaned : undefined;
}

/**
 * Strips empty/irrelevant constraint keys and UI hints so the serialized
 * FieldDefinition matches overt-cms-core's canonical schema contract cleanly.
 */
export function sanitizeFieldDefinition(field: FieldDefinition): FieldDefinition {
  const constraints = sanitizeConstraints(field.type, field.constraints ?? {});
  const ui = field.ui
    ? {
        ...(field.ui.group?.trim() ? { group: field.ui.group.trim() } : {}),
        ...(field.ui.placeholder?.trim() ? { placeholder: field.ui.placeholder.trim() } : {}),
        ...(field.ui.width?.trim() ? { width: field.ui.width.trim() } : {}),
        ...(typeof field.ui.order === "number" ? { order: field.ui.order } : {}),
      }
    : undefined;

  const out: FieldDefinition = {
    fieldId: field.fieldId || "",
    key: field.key.trim(),
    label: field.label.trim() || field.key.trim(),
    type: field.type,
    required: Boolean(field.required),
    requiredOn: field.requiredOn === "draft" ? "draft" : "publish",
    writable: field.writable ?? true,
    readOnly: Boolean(field.readOnly),
    aiWritable: field.aiWritable ?? true,
    filterable: Boolean(field.filterable),
    sortable: Boolean(field.sortable),
    unique: Boolean(field.unique),
    localized: Boolean(field.localized),
    deprecated: Boolean(field.deprecated),
  };

  if (field.instruction?.trim()) out.instruction = field.instruction.trim();
  if (field.description?.trim()) out.description = field.description.trim();
  if (out.deprecated && field.replacedBy?.trim()) out.replacedBy = field.replacedBy.trim();
  if (field.defaultValue !== undefined) out.defaultValue = field.defaultValue;
  if (Object.keys(constraints).length > 0) out.constraints = constraints;
  if (ui && Object.keys(ui).length > 0) out.ui = ui;

  return out;
}

export function sanitizeConstraints(type: FieldType, c: FieldConstraints): FieldConstraints {
  const out: FieldConstraints = {};

  switch (type) {
    case "string":
      if (typeof c.minLength === "number" && !Number.isNaN(c.minLength)) out.minLength = c.minLength;
      if (typeof c.maxLength === "number" && !Number.isNaN(c.maxLength)) out.maxLength = c.maxLength;
      if (c.lengthUnit) out.lengthUnit = c.lengthUnit;
      if (c.format && c.format !== "plain") out.format = c.format;
      else if (c.format === "plain") out.format = "plain";
      if (c.pattern?.trim()) out.pattern = c.pattern.trim();
      if (c.trim) out.trim = true;
      break;

    case "text":
      if (typeof c.minLength === "number" && !Number.isNaN(c.minLength)) out.minLength = c.minLength;
      if (typeof c.maxLength === "number" && !Number.isNaN(c.maxLength)) out.maxLength = c.maxLength;
      if (c.lengthUnit) out.lengthUnit = c.lengthUnit;
      if (typeof c.maxLines === "number" && !Number.isNaN(c.maxLines)) out.maxLines = c.maxLines;
      if (c.disallowHtml) out.disallowHtml = true;
      break;

    case "slug":
      if (typeof c.minLength === "number" && !Number.isNaN(c.minLength)) out.minLength = c.minLength;
      if (typeof c.maxLength === "number" && !Number.isNaN(c.maxLength)) out.maxLength = c.maxLength;
      if (c.lengthUnit) out.lengthUnit = c.lengthUnit;
      if (c.pattern?.trim()) out.pattern = c.pattern.trim();
      break;

    case "rich_html":
      if (typeof c.minWords === "number" && !Number.isNaN(c.minWords)) out.minWords = c.minWords;
      if (typeof c.maxWords === "number" && !Number.isNaN(c.maxWords)) out.maxWords = c.maxWords;
      if (typeof c.maxBytes === "number" && !Number.isNaN(c.maxBytes)) out.maxBytes = c.maxBytes;
      if (c.strictness) out.strictness = c.strictness;
      if (c.disallowH1) out.disallowH1 = true;
      if (typeof c.allowInlineMedia === "boolean") out.allowInlineMedia = c.allowInlineMedia;
      if (typeof c.allowEmbeds === "boolean") out.allowEmbeds = c.allowEmbeds;
      if (typeof c.allowChecklists === "boolean") out.allowChecklists = c.allowChecklists;
      if (cleanArray(c.allowedComponents)) out.allowedComponents = cleanArray(c.allowedComponents);
      if (cleanArray(c.allowedBlocks)) out.allowedBlocks = cleanArray(c.allowedBlocks);
      if (cleanArray(c.allowedMarks)) out.allowedMarks = cleanArray(c.allowedMarks);
      break;

    case "number":
      if (c.integer) out.integer = true;
      if (typeof c.min === "number" && !Number.isNaN(c.min)) out.min = c.min;
      if (typeof c.max === "number" && !Number.isNaN(c.max)) out.max = c.max;
      if (typeof c.step === "number" && !Number.isNaN(c.step)) out.step = c.step;
      if (typeof c.precision === "number" && !Number.isNaN(c.precision)) out.precision = c.precision;
      break;

    case "boolean":
      break;

    case "date":
      if (c.minDate?.trim()) out.minDate = c.minDate.trim();
      if (c.maxDate?.trim()) out.maxDate = c.maxDate.trim();
      break;

    case "datetime":
      if (c.minDateTime?.trim()) out.minDateTime = c.minDateTime.trim();
      if (c.maxDateTime?.trim()) out.maxDateTime = c.maxDateTime.trim();
      break;

    case "time":
      if (c.minTime?.trim()) out.minTime = c.minTime.trim();
      if (c.maxTime?.trim()) out.maxTime = c.maxTime.trim();
      break;

    case "url":
      if (cleanArray(c.allowedSchemes)) out.allowedSchemes = cleanArray(c.allowedSchemes);
      if (cleanArray(c.allowedHosts)) out.allowedHosts = cleanArray(c.allowedHosts);
      if (c.allowRelative) out.allowRelative = true;
      break;

    case "select":
      if (c.multiple) out.multiple = true;
      if (typeof c.minItems === "number" && !Number.isNaN(c.minItems)) out.minItems = c.minItems;
      if (typeof c.maxItems === "number" && !Number.isNaN(c.maxItems)) out.maxItems = c.maxItems;
      if (c.allowCustom) out.allowCustom = true;
      if (c.options && c.options.length > 0) {
        out.options = c.options.map((opt) => ({
          value: opt.value.trim(),
          label: opt.label.trim() || opt.value.trim(),
          ...(opt.instruction?.trim() ? { instruction: opt.instruction.trim() } : {}),
        }));
      }
      break;

    case "reference":
      if (cleanArray(c.targets)) out.targets = cleanArray(c.targets);
      if (c.multiple) out.multiple = true;
      if (typeof c.minItems === "number" && !Number.isNaN(c.minItems)) out.minItems = c.minItems;
      if (typeof c.maxItems === "number" && !Number.isNaN(c.maxItems)) out.maxItems = c.maxItems;
      if (c.integrity) out.integrity = c.integrity;
      break;

    case "image":
      if (typeof c.requireAlt === "boolean") out.requireAlt = c.requireAlt;
      if (cleanArray(c.allowedMimeTypes)) out.allowedMimeTypes = cleanArray(c.allowedMimeTypes);
      if (typeof c.maxBytes === "number" && !Number.isNaN(c.maxBytes)) out.maxBytes = c.maxBytes;
      if (typeof c.minWidth === "number" && !Number.isNaN(c.minWidth)) out.minWidth = c.minWidth;
      if (typeof c.minHeight === "number" && !Number.isNaN(c.minHeight)) out.minHeight = c.minHeight;
      if (c.aspectRatio?.trim()) out.aspectRatio = c.aspectRatio.trim();
      break;

    case "audio":
    case "video":
      if (cleanArray(c.allowedMimeTypes)) out.allowedMimeTypes = cleanArray(c.allowedMimeTypes);
      if (typeof c.maxBytes === "number" && !Number.isNaN(c.maxBytes)) out.maxBytes = c.maxBytes;
      if (typeof c.maxDurationMs === "number" && !Number.isNaN(c.maxDurationMs)) out.maxDurationMs = c.maxDurationMs;
      break;

    case "file":
      if (cleanArray(c.allowedMimeTypes)) out.allowedMimeTypes = cleanArray(c.allowedMimeTypes);
      if (typeof c.maxBytes === "number" && !Number.isNaN(c.maxBytes)) out.maxBytes = c.maxBytes;
      break;

    case "object":
      if (c.componentRef?.trim()) {
        out.componentRef = c.componentRef.trim();
      } else if (c.fields && c.fields.length > 0) {
        out.fields = c.fields.map(sanitizeFieldDefinition);
      }
      break;

    case "list":
      if (typeof c.minItems === "number" && !Number.isNaN(c.minItems)) out.minItems = c.minItems;
      if (typeof c.maxItems === "number" && !Number.isNaN(c.maxItems)) out.maxItems = c.maxItems;
      if (c.uniqueItems) out.uniqueItems = true;
      if (c.of) {
        if (c.of.variants && c.of.variants.length > 0) {
          out.of = {
            variants: c.of.variants.map((v) => ({
              type: v.type.trim(),
              ...(v.label?.trim() ? { label: v.label.trim() } : {}),
              ...(v.instruction?.trim() ? { instruction: v.instruction.trim() } : {}),
              ...(v.componentRef?.trim()
                ? { componentRef: v.componentRef.trim() }
                : { fields: (v.fields ?? []).map(sanitizeFieldDefinition) }),
            })),
          };
        } else if (c.of.componentRef?.trim()) {
          out.of = { componentRef: c.of.componentRef.trim() };
        } else if (c.of.fields && c.of.fields.length > 0) {
          out.of = { type: "object", fields: c.of.fields.map(sanitizeFieldDefinition) };
        } else if (c.of.type) {
          const itemConstraints = c.of.constraints ? sanitizeConstraints(c.of.type, c.of.constraints) : undefined;
          out.of = {
            type: c.of.type,
            ...(itemConstraints && Object.keys(itemConstraints).length > 0 ? { constraints: itemConstraints } : {}),
          };
        }
      }
      break;

    case "json":
      if (typeof c.maxBytes === "number" && !Number.isNaN(c.maxBytes)) out.maxBytes = c.maxBytes;
      if (c.jsonSchema && typeof c.jsonSchema === "object") out.jsonSchema = c.jsonSchema;
      break;
  }

  return out;
}

// =============================================================================
// Starter Blueprints
// =============================================================================

export interface BlueprintComponentSpec {
  slug: string;
  label: string;
  instruction: string;
  aiWritable?: boolean;
  fields: FieldDefinition[];
}

export interface BlueprintPostTypeSpec {
  slug: string;
  singularName: string;
  pluralName: string;
  kind: "collection" | "singleton";
  instruction: string;
  urlTemplate?: string;
  displayField?: string;
  slugSourceField?: string;
  capabilities?: PostTypeCapabilities;
  fields: FieldDefinition[];
}

export interface StarterBlueprint {
  id: string;
  name: string;
  tagline: string;
  description: string;
  components: BlueprintComponentSpec[];
  postTypes: BlueprintPostTypeSpec[];
}

function bf(partial: Partial<FieldDefinition> & { key: string; label: string; type: FieldType }): FieldDefinition {
  return sanitizeFieldDefinition({
    ...createEmptyField(partial.type),
    ...partial,
  });
}

export const STARTER_BLUEPRINTS: readonly StarterBlueprint[] = [
  {
    id: "editorial-blog",
    name: "Editorial Blog",
    tagline: "Authors, long-form posts with callout blocks, and site settings.",
    description:
      "Creates the `callout` reusable component, `authors` and `posts` collections (with author reference, cover image, and rich HTML), plus a `site-settings` singleton.",
    components: [
      {
        slug: "callout",
        label: "Callout Box",
        instruction: "Highlight key takeaways, tips, or warnings inline inside editorial articles.",
        aiWritable: true,
        fields: [
          bf({
            key: "tone",
            label: "Tone",
            type: "select",
            required: true,
            instruction: "Select the semantic severity or intent of the callout.",
            constraints: {
              options: [
                { value: "info", label: "Info", instruction: "Neutral background context or helpful clarification." },
                { value: "tip", label: "Tip", instruction: "Best practice or actionable recommendation." },
                { value: "warning", label: "Warning", instruction: "Important caveat or potential pitfall." },
              ],
            },
          }),
          bf({
            key: "title",
            label: "Title",
            type: "string",
            instruction: "Short heading summarizing the callout in 3–8 words.",
            constraints: { maxLength: 100 },
          }),
          bf({
            key: "body",
            label: "Body",
            type: "text",
            required: true,
            instruction: "Concise 1–3 sentence callout body text.",
            constraints: { maxLength: 600, disallowHtml: true },
          }),
        ],
      },
    ],
    postTypes: [
      {
        slug: "authors",
        singularName: "Author",
        pluralName: "Authors",
        kind: "collection",
        instruction: "Editorial contributors and staff writers referenced by blog posts.",
        urlTemplate: "/authors/{slug}",
        displayField: "name",
        slugSourceField: "name",
        fields: [
          bf({
            key: "name",
            label: "Full Name",
            type: "string",
            required: true,
            requiredOn: "draft",
            filterable: true,
            sortable: true,
            instruction: "The author's public byline name.",
            constraints: { minLength: 2, maxLength: 120, trim: true },
          }),
          bf({
            key: "slug",
            label: "Slug",
            type: "slug",
            required: true,
            unique: true,
            instruction: "URL-safe author identifier derived from their name.",
          }),
          bf({
            key: "bio",
            label: "Biography",
            type: "text",
            instruction: "Short 2–3 sentence biography in third person.",
            constraints: { maxLength: 500, disallowHtml: true },
          }),
          bf({
            key: "avatar",
            label: "Avatar",
            type: "image",
            instruction: "Square author portrait photo with descriptive alt text.",
            constraints: { requireAlt: true, aspectRatio: "1:1" },
          }),
        ],
      },
      {
        slug: "posts",
        singularName: "Post",
        pluralName: "Posts",
        kind: "collection",
        instruction: "Published editorial blog articles with structured rich HTML and author attribution.",
        urlTemplate: "/blog/{slug}",
        displayField: "title",
        slugSourceField: "title",
        fields: [
          bf({
            key: "title",
            label: "Title",
            type: "string",
            required: true,
            requiredOn: "draft",
            filterable: true,
            sortable: true,
            instruction: "Clear, compelling article headline under 80 characters.",
            constraints: { minLength: 5, maxLength: 140, trim: true },
          }),
          bf({
            key: "slug",
            label: "Slug",
            type: "slug",
            required: true,
            unique: true,
            instruction: "Lowercase hyphenated URL slug matching the headline.",
          }),
          bf({
            key: "excerpt",
            label: "Excerpt",
            type: "text",
            required: true,
            instruction: "1–2 sentence summary for cards and SEO meta description.",
            constraints: { maxLength: 280, disallowHtml: true },
          }),
          bf({
            key: "author",
            label: "Author",
            type: "reference",
            required: true,
            filterable: true,
            instruction: "Select the primary author entry from the authors collection.",
            constraints: { targets: ["authors"], integrity: "strong" },
          }),
          bf({
            key: "coverImage",
            label: "Cover Image",
            type: "image",
            instruction: "16:9 hero banner image with descriptive alt text.",
            constraints: { requireAlt: true, aspectRatio: "16:9" },
          }),
          bf({
            key: "body",
            label: "Body",
            type: "rich_html",
            required: true,
            instruction: "Full article body using H2/H3 sections, concise paragraphs, and callout blocks where helpful.",
            constraints: {
              strictness: "strict",
              disallowH1: true,
              allowInlineMedia: true,
              allowChecklists: false,
              allowedComponents: ["callout"],
            },
          }),
        ],
      },
      {
        slug: "site-settings",
        singularName: "Site Settings",
        pluralName: "Site Settings",
        kind: "singleton",
        instruction: "Global editorial site configuration such as site title, tagline, and social metadata.",
        displayField: "siteTitle",
        fields: [
          bf({
            key: "siteTitle",
            label: "Site Title",
            type: "string",
            required: true,
            instruction: "Brand or publication name displayed in header and metadata.",
            constraints: { maxLength: 100 },
          }),
          bf({
            key: "tagline",
            label: "Tagline",
            type: "text",
            instruction: "One-line editorial mission statement.",
            constraints: { maxLength: 240, disallowHtml: true },
          }),
        ],
      },
    ],
  },
  {
    id: "docs-hub",
    name: "Documentation Hub",
    tagline: "Hierarchical self-referencing docs pages, note callouts, and docs config.",
    description:
      "Creates the `note` component, a self-referencing `docs_pages` collection (with a `parent` reference targeting `docs_pages` for navigation trees), and a `docs-config` singleton.",
    components: [
      {
        slug: "note",
        label: "Documentation Note",
        instruction: "Embedded technical note or caution block inside documentation pages.",
        aiWritable: true,
        fields: [
          bf({
            key: "variant",
            label: "Variant",
            type: "select",
            required: true,
            instruction: "Choose note for extra info, caution for breaking behavior, or tip for shortcuts.",
            constraints: {
              options: [
                { value: "note", label: "Note", instruction: "Supplemental technical detail." },
                { value: "tip", label: "Tip", instruction: "Productivity or configuration shortcut." },
                { value: "caution", label: "Caution", instruction: "Destructive or irreversible action warning." },
              ],
            },
          }),
          bf({
            key: "content",
            label: "Content",
            type: "text",
            required: true,
            instruction: "Clear, terse technical guidance.",
            constraints: { maxLength: 800, disallowHtml: true },
          }),
        ],
      },
    ],
    postTypes: [
      {
        slug: "docs_pages",
        singularName: "Doc Page",
        pluralName: "Docs Pages",
        kind: "collection",
        instruction: "Hierarchical product documentation pages organized into a tree via the parent reference.",
        urlTemplate: "/docs/{slug}",
        displayField: "title",
        slugSourceField: "title",
        fields: [
          bf({
            key: "title",
            label: "Title",
            type: "string",
            required: true,
            requiredOn: "draft",
            filterable: true,
            sortable: true,
            instruction: "Concise documentation topic title.",
            constraints: { maxLength: 120, trim: true },
          }),
          bf({
            key: "slug",
            label: "Slug",
            type: "slug",
            required: true,
            unique: true,
            instruction: "Stable documentation URL slug.",
          }),
          bf({
            key: "parent",
            label: "Parent Page",
            type: "reference",
            filterable: true,
            instruction: "Optional parent doc page to form a nested documentation hierarchy.",
            constraints: { targets: ["docs_pages"], integrity: "weak" },
          }),
          bf({
            key: "navOrder",
            label: "Navigation Order",
            type: "number",
            sortable: true,
            instruction: "Integer sort weight within the same parent section (lower appears first).",
            constraints: { integer: true, min: 0 },
          }),
          bf({
            key: "body",
            label: "Documentation Body",
            type: "rich_html",
            required: true,
            instruction: "Structured technical documentation with code blocks, headings (H2+), and note components.",
            constraints: {
              strictness: "strict",
              disallowH1: true,
              allowInlineMedia: true,
              allowChecklists: false,
              allowedComponents: ["note"],
            },
          }),
        ],
      },
      {
        slug: "docs-config",
        singularName: "Docs Config",
        pluralName: "Docs Config",
        kind: "singleton",
        instruction: "Global documentation portal configuration including product name and support link.",
        displayField: "productName",
        fields: [
          bf({
            key: "productName",
            label: "Product Name",
            type: "string",
            required: true,
            instruction: "Product name shown in the docs navbar.",
            constraints: { maxLength: 80 },
          }),
          bf({
            key: "supportUrl",
            label: "Support URL",
            type: "url",
            instruction: "External link to community forum or support desk.",
            constraints: { allowedSchemes: ["https"] },
          }),
        ],
      },
    ],
  },
  {
    id: "company-marketing",
    name: "Company Marketing Site",
    tagline: "Modular block-based landing pages, CTA banners, and site navigation.",
    description:
      "Creates the `cta_banner` component, a `pages` collection with a typed union `blocks` repeater (hero, rich_text, cta_banner), and a `navigation` singleton.",
    components: [
      {
        slug: "cta_banner",
        label: "CTA Banner",
        instruction: "High-contrast call-to-action strip encouraging signups or demos.",
        aiWritable: true,
        fields: [
          bf({
            key: "headline",
            label: "Headline",
            type: "string",
            required: true,
            instruction: "Action-oriented headline under 70 characters.",
            constraints: { maxLength: 100 },
          }),
          bf({
            key: "buttonLabel",
            label: "Button Label",
            type: "string",
            required: true,
            instruction: "Short 2–4 word button CTA label.",
            constraints: { maxLength: 40 },
          }),
          bf({
            key: "buttonUrl",
            label: "Button URL",
            type: "url",
            required: true,
            instruction: "Destination URL (internal path or HTTPS URL).",
            constraints: { allowRelative: true, allowedSchemes: ["https"] },
          }),
        ],
      },
    ],
    postTypes: [
      {
        slug: "pages",
        singularName: "Page",
        pluralName: "Pages",
        kind: "collection",
        instruction: "Marketing and landing pages composed of ordered typed page blocks.",
        urlTemplate: "/{slug}",
        displayField: "title",
        slugSourceField: "title",
        fields: [
          bf({
            key: "title",
            label: "Page Title",
            type: "string",
            required: true,
            requiredOn: "draft",
            filterable: true,
            sortable: true,
            instruction: "Page title used in navigation and SEO.",
            constraints: { maxLength: 120, trim: true },
          }),
          bf({
            key: "slug",
            label: "Slug",
            type: "slug",
            required: true,
            unique: true,
            instruction: "Top-level URL path slug for this landing page.",
          }),
          bf({
            key: "blocks",
            label: "Page Blocks",
            type: "list",
            required: true,
            instruction: "Ordered vertical sections composing the landing page layout.",
            constraints: {
              minItems: 1,
              of: {
                variants: [
                  {
                    type: "hero",
                    label: "Hero Section",
                    instruction: "Primary above-the-fold opening banner with headline and subheadline.",
                    fields: [
                      bf({
                        key: "heading",
                        label: "Heading",
                        type: "string",
                        required: true,
                        instruction: "Primary hero H1 headline.",
                        constraints: { maxLength: 120 },
                      }),
                      bf({
                        key: "subheading",
                        label: "Subheading",
                        type: "text",
                        instruction: "Supporting 1–2 sentence value proposition.",
                        constraints: { maxLength: 300, disallowHtml: true },
                      }),
                    ],
                  },
                  {
                    type: "rich_section",
                    label: "Rich Content Section",
                    instruction: "Long-form narrative or feature breakdown section.",
                    fields: [
                      bf({
                        key: "content",
                        label: "Content",
                        type: "rich_html",
                        required: true,
                        instruction: "Formatted copy using H2/H3 headings and bullet lists.",
                        constraints: { strictness: "strict", disallowH1: true, allowInlineMedia: true },
                      }),
                    ],
                  },
                  {
                    type: "cta",
                    label: "CTA Banner",
                    instruction: "Reusable conversion call-to-action banner.",
                    componentRef: "cta_banner",
                  },
                ],
              },
            },
          }),
        ],
      },
      {
        slug: "navigation",
        singularName: "Navigation",
        pluralName: "Navigation",
        kind: "singleton",
        instruction: "Primary header navigation links shared across the marketing site.",
        displayField: "brandLabel",
        fields: [
          bf({
            key: "brandLabel",
            label: "Brand Label",
            type: "string",
            required: true,
            instruction: "Brand text displayed alongside the navbar logo.",
            constraints: { maxLength: 60 },
          }),
          bf({
            key: "links",
            label: "Navigation Links",
            type: "list",
            instruction: "Top-level header navigation items in display order.",
            constraints: {
              of: {
                type: "object",
                fields: [
                  bf({
                    key: "label",
                    label: "Link Label",
                    type: "string",
                    required: true,
                    instruction: "Short 1–2 word navigation label.",
                    constraints: { maxLength: 40 },
                  }),
                  bf({
                    key: "href",
                    label: "URL",
                    type: "url",
                    required: true,
                    instruction: "Relative path or external HTTPS URL.",
                    constraints: { allowRelative: true, allowedSchemes: ["https"] },
                  }),
                ],
              },
            },
          }),
        ],
      },
    ],
  },
];

export function hasMissingInstruction(comp: Component): boolean {
  if (!comp.instruction?.trim()) return true;
  return fieldsHaveMissingInstruction(comp.fields);
}

export function fieldsHaveMissingInstruction(fields: FieldDefinition[]): boolean {
  for (const f of fields) {
    if (!f.instruction?.trim()) return true;
    if (f.constraints?.fields && fieldsHaveMissingInstruction(f.constraints.fields)) return true;
    if (f.constraints?.of?.fields && fieldsHaveMissingInstruction(f.constraints.of.fields)) return true;
    if (f.constraints?.of?.variants) {
      for (const v of f.constraints.of.variants) {
        if (!v.instruction?.trim()) return true;
        if (v.fields && fieldsHaveMissingInstruction(v.fields)) return true;
      }
    }
  }
  return false;
}
