/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import type { ComposedService } from "@/core/content/compose";
import type { PrimarySupplement } from "@/core/content/types";
import type {
  ProviderResult,
  QueryInput,
  QueryType,
  QueryWordInfo,
  RuntimeServiceMetadata,
} from "@/core/results/types";

import type { LegacySavedContent } from "./legacy";

export type SavedService = (ProviderResult | { readonly type: QueryType; readonly content: LegacySavedContent }) &
  RuntimeServiceMetadata & { readonly primarySupplement?: PrimarySupplement };

export interface FavoriteWord {
  readonly query: QueryWordInfo;
  readonly services: readonly SavedService[];
  readonly createdAt: number;
  /** The resolved preview of an older display snapshot, whose content may not reproduce it. */
  readonly legacyPreview?: readonly string[];
}

/** Save already composed content; later provider settings must not change this snapshot. */
export function buildFavoriteWord(query: QueryWordInfo, services: readonly ComposedService[]): FavoriteWord {
  return {
    query,
    services: services.map(
      ({ type, content, serviceId, serviceLabel, serviceOrder, serviceIcon, primarySupplement }) =>
        ({ type, content, serviceId, serviceLabel, serviceOrder, serviceIcon, primarySupplement }) as SavedService,
    ),
    createdAt: Date.now(),
  };
}

/** The same text with a different translation direction is a separate favorite. */
export function favoriteKeyOf(query: QueryInput): string {
  return `${query.word}\u0000${query.fromLanguage}\u0000${query.toLanguage}`;
}
