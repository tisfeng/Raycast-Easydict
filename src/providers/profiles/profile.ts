/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import type { QueryInput } from "@/core/results/types";

import type { AIProviderProfile, TokenLimitMode } from "./types";

const OPENAI_COMPLETION_TOKEN_MODEL_PATTERN = /^(o1|o3|gpt-5)/i;
const MAX_TERM_LENGTH = 64;
const MAX_TERM_WORDS = 5;
const MAX_UNSPACED_TERM_LENGTH = 8;

type TokenLimitParams = { max_tokens: number } | { max_completion_tokens: number };

/**
 * Normalize an OpenAI-compatible base URL: trim whitespace, drop a trailing
 * `/chat/completions` some users paste in full, and strip trailing slashes so
 * the client can append its own path.
 */
export function normalizeOpenAICompatibleEndpoint(endpoint: string): string {
  return endpoint
    .trim()
    .replace(/\/chat\/completions\/?$/, "")
    .replace(/\/+$/, "");
}

export function normalizeAIProviderProfile(profile: AIProviderProfile): AIProviderProfile {
  if (profile.adapter === "raycast-ai") {
    return {
      ...profile,
      name: profile.name.trim(),
      model: profile.model.trim(),
    };
  }

  return {
    ...profile,
    name: profile.name.trim(),
    endpoint: profile.endpoint.trim(),
    website: profile.website?.trim() || undefined,
    model: profile.model.trim(),
    apiKey: profile.apiKey.trim(),
  };
}

export function inferTokenLimitMode(endpoint: string, model: string): TokenLimitMode {
  try {
    const url = new URL(endpoint);
    if (
      url.protocol === "https:" &&
      url.hostname === "api.openai.com" &&
      OPENAI_COMPLETION_TOKEN_MODEL_PATTERN.test(model)
    ) {
      return "max-completion-tokens";
    }
  } catch {
    // An invalid endpoint is handled by profile validation.
  }
  return "max-tokens";
}

export function getTokenLimitParams(mode: TokenLimitMode, maxTokens: number): TokenLimitParams {
  return mode === "max-completion-tokens" ? { max_completion_tokens: maxTokens } : { max_tokens: maxTokens };
}

export function getAIProviderCacheIdentity(profile: AIProviderProfile, promptVersion?: number): string {
  const promptVersionEntry = promptVersion === undefined ? {} : { promptVersion };
  return profile.adapter === "raycast-ai"
    ? JSON.stringify({
        adapter: profile.adapter,
        model: profile.model,
        wordResultMode: profile.wordResultMode,
        ...promptVersionEntry,
      })
    : JSON.stringify({
        adapter: profile.adapter,
        endpoint: profile.endpoint,
        model: profile.model,
        credential: profile.apiKey,
        tokenLimitMode: profile.tokenLimitMode,
        jsonOutputMode: profile.jsonOutputMode,
        wordResultMode: profile.wordResultMode,
        ...promptVersionEntry,
      });
}

export function isAIDictionaryCandidate(query: QueryInput): boolean {
  if (query.isWord !== undefined) return query.isWord;

  const source = query.word.trim();
  if (source.length === 0 || source.length > MAX_TERM_LENGTH || /[\r\n]/u.test(source)) return false;
  if (/^\p{N}+$/u.test(source)) return false;

  const terms = source.split(/\s+/u);
  if (terms.length > MAX_TERM_WORDS) return false;
  if (terms.length === 1 && /\p{Script=Han}/u.test(source) && Array.from(source).length > MAX_UNSPACED_TERM_LENGTH) {
    return false;
  }

  return terms.every((term) => /^[\p{L}\p{M}\p{N}]+(?:['’\-‐‑][\p{L}\p{M}\p{N}]+)*$/u.test(term));
}
