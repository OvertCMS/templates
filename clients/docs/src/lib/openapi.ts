import { parse as parseYaml } from "yaml";

/**
 * A small OpenAPI 3.x reader for the API reference pages: an index of tags and operations
 * for navigation, and per-operation detail (parameters, bodies, responses as schema trees,
 * generated examples and a curl call) built only when an operation page is rendered.
 */

type Json = Record<string, unknown>;

export interface SchemaNode {
  name?: string;
  label: string;
  description?: string;
  required?: boolean;
  nullable?: boolean;
  deprecated?: boolean;
  readOnly?: boolean;
  writeOnly?: boolean;
  enumValues?: string[];
  defaultValue?: string;
  example?: string;
  constraints: string[];
  properties?: SchemaNode[];
  items?: SchemaNode;
  variants?: { kind: "one of" | "any of"; options: SchemaNode[] };
  additional?: SchemaNode;
  circular?: boolean;
}

export interface Param {
  name: string;
  in: string;
  required: boolean;
  deprecated: boolean;
  description?: string;
  schema: SchemaNode | null;
}

export interface Body {
  required: boolean;
  description?: string;
  contentType: string;
  schema: SchemaNode | null;
  example?: unknown;
}

export interface ResponseInfo {
  status: string;
  description?: string;
  contentType?: string;
  schema: SchemaNode | null;
  example?: unknown;
}

export interface OperationRef {
  slug: string;
  method: string;
  path: string;
  summary: string;
  tag: string;
  deprecated: boolean;
}

export interface OperationDetail extends OperationRef {
  operationId?: string;
  description?: string;
  parameters: Param[];
  requestBody?: Body;
  responses: ResponseInfo[];
  auth: { optional: boolean; schemes: { name: string; label: string; description?: string }[] };
  curl: string;
  server: string;
}

export interface TagGroup {
  name: string;
  slug: string;
  description?: string;
  operations: OperationRef[];
}

export interface SpecIndex {
  title: string;
  version?: string;
  description?: string;
  servers: { url: string; description?: string }[];
  tags: TagGroup[];
  operations: Map<string, OperationRef>;
  count: number;
  doc: Json;
}

const METHODS = ["get", "post", "put", "patch", "delete", "options", "head"] as const;

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

