/**
 * Generic stroke icons on a 24px grid, drawn after the Lucide set (ISC licence, see NOTICE), so
 * they match the reference's icon style; filled brand glyphs from Simple Icons (CC0) for the
 * social networks in the Icon select. Unknown names fall back to the globe. `sun` and `moon` are
 * thin 15px-grid glyphs for the theme switch.
 */
import { BRAND_ICONS } from "../lib/brand-icons";
import { attr } from "./html";

export const LUCIDE: Record<string, string> = {
  home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  code: '<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>',
  projects: '<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>',
  pen: '<path d="M13 21h8"/><path d="m15 5 4 4"/><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/>',
  lightbulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  website: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  rss: '<path d="M4 11a9 9 0 0 1 9 9"/><path d="M4 4a16 16 0 0 1 16 16"/><circle cx="5" cy="19" r="1"/>',
  chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  video: '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  briefcase: '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>',
  calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>',
  award: '<path d="m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526"/><circle cx="12" cy="8" r="6"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
  star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  "arrow-right": '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  "arrow-left": '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  "arrow-up-right": '<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
};

export const THIN: Record<string, string> = {
  sun: '<circle cx="7.5" cy="7.5" r="2.2"/><path d="M12.00 7.50L13.60 7.50M10.68 10.68L11.81 11.81M7.50 12.00L7.50 13.60M4.32 10.68L3.19 11.81M3.00 7.50L1.40 7.50M4.32 4.32L3.19 3.19M7.50 3.00L7.50 1.40M10.68 4.32L11.81 3.19"/>',
  moon: '<path d="M9.38 3.09A5.4 5.4 0 1 1 3.09 9.38A4.6 4.6 0 0 0 9.38 3.09Z"/><path d="M3.3 0.70Q3.3 2.5 5.10 2.5Q3.3 2.5 3.3 4.30Q3.3 2.5 1.50 2.5Q3.3 2.5 3.3 0.70ZM1.8 4.85Q1.8 6.0 2.95 6.0Q1.8 6.0 1.8 7.15Q1.8 6.0 0.65 6.0Q1.8 6.0 1.8 4.85Z" fill="currentColor" stroke="none"/>',
};

/** An inline SVG icon, exactly as the site writes it. */
export function icon(name: string, size = 16, className?: string): string {
  const brand = BRAND_ICONS[name];
  if (brand) {
    return `<svg${attr("class", className)}${attr("width", size)}${attr("height", size)} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path${attr("d", brand)}></path></svg>`;
  }
  const thin = name in THIN;
  const body = thin ? THIN[name]! : (LUCIDE[name] ?? LUCIDE.website!);
  return `<svg${attr("class", className)}${attr("width", size)}${attr("height", size)}${attr("viewBox", thin ? "0 0 15 15" : "0 0 24 24")} fill="none" stroke="currentColor"${attr("stroke-width", thin ? "1" : "2")} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}
