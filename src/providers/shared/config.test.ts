/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  preferences: {
    deepLAuthKey: "  deepl-key  ",
    deepLEndpoint: "  https://deepl.example  ",
    caiyunToken: "",
    baiduAppId: "  baidu-id  ",
    baiduAppSecret: "  baidu-secret  ",
    volcanoAccessKeyId: "  volcano-id  ",
    volcanoAccessKeySecret: "  volcano-secret  ",
  } as Record<string, string | undefined>,
  myDecrypt: vi.fn(() => "decrypted-caiyun-token"),
}));

vi.mock("@/consts", () => ({ myPreferences: mocks.preferences }));
vi.mock("@/shared/crypto", () => ({ myDecrypt: mocks.myDecrypt }));

describe("ProviderConfig lazy evaluation", () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.myDecrypt.mockClear();
    mocks.preferences.deepLAuthKey = "  deepl-key  ";
    mocks.preferences.deepLEndpoint = "  https://deepl.example  ";
    mocks.preferences.caiyunToken = "";
    mocks.preferences.baiduAppId = "  baidu-id  ";
    mocks.preferences.baiduAppSecret = "  baidu-secret  ";
    mocks.preferences.volcanoAccessKeyId = "  volcano-id  ";
    mocks.preferences.volcanoAccessKeySecret = "  volcano-secret  ";
  });

  it("does not decrypt the default Caiyun token at module load or when a custom token is configured", async () => {
    mocks.preferences.caiyunToken = "  custom-token  ";
    const { ProviderConfig } = await import("./config");

    expect(mocks.myDecrypt).not.toHaveBeenCalled();
    expect(ProviderConfig.caiyunToken).toBe("custom-token");
    expect(mocks.myDecrypt).not.toHaveBeenCalled();
  });

  it("decrypts and caches the default Caiyun token only on first fallback read", async () => {
    const { ProviderConfig } = await import("./config");

    expect(mocks.myDecrypt).not.toHaveBeenCalled();
    expect(ProviderConfig.caiyunToken).toBe("decrypted-caiyun-token");
    expect(ProviderConfig.caiyunToken).toBe("decrypted-caiyun-token");
    expect(mocks.myDecrypt).toHaveBeenCalledTimes(1);
  });

  it("reads trimmed preferences lazily and respects static setter overrides", async () => {
    const { ProviderConfig, hasVolcanoAppKey } = await import("./config");

    expect(ProviderConfig.deepLAuthKey).toBe("deepl-key");
    expect(ProviderConfig.deepLEndpoint).toBe("https://deepl.example");
    expect(ProviderConfig.baiduAppId).toBe("baidu-id");
    expect(ProviderConfig.baiduAppSecret).toBe("baidu-secret");
    expect(hasVolcanoAppKey()).toBe(true);

    mocks.preferences.deepLAuthKey = "  updated-key  ";
    expect(ProviderConfig.deepLAuthKey).toBe("updated-key");

    ProviderConfig.volcanoSecretKey = "";
    expect(ProviderConfig.volcanoSecretKey).toBe("");
    expect(hasVolcanoAppKey()).toBe(false);
  });
});
