/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

export const SOURCE_LANGUAGE_CODES = [
  "auto",
  "zh-CHS",
  "en",
  "zh-CHT",
  "ja",
  "ko",
  "fr",
  "es",
  "pt",
  "it",
  "de",
  "ru",
  "ar",
  "sv",
  "ro",
  "th",
  "sk",
  "nl",
  "hu",
  "el",
  "da",
  "fi",
  "pl",
  "cs",
  "tr",
  "lt",
  "lv",
  "uk",
  "bg",
  "id",
  "ms",
  "sl",
  "et",
  "vi",
  "fa",
  "hi",
  "te",
  "ta",
  "ur",
  "tl",
  "km",
  "lo",
  "bn",
  "my",
  "no",
  "ka",
  "sr-Latn",
  "hr",
  "mn",
  "he",
] as const;

/** Internal codes retain their existing persisted values. Provider codes are mapped separately. */
export type SourceLanguage = (typeof SOURCE_LANGUAGE_CODES)[number];
export type LanguageCode = Exclude<SourceLanguage, "auto">;

const sourceLanguageSet: ReadonlySet<string> = new Set(SOURCE_LANGUAGE_CODES);

export function isSourceLanguage(value: unknown): value is SourceLanguage {
  return typeof value === "string" && sourceLanguageSet.has(value);
}

export function isLanguageCode(value: unknown): value is LanguageCode {
  return value !== "auto" && isSourceLanguage(value);
}
