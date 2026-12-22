import { useMemo, useState, type ReactNode } from "react";
import { Check, Info, Webhook as WebhookIcon } from "lucide-react";

import { cn } from "@/lib/utils";

export type WebhookPresetCategory = "all" | "deploy" | "chat" | "automation";

export interface WebhookPresetHeader {
  key: string;
  value: string;
}

export interface WebhookPreset {
  id: string;
  label: string;
  /** Accessible button label when different from `label` (e.g. "GitHub repository_dispatch"). */
  ariaLabel?: string;
  subtitle: string;
  category: Exclude<WebhookPresetCategory, "all">;
  icon: (className?: string) => ReactNode;
  defaultName: string;
  urlPlaceholder: string;
  /** Optional prefilled URL template when the user hasn't typed a real endpoint yet. */
  urlTemplate?: string;
  events: string[];
  headers?: WebhookPresetHeader[];
  payloadTemplate?: string;
  hint: string;
}

export const DEPLOY_EVENTS = [
  "entry.published",
  "entry.unpublished",
  "entry.archived",
  "entry.trashed",
  "redirect.updated",
  "redirect.deleted",
  "site.visibility.updated",
];

export const DRAFT_WEBHOOK_EVENTS = ["entry.created", "entry.updated"] as const;

const DEPLOY_HOOK_HOST_PATTERNS = [
  "api.cloudflare.com",
  "api.vercel.com",
  "hooks.vercel.com",
  "api.netlify.com",
  "api.render.com",
  "api.github.com",
  "gitlab.com",
];

const EDITORIAL_EVENTS = ["entry.published", "entry.unpublished"];

/* -------------------------------------------------------------------------- */
/* Official Brand Logos (SVGL / Simple Icons, theme-aware inline SVG)         */
/* -------------------------------------------------------------------------- */

function CloudflareLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 256 116" className={className} aria-hidden="true">
      <path
        fill="#F4811F"
        d="M176.332 108.348c1.593-5.31 1.062-10.622-1.593-13.809-2.656-3.187-6.374-5.31-11.154-5.842L71.17 87.634c-.531 0-1.062-.53-1.593-.53-.531-.532-.531-1.063 0-1.594.531-1.062 1.062-1.594 2.124-1.594l92.946-1.062c11.154-.53 22.839-9.56 27.087-20.182l5.312-13.809c0-.532.531-1.063 0-1.594C191.203 20.182 166.772 0 138.091 0 111.535 0 88.697 16.995 80.73 40.896c-5.311-3.718-11.684-5.843-19.12-5.31-12.747 1.061-22.838 11.683-24.432 24.43-.531 3.187 0 6.374.532 9.56C16.996 70.107 0 87.103 0 108.348c0 2.124 0 3.718.531 5.842 0 1.063 1.062 1.594 1.594 1.594h170.489c1.062 0 2.125-.53 2.125-1.594l1.593-5.842Z"
      />
      <path
        fill="#FAAD3F"
        d="M205.544 48.863h-2.656c-.531 0-1.062.53-1.593 1.062l-3.718 12.747c-1.593 5.31-1.062 10.623 1.594 13.809 2.655 3.187 6.373 5.31 11.153 5.843l19.652 1.062c.53 0 1.062.53 1.593.53.53.532.53 1.063 0 1.594-.531 1.063-1.062 1.594-2.125 1.594l-20.182 1.062c-11.154.53-22.838 9.56-27.087 20.182l-1.063 4.78c-.531.532 0 1.594 1.063 1.594h70.108c1.062 0 1.593-.531 1.593-1.593 1.062-4.25 2.124-9.03 2.124-13.81 0-27.618-22.838-50.456-50.456-50.456"
      />
    </svg>
  );
}

function VercelLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 256 222" className={className} aria-hidden="true">
      <path fill="currentColor" d="m128 0 128 221.705H0z" />
    </svg>
  );
}

function NetlifyLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#00C7B7"
        d="m9.793 12.405 10.299 3.13c.347.106.561.053.775-.161l2.943-2.916a.616.616 0 0 0 0-.91l-2.943-2.915c-.214-.214-.428-.268-.776-.161l-10.298 3.13c-.428.133-.428.668 0 .802m-1.846 1.391L7.92 19.36c0 .562.107.855.374 1.123l3.29 3.316c.268.268.589.268.83 0l2.835-2.835c.268-.267.268-.562 0-.83l-6.607-6.606c-.294-.295-.695-.134-.695.267m0-3.585c-.027.402.401.562.696.268l6.607-6.607c.267-.268.267-.589 0-.83L12.415.18c-.24-.24-.562-.24-.83 0l-3.29 3.317c-.267.267-.374.481-.374.83zm-4.092 5.03c-.268.268-.562.268-.83 0L.19 12.405c-.267-.24-.267-.562 0-.83L3.025 8.74c.268-.267.562-.267.83 0l2.835 2.835c.267.268.267.589 0 .83z"
      />
    </svg>
  );
}

function GitHubLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 1024 1024" className={className} aria-hidden="true">
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M512 0C229.12 0 0 229.12 0 512c0 226.56 146.56 417.92 350.08 485.76 25.6 4.48 35.2-10.88 35.2-24.32 0-12.16-.64-52.48-.64-95.36-128.64 23.68-161.92-31.36-172.16-60.16-5.76-14.72-30.72-60.16-52.48-72.32-17.92-9.6-43.52-33.28-.64-33.92 40.32-.64 69.12 37.12 78.72 52.48 46.08 77.44 119.68 55.68 149.12 42.24 4.48-33.28 17.92-55.68 32.64-68.48-113.92-12.8-232.96-56.96-232.96-252.8 0-55.68 19.84-101.76 52.48-137.6-5.12-12.8-23.04-65.28 5.12-135.68 0 0 42.88-13.44 140.8 52.48 40.96-11.52 84.48-17.28 128-17.28s87.04 5.76 128 17.28c97.92-66.56 140.8-52.48 140.8-52.48 28.16 70.4 10.24 122.88 5.12 135.68 32.64 35.84 52.48 81.28 52.48 137.6 0 196.48-119.68 240-233.6 252.8 18.56 16 34.56 46.72 34.56 94.72 0 68.48-.64 123.52-.64 140.8 0 13.44 9.6 29.44 35.2 24.32C877.44 929.92 1024 737.92 1024 512 1024 229.12 794.88 0 512 0"
      />
    </svg>
  );
}

function GitLabLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <path
        d="m31.46 12.78-.04-.12-4.35-11.35A1.14 1.14 0 0 0 25.94.6c-.24 0-.47.1-.66.24-.19.15-.33.36-.39.6l-2.94 9h-11.9l-2.94-9A1.14 1.14 0 0 0 6.07.58a1.15 1.15 0 0 0-1.14.72L.58 12.68l-.05.11a8.1 8.1 0 0 0 2.68 9.34l.02.01.04.03 6.63 4.97 3.28 2.48 2 1.52a1.35 1.35 0 0 0 1.62 0l2-1.52 3.28-2.48 6.67-5h.02a8.09 8.09 0 0 0 2.7-9.36Z"
        fill="#E24329"
      />
      <path
        d="m31.46 12.78-.04-.12a14.75 14.75 0 0 0-5.86 2.64l-9.55 7.24 6.09 4.6 6.67-5h.02a8.09 8.09 0 0 0 2.67-9.36Z"
        fill="#FC6D26"
      />
      <path
        d="m9.9 27.14 3.28 2.48 2 1.52a1.35 1.35 0 0 0 1.62 0l2-1.52 3.28-2.48-6.1-4.6-6.07 4.6Z"
        fill="#FCA326"
      />
      <path
        d="M6.44 15.3a14.71 14.71 0 0 0-5.86-2.63l-.05.12a8.1 8.1 0 0 0 2.68 9.34l.02.01.04.03 6.63 4.97 6.1-4.6-9.56-7.24Z"
        fill="#FC6D26"
      />
    </svg>
  );
}

function RenderLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="206 194 400 400" fill="none" className={className} aria-hidden="true">
      <path
        fill="currentColor"
        d="M605.28 288.733c-.059-1.365-.178-2.7-.296-4.065-.03-.326-.03-.682-.09-1.009-.089-.83-.207-1.632-.326-2.462-.119-.861-.208-1.691-.327-2.522a30 30 0 0 0-.326-1.751c-.178-1.038-.356-2.106-.564-3.144-.178-.831-.386-1.632-.564-2.463-.178-.801-.356-1.572-.534-2.373-.208-.831-.475-1.632-.713-2.463a63 63 0 0 0-.653-2.284c-.267-.831-.564-1.662-.86-2.493l-.713-2.136c-.386-1.038-.801-2.047-1.187-3.056-.208-.504-.386-.979-.594-1.483a106 106 0 0 0-1.454-3.234c-.178-.386-.356-.801-.534-1.187-.475-1.009-1.01-1.988-1.514-2.967-.238-.445-.445-.89-.683-1.335-.593-1.098-1.246-2.195-1.87-3.263-.178-.297-.326-.594-.504-.89a78 78 0 0 0-2.137-3.323l-.446-.712a114 114 0 0 0-2.76-3.887 103 103 0 0 0-2.76-3.531c-.06-.089-.119-.178-.208-.267-18.344-22.222-46.037-36.344-77.054-36.374V194l-.089.059h.029c-8.607 0-16.978 1.098-24.962 3.145-4.779 1.217-9.439 2.819-13.921 4.688a118 118 0 0 0-4.423 1.988c-29.474 14.181-50.845 42.426-55.564 76.011h-.059c-2.078 14.39-6.501 28.008-12.793 40.528h.208c-21.906 43.435-66.903 73.252-118.906 73.252-23.211 0-44.998-5.933-63.994-16.347-2.226-1.217-4.927.386-4.927 2.907v13.44H206v199.583h199.7v-99.806h.207v-49.903c0-27.563 22.351-49.903 49.925-49.903h49.925c8.548 0 16.83-1.098 24.755-3.145a105 105 0 0 0 13.921-4.688 117 117 0 0 0 4.422-1.988c30.543-14.715 52.448-44.533 56.039-79.75.327-3.352.505-6.764.505-10.206 0-1.72-.03-3.441-.119-5.132"
      />
    </svg>
  );
}

function SlackLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 2447.6 2452.5" className={className} aria-hidden="true">
      <g clipRule="evenodd" fillRule="evenodd">
        <path
          d="m897.4 0c-135.3.1-244.8 109.9-244.7 245.2-.1 135.3 109.5 245.1 244.8 245.2h244.8v-245.1c.1-135.3-109.5-245.1-244.9-245.3.1 0 .1 0 0 0m0 654h-652.6c-135.3.1-244.9 109.9-244.8 245.2-.2 135.3 109.4 245.1 244.7 245.3h652.7c135.3-.1 244.9-109.9 244.8-245.2.1-135.4-109.5-245.2-244.8-245.3z"
          fill="#36c5f0"
        />
        <path
          d="m2447.6 899.2c.1-135.3-109.5-245.1-244.8-245.2-135.3.1-244.9 109.9-244.8 245.2v245.3h244.8c135.3-.1 244.9-109.9 244.8-245.3zm-652.7 0v-654c.1-135.2-109.4-245-244.7-245.2-135.3.1-244.9 109.9-244.8 245.2v654c-.2 135.3 109.4 245.1 244.7 245.3 135.3-.1 244.9-109.9 244.8-245.3z"
          fill="#2eb67d"
        />
        <path
          d="m1550.1 2452.5c135.3-.1 244.9-109.9 244.8-245.2.1-135.3-109.5-245.1-244.8-245.2h-244.8v245.2c-.1 135.2 109.5 245 244.8 245.2zm0-654.1h652.7c135.3-.1 244.9-109.9 244.8-245.2.2-135.3-109.4-245.1-244.7-245.3h-652.7c-135.3.1-244.9 109.9-244.8 245.2-.1 135.4 109.4 245.2 244.7 245.3z"
          fill="#ecb22e"
        />
        <path
          d="m0 1553.2c-.1 135.3 109.5 245.1 244.8 245.2 135.3-.1 244.9-109.9 244.8-245.2v-245.2h-244.8c-135.3.1-244.9 109.9-244.8 245.2zm652.7 0v654c-.2 135.3 109.4 245.1 244.7 245.3 135.3-.1 244.9-109.9 244.8-245.2v-653.9c.2-135.3-109.4-245.1-244.7-245.3-135.4 0-244.9 109.8-244.8 245.1 0 0 0 .1 0 0"
          fill="#e01e5a"
        />
      </g>
    </svg>
  );
}

function DiscordLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 256 199" className={className} aria-hidden="true">
      <path
        fill="#5865F2"
        d="M216.856 16.597A208.502 208.502 0 0 0 164.042 0c-2.275 4.113-4.933 9.645-6.766 14.046-19.692-2.961-39.203-2.961-58.533 0-1.832-4.4-4.55-9.933-6.846-14.046a207.809 207.809 0 0 0-52.855 16.638C5.618 67.147-3.443 116.4 1.087 164.956c22.169 16.555 43.653 26.612 64.775 33.193A161.094 161.094 0 0 0 79.735 175.3a136.413 136.413 0 0 1-21.846-10.632 108.636 108.636 0 0 0 5.356-4.237c42.122 19.702 87.89 19.702 129.51 0a131.66 131.66 0 0 0 5.355 4.237 136.07 136.07 0 0 1-21.886 10.653c4.006 8.02 8.638 15.67 13.873 22.848 21.142-6.58 42.646-16.637 64.815-33.213 5.316-56.288-9.08-105.09-38.056-148.36ZM85.474 135.095c-12.645 0-23.015-11.805-23.015-26.18s10.149-26.2 23.015-26.2c12.867 0 23.236 11.804 23.015 26.2.02 14.375-10.148 26.18-23.015 26.18Zm85.051 0c-12.645 0-23.014-11.805-23.014-26.18s10.148-26.2 23.014-26.2c12.867 0 23.236 11.804 23.015 26.2 0 14.375-10.148 26.18-23.015 26.18Z"
      />
    </svg>
  );
}

function TeamsLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="4 4 36 38" fill="none" className={className} aria-hidden="true">
      <path fill="#5059C9" d="M22 20h12a6 6 0 0 1 6 6v10a6 6 0 0 1-12 0V26a6 6 0 0 0-6-6Z" />
      <path fill="#7B83EB" d="M8 24a6 6 0 0 1 6-6h8a6 6 0 0 1 6 6v12a6 6 0 0 0 6 6H18c-5.523 0-10-4.477-10-10v-8Z" />
      <circle cx="33" cy="13" r="5" fill="#5059C9" />
      <circle cx="18" cy="10" r="6" fill="#7B83EB" />
      <rect width="16" height="16" x="4" y="23" fill="#4B53BC" rx="3.25" />
      <path fill="#fff" d="M15.48 28.105h-2.448v7.466h-2.065v-7.466H8.52V26.43h6.96v1.676Z" />
    </svg>
  );
}

function TelegramLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 256 256" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="wh-telegram-bg" x1="50%" x2="50%" y1="0%" y2="100%">
          <stop offset="0%" stopColor="#2AABEE" />
          <stop offset="100%" stopColor="#229ED9" />
        </linearGradient>
      </defs>
      <path
        fill="url(#wh-telegram-bg)"
        d="M128 0C94.06 0 61.48 13.494 37.5 37.49A128.038 128.038 0 0 0 0 128c0 33.934 13.5 66.514 37.5 90.51C61.48 242.506 94.06 256 128 256s66.52-13.494 90.5-37.49c24-23.996 37.5-56.576 37.5-90.51 0-33.934-13.5-66.514-37.5-90.51C194.52 13.494 161.94 0 128 0Z"
      />
      <path
        fill="#FFF"
        d="M57.94 126.648c37.32-16.256 62.2-26.974 74.64-32.152 35.56-14.786 42.94-17.354 47.76-17.441 1.06-.017 3.42.245 4.96 1.49 1.28 1.05 1.64 2.47 1.82 3.467.16.996.38 3.266.2 5.038-1.92 20.24-10.26 69.356-14.5 92.026-1.78 9.592-5.32 12.808-8.74 13.122-7.44.684-13.08-4.912-20.28-9.63-11.26-7.386-17.62-11.982-28.56-19.188-12.64-8.328-4.44-12.906 2.76-20.386 1.88-1.958 34.64-31.748 35.26-34.45.08-.338.16-1.598-.6-2.262-.74-.666-1.84-.438-2.64-.258-1.14.256-19.12 12.152-54 35.686-5.1 3.508-9.72 5.218-13.88 5.128-4.56-.098-13.36-2.584-19.9-4.708-8-2.606-14.38-3.984-13.82-8.41.28-2.304 3.46-4.662 9.52-7.072Z"
      />
    </svg>
  );
}

function ZapierLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#FF4F00"
        d="M4.157 0A4.151 4.151 0 0 0 0 4.161v15.678A4.151 4.151 0 0 0 4.157 24h15.682A4.152 4.152 0 0 0 24 19.839V4.161A4.152 4.152 0 0 0 19.839 0H4.157Zm10.61 8.761h.03a.577.577 0 0 1 .23.038.585.585 0 0 1 .201.124.63.63 0 0 1 .162.431.612.612 0 0 1-.162.435.58.58 0 0 1-.201.128.58.58 0 0 1-.23.042.529.529 0 0 1-.235-.042.585.585 0 0 1-.332-.328.559.559 0 0 1-.038-.235.613.613 0 0 1 .17-.431.59.59 0 0 1 .405-.162Zm2.853 1.572c.03.004.061.004.095.004.325-.011.646.064.937.219.238.144.431.355.552.609.128.279.189.582.185.888v.193a2 2 0 0 1 0 .219h-2.498c.003.227.075.45.204.642a.78.78 0 0 0 .646.265.714.714 0 0 0 .484-.136.642.642 0 0 0 .23-.318l.915.257a1.398 1.398 0 0 1-.28.537c-.14.159-.321.284-.521.355a2.234 2.234 0 0 1-.836.136 1.923 1.923 0 0 1-1.001-.245 1.618 1.618 0 0 1-.665-.703 2.221 2.221 0 0 1-.227-1.036 1.95 1.95 0 0 1 .48-1.398 1.9 1.9 0 0 1 1.3-.488Zm-9.607.023c.162.004.325.026.48.079.207.065.4.174.563.314.26.302.393.692.366 1.088v2.276H8.53l-.109-.711h-.065c-.064.163-.155.31-.272.439a1.122 1.122 0 0 1-.374.264 1.023 1.023 0 0 1-.453.083 1.334 1.334 0 0 1-.866-.264.965.965 0 0 1-.329-.801.993.993 0 0 1 .076-.431 1.02 1.02 0 0 1 .242-.363 1.478 1.478 0 0 1 1.043-.303h.952v-.181a.696.696 0 0 0-.136-.454.553.553 0 0 0-.438-.154.695.695 0 0 0-.378.086.48.48 0 0 0-.193.254l-.99-.144a1.26 1.26 0 0 1 .257-.563c.14-.174.321-.302.533-.378.261-.091.54-.136.82-.129.053-.003.106-.007.163-.007Zm4.384.007c.174 0 .347.038.506.114.182.083.34.211.458.374.257.423.377.911.351 1.406a2.53 2.53 0 0 1-.355 1.448 1.148 1.148 0 0 1-1.009.517c-.204 0-.401-.045-.582-.136a1.052 1.052 0 0 1-.48-.457 1.298 1.298 0 0 1-.114-.234h-.045l.004 1.784h-1.059v-4.713h.904l.117.805h.057c.068-.208.177-.401.328-.56a1.129 1.129 0 0 1 .843-.344h.076v-.004Zm7.559.084h.903l.113.805h.053a1.37 1.37 0 0 1 .235-.484.813.813 0 0 1 .313-.242.82.82 0 0 1 .39-.076h.234v1.051h-.401a.662.662 0 0 0-.313.008.623.623 0 0 0-.272.155.663.663 0 0 0-.174.26.683.683 0 0 0-.027.314v1.875h-1.054v-3.666Zm-17.515.003h3.262v.896L3.73 13.104l.034.113h1.973l.042.9H2.4v-.9l1.931-1.754-.045-.117H2.441v-.896Zm11.815 0h1.055v3.659h-1.055V10.45Zm3.443.684.019.016a.69.69 0 0 0-.351.045.756.756 0 0 0-.287.204c-.11.155-.174.336-.189.522h1.545c-.034-.526-.257-.787-.74-.787h.003Zm-5.718.163c-.026 0-.057 0-.083.004a.78.78 0 0 0-.31.053.746.746 0 0 0-.257.189 1.016 1.016 0 0 0-.204.695v.064c-.015.257.057.507.204.711a.634.634 0 0 0 .253.196.638.638 0 0 0 .314.061.644.644 0 0 0 .578-.265c.14-.223.204-.48.189-.74a1.216 1.216 0 0 0-.181-.711.677.677 0 0 0-.503-.257Zm-4.509 1.266a.464.464 0 0 0-.268.102.373.373 0 0 0-.114.276c0 .053.008.106.027.155a.375.375 0 0 0 .087.132.576.576 0 0 0 .397.11v.004a.863.863 0 0 0 .563-.182.573.573 0 0 0 .211-.457v-.14h-.903Z"
      />
    </svg>
  );
}

function MakeLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#6D00CC"
        d="M13.38 3.498c-.27 0-.511.19-.566.465L9.85 18.986a.578.578 0 0 0 .453.678l4.095.826a.58.58 0 0 0 .682-.455l2.963-15.021a.578.578 0 0 0-.453-.678l-4.096-.826a.589.589 0 0 0-.113-.012zm-5.876.098a.576.576 0 0 0-.516.318L.062 17.697a.575.575 0 0 0 .256.774l3.733 1.877a.578.578 0 0 0 .775-.258l6.926-13.781a.577.577 0 0 0-.256-.776L7.762 3.658a.571.571 0 0 0-.258-.062zm11.74.115a.576.576 0 0 0-.576.576v15.426c0 .318.258.578.576.578h4.178a.58.58 0 0 0 .578-.578V4.287a.578.578 0 0 0-.578-.576Z"
      />
    </svg>
  );
}

function N8nLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 228 120" className={className} aria-hidden="true">
      <path
        fill="#EA4B71"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M204 48C192.817 48 183.42 40.3514 180.756 30H153.248C147.382 30 142.376 34.241 141.412 40.0272L140.425 45.9456C139.489 51.5648 136.646 56.4554 132.626 60C136.646 63.5446 139.489 68.4352 140.425 74.0544L141.412 79.9728C142.376 85.759 147.382 90 153.248 90H156.756C159.42 79.6486 168.817 72 180 72C193.255 72 204 82.7452 204 96C204 109.255 193.255 120 180 120C168.817 120 159.42 112.351 156.756 102H153.248C141.516 102 131.504 93.5181 129.575 81.9456L128.588 76.0272C127.624 70.241 122.618 66 116.752 66H107.244C104.58 76.3514 95.183 84 84 84C72.817 84 63.4204 76.3514 60.7561 66H47.2439C44.5796 76.3514 35.183 84 24 84C10.7452 84 0 73.2548 0 60C0 46.7452 10.7452 36 24 36C35.183 36 44.5796 43.6486 47.2439 54H60.7561C63.4204 43.6486 72.817 36 84 36C95.183 36 104.58 43.6486 107.244 54H116.752C122.618 54 127.624 49.759 128.588 43.9728L129.575 38.0544C131.504 26.4819 141.516 18 153.248 18L180.756 18C183.42 7.64864 192.817 0 204 0C217.255 0 228 10.7452 228 24C228 37.2548 217.255 48 204 48ZM204 36C210.627 36 216 30.6274 216 24C216 17.3726 210.627 12 204 12C197.373 12 192 17.3726 192 24C192 30.6274 197.373 36 204 36ZM24 72C30.6274 72 36 66.6274 36 60C36 53.3726 30.6274 48 24 48C17.3726 48 12 53.3726 12 60C12 66.6274 17.3726 72 24 72ZM96 60C96 66.6274 90.6274 72 84 72C77.3726 72 72 66.6274 72 60C72 53.3726 77.3726 48 84 48C90.6274 48 96 53.3726 96 60ZM192 96C192 102.627 186.627 108 180 108C173.373 108 168 102.627 168 96C168 89.3726 173.373 84 180 84C186.627 84 192 89.3726 192 96Z"
      />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Curated Webhook Presets                                                    */
