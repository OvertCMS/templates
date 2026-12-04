import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ExternalLink, Eye, Loader2, RefreshCw, Settings2 } from "lucide-react";
import { deliveryApi, entriesApi } from "@/api/endpoints";
import type { DeliveryEntry, Entry } from "@/api/types";
import { FormErrorBanner } from "@/components/FormErrorBanner";
import { CodeBlock } from "@/components/patterns/code-block";
import { CopyButton } from "@/components/patterns/copy-button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buildPreviewUrl, isAbsoluteHttpUrl } from "@/lib/public-url";
import { cn, formatRelativeDate } from "@/lib/utils";

/** Default lifetime of a minted preview token (Core's default is also 30 minutes). */
export const DEFAULT_PREVIEW_TTL_SECONDS = 1800;

const TTL_OPTIONS = [
  { value: "300", label: "5 minutes" },
  { value: "1800", label: "30 minutes" },
  { value: "3600", label: "1 hour" },
  { value: "86400", label: "24 hours" },
];

interface PreviewTokenDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  siteSlug: string;
  postTypeSlug: string;
  /** Model display name, used in the setup note. */
  postTypeName?: string;
  isSingleton: boolean;
  entry: Entry;
  /** The entry's public page for the current site URL (see `entryPublicUrl`). */
  publicUrl: string;
  hasSiteBaseUrl: boolean;
  hasUrlTemplate: boolean;
}

/**
 * Draft preview, writers first: a ready-to-share link to the entry's page on the website
 * (`?preview=<token>`), or a short setup note when the site URL / URL pattern is missing.
 * Tokens, cURL and the raw Delivery payload live under a collapsed "Developer details";
 * the payload is only fetched when that section is opened.
 */
