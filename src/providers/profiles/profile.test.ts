/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import { describe, expect, it } from "vitest";

import type { QueryInput } from "@/core/results/types";

import { getAIProviderCacheIdentity, inferTokenLimitMode, isAIDictionaryCandidate } from "./profile";
import type { OpenAICompatibleProfile, RaycastAIProfile } from "./types";

const openAIProfile: OpenAICompatibleProfile = {
  id: "openai-compatible",
  name: "OpenAI Compatible",
  enabled: true,
  order: 1,
  icon: { kind: "preset", name: "openai" },
  wordResultMode: "dictionary",
  adapter: "openai-compatible",
  endpoint: "https://api.example.com/v1",
  model: "model-a",
  apiKey: "credential-a",
  tokenLimitMode: "max-tokens",
  jsonOutputMode: "json-object",
};

const raycastProfile: RaycastAIProfile = {
  id: "raycast",
  name: "Raycast AI",
  enabled: true,
  order: 1,
  icon: { kind: "preset", name: "raycast" },
  wordResultMode: "translation",
  adapter: "raycast-ai",
  model: "model-a",
};

describe("getAIProviderCacheIdentity", () => {
  it("keeps the existing Raycast AI serialization and ignores display-only fields", () => {
    expect(getAIProviderCacheIdentity(raycastProfile, 1)).toBe(
      JSON.stringify({
        adapter: "raycast-ai",
        model: "model-a",
        wordResultMode: "translation",
        promptVersion: 1,
      }),
    );
    expect(getAIProviderCacheIdentity({ ...raycastProfile, name: "Renamed", order: 9, enabled: false }, 1)).toBe(
      getAIProviderCacheIdentity(raycastProfile, 1),
    );
    expect(getAIProviderCacheIdentity(raycastProfile, 2)).not.toBe(getAIProviderCacheIdentity(raycastProfile, 1));
  });

  it("keeps the existing OpenAI-compatible serialization and invalidates request-affecting changes", () => {
    expect(getAIProviderCacheIdentity(openAIProfile, 1)).toBe(
      JSON.stringify({
        adapter: "openai-compatible",
        endpoint: "https://api.example.com/v1",
        model: "model-a",
        credential: "credential-a",
        tokenLimitMode: "max-tokens",
        jsonOutputMode: "json-object",
        wordResultMode: "dictionary",
        promptVersion: 1,
      }),
    );
    expect(getAIProviderCacheIdentity({ ...openAIProfile, model: "model-b" }, 1)).not.toBe(
      getAIProviderCacheIdentity(openAIProfile, 1),
    );
    expect(getAIProviderCacheIdentity({ ...openAIProfile, apiKey: "credential-b" }, 1)).not.toBe(
      getAIProviderCacheIdentity(openAIProfile, 1),
    );
    expect(getAIProviderCacheIdentity(openAIProfile, 2)).not.toBe(getAIProviderCacheIdentity(openAIProfile, 1));
  });

  it("omits promptVersion when not provided and ignores presentation-only changes", () => {
    expect(getAIProviderCacheIdentity(raycastProfile)).toBe(
      JSON.stringify({
        adapter: "raycast-ai",
        model: "model-a",
        wordResultMode: "translation",
      }),
    );
    expect(getAIProviderCacheIdentity(openAIProfile)).toBe(
      JSON.stringify({
        adapter: "openai-compatible",
        endpoint: "https://api.example.com/v1",
        model: "model-a",
        credential: "credential-a",
        tokenLimitMode: "max-tokens",
        jsonOutputMode: "json-object",
        wordResultMode: "dictionary",
      }),
    );
    expect(
      getAIProviderCacheIdentity({
        ...openAIProfile,
        name: "Renamed",
        icon: { kind: "preset", name: "gemini" },
        website: "https://example.com",
        enabled: false,
        order: 4,
      }),
    ).toBe(getAIProviderCacheIdentity(openAIProfile));
  });

  it.each(["endpoint", "model", "apiKey", "tokenLimitMode", "jsonOutputMode", "wordResultMode"] as const)(
    "changes when %s changes without a promptVersion",
    (field) => {
      const changedValues = {
        endpoint: "https://other.example/v1",
        model: "other-model",
        apiKey: "other-key",
        tokenLimitMode: "max-completion-tokens",
        jsonOutputMode: "prompt",
        wordResultMode: "translation",
      } as const;
      expect(getAIProviderCacheIdentity({ ...openAIProfile, [field]: changedValues[field] })).not.toBe(
        getAIProviderCacheIdentity(openAIProfile),
      );
    },
  );
});

describe("AI provider token limit mode", () => {
  it("uses max_completion_tokens only for known OpenAI models on the official endpoint", () => {
    expect(inferTokenLimitMode("https://api.openai.com/v1", "gpt-5-mini")).toBe("max-completion-tokens");
    expect(inferTokenLimitMode("https://proxy.example.com/v1", "gpt-5-mini")).toBe("max-tokens");
    expect(inferTokenLimitMode("https://api.openai.com/v1", "gpt-4.1-mini")).toBe("max-tokens");
  });
});

describe("isAIDictionaryCandidate", () => {
  it("honors an explicit dictionary decision from an upstream provider", () => {
    expect(isAIDictionaryCandidate(createQuery("This looks like a sentence.", true))).toBe(true);
    expect(isAIDictionaryCandidate(createQuery("word", false))).toBe(false);
  });

  it.each(["run", "state-of-the-art", "don't", "machine learning", "生产力"])(
    "accepts a word or short term: %s",
    (source) => {
      expect(isAIDictionaryCandidate(createQuery(source))).toBe(true);
    },
  );

  it.each([
    "How are you?",
    "first line\nsecond line",
    "one two three four five six",
    "所以不像词典服务整体故障",
    "https://example.com",
    "12345",
  ])("rejects an obvious non-term: %s", (source) => {
    expect(isAIDictionaryCandidate(createQuery(source))).toBe(false);
  });
});

function createQuery(word: string, isWord?: boolean): QueryInput {
  return { word, fromLanguage: "en", toLanguage: "zh-CHS", isWord };
}