/* -------------------------------------------------------------------------- */

export const WEBHOOK_PRESETS: WebhookPreset[] = [
  // Deploy & CI
  {
    id: "cloudflare",
    label: "Cloudflare",
    subtitle: "Pages / Workers hook",
    category: "deploy",
    icon: (cls) => <CloudflareLogo className={cls} />,
    defaultName: "Cloudflare Auto-Rebuild",
    urlPlaceholder: "https://api.cloudflare.com/client/v4/workers/builds/...",
    events: DEPLOY_EVENTS,
    hint: "Paste your Cloudflare Deploy Hook URL. No custom headers, custom JSON body, or signing secret required.",
  },
  {
    id: "vercel",
    label: "Vercel",
    subtitle: "Deploy hook",
    category: "deploy",
    icon: (cls) => <VercelLogo className={cls} />,
    defaultName: "Vercel Production Deploy",
    urlPlaceholder: "https://api.vercel.com/v1/integrations/deploy/prj_.../token",
    events: DEPLOY_EVENTS,
    hint: "Create a Deploy Hook in Vercel Project Settings → Git → Deploy Hooks and paste the URL above.",
  },
  {
    id: "netlify",
    label: "Netlify",
    subtitle: "Build hook",
    category: "deploy",
    icon: (cls) => <NetlifyLogo className={cls} />,
    defaultName: "Netlify Site Rebuild",
    urlPlaceholder: "https://api.netlify.com/build_hooks/...",
    events: DEPLOY_EVENTS,
    hint: "Create a Build Hook in Netlify Site Configuration → Build & deploy → Build hooks.",
  },
  {
    id: "github_repo_dispatch",
    label: "GitHub",
    ariaLabel: "GitHub repository_dispatch",
    subtitle: "Repository dispatch",
    category: "deploy",
    icon: (cls) => <GitHubLogo className={cls} />,
    defaultName: "GitHub Actions Deploy",
    urlPlaceholder: "https://api.github.com/repos/OWNER/REPO/dispatches",
    urlTemplate: "https://api.github.com/repos/OWNER/REPO/dispatches",
    events: EDITORIAL_EVENTS,
    headers: [
      { key: "Authorization", value: "Bearer ghp_..." },
      { key: "Accept", value: "application/vnd.github+json" },
      { key: "X-GitHub-Api-Version", value: "2022-11-28" },
    ],
    payloadTemplate: JSON.stringify(
      {
        event_type: "cms_publish",
        client_payload: {
          event: "{{event}}",
          siteId: "{{siteId}}",
          resourceId: "{{resourceId}}",
          slug: "{{data.slug}}",
          postType: "{{data.postType}}",
        },
      },
      null,
      2,
    ),
    hint: "Replace OWNER/REPO in the URL and add a GitHub token with contents:write scope.",
  },
  {
    id: "github_workflow",
    label: "GitHub Workflow",
    ariaLabel: "GitHub workflow_dispatch",
    subtitle: "Workflow dispatch",
    category: "deploy",
    icon: (cls) => <GitHubLogo className={cls} />,
    defaultName: "GitHub Workflow Dispatch",
    urlPlaceholder: "https://api.github.com/repos/OWNER/REPO/actions/workflows/deploy.yml/dispatches",
    urlTemplate: "https://api.github.com/repos/OWNER/REPO/actions/workflows/deploy.yml/dispatches",
    events: EDITORIAL_EVENTS,
    headers: [
      { key: "Authorization", value: "Bearer ghp_..." },
      { key: "Accept", value: "application/vnd.github+json" },
      { key: "X-GitHub-Api-Version", value: "2022-11-28" },
    ],
    payloadTemplate: JSON.stringify(
      {
        ref: "main",
        inputs: {
          event: "{{event}}",
          slug: "{{data.slug}}",
        },
      },
      null,
      2,
    ),
    hint: "Triggers a GitHub Actions workflow on the specified branch. Requires actions:write scope.",
  },
  {
    id: "gitlab_trigger",
    label: "GitLab",
    ariaLabel: "GitLab trigger",
    subtitle: "Pipeline trigger",
    category: "deploy",
    icon: (cls) => <GitLabLogo className={cls} />,
    defaultName: "GitLab Pipeline Trigger",
    urlPlaceholder: "https://gitlab.com/api/v4/projects/PROJECT_ID/trigger/pipeline",
    urlTemplate: "https://gitlab.com/api/v4/projects/PROJECT_ID/trigger/pipeline",
    events: EDITORIAL_EVENTS,
    payloadTemplate: JSON.stringify(
      {
        token: "glptt-...",
        ref: "main",
        variables: {
          OVERTCMS_EVENT: "{{event}}",
          OVERTCMS_SLUG: "{{data.slug}}",
        },
      },
      null,
      2,
    ),
    hint: "Replace PROJECT_ID in the URL and paste your GitLab Pipeline Trigger token inside the JSON body.",
  },
  {
    id: "render",
    label: "Render",
    subtitle: "Deploy hook",
    category: "deploy",
    icon: (cls) => <RenderLogo className={cls} />,
    defaultName: "Render Service Deploy",
    urlPlaceholder: "https://api.render.com/deploy/srv-...&key=...",
    events: DEPLOY_EVENTS,
    hint: "Copy the Deploy Hook URL from your Render service's Settings tab.",
  },

  // Notifications & Chat
  {
    id: "slack",
    label: "Slack",
    subtitle: "Incoming webhook",
    category: "chat",
    icon: (cls) => <SlackLogo className={cls} />,
    defaultName: "Slack Editorial Alerts",
    urlPlaceholder: "https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXX",
    events: EDITORIAL_EVENTS,
    payloadTemplate: JSON.stringify(
      {
        text: "OvertCMS *{{event}}* · `{{data.postType}}/{{data.slug}}` ({{data.publicUrl}})",
      },
      null,
      2,
    ),
    hint: "Paste a Slack Incoming Webhook URL to post live editorial notifications to any channel.",
  },
  {
    id: "discord",
    label: "Discord",
    subtitle: "Channel webhook",
    category: "chat",
    icon: (cls) => <DiscordLogo className={cls} />,
    defaultName: "Discord Editorial Alerts",
    urlPlaceholder: "https://discord.com/api/webhooks/123456789/token",
    events: EDITORIAL_EVENTS,
    payloadTemplate: JSON.stringify(
      {
        content: "**OvertCMS `{{event}}`** · `{{data.postType}}/{{data.slug}}`\n{{data.publicUrl}}",
      },
      null,
      2,
    ),
    hint: "Create a Webhook in Discord Channel Settings → Integrations → Webhooks.",
  },
  {
    id: "teams",
    label: "Microsoft Teams",
    subtitle: "Workflows / channel",
    category: "chat",
    icon: (cls) => <TeamsLogo className={cls} />,
    defaultName: "Teams Content Alerts",
    urlPlaceholder: "https://prod-00.westus.logic.azure.com/workflows/...",
    events: EDITORIAL_EVENTS,
    payloadTemplate: JSON.stringify(
      {
        title: "OvertCMS {{event}}",
        text: "Updated {{data.postType}}/{{data.slug}} ({{data.status}}) — {{data.publicUrl}}",
      },
      null,
      2,
    ),
    hint: "Works with Microsoft Teams Incoming Webhooks and Power Automate Workflow triggers.",
  },
  {
    id: "telegram",
    label: "Telegram",
    subtitle: "Bot message",
    category: "chat",
    icon: (cls) => <TelegramLogo className={cls} />,
    defaultName: "Telegram Bot Alerts",
    urlPlaceholder: "https://api.telegram.org/bot<BOT_TOKEN>/sendMessage",
    urlTemplate: "https://api.telegram.org/botBOT_TOKEN/sendMessage",
    events: EDITORIAL_EVENTS,
    payloadTemplate: JSON.stringify(
      {
        chat_id: "CHAT_ID",
        text: "OvertCMS {{event}}: {{data.postType}}/{{data.slug}} ({{data.publicUrl}})",
      },
      null,
      2,
    ),
    hint: "Replace BOT_TOKEN in the URL and CHAT_ID in the JSON body with your target chat or channel ID.",
  },

  // Automation & Custom
  {
    id: "zapier",
    label: "Zapier",
    subtitle: "Catch hook",
    category: "automation",
    icon: (cls) => <ZapierLogo className={cls} />,
    defaultName: "Zapier Catch Hook",
    urlPlaceholder: "https://hooks.zapier.com/hooks/catch/123456/abcdef/",
    events: EDITORIAL_EVENTS,
    hint: "Use Zapier's 'Webhooks by Zapier → Catch Hook' trigger. Receives the full structured OvertCMS JSON envelope.",
  },
  {
    id: "make",
    label: "Make",
    subtitle: "Custom webhook",
    category: "automation",
    icon: (cls) => <MakeLogo className={cls} />,
    defaultName: "Make Scenario Trigger",
    urlPlaceholder: "https://hook.eu2.make.com/...",
    events: EDITORIAL_EVENTS,
    hint: "Add a Webhooks → Custom webhook module in Make and paste its address above.",
  },
  {
    id: "n8n",
    label: "n8n",
    subtitle: "Webhook node",
    category: "automation",
    icon: (cls) => <N8nLogo className={cls} />,
    defaultName: "n8n Workflow Trigger",
    urlPlaceholder: "https://n8n.example.com/webhook/overtcms",
    events: EDITORIAL_EVENTS,
    hint: "Point at an n8n Webhook node (HTTP Method: POST). Receives signed OvertCMS JSON out of the box.",
  },
  {
    id: "default",
    label: "Custom API",
    ariaLabel: "Default envelope",
    subtitle: "Default envelope",
    category: "automation",
    icon: (cls) => <WebhookIcon className={cls} />,
    defaultName: "",
    urlPlaceholder: "https://hooks.example.com/overtcms",
    events: EDITORIAL_EVENTS,
    hint: "Sends the canonical signed OvertCMS JSON envelope with X-OvertCMS-Signature for your own backend.",
  },
];

