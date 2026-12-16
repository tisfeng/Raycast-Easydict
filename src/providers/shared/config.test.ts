/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import type * as raycastApi from "@raycast/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as cryptoModule from "@/shared/crypto";

const preferences = vi.hoisted(
  () =>
    ({
      deepLAuthKey: "  deepl-key  ",
      deepLEndpoint: "  https://deepl.example  ",
      caiyunToken: "",
      baiduAppId: "  baidu-id  ",
      baiduAppSecret: "  baidu-secret  ",
      volcanoAccessKeyId: "  volcano-id  ",
      volcanoAccessKeySecret: "  volcano-secret  ",
    }) as Record<string, string | undefined>,
);

vi.mock("@raycast/api", async (importOriginal) => ({
  ...(await importOriginal<typeof raycastApi>()),
  getPreferenceValues: () => preferences,
}));

describe("ProviderConfig lazy evaluation", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
    preferences.deepLAuthKey = "  deepl-key  ";
    preferences.deepLEndpoint = "  https://deepl.example  ";
    preferences.caiyunToken = "";
    preferences.baiduAppId = "  baidu-id  ";
    preferences.baiduAppSecret = "  baidu-secret  ";
    preferences.volcanoAccessKeyId = "  volcano-id  ";
    preferences.volcanoAccessKeySecret = "  volcano-secret  ";
  });

  it("does not decrypt the default Caiyun token at module load or when a custom token is configured", async () => {
    preferences.caiyunToken = "  custom-token  ";
    const crypto = await import("@/shared/crypto");
    const decryptSpy = vi.spyOn(crypto, "myDecrypt");
    const { ProviderConfig } = await import("./config");

    expect(decryptSpy).not.toHaveBeenCalled();
    expect(ProviderConfig.caiyunToken).toBe("custom-token");
    expect(decryptSpy).not.toHaveBeenCalled();
  });

  it("decrypts and caches the real default Caiyun token only on first fallback read", async () => {
    const crypto = await import("@/shared/crypto");
    const decryptSpy = vi.spyOn(crypto, "myDecrypt");
    const { ProviderConfig } = await import("./config");

    expect(decryptSpy).not.toHaveBeenCalled();
    const token = ProviderConfig.caiyunToken;
    expect(token.length).toBeGreaterThan(0);
    expect(ProviderConfig.caiyunToken).toBe(token);
    expect(decryptSpy).toHaveBeenCalledTimes(1);
    void cryptoModule;
  });

  it("reads trimmed preferences lazily and respects static setter overrides", async () => {
    const { ProviderConfig, hasVolcanoAppKey } = await import("./config");

    expect(ProviderConfig.deepLAuthKey).toBe("deepl-key");
    expect(ProviderConfig.deepLEndpoint).toBe("https://deepl.example");
    expect(ProviderConfig.baiduAppId).toBe("baidu-id");
    expect(ProviderConfig.baiduAppSecret).toBe("baidu-secret");
    expect(hasVolcanoAppKey()).toBe(true);

    preferences.deepLAuthKey = "  updated-key  ";
    expect(ProviderConfig.deepLAuthKey).toBe("updated-key");

    ProviderConfig.volcanoSecretKey = "";
    expect(ProviderConfig.volcanoSecretKey).toBe("");
    expect(hasVolcanoAppKey()).toBe(false);
  });
});
