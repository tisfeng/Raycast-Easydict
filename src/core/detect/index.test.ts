import { beforeEach, describe, expect, it, vi } from "vitest";

import { LanguageDetectType } from "@/core/results/kinds";
import { CancelledError, handleRequestError } from "@/shared/errors";
import { createDeferred } from "@/test-support/deferred";

import { detectLanguage } from "./index";
import type { DetectionObservation, DetectOptions, LanguageDetector } from "./types";

const doubles = vi.hoisted(() => ({
  services: [] as (() => LanguageDetector)[],
  settings: {
    enableDetectLanguageSpeedFirst: false,
    preferredLanguages: [{ youdaoLangCode: "en" }, { youdaoLangCode: "zh-CHS" }],
  },
  logError: vi.fn(),
  timerFail: vi.fn(),
}));
vi.mock("@raycast/utils", () => ({ showFailureToast: vi.fn() }));
vi.mock("@/core/config", () => ({ config: doubles.settings }));
vi.mock("@/shared/logger", () => ({
  createTimer: () => ({ done: vi.fn(), fail: doubles.timerFail }),
  logError: doubles.logError,
  logSummary: vi.fn(),
  logTrace: vi.fn(),
}));

const createEnabledDetectors = () => doubles.services.map((create) => create());

function detect(text: string, signal?: AbortSignal) {
  return detectLanguage(text, signal, createEnabledDetectors);
}

function service(
  type: LanguageDetectType,
  request: (text: string, options?: DetectOptions) => Promise<DetectionObservation>,
  local = false,
): () => LanguageDetector {
  return () => ({
    type,
    isLocal: local,
    async detect(text: string, options?: DetectOptions): Promise<DetectionObservation> {
      if (options?.signal?.aborted) throw new CancelledError();
      try {
        return await request(text, options);
      } catch (error) {
        throw handleRequestError(type, error, options?.signal);
      }
    },
  });
}

function observed(type: LanguageDetectType, language: "en" | "ja" | "fr" | undefined): DetectionObservation {
  return Object.freeze({ kind: "single", type, language });
}

beforeEach(() => {
  doubles.services.length = 0;
  doubles.settings.enableDetectLanguageSpeedFirst = false;
  doubles.settings.preferredLanguages = [{ youdaoLangCode: "en" }, { youdaoLangCode: "zh-CHS" }];
  vi.clearAllMocks();
});

