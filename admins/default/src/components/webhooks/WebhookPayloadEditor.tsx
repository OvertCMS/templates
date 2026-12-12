import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Braces,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  RotateCcw,
  Sparkles,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const RAW_DATA_MARKER = "__OVERTCMS_RAW_DATA_OBJECT__";
const RAW_ENVELOPE_MARKER = "__OVERTCMS_RAW_ENVELOPE_OBJECT__";

const BARE_RAW_DATA_RE = /(:\s*|[[,]\s*)\{\{\s*data\s*\}\}(\s*[,}\]])/g;
const BARE_RAW_ENVELOPE_RE = /(:\s*|[[,]\s*)\{\{\s*envelope\s*\}\}(\s*[,}\]])/g;
const PLACEHOLDER_RE = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;

const SAMPLE_ENVELOPE: Record<string, unknown> = {
  event: "entry.published",
  siteId: "0193a8b0-0000-7000-8000-000000000001",
  resourceType: "entry",
  resourceId: "0193a8b2-1c4f-7e20-9a11-000000000099",
  timestamp: "2026-12-12T00:30:00Z",
  data: {
    postType: "posts",
    slug: "hello-overtcms",
    locale: "en",
    status: "published",
    version: 2,
    publicUrl: "https://example.com/blog/hello-overtcms",
  },
};

const SAMPLE_ENVELOPE_JSON = JSON.stringify(SAMPLE_ENVELOPE, null, 2);

const TEMPLATE_VARIABLES: { token: string; label: string; rawObject?: boolean }[] = [
  { token: "{{event}}", label: "event" },
  { token: "{{data.slug}}", label: "data.slug" },
  { token: "{{data.postType}}", label: "data.postType" },
  { token: "{{data.publicUrl}}", label: "data.publicUrl" },
  { token: "{{data.status}}", label: "data.status" },
  { token: "{{data.locale}}", label: "data.locale" },
  { token: "{{siteId}}", label: "siteId" },
  { token: "{{resourceType}}", label: "resourceType" },
  { token: "{{resourceId}}", label: "resourceId" },
  { token: "{{timestamp}}", label: "timestamp" },
  { token: "{{data}}", label: "data (object)", rawObject: true },
  { token: "{{envelope}}", label: "envelope (object)", rawObject: true },
];

function prepareTemplateJSON(tpl: string): string {
  let out = tpl;
  for (let i = 0; i < 16; i += 1) {
    const next = out
      .replace(BARE_RAW_DATA_RE, `$1"${RAW_DATA_MARKER}"$2`)
      .replace(BARE_RAW_ENVELOPE_RE, `$1"${RAW_ENVELOPE_MARKER}"$2`);
    if (next === out) break;
    out = next;
  }
  return out;
}

function restoreRawObjectTokens(prettyJson: string): string {
  return prettyJson
    .replaceAll(`"${RAW_DATA_MARKER}"`, "{{data}}")
    .replaceAll(`"${RAW_ENVELOPE_MARKER}"`, "{{envelope}}");
}

function lookupPath(obj: Record<string, unknown>, path: string): unknown {
  const parts = path.split(".");
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur && typeof cur === "object" && !Array.isArray(cur) && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return cur;
}

function interpolateAST(node: unknown, env: Record<string, unknown>): unknown {
  if (typeof node === "string") {
    const trimmed = node.trim();
    if (trimmed === RAW_DATA_MARKER || /^\{\{\s*data\s*\}\}$/.test(trimmed)) {
      return env.data ?? {};
    }
    if (trimmed === RAW_ENVELOPE_MARKER || /^\{\{\s*envelope\s*\}\}$/.test(trimmed)) {
      return env;
    }
    return node.replace(PLACEHOLDER_RE, (_m, path: string) => {
      const val = lookupPath(env, path);
      if (val === undefined || val === null) return "";
      if (typeof val === "object") return JSON.stringify(val);
      return String(val);
    });
  }
  if (Array.isArray(node)) {
    return node.map((item) => interpolateAST(item, env));
  }
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      out[k] = interpolateAST(v, env);
    }
    return out;
  }
  return node;
}

export interface PayloadValidationResult {
  valid: boolean;
  error?: string;
  parsed?: unknown;
}

export function validatePayloadTemplate(raw: string): PayloadValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true };
  if (trimmed.length > 32 * 1024) {
    return { valid: false, error: "Template exceeds the 32 KB limit." };
  }
  try {
    const parsed = JSON.parse(prepareTemplateJSON(trimmed)) as unknown;
    if (parsed === null || typeof parsed !== "object") {
      return { valid: false, error: "Root value must be a JSON object ({...}) or array ([...])." };
    }
    return { valid: true, parsed };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid JSON syntax";
    return { valid: false, error: msg };
  }
}

