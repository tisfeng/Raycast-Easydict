/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import type { DetectionObservation, DetectOptions, LanguageDetector } from "@/core/detect/types";
import type { LanguageDetectType } from "@/core/results/kinds";
import { isRecord } from "@/shared/decode";
import { CancelledError, handleRequestError } from "@/shared/errors";
import { createTimer } from "@/shared/logger";

export type { DetectOptions } from "@/core/detect/types";

/** Decode only the fields consumed by detection protocols. BaseDetectProvider normalizes failures. */
export function detectionObject(
  value: unknown,
  message = "Invalid language detection response: expected an object.",
): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(message);
  return value;
}

export function detectionString(
  value: unknown,
  message = "Invalid language detection response: expected a string.",
): string {
  if (typeof value !== "string") throw new Error(message);
  return value;
}

export function detectionNumber(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value))
    throw new Error("Invalid language detection response: expected a finite number.");
  return value;
}

/**
 * Abstract base for language detection providers.
 *
 * Template method pattern:
 * - `detect()` is the public entry point — handles cancellation and error normalization
 * - `doDetect()` is implemented by each subclass with the actual detection logic
 */
export abstract class BaseDetectProvider implements LanguageDetector {
  abstract type: LanguageDetectType;

  /** Indicates if this is a local offline detector (like Franc) vs a network API */
  public isLocal = false;

  public detect = async (text: string, options?: DetectOptions): Promise<DetectionObservation> => {
    const timer = createTimer(this.type);
    try {
      const result = await this.doDetect(text, options);
      const language = result.kind === "single" ? result.language : result.candidates[0]?.language;
      timer.done(language ?? "unmapped");
      return result;
    } catch (error) {
      const requestError = handleRequestError(this.type, error, options?.signal);
      if (!(requestError instanceof CancelledError)) {
        timer.fail();
      }
      throw requestError;
    }
  };

  protected abstract doDetect(text: string, options?: DetectOptions): Promise<DetectionObservation>;
}