export function slugify(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[{}]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function load(raw: unknown): Json | null {
  if (isRecord(raw)) return raw;
  if (typeof raw === "string" && raw.trim()) {
    try {
      const value = raw.trim().startsWith("{") ? JSON.parse(raw) : parseYaml(raw);
      return isRecord(value) ? value : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function specIndex(raw: unknown): SpecIndex | null {
  const doc = load(raw);
  if (!doc || !isRecord(doc.paths)) return null;
  const info = isRecord(doc.info) ? doc.info : {};
  const servers = Array.isArray(doc.servers)
    ? doc.servers.filter(isRecord).map((s) => ({ url: String(s.url ?? ""), description: str(s.description) }))
    : [];

  const groups = new Map<string, TagGroup>();
  for (const tag of Array.isArray(doc.tags) ? doc.tags.filter(isRecord) : []) {
    const name = String(tag.name ?? "");
    if (name) groups.set(name, { name, slug: slugify(name), description: str(tag.description), operations: [] });
  }

  const operations = new Map<string, OperationRef>();
  for (const [path, item] of Object.entries(doc.paths)) {
    if (!isRecord(item)) continue;
    for (const method of METHODS) {
      const op = item[method];
      if (!isRecord(op)) continue;
      const tag = (Array.isArray(op.tags) && typeof op.tags[0] === "string" && op.tags[0]) || "Other";
      let slug = slugify(str(op.operationId) ?? `${method} ${path}`) || `${method}-${operations.size}`;
      while (operations.has(slug)) slug = `${slug}-${method}`;
      const ref: OperationRef = {
        slug,
        method: method.toUpperCase(),
        path,
        summary: str(op.summary) ?? `${method.toUpperCase()} ${path}`,
        tag,
        deprecated: op.deprecated === true,
      };
      operations.set(slug, ref);
      let group = groups.get(tag);
      if (!group) {
        group = { name: tag, slug: slugify(tag), operations: [] };
        groups.set(tag, group);
      }
      group.operations.push(ref);
    }
  }

  return {
    title: str(info.title) ?? "API reference",
    version: str(info.version),
    description: str(info.description),
    servers,
    tags: [...groups.values()].filter((g) => g.operations.length),
    operations,
    count: operations.size,
    doc,
  };
}

/* Schemas */

function pointer(doc: Json, ref: string): unknown {
  if (!ref.startsWith("#/")) return undefined;
  let node: unknown = doc;
  for (const part of ref.slice(2).split("/")) {
    const key = part.replace(/~1/g, "/").replace(/~0/g, "~");
    if (!isRecord(node)) return undefined;
    node = node[key];
  }
  return node;
}

function deref(doc: Json, value: unknown, seen: Set<string> = new Set()): { node: Json | null; refName?: string; circular: boolean; seen: Set<string> } {
  let node = value;
  let refName: string | undefined;
  let chain = seen;
  for (let i = 0; i < 20 && isRecord(node) && typeof node.$ref === "string"; i++) {
    const ref = node.$ref;
    refName = ref.split("/").at(-1);
    if (chain.has(ref)) return { node: null, refName, circular: true, seen: chain };
    chain = new Set(chain).add(ref);
    node = pointer(doc, ref);
  }
  return { node: isRecord(node) ? node : null, refName, circular: false, seen: chain };
}

function mergeAllOf(doc: Json, schema: Json, seen: Set<string>): Json {
  if (!Array.isArray(schema.allOf)) return schema;
  const merged: Json = { ...schema, allOf: undefined };
  const properties: Json = isRecord(schema.properties) ? { ...schema.properties } : {};
  const required = new Set<string>(Array.isArray(schema.required) ? schema.required.map(String) : []);
  for (const part of schema.allOf) {
    const { node } = deref(doc, part, seen);
    if (!node) continue;
    const flat = mergeAllOf(doc, node, seen);
    if (isRecord(flat.properties)) Object.assign(properties, flat.properties);
    if (Array.isArray(flat.required)) flat.required.forEach((r) => required.add(String(r)));
    for (const key of ["type", "description", "format", "enum", "items", "additionalProperties", "nullable", "example"]) {
      if (merged[key] === undefined && flat[key] !== undefined) merged[key] = flat[key];
    }
  }
  if (Object.keys(properties).length) merged.properties = properties;
  if (required.size) merged.required = [...required];
  if (!merged.type && merged.properties) merged.type = "object";
  return merged;
}

function show(value: unknown): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

function types(schema: Json): { list: string[]; nullable: boolean } {
  const raw = Array.isArray(schema.type) ? schema.type.map(String) : typeof schema.type === "string" ? [schema.type] : [];
  const nullable = schema.nullable === true || raw.includes("null");
  const list = raw.filter((t) => t !== "null");
  if (!list.length) {
    if (schema.properties || schema.additionalProperties) list.push("object");
    else if (schema.items) list.push("array");
  }
  return { list, nullable };
}

function constraintsOf(schema: Json): string[] {
  const out: string[] = [];
  const add = (label: string, key: string) => {
    if (schema[key] !== undefined) out.push(`${label} ${show(schema[key])}`);
  };
  add("min length", "minLength");
  add("max length", "maxLength");
  add("min", "minimum");
  add("max", "maximum");
  add("min items", "minItems");
  add("max items", "maxItems");
  if (typeof schema.pattern === "string") out.push(`pattern ${schema.pattern}`);
  if (schema.uniqueItems === true) out.push("unique items");
  return out;
}

export function schemaNode(doc: Json, value: unknown, depth = 0, seen: Set<string> = new Set()): SchemaNode | null {
  const resolved = deref(doc, value, seen);
  if (resolved.circular) {
    return { label: resolved.refName ?? "object", circular: true, constraints: [] };
  }
  if (!resolved.node) return null;
  const schema = mergeAllOf(doc, resolved.node, resolved.seen);
  const { list, nullable } = types(schema);
  const node: SchemaNode = {
    label: "",
    description: str(schema.description),
    nullable,
    deprecated: schema.deprecated === true,
    readOnly: schema.readOnly === true,
    writeOnly: schema.writeOnly === true,
    constraints: constraintsOf(schema),
  };
  if (Array.isArray(schema.enum)) node.enumValues = schema.enum.map(show);
  if (schema.default !== undefined) node.defaultValue = show(schema.default);
  if (schema.example !== undefined && !isRecord(schema.example) && !Array.isArray(schema.example)) node.example = show(schema.example);

  const variantsKey = Array.isArray(schema.oneOf) ? "oneOf" : Array.isArray(schema.anyOf) ? "anyOf" : null;
  if (variantsKey && depth < 6) {
    const options = (schema[variantsKey] as unknown[])
      .map((option) => schemaNode(doc, option, depth + 1, resolved.seen))
      .filter((n): n is SchemaNode => Boolean(n));
    const nonNull = options.filter((o) => o.label !== "null");
    if (nonNull.length === 1 && options.length === 2) {
      return { ...nonNull[0]!, nullable: true, description: node.description ?? nonNull[0]!.description };
    }
    node.variants = { kind: variantsKey === "oneOf" ? "one of" : "any of", options };
  }

  const type = list[0] ?? (node.variants ? "" : "any");
  const format = str(schema.format);
  if (type === "array") {
    const items = depth < 6 ? schemaNode(doc, schema.items, depth + 1, resolved.seen) : null;
    node.items = items ?? undefined;
    node.label = `array of ${items?.label ?? "any"}`;
  } else if (type === "object") {
    node.label = resolved.refName ?? "object";
    if (isRecord(schema.properties) && depth < 6) {
      const required = new Set(Array.isArray(schema.required) ? schema.required.map(String) : []);
      node.properties = Object.entries(schema.properties).flatMap(([name, prop]) => {
        const child = schemaNode(doc, prop, depth + 1, resolved.seen);
        return child ? [{ ...child, name, required: required.has(name) }] : [];
      });
    }
    if (isRecord(schema.additionalProperties) && depth < 6) {
      node.additional = schemaNode(doc, schema.additionalProperties, depth + 1, resolved.seen) ?? undefined;
      if (!node.properties?.length) node.label = `map of ${node.additional?.label ?? "any"}`;
    } else if (schema.additionalProperties === true && !node.properties?.length) {
      node.label = "object";
    }
  } else {
    node.label = [list.join(" or "), format].filter(Boolean).join(", ") || resolved.refName || "any";
  }
  if (node.variants && !list.length) node.label = resolved.refName ?? node.variants.kind;
  return node;
}

const SAMPLE_STRINGS: Record<string, string> = {
  "date-time": "2026-11-28T12:00:00Z",
  date: "2026-11-28",
  time: "12:00:00",
  uuid: "0195c0a1-7e20-7000-8000-000000000099",
  uri: "https://example.com",
  url: "https://example.com",
  email: "editor@example.com",
  hostname: "cms.example.com",
  ipv4: "203.0.113.10",
};

export function exampleOf(doc: Json, value: unknown, depth = 0, seen: Set<string> = new Set(), minimal = false): unknown {
  const resolved = deref(doc, value, seen);
  if (resolved.circular || !resolved.node || depth > 6) return undefined;
  const schema = mergeAllOf(doc, resolved.node, resolved.seen);
  if (schema.example !== undefined) return schema.example;
  if (Array.isArray(schema.examples) && schema.examples.length) return schema.examples[0];
  if (Array.isArray(schema.enum) && schema.enum.length) return schema.enum[0];
  if (schema.default !== undefined) return schema.default;
  const variants = Array.isArray(schema.oneOf) ? schema.oneOf : Array.isArray(schema.anyOf) ? schema.anyOf : null;
  if (variants?.length) return exampleOf(doc, variants[0], depth + 1, resolved.seen, minimal);
  const { list } = types(schema);
  switch (list[0]) {
    case "object": {
      const out: Json = {};
      if (isRecord(schema.properties)) {
        let props = Object.entries(schema.properties);
        if (minimal) {
          const required = new Set(Array.isArray(schema.required) ? schema.required.map(String) : []);
          const kept = props.filter(([name]) => required.has(name));
          props = kept.length ? kept : props.slice(0, 3);
        }
        for (const [name, prop] of props.slice(0, 30)) {
          const sample = exampleOf(doc, prop, depth + 1, resolved.seen, minimal);
          if (sample !== undefined) out[name] = sample;
        }
      } else if (isRecord(schema.additionalProperties)) {
        const sample = exampleOf(doc, schema.additionalProperties, depth + 1, resolved.seen, minimal);
        if (sample !== undefined) out.key = sample;
      }
      return out;
    }
    case "array": {
      const sample = exampleOf(doc, schema.items, depth + 1, resolved.seen, minimal);
      return sample === undefined ? [] : [sample];
    }
    case "string":
      return SAMPLE_STRINGS[String(schema.format)] ?? "string";
    case "integer":
    case "number":
      return typeof schema.minimum === "number" ? schema.minimum : 0;
    case "boolean":
      return true;
    default:
      return undefined;
  }
}

function mediaExample(doc: Json, media: Json): unknown {
  if (media.example !== undefined) return media.example;
  if (isRecord(media.examples)) {
    const first = Object.values(media.examples)[0];
    const { node } = deref(doc, first);
    if (node && node.value !== undefined) return node.value;
  }
  return exampleOf(doc, media.schema);
}

function pickMedia(content: unknown): [string, Json] | null {
  if (!isRecord(content)) return null;
  const entries = Object.entries(content).filter((e): e is [string, Json] => isRecord(e[1]));
  return entries.find(([type]) => /json/.test(type)) ?? entries[0] ?? null;
}

function shellQuote(value: string) {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function schemeLabel(scheme: Json | null, name: string) {
  if (!scheme) return name;
  if (scheme.type === "http" && String(scheme.scheme).toLowerCase() === "bearer") return "Bearer token";
  if (scheme.type === "http") return `HTTP ${String(scheme.scheme ?? "")}`.trim();
  if (scheme.type === "apiKey") return `${String(scheme.name ?? name)} ${scheme.in === "cookie" ? "cookie" : scheme.in === "query" ? "query parameter" : "header"}`;
  if (scheme.type === "oauth2") return "OAuth 2.0";
  if (scheme.type === "openIdConnect") return "OpenID Connect";
  return name;
}

export function operationDetail(index: SpecIndex, slug: string): OperationDetail | null {
  const ref = index.operations.get(slug);
  if (!ref) return null;
  const doc = index.doc;
  const paths = doc.paths as Json;
  const item = paths[ref.path] as Json;
  const op = item[ref.method.toLowerCase()] as Json;

  const params = new Map<string, Param>();
  for (const list of [item.parameters, op.parameters]) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const { node } = deref(doc, raw);
      if (!node) continue;
      const name = String(node.name ?? "");
      const location = String(node.in ?? "query");
      params.set(`${location}:${name}`, {
        name,
        in: location,
        required: node.required === true || location === "path",
        deprecated: node.deprecated === true,
        description: str(node.description),
        schema: schemaNode(doc, node.schema),
      });
    }
  }
  const order = ["path", "query", "header", "cookie"];
  const parameters = [...params.values()].sort((a, b) => order.indexOf(a.in) - order.indexOf(b.in));

  let requestBody: Body | undefined;
  const bodyRaw = deref(doc, op.requestBody).node;
  const bodyMedia = bodyRaw ? pickMedia(bodyRaw.content) : null;
  if (bodyRaw && bodyMedia) {
    requestBody = {
      required: bodyRaw.required === true,
      description: str(bodyRaw.description),
      contentType: bodyMedia[0],
      schema: schemaNode(doc, bodyMedia[1].schema),
      example: mediaExample(doc, bodyMedia[1]),
    };
  }

  const responses: ResponseInfo[] = [];
  if (isRecord(op.responses)) {
    for (const [status, raw] of Object.entries(op.responses)) {
      const { node } = deref(doc, raw);
      if (!node) continue;
      const media = pickMedia(node.content);
      responses.push({
        status,
        description: str(node.description),
        contentType: media?.[0],
        schema: media ? schemaNode(doc, media[1].schema) : null,
        example: media ? mediaExample(doc, media[1]) : undefined,
      });
    }
  }

  const components = isRecord(doc.components) ? doc.components : {};
  const schemes = isRecord(components.securitySchemes) ? components.securitySchemes : {};
  const requirements = (Array.isArray(op.security) ? op.security : Array.isArray(doc.security) ? doc.security : []).filter(isRecord);
  const optional = requirements.length === 0 || requirements.some((r) => Object.keys(r).length === 0);
  const names = [...new Set(requirements.flatMap((r) => Object.keys(r)))];
  const auth = {
    optional,
    schemes: names.map((name) => {
      const scheme = deref(doc, schemes[name]).node;
      return { name, label: schemeLabel(scheme, name), description: str(scheme?.description) };
    }),
  };

  const server = (index.servers[0]?.url ?? "https://cms.example.com").replace(/\/+$/, "");
  const lines = [`curl${ref.method === "GET" ? "" : ` -X ${ref.method}`} "${server}${ref.path}${requiredQuery(parameters)}"`];
  if (!optional && names[0]) {
    const scheme = deref(doc, schemes[names[0]]).node;
    if (scheme?.type === "http" && String(scheme.scheme).toLowerCase() === "bearer") {
      lines.push(`-H "Authorization: Bearer ${str(scheme.bearerFormat) ?? "<token>"}"`);
    } else if (scheme?.type === "apiKey" && scheme.in === "header") {
      lines.push(`-H "${String(scheme.name)}: <key>"`);
    } else if (scheme?.type === "apiKey" && scheme.in === "cookie") {
      lines.push(`--cookie "${String(scheme.name)}=<session>"`);
    }
  }
  for (const p of parameters) {
    if (p.in === "header" && p.required) lines.push(`-H "${p.name}: <${p.name.toLowerCase()}>"`);
  }
  if (requestBody) {
    lines.push(`-H "Content-Type: ${requestBody.contentType}"`);
    if (requestBody.example !== undefined && /json/.test(requestBody.contentType)) {
      let payload = JSON.stringify(requestBody.example, null, 2);
      // A generated body with every optional field is noise in a curl call: keep the required ones.
      if (payload.split("\n").length > 16 && bodyMedia && bodyMedia[1].example === undefined && !isRecord(bodyMedia[1].examples)) {
        const minimal = exampleOf(doc, bodyMedia[1].schema, 0, new Set(), true);
        if (minimal !== undefined) payload = JSON.stringify(minimal, null, 2);
      }
      lines.push(`-d ${shellQuote(payload)}`);
    }
  }
  const curl = lines.join(" \\\n  ");

  return {
    ...ref,
    operationId: str(op.operationId),
    description: str(op.description),
    parameters,
    requestBody,
    responses,
    auth,
    curl,
    server,
  };
}

function requiredQuery(params: Param[]) {
  const required = params.filter((p) => p.in === "query" && p.required);
  if (!required.length) return "";
  return `?${required.map((p) => `${p.name}=<${p.name}>`).join("&")}`;
}