describe("detection policy and ownership", () => {
  it("confirms agreeing detectors, cancels unfinished work, and does not mutate observations", async () => {
    const first = observed(LanguageDetectType.Baidu, "en");
    const second = observed(LanguageDetectType.Volcano, "en");
    const aborted = vi.fn();
    doubles.services.push(
      service(LanguageDetectType.Baidu, async () => first),
      service(LanguageDetectType.Volcano, async () => second),
      service(
        LanguageDetectType.Bing,
        (_text, options) =>
          new Promise((_, reject) => {
            options?.signal?.addEventListener(
              "abort",
              () => {
                aborted();
                reject(new DOMException("cancelled", "AbortError"));
              },
              { once: true },
            );
          }),
      ),
    );
    expect(await detect("Testimony")).toEqual({
      type: LanguageDetectType.Volcano,
      language: "en",
      confirmed: true,
    });
    expect(aborted).toHaveBeenCalledOnce();
    expect(first).toEqual({ kind: "single", type: LanguageDetectType.Baidu, language: "en" });
    expect(doubles.logError).not.toHaveBeenCalled();
    expect(doubles.timerFail).not.toHaveBeenCalled();
  });

  it("does not construct detectors for an already cancelled query", async () => {
    const provider = vi.fn(service(LanguageDetectType.Bing, async () => observed(LanguageDetectType.Bing, "en")));
    doubles.services.push(provider);
    const controller = new AbortController();
    controller.abort();
    await expect(detect("test", controller.signal)).rejects.toBeInstanceOf(CancelledError);
    expect(provider).not.toHaveBeenCalled();
  });

  it("keeps each overlapping detection's detector count and language preferences", async () => {
    const first = createDeferred<DetectionObservation>();
    const second = createDeferred<DetectionObservation>();
    doubles.services.push(
      service(LanguageDetectType.Bing, () => first.promise),
      service(LanguageDetectType.Volcano, () => second.promise),
    );
    let settled = false;
    const oldQuery = detect("older").then((value) => {
      settled = true;
      return value;
    });

    doubles.services.splice(
      0,
      doubles.services.length,
      service(LanguageDetectType.Baidu, async () => observed(LanguageDetectType.Baidu, "fr")),
    );
    doubles.settings.preferredLanguages = [{ youdaoLangCode: "fr" }];
    doubles.settings.enableDetectLanguageSpeedFirst = true;
    expect(await detect("newer")).toMatchObject({ language: "fr", confirmed: true });

    first.resolve(observed(LanguageDetectType.Bing, "en"));
    await new Promise((resolve) => setImmediate(resolve));
    expect(settled).toBe(false);
    second.resolve(observed(LanguageDetectType.Volcano, "ja"));
    expect(await oldQuery).toEqual({ type: LanguageDetectType.Bing, language: "en", confirmed: false });
  });

  it("keeps the initial preferred languages while local detection is pending", async () => {
    const local = createDeferred<DetectionObservation>();
    doubles.services.push(service(LanguageDetectType.Franc, () => local.promise, true));
    const result = detect("a sentence");
    doubles.settings.preferredLanguages = [{ youdaoLangCode: "fr" }];
    local.resolve({
      kind: "ranked",
      type: LanguageDetectType.Franc,
      candidates: [
        { language: "fr", confidence: 1 },
        { language: "en", confidence: 0.4 },
      ],
    });
    expect(await result).toEqual({ type: LanguageDetectType.Franc, language: "en", confirmed: false });
  });

  it("accepts the first preferred remote language when speed-first is enabled", async () => {
    doubles.settings.enableDetectLanguageSpeedFirst = true;
    const pending = createDeferred<DetectionObservation>();
    doubles.services.push(
      service(LanguageDetectType.Bing, async () => observed(LanguageDetectType.Bing, "en")),
      service(LanguageDetectType.Volcano, () => pending.promise),
    );
    expect(await detect("english")).toEqual({ type: LanguageDetectType.Bing, language: "en", confirmed: true });
    pending.resolve(observed(LanguageDetectType.Volcano, "ja"));
  });

  it("preserves provider confidence when conflicting remote results fall back to the first mapped observation", async () => {
    doubles.services.push(
      service(LanguageDetectType.Volcano, async () => ({
        kind: "single",
        type: LanguageDetectType.Volcano,
        language: "fr",
        confidence: 0.7,
      })),
      service(LanguageDetectType.Bing, async () => observed(LanguageDetectType.Bing, "ja")),
    );
    expect(await detect("bonjour")).toEqual({
      type: LanguageDetectType.Volcano,
      language: "fr",
      confirmed: true,
    });
  });

  it.each([
    { confidence: 0.9, expected: "en", confirmed: true },
    { confidence: 0.4, expected: "en", confirmed: false },
    { confidence: 0.1, expected: "fr", confirmed: false },
  ])("uses ranked local candidates at confidence $confidence", async ({ confidence, expected, confirmed }) => {
    doubles.services.push(
      service(
        LanguageDetectType.Franc,
        async () => ({
          kind: "ranked",
          type: LanguageDetectType.Franc,
          candidates: [
            { language: "fr", confidence: 1 },
            { language: "en", confidence },
          ],
        }),
        true,
      ),
    );
    expect(await detect("a local sentence")).toEqual({
      type: LanguageDetectType.Franc,
      language: expected,
      confirmed,
    });
  });

  it("makes an explicit unconfirmed auto decision for an unmapped remote code", async () => {
    doubles.services.push(service(LanguageDetectType.Bing, async () => observed(LanguageDetectType.Bing, undefined)));
    expect(await detect("unknown")).toEqual({
      type: LanguageDetectType.Bing,
      language: "auto",
      confirmed: false,
    });
  });

  it.each([
    ["hello!", "en"],
    ["中文", "zh-CHS"],
    ["こんにちは", "auto"],
  ])("uses the existing simple fallback for %s", async (text, language) => {
    expect(await detect(text)).toEqual({ type: LanguageDetectType.Simple, language, confirmed: false });
  });

  it("does not promote the simplified-Chinese fallback when only traditional Chinese is preferred", async () => {
    doubles.settings.preferredLanguages = [{ youdaoLangCode: "zh-CHT" }];
    expect(await detect("中文")).toEqual({
      type: LanguageDetectType.Simple,
      language: "auto",
      confirmed: false,
    });
  });

  it("does not run local fallback after the caller cancels remote detection", async () => {
    const remote = createDeferred<DetectionObservation>();
    const local = vi.fn(async (): Promise<DetectionObservation> => ({
      kind: "ranked",
      type: LanguageDetectType.Franc,
      candidates: [],
    }));
    doubles.services.push(
      service(LanguageDetectType.Bing, () => remote.promise),
      service(LanguageDetectType.Franc, local, true),
    );
    const controller = new AbortController();
    const result = detect("text", controller.signal);
    controller.abort();
    await expect(result).rejects.toBeInstanceOf(CancelledError);
    remote.resolve(observed(LanguageDetectType.Bing, "en"));
    expect(local).not.toHaveBeenCalled();
  });
});