export function WebhookPayloadEditor({
  value,
  onChange,
  mode,
  onModeChange,
}: {
  value: string;
  onChange: (next: string) => void;
  mode: "default" | "custom";
  onModeChange: (next: "default" | "custom") => void;
}) {
  const [editorTab, setEditorTab] = useState<"template" | "preview">("template");
  const [showDefaultPreview, setShowDefaultPreview] = useState(false);
  const [copiedPreview, setCopiedPreview] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const validation = useMemo(() => validatePayloadTemplate(value), [value]);

  const renderedPreview = useMemo(() => {
    if (!value.trim()) return SAMPLE_ENVELOPE_JSON;
    if (!validation.valid || validation.parsed === undefined) return "";
    try {
      const rendered = interpolateAST(validation.parsed, SAMPLE_ENVELOPE);
      return JSON.stringify(rendered, null, 2);
    } catch {
      return "";
    }
  }, [value, validation]);

  const handleFormat = () => {
    if (!value.trim()) return;
    const res = validatePayloadTemplate(value);
    if (!res.valid || res.parsed === undefined) return;
    const formatted = restoreRawObjectTokens(JSON.stringify(res.parsed, null, 2));
    onChange(formatted);
  };

  const handleInsertVariable = (token: string) => {
    if (editorTab !== "template") setEditorTab("template");
    const el = textareaRef.current;
    if (!el) {
      onChange(value ? `${value}${token}` : token);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const next = `${value.slice(0, start)}${token}${value.slice(end)}`;
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + token.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const handleCopyPreview = () => {
    const text = mode === "default" ? SAMPLE_ENVELOPE_JSON : renderedPreview;
    if (!text) return;
    void navigator.clipboard?.writeText(text);
    setCopiedPreview(true);
    window.setTimeout(() => setCopiedPreview(false), 1500);
  };

  const switchToCustom = () => {
    onModeChange("custom");
    if (!value.trim()) {
      onChange(
        JSON.stringify(
          {
            event: "{{event}}",
            slug: "{{data.slug}}",
            url: "{{data.publicUrl}}",
          },
          null,
          2,
        ),
      );
    }
  };

  const switchToDefault = () => {
    onModeChange("default");
    onChange("");
    setEditorTab("template");
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <label
            htmlFor={mode === "custom" ? "webhook-payload-template" : undefined}
            className="text-sm font-medium text-foreground"
          >
            Payload body
          </label>
          <p className="text-xs text-muted-foreground">
            {mode === "default"
              ? "Standard signed OvertCMS JSON envelope."
              : "Custom JSON body rendered with safe AST interpolation."}
          </p>
        </div>

        <div
          role="group"
          aria-label="Payload body mode"
          className="inline-flex items-center rounded-md border border-border bg-muted/60 p-0.5"
        >
          <button
            type="button"
            aria-pressed={mode === "default"}
            onClick={switchToDefault}
            className={cn(
              "rounded px-2.5 py-1 text-xs font-medium transition-colors",
              mode === "default"
                ? "bg-segment-active text-foreground shadow-segment"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Default envelope
          </button>
          <button
            type="button"
            aria-pressed={mode === "custom"}
            onClick={switchToCustom}
            className={cn(
              "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors",
              mode === "custom"
                ? "bg-segment-active text-foreground shadow-segment"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Braces className="h-3 w-3" />
            Custom JSON
          </button>
        </div>
      </div>

      {mode === "default" ? (
        <div className="overflow-hidden rounded-lg border border-border bg-muted/30">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />
              <span>
                Ideal for Cloudflare, Vercel, Netlify, Zapier, Make, n8n, and custom backends.
              </span>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="xs"
                variant="ghost-muted"
                onClick={() => setShowDefaultPreview((prev) => !prev)}
              >
                <Eye className="h-3 w-3" />
                {showDefaultPreview ? "Hide schema" : "View schema"}
              </Button>
              <Button type="button" size="xs" variant="outline" onClick={switchToCustom}>
                Customize JSON
              </Button>
            </div>
          </div>

          {showDefaultPreview ? (
            <div className="border-t border-border bg-card/80">
              <div className="flex items-center justify-between border-b border-border/60 px-3 py-1.5">
                <span className="font-mono text-2xs text-muted-foreground">Example payload (entry.published)</span>
                <Button type="button" size="xs" variant="ghost-muted" onClick={handleCopyPreview}>
                  {copiedPreview ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
                  {copiedPreview ? "Copied" : "Copy"}
                </Button>
              </div>
              <pre className="max-h-52 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-foreground">
                {SAMPLE_ENVELOPE_JSON}
              </pre>
            </div>
          ) : null}
        </div>
      ) : (
        <div
          className={cn(
            "overflow-hidden rounded-lg border bg-card transition-colors",
            value.trim() && !validation.valid ? "border-destructive/60" : "border-border",
          )}
        >
          {/* Editor top bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-2">
            <div className="inline-flex items-center rounded-md border border-border/80 bg-background/60 p-0.5">
              <button
                type="button"
                aria-pressed={editorTab === "template"}
                onClick={() => setEditorTab("template")}
                className={cn(
                  "rounded px-2 py-0.5 text-2xs font-medium transition-colors",
                  editorTab === "template"
                    ? "bg-segment-active text-foreground shadow-segment"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                JSON Template
              </button>
              <button
                type="button"
                aria-pressed={editorTab === "preview"}
                onClick={() => setEditorTab("preview")}
                className={cn(
                  "inline-flex items-center gap-1 rounded px-2 py-0.5 text-2xs font-medium transition-colors",
                  editorTab === "preview"
                    ? "bg-segment-active text-foreground shadow-segment"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Eye className="h-3 w-3" />
                Live Preview
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {value.trim() ? (
                validation.valid ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-success/25 bg-success/10 px-2 py-0.5 text-2xs font-medium text-success">
                    <CheckCircle2 className="h-3 w-3" />
                    Valid JSON
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-destructive/25 bg-destructive/10 px-2 py-0.5 text-2xs font-medium text-destructive">
                    <AlertCircle className="h-3 w-3" />
                    Invalid JSON
                  </span>
                )
              ) : null}

              {editorTab === "template" ? (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost-muted"
                  disabled={!value.trim() || !validation.valid}
                  onClick={handleFormat}
                  title="Format JSON with 2-space indentation"
                >
                  <Sparkles className="h-3 w-3" />
                  Format
                </Button>
              ) : (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost-muted"
                  disabled={!renderedPreview}
                  onClick={handleCopyPreview}
                >
                  {copiedPreview ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
                  {copiedPreview ? "Copied" : "Copy"}
                </Button>
              )}

              <Button
                type="button"
                size="xs"
                variant="ghost-muted"
                onClick={switchToDefault}
                title="Reset to default OvertCMS envelope"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </Button>
            </div>
          </div>

          {/* Clickable variable insertion bar (Template mode) */}
          {editorTab === "template" ? (
            <div className="flex flex-wrap items-center gap-1 border-b border-border/70 bg-muted/20 px-3 py-2">
              <span className="mr-1 text-2xs font-medium text-muted-foreground">Insert:</span>
              {TEMPLATE_VARIABLES.map((v) => (
                <button
                  key={v.token}
                  type="button"
                  onClick={() => handleInsertVariable(v.token)}
                  title={`Insert ${v.token} at cursor`}
                  className={cn(
                    "rounded border px-1.5 py-0.5 font-mono text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                    v.rawObject
                      ? "border-brand/25 bg-brand/[0.06] text-brand hover:bg-brand/15"
                      : "border-border/80 bg-background text-foreground/90 hover:border-border-strong hover:bg-muted",
                  )}
                >
                  {v.token}
                </button>
              ))}
            </div>
          ) : null}

          {/* Code editor or live AST-rendered preview */}
          {editorTab === "template" ? (
            <textarea
              ref={textareaRef}
              id="webhook-payload-template"
              aria-label="Custom JSON body"
              rows={8}
              spellCheck={false}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Tab") {
                  e.preventDefault();
                  const el = e.currentTarget;
                  const start = el.selectionStart;
                  const end = el.selectionEnd;
                  const next = `${value.slice(0, start)}  ${value.slice(end)}`;
                  onChange(next);
                  requestAnimationFrame(() => {
                    el.setSelectionRange(start + 2, start + 2);
                  });
                }
              }}
              placeholder={'{\n  "event_type": "cms_publish",\n  "client_payload": {\n    "slug": "{{data.slug}}"\n  }\n}'}
              className="block w-full resize-y bg-field px-3.5 py-3 font-mono text-xs leading-relaxed text-foreground placeholder:text-faint focus:outline-none"
            />
          ) : validation.valid ? (
            <pre className="max-h-64 min-h-[160px] overflow-auto bg-field px-3.5 py-3 font-mono text-xs leading-relaxed text-foreground">
              {renderedPreview}
            </pre>
          ) : (
            <div className="flex min-h-[160px] flex-col items-center justify-center gap-1.5 bg-field px-4 py-6 text-center">
              <AlertCircle className="h-5 w-5 text-destructive" />
              <p className="text-xs font-medium text-foreground">Fix JSON syntax to preview rendered payload</p>
              <p className="max-w-md font-mono text-[11px] text-destructive">{validation.error}</p>
            </div>
          )}

          {/* Bottom status bar */}
          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-2 border-t px-3 py-1.5 text-2xs",
              value.trim() && !validation.valid
                ? "border-destructive/30 bg-destructive/[0.06] text-destructive"
                : "border-border/70 bg-muted/25 text-muted-foreground",
            )}
          >
            {value.trim() && !validation.valid ? (
              <span className="font-mono">{validation.error}</span>
            ) : (
              <span>
                Values are automatically JSON-escaped. <code className="font-mono">X-OvertCMS-Signature</code> signs
                the rendered body.
              </span>
            )}
            <span className="font-mono tabular-nums text-faint">
              {new Blob([value]).size.toLocaleString()} / 32,768 B
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
