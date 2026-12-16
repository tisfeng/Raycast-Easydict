/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import { boolean, invalid, member, optional, record, strings, text } from "@/shared/decode";

import { PROVIDER_ICON_NAMES, type ProviderIconConfig, type QueryWordInfo } from "./types";

export function decodeQueryWordInfo(value: unknown, path = "queryWordInfo"): QueryWordInfo {
  const source = record(value, path);
  return {
    word: text(source.word, `${path}.word`),
    fromLanguage: text(source.fromLanguage, `${path}.fromLanguage`),
    toLanguage: text(source.toLanguage, `${path}.toLanguage`),
    isWord: optional(source.isWord, boolean, `${path}.isWord`),
    phonetic: optional(source.phonetic, text, `${path}.phonetic`),
    examTypes: optional(source.examTypes, strings, `${path}.examTypes`),
    speechUrl: optional(source.speechUrl, text, `${path}.speechUrl`),
  };
}

export function decodeIcon(value: unknown, path = "item.serviceIcon"): ProviderIconConfig {
  const source = record(value, path);
  switch (source.kind) {
    case "preset":
      return { kind: source.kind, name: member(source.name, PROVIDER_ICON_NAMES, `${path}.name`) };
    case "remote":
      return { kind: source.kind, url: text(source.url, `${path}.url`) };
    case "favicon":
      return { kind: source.kind, website: optional(source.website, text, `${path}.website`) };
    case "initials":
      return { kind: source.kind };
    default:
      throw invalid(`${path}.kind`);
  }
}

export function isProviderIconConfig(value: unknown): value is ProviderIconConfig {
  try {
    decodeIcon(value);
    return true;
  } catch {
    return false;
  }
}