const CATEGORY_TABS: { id: WebhookPresetCategory; label: string }[] = [
  { id: "all", label: "All" },
  { id: "deploy", label: "Deploy & CI" },
  { id: "chat", label: "Chat" },
  { id: "automation", label: "Automation" },
];

export function isPresetUrlTemplate(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  return WEBHOOK_PRESETS.some((p) => p.urlTemplate && p.urlTemplate === trimmed);
}

export function isPresetDefaultName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return true;
  return WEBHOOK_PRESETS.some((p) => p.defaultName && p.defaultName === trimmed);
}

/**
 * Returns true when a webhook points to a static-site / CI deploy hook
 * (either via an explicit Deploy & CI preset or by matching a known deploy host).
 */
export function isDeployWebhookTarget(url: string, presetId?: string | null): boolean {
  if (presetId) {
    const preset = WEBHOOK_PRESETS.find((p) => p.id === presetId);
    if (preset) return preset.category === "deploy";
  }
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const host = new URL(trimmed).hostname.toLowerCase();
    return DEPLOY_HOOK_HOST_PATTERNS.some((pattern) => host === pattern || host.endsWith(`.${pattern}`));
  } catch {
    return false;
  }
}

export function hasDraftWebhookEvents(events: readonly string[]): boolean {
  return events.includes("*") || DRAFT_WEBHOOK_EVENTS.some((ev) => events.includes(ev));
}

