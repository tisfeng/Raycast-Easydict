import { say } from "native-say";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { playTTS } from "./tts";

vi.mock("@raycast/api", () => ({
  environment: { isDevelopment: false },
}));

vi.mock("native-say", () => ({
  getVoices: vi.fn().mockResolvedValue([]),
  killRunningSay: vi.fn().mockResolvedValue(undefined),
  say: vi.fn().mockResolvedValue(undefined),
}));

const originalPlatform = Object.getOwnPropertyDescriptor(process, "platform");

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(process, "platform", { value: "darwin" });
});

afterEach(() => {
  if (originalPlatform) {
    Object.defineProperty(process, "platform", originalPlatform);
  }
});

describe("playTTS", () => {
  it.each([
    { scenario: "short text", text: "  hello  ", spoken: "hello" },
    { scenario: "exactly 40 characters", text: `  ${"a".repeat(40)}  `, spoken: "a".repeat(40) },
    { scenario: "more than 40 characters", text: `  ${"a".repeat(41)}  `, spoken: "a".repeat(40) + "..." },
  ])("trims $scenario and adds an ellipsis only when truncated", async ({ text, spoken }) => {
    await playTTS(text, "en");

    expect(say).toHaveBeenCalledExactlyOnceWith(spoken, { voice: undefined, skipRunningCheck: true });
  });

  it("rejects on an unsupported platform", async () => {
    Object.defineProperty(process, "platform", { value: "linux" });

    await expect(playTTS("hello", "en")).rejects.toThrow("TTS is not supported on linux");
    expect(say).not.toHaveBeenCalled();
  });

  it("rejects when the language is not supported", async () => {
    await expect(playTTS("hello", "unsupported-lang")).rejects.toThrow("Language unsupported-lang is not supported");
    expect(say).not.toHaveBeenCalled();
  });

  it("rethrows errors from say when not aborted", async () => {
    const failure = new Error("say failed");
    vi.mocked(say).mockRejectedValueOnce(failure);

    await expect(playTTS("hello", "en")).rejects.toBe(failure);
  });

  it("returns silently when say rejects after abort", async () => {
    const controller = new AbortController();
    vi.mocked(say).mockImplementationOnce(async () => {
      controller.abort();
      throw new Error("killed");
    });

    await expect(playTTS("hello", "en", { signal: controller.signal })).resolves.toBeUndefined();
  });
});
