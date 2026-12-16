/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import type { ComposedService } from "@/core/content/compose";
import { plainText } from "@/core/content/markdown";
import { renderDictionaryBody, renderSavedView } from "@/core/content/render";
import { buildContentView } from "@/core/content/view";
import type { ViewRow, ViewSection, ViewService } from "@/core/content/viewTypes";

import type { FavoriteWord } from "./model";

/** Both fresh and migrated favorites render without recomposing against current provider preferences. */
export function getFavoriteView(favorite: FavoriteWord): ViewSection[] {
  return favorite.services.flatMap((service): ViewSection[] => {
    const { content, type, serviceId, serviceLabel, serviceIcon } = service;
    if (content.kind !== "legacy") {
      return buildContentView({ services: [service as ComposedService], isShowDetail: false }, false);
    }
    const viewService: ViewService = {
      type,
      serviceId,
      serviceLabel,
      serviceIcon,
      kind: content.role,
      query: content.query,
    };
    return content.sections.map((section) => ({
      kind: section.kind,
      title: section.title,
      service: viewService,
      items: section.rows.map((row): ViewRow => {
        const view: ViewRow = {
          kind: row.kind,
          title: row.title,
          subtitle: row.subtitle,
          copyText: row.copyText,
          frequency: row.frequency,
          prominent: row.prominent,
          summarySource: row.summarySource,
          accessory: row.phonetic === undefined ? undefined : { phonetic: row.phonetic },
          service: row.query ? { ...viewService, query: row.query } : viewService,
          renderBody: () =>
            content.role === "translation" || row.bodyStyle === "raw-text"
              ? row.copyText
              : renderDictionaryBody(view, () => row.bodyMarkdown ?? plainText(row.copyText || row.title)),
        };
        return view;
      }),
    }));
  });
}

export function favoriteMarkdown(favorite: FavoriteWord): string {
  return renderSavedView(favorite.query, getFavoriteView(favorite));
}

/** Derive fresh previews from the same lightweight rows used to display the saved content. */
export function resolveFavoriteTranslations(favorite: FavoriteWord): readonly string[] | undefined {
  if (favorite.legacyPreview?.length) return favorite.legacyPreview;
  const freshServices = favorite.services.filter((service) => service.content.kind !== "legacy");
  const sections = getFavoriteView({ ...favorite, services: freshServices });
  const translation = sections.find((section) => section.service.kind === "translation")?.items[0];
  if (translation?.copyText) {
    const lines = translation.copyText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length) return lines;
  }
  for (const section of sections) {
    if (section.service.kind !== "dictionary") continue;
    for (const item of section.items) {
      if (item.kind === "translation" && item.title.trim()) return [item.title.trim()];
    }
  }
  return undefined;
}

/**
 * Render all favorites as tab-separated `word \t translation` lines for the
 * "Copy All to Clipboard" action. Multiple translations are comma-joined;
 * favorites without translations yield an empty right-hand column.
 */
export function copyAllText(favorites: readonly FavoriteWord[]): string {
  return favorites.map((f) => `${f.query.word}\t${resolveFavoriteTranslations(f)?.join(", ") ?? ""}`).join("\n");
}