export function PreviewTokenDialog({
  open,
  onOpenChange,
  siteSlug,
  postTypeSlug,
  postTypeName,
  isSingleton,
  entry,
  publicUrl,
  hasSiteBaseUrl,
  hasUrlTemplate,
}: PreviewTokenDialogProps) {
  const [ttlSeconds, setTtlSeconds] = useState(String(DEFAULT_PREVIEW_TTL_SECONDS));
  const [minting, setMinting] = useState(false);
  const [tokenInfo, setTokenInfo] = useState<{ token: string; expiresAt: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [devOpen, setDevOpen] = useState(false);
  const [payload, setPayload] = useState<DeliveryEntry | null>(null);
  const [loadingPayload, setLoadingPayload] = useState(false);
  const [payloadError, setPayloadError] = useState<unknown>(null);
  const requestId = useRef(0);

  const canLinkToSite = isAbsoluteHttpUrl(publicUrl);
  const previewUrl = canLinkToSite && tokenInfo ? buildPreviewUrl(publicUrl, tokenInfo.token) : "";

  const deliveryPath = isSingleton
    ? `/delivery/v1/singletons/${encodeURIComponent(postTypeSlug)}${entry.locale ? `?locale=${encodeURIComponent(entry.locale)}` : ""}`
    : `/delivery/v1/${encodeURIComponent(postTypeSlug)}/${encodeURIComponent(entry.slug || entry.id)}${entry.locale ? `?locale=${encodeURIComponent(entry.locale)}` : ""}`;
  const deliveryUrl = `${window.location.origin}${deliveryPath}`;

  const loadPayload = async (token: string) => {
    setLoadingPayload(true);
    setPayloadError(null);
    try {
      const res = isSingleton
        ? await deliveryApi.previewSingleton(postTypeSlug, token, entry.locale)
        : await deliveryApi.previewEntry(postTypeSlug, entry.slug || entry.id, token, entry.locale);
      setPayload(res.entry);
    } catch (err) {
      setPayloadError(err);
    } finally {
      setLoadingPayload(false);
    }
  };

  const mint = async (ttl: number, { withPayload }: { withPayload: boolean }) => {
    const id = ++requestId.current;
    setMinting(true);
    setError(null);
    setPayload(null);
    try {
      const minted = await entriesApi.createPreviewToken(siteSlug, postTypeSlug, entry.id, ttl);
      if (id !== requestId.current) return;
      setTokenInfo({ token: minted.token, expiresAt: minted.expiresAt });
      if (withPayload) void loadPayload(minted.token);
    } catch (err) {
      if (id === requestId.current) setError(err);
    } finally {
      if (id === requestId.current) setMinting(false);
    }
  };

  // Mint a link when the dialog opens; the raw payload waits until Developer details is opened.
  useEffect(() => {
    if (!open) {
      requestId.current += 1;
      setTokenInfo(null);
      setPayload(null);
      setPayloadError(null);
      setError(null);
      setDevOpen(false);
      setMinting(false);
      return;
    }
    void mint(Number(ttlSeconds) || DEFAULT_PREVIEW_TTL_SECONDS, { withPayload: false });
    // Re-mint only when the dialog (re)opens or the entry changes (not on every TTL pick).
  }, [open, entry.id]);

  const regenerate = () => void mint(Number(ttlSeconds) || DEFAULT_PREVIEW_TTL_SECONDS, { withPayload: devOpen });

  const onDevOpenChange = (next: boolean) => {
    setDevOpen(next);
    if (next && tokenInfo && !payload && !loadingPayload) void loadPayload(tokenInfo.token);
  };

  const curlSnippet = tokenInfo ? `curl -s "${deliveryUrl}" \\\n  -H "X-Preview-Token: ${tokenInfo.token}"` : "";
  const modelLabel = postTypeName || postTypeSlug;

  const expiryControls = (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor="preview-ttl-select">Link expires after</Label>
        {tokenInfo ? (
          <Badge variant="neutral" dot>
            Expires {formatRelativeDate(tokenInfo.expiresAt)}
          </Badge>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Select value={ttlSeconds} onValueChange={setTtlSeconds}>
          <SelectTrigger id="preview-ttl-select" className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TTL_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="button" variant="outline" disabled={minting} onClick={regenerate}>
          <RefreshCw className={cn(minting && "animate-spin")} />
          Regenerate link
        </Button>
      </div>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Eye className="h-4 w-4 text-muted-foreground" />
            Preview
          </DialogTitle>
          <DialogDescription>
            {canLinkToSite
              ? "Share a private link to this draft on your website."
              : "See this draft on your website before it goes live."}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-5">
          <FormErrorBanner error={error} title="Couldn't create a preview link" />

          {canLinkToSite ? (
            <section className="space-y-3" aria-label="Share preview">
              <div className="space-y-1.5">
                <Label htmlFor="preview-link">Preview link</Label>
                <div className="flex h-9 items-center gap-2 rounded-md border border-input bg-field pl-3 pr-1 shadow-xs">
                  {previewUrl ? (
                    <input
                      id="preview-link"
                      readOnly
                      value={previewUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      className="min-w-0 flex-1 truncate bg-transparent font-mono text-xs text-foreground outline-none"
                    />
                  ) : (
                    <span id="preview-link" className="flex flex-1 items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Creating link…
                    </span>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button asChild>
                  <a
                    href={previewUrl || undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-disabled={!previewUrl || undefined}
                    onClick={(e) => {
                      if (!previewUrl) e.preventDefault();
                    }}
                  >
                    <ExternalLink />
                    Open preview
                  </a>
                </Button>
                <CopyButton
                  value={previewUrl}
                  variant="outline"
                  size="default"
                  disabled={!previewUrl}
                  label="Copy preview link"
                  toastMessage="Preview link copied"
                >
                  Copy link
                </CopyButton>
              </div>
              <p className="text-xs text-muted-foreground">
                Shows the latest saved draft. Anyone with the link can view it until it expires.
              </p>
              <div className="border-t border-border pt-4">{expiryControls}</div>
            </section>
          ) : (
            <Alert>
              <Settings2 />
              <AlertTitle>Website preview isn't set up yet</AlertTitle>
              <AlertDescription>
                <p>To open drafts on your website in one click:</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  {!hasSiteBaseUrl ? (
                    <li>
                      Add your <span className="font-medium text-foreground">Public Website URL</span> in{" "}
                      <Link to="/settings" className="font-medium text-foreground underline underline-offset-4">
                        Site Settings
                      </Link>
                      .
                    </li>
                  ) : null}
                  {!hasUrlTemplate ? (
                    <li>
                      Give the{" "}
                      <Link
                        to={`/schema?model=${encodeURIComponent(postTypeSlug)}`}
                        className="font-medium text-foreground underline underline-offset-4"
                      >
                        {modelLabel}
                      </Link>{" "}
                      content model a URL pattern, like <code className="code-chip">/blog/{"{slug}"}</code>.
                    </li>
                  ) : null}
                </ul>
              </AlertDescription>
            </Alert>
          )}

          <Collapsible open={devOpen} onOpenChange={onDevOpenChange} className="rounded-lg border border-border">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 rounded-lg px-4 py-3 text-left outline-none hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring/60"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-foreground">Developer details</span>
                  <span className="block text-xs text-muted-foreground">Preview token, API request and raw draft JSON</span>
                </span>
                <ChevronDown
                  className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", devOpen && "rotate-180")}
                />
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-4 border-t border-border px-4 pb-4 pt-4">
              {!canLinkToSite ? expiryControls : null}

              {tokenInfo ? (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-medium text-muted-foreground">Preview token</h3>
                  <CodeBlock code={tokenInfo.token} copyLabel="Copy token" wrap maxHeight="6rem" />
                  <p className="text-xs text-muted-foreground">
                    Frontends read <code className="code-chip">?preview</code> and send it to the Delivery API as the{" "}
                    <code className="code-chip">X-Preview-Token</code> header.
                  </p>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <h3 className="text-xs font-medium text-muted-foreground">Delivery endpoint</h3>
                <div className="flex min-w-0 items-center gap-1 rounded-md bg-muted/40 py-1 pl-3 pr-1">
                  <code className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">GET {deliveryPath}</code>
                  <CopyButton value={deliveryUrl} label="Copy delivery URL" size="icon-xs" />
                </div>
              </div>

              {curlSnippet ? (
                <CodeBlock code={curlSnippet} language="sh" copyLabel="Copy cURL command" wrap title="cURL" />
              ) : null}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-medium text-muted-foreground">Draft JSON</h3>
                  <Button
                    type="button"
                    variant="ghost-muted"
                    size="xs"
                    disabled={!tokenInfo || loadingPayload}
                    onClick={() => tokenInfo && void loadPayload(tokenInfo.token)}
                  >
                    <RefreshCw className={cn(loadingPayload && "animate-spin")} />
                    Refresh
                  </Button>
                </div>
                <FormErrorBanner error={payloadError} title="Couldn't load the draft JSON" />
                {loadingPayload || (minting && devOpen) ? (
                  <div className="flex items-center justify-center gap-2 rounded-lg bg-muted/40 py-8 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading draft…
                  </div>
                ) : payload ? (
                  <CodeBlock
                    code={JSON.stringify(payload, null, 2)}
                    language="json"
                    copyLabel="Copy draft JSON"
                    maxHeight="18rem"
                  />
                ) : null}
              </div>
            </CollapsibleContent>
          </Collapsible>
        </DialogBody>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
