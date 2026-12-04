/**
 * Locale helpers for language pickers. Core accepts any non-empty locale code; the admin keeps
 * codes to valid BCP-47 tags in their canonical form (e.g. `de-at` → `de-AT`).
 */

export interface LocaleOption {
  code: string;
  name: string;
}

/** Common publishing locales offered as suggestions. Regional variants read "Language, Region". */
export const COMMON_LOCALES: LocaleOption[] = [
  { code: "en", name: "English" },
  { code: "fr", name: "French" },
  { code: "es", name: "Spanish" },
  { code: "de", name: "German" },
  { code: "pt", name: "Portuguese" },
  { code: "it", name: "Italian" },
  { code: "nl", name: "Dutch" },
  { code: "ar", name: "Arabic" },
  { code: "zh", name: "Chinese" },
  { code: "ja", name: "Japanese" },
  { code: "ko", name: "Korean" },
  { code: "hi", name: "Hindi" },
  { code: "tr", name: "Turkish" },
  { code: "pl", name: "Polish" },
  { code: "ru", name: "Russian" },
  { code: "sv", name: "Swedish" },
  { code: "en-US", name: "English, United States" },
  { code: "en-GB", name: "English, United Kingdom" },
  { code: "pt-BR", name: "Portuguese, Brazil" },
  { code: "fr-CA", name: "French, Canada" },
  { code: "es-MX", name: "Spanish, Mexico" },
  { code: "zh-CN", name: "Chinese, China" },
];

const PRESET_NAMES = new Map(COMMON_LOCALES.map((l) => [l.code.toLowerCase(), l.name]));

/** Canonical BCP-47 form of `input`, or null when it isn't a valid language tag. */
export function canonicalLocale(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    return Intl.getCanonicalLocales(trimmed)[0] ?? null;
  } catch {
    return null;
  }
}

let displayNames: Intl.DisplayNames | null | undefined;
function getDisplayNames(): Intl.DisplayNames | null {
  if (displayNames === undefined) {
    try {
      displayNames = new Intl.DisplayNames(["en"], { type: "language", languageDisplay: "standard" });
    } catch {
      displayNames = null;
    }
  }
  return displayNames;
}

/** Readable English name ("German, Austria"), or "" when the code isn't a known language. */
export function localeName(code: string): string {
  const preset = PRESET_NAMES.get(code.toLowerCase());
  if (preset) return preset;
  try {
    const name = getDisplayNames()?.of(code);
    if (!name || name.toLowerCase() === code.toLowerCase()) return "";
    // "German (Austria)" → "German, Austria", matching the preset style.
    return name.replace(/^(.+?) \((.+)\)$/, "$1, $2");
  } catch {
    return "";
  }
}

/** "English (en)" where the name is known, otherwise just the code. */
export function localeLabel(code: string): string {
  const name = localeName(code);
  return name ? `${name} (${code})` : code;
}
