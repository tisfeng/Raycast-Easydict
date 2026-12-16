/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

/** Narrow unknown values to plain objects; arrays and null are not records. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function invalid(path: string): Error {
  return new Error(`Invalid saved result field: ${path}`);
}

export function record(value: unknown, path: string): Record<string, unknown> {
  if (!isRecord(value)) throw invalid(path);
  return value;
}

export function text(value: unknown, path: string): string {
  if (typeof value !== "string") throw invalid(path);
  return value;
}

export function finiteNumber(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw invalid(path);
  return value;
}

export function boolean(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") throw invalid(path);
  return value;
}

export function strings(value: unknown, path: string): string[] {
  return array(value, text, path);
}

export function member<T extends string>(value: unknown, values: readonly T[], path: string): T {
  const found = values.find((candidate) => candidate === value);
  if (found === undefined) throw invalid(path);
  return found;
}

export function optional<T>(value: unknown, decode: (value: unknown, path: string) => T, path: string): T | undefined {
  return value === undefined ? undefined : decode(value, path);
}

export function array<T>(value: unknown, decode: (value: unknown, path: string) => T, path: string): T[] {
  if (!Array.isArray(value)) throw invalid(path);
  return Array.from(value, (entry, index) => decode(entry, `${path}[${index}]`));
}

/** Tolerant decoders for noisy third-party and LLM payloads where invalid optional fields degrade cleanly. */
export function asRecord(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined;
}

export function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function asTrimmedString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function asStrings(value: unknown): string[] {
  return asArray(value).filter((item): item is string => typeof item === "string");
}
