/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import { myPreferences } from "@/consts";
import { myDecrypt } from "@/shared/crypto";

type ProviderConfigKey =
  | "deepLAuthKey"
  | "deepLEndpoint"
  | "caiyunToken"
  | "baiduAppId"
  | "baiduAppSecret"
  | "volcanoSecretId"
  | "volcanoSecretKey";

/**
 * Service keys.
 *
 * * NOTE: Please apply for your own keys as much as possible. Please do not abuse them, otherwise I have to revoke them 😑。
 */
export class ProviderConfig {
  // This is a official test token from https://open.caiyunapp.com/%E4%BA%94%E5%88%86%E9%92%9F%E5%AD%A6%E4%BC%9A%E5%BD%A9%E4%BA%91%E5%B0%8F%E8%AF%91_API
  private static readonly defaultEncryptedCaiyunToken =
    "2/6GZx97PFiA2wMgeMkzlCNmanp2SKdCR9PeD4fFYDgARu0JUEWuDmf4BS+pLEqo";
  private static cachedDefaultCaiyunToken: string | undefined;
  private static readonly overrides = new Map<ProviderConfigKey, string | undefined>();

  private static getDefaultCaiyunToken(): string {
    this.cachedDefaultCaiyunToken ??= myDecrypt(this.defaultEncryptedCaiyunToken);
    return this.cachedDefaultCaiyunToken;
  }

  private static read(key: ProviderConfigKey, fallback: () => string | undefined): string | undefined {
    return this.overrides.has(key) ? this.overrides.get(key) : fallback();
  }

  static get deepLAuthKey(): string | undefined {
    return this.read("deepLAuthKey", () => myPreferences.deepLAuthKey?.trim());
  }

  static set deepLAuthKey(value: string | undefined) {
    this.overrides.set("deepLAuthKey", value);
  }

  static get deepLEndpoint(): string {
    return this.read("deepLEndpoint", () => myPreferences.deepLEndpoint?.trim()) ?? "";
  }

  static set deepLEndpoint(value: string | undefined) {
    this.overrides.set("deepLEndpoint", value);
  }

  static get caiyunToken(): string {
    return this.read("caiyunToken", () => myPreferences.caiyunToken?.trim() || this.getDefaultCaiyunToken()) ?? "";
  }

  static set caiyunToken(value: string | undefined) {
    this.overrides.set("caiyunToken", value);
  }

  // baidu app id and secret
  static get baiduAppId(): string | undefined {
    return this.read("baiduAppId", () => myPreferences.baiduAppId?.trim());
  }

  static set baiduAppId(value: string | undefined) {
    this.overrides.set("baiduAppId", value);
  }

  static get baiduAppSecret(): string | undefined {
    return this.read("baiduAppSecret", () => myPreferences.baiduAppSecret?.trim());
  }

  static set baiduAppSecret(value: string | undefined) {
    this.overrides.set("baiduAppSecret", value);
  }

  static get volcanoSecretId(): string | undefined {
    return this.read("volcanoSecretId", () => myPreferences.volcanoAccessKeyId?.trim());
  }

  static set volcanoSecretId(value: string | undefined) {
    this.overrides.set("volcanoSecretId", value);
  }

  static get volcanoSecretKey(): string | undefined {
    return this.read("volcanoSecretKey", () => myPreferences.volcanoAccessKeySecret?.trim());
  }

  static set volcanoSecretKey(value: string | undefined) {
    this.overrides.set("volcanoSecretKey", value);
  }
}

export function hasVolcanoAppKey(): boolean {
  return !!(ProviderConfig.volcanoSecretId && ProviderConfig.volcanoSecretKey);
}