/** True when the webhook fires each time a visitor submits a form. */
export function hasFormSubmissionEvents(events: readonly string[]): boolean {
  return events.includes("*") || events.includes("form.submitted");
}

export function stripFormSubmissionEvents(events: readonly string[]): string[] {
  if (events.includes("*")) return [...DEPLOY_EVENTS];
  const filtered = events.filter((ev) => ev !== "form.submitted");
  return filtered.length > 0 ? filtered : [...DEPLOY_EVENTS];
}

export function stripDraftWebhookEvents(events: readonly string[]): string[] {
  if (events.includes("*")) {
    return [...DEPLOY_EVENTS];
  }
  const filtered = events.filter((ev) => !(DRAFT_WEBHOOK_EVENTS as readonly string[]).includes(ev));
  return filtered.length > 0 ? filtered : [...DEPLOY_EVENTS];
}

export function WebhookPresetPicker({
  selectedPresetId,
  onSelect,
}: {
  selectedPresetId: string | null;
  onSelect: (preset: WebhookPreset) => void;
}) {
  const [category, setCategory] = useState<WebhookPresetCategory>("all");

  const visiblePresets = useMemo(
    () => (category === "all" ? WEBHOOK_PRESETS : WEBHOOK_PRESETS.filter((p) => p.category === category)),
    [category],
  );

  const selectedPreset = useMemo(
    () => WEBHOOK_PRESETS.find((p) => p.id === selectedPresetId) ?? null,
    [selectedPresetId],
  );

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-foreground">Destination preset</span>
        <div
          role="tablist"
          aria-label="Filter webhook presets"
          className="inline-flex items-center rounded-md border border-border bg-muted/60 p-0.5"
        >
          {CATEGORY_TABS.map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(tab.id)}
                className={cn(
                  "rounded px-2 py-0.5 text-2xs font-medium transition-colors",
                  active
                    ? "bg-segment-active text-foreground shadow-segment"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {visiblePresets.map((preset) => {
          const isSelected = selectedPresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              aria-label={preset.ariaLabel ?? preset.label}
              aria-pressed={isSelected}
              onClick={() => onSelect(preset)}
              className={cn(
                "group relative flex items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                isSelected
                  ? "border-brand bg-brand/[0.06] ring-1 ring-brand/25"
                  : "border-border bg-card hover:border-border-strong hover:bg-muted/40",
              )}
            >
              <span
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition-colors",
                  isSelected
                    ? "border-brand/30 bg-background"
                    : "border-border/70 bg-muted/50 group-hover:bg-background",
                )}
              >
                {preset.icon("h-4 w-4 shrink-0")}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium leading-tight text-foreground">
                  {preset.label}
                </span>
                <span className="block truncate text-2xs leading-tight text-muted-foreground">
                  {preset.subtitle}
                </span>
              </span>
              {isSelected ? (
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground">
                  <Check className="h-2.5 w-2.5" strokeWidth={3} />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {selectedPreset ? (
        <div className="flex items-start gap-2 rounded-md border border-border/80 bg-muted/35 px-3 py-2 text-xs text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
          <span className="leading-relaxed">{selectedPreset.hint}</span>
        </div>
      ) : null}
    </div>
  );
}
