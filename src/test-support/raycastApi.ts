import { createElement, type ReactNode } from "react";

import { createCacheMock, createLocalStorageMock } from "./raycastStorage";

function createDefaultPreferences(): Preferences {
  return {
    language1: "zh-CHS",
    language2: "en",
    bingHost: "",
    enableAutomaticQuerySelectedText: true,
    showOpenInEudicFirst: false,
    enableDetectLanguageSpeedFirst: true,
    enableAutomaticPlayWordAudio: true,
    enableSelectTargetLanguage: false,
    queryCacheMode: "off",
    aiQueryCacheMode: "off",
    enableBaiduLanguageDetect: true,
    enableVolcanoLanguageDetect: false,
    enableAppleTranslate: false,
    flagsAreNotLanguages: false,
    enableAutomaticAddFavoriteToAnki: false,
    ankiDeckName: "Easydict",
    ankiConnectUrl: "http://127.0.0.1:8765",
    enableYoudaoDictionary: true,
    enableLingueeDictionary: true,
    enableWiktionaryDictionary: false,
    enableOpenAITranslate: false,
    enableGeminiTranslate: false,
    enableDeepLTranslate: false,
    enableDeepLXTranslate: true,
    enableGoogleTranslate: false,
    enableBingTranslate: true,
    enableBaiduTranslate: false,
    enableVolcanoTranslate: false,
    enableYoudaoTranslate: false,
    enableCaiyunTranslate: false,
    servicesOrder: "",
    openAIAPIURL: "https://api.openai.com/v1",
    openAIModel: "gpt-5.4-mini",
    forceMaxCompletionTokens: false,
    geminiAPIURL: "https://generativelanguage.googleapis.com",
    geminiModel: "gemini-3.5-flash",
    deepLEndpoint: "",
    volcanoAccessKeyId: "",
  };
}

const Passthrough = ({ children }: { children?: ReactNode }) => createElement("div", null, children);
const Empty = () => null;
const stringLookup = new Proxy<Record<string, string>>(
  {},
  {
    get(_target, key) {
      return String(key);
    },
  },
);

export const Cache = createCacheMock();
export const LocalStorage = createLocalStorageMock(new Map());

export const environment = {
  appearance: "light" as const,
  assetsPath: "",
  commandMode: "view" as const,
  commandName: "easydict",
  extensionName: "easydict",
  isDevelopment: false,
  launchType: "userInitiated" as const,
  raycastVersion: "1.0.0",
  supportPath: "",
  textSize: "medium" as const,
  canAccess: () => false,
};

export const LaunchType = {
  UserInitiated: "userInitiated",
  Background: "background",
} as const;

export const Toast = {
  Style: {
    Success: "success",
    Failure: "failure",
    Animated: "animated",
  },
} as const;

export const Alert = {
  ActionStyle: {
    Default: "default",
    Cancel: "cancel",
    Destructive: "destructive",
  },
} as const;

export const Color = stringLookup;
export const Icon = stringLookup;

export const Keyboard = {
  Shortcut: {
    Common: new Proxy(
      {},
      {
        get(_target, key) {
          return { modifiers: ["cmd"], key: String(key) };
        },
      },
    ),
  },
};

export const AI = {
  Model: {},
  ask: async () => "",
};

export const Clipboard = {
  copy: async () => undefined,
  paste: async () => undefined,
  clear: async () => undefined,
  readText: async () => undefined,
  read: async () => ({ text: "" }),
};

export const OAuth = {
  PKCEClient: class {},
};

export const Action = Object.assign(Empty, {
  Style: { Regular: "regular", Destructive: "destructive" },
  CopyToClipboard: Empty,
  Open: Empty,
  OpenInBrowser: Empty,
  OpenWith: Empty,
  Paste: Empty,
  Push: Empty,
  ShowInFinder: Empty,
  SubmitForm: Empty,
  Trash: Empty,
});

export const ActionPanel = Object.assign(Passthrough, {
  Section: Passthrough,
  Submenu: Passthrough,
});

export const Detail = Object.assign(Passthrough, { Metadata: Empty });
export const Form = Object.assign(Passthrough, {
  Description: Empty,
  Dropdown: Object.assign(Passthrough, { Item: Empty, Section: Passthrough }),
  FilePicker: Empty,
  PasswordField: Empty,
  Separator: Empty,
  TextArea: Empty,
  TextField: Empty,
  Checkbox: Empty,
});
export const List = Object.assign(Passthrough, {
  Dropdown: Object.assign(Passthrough, { Item: Empty, Section: Passthrough }),
  EmptyView: Empty,
  Item: Object.assign(Passthrough, { Detail: Empty }),
  Section: Passthrough,
});
export const MenuBarExtra = Object.assign(Passthrough, {
  Item: Empty,
  Section: Passthrough,
  Separator: Empty,
  Submenu: Passthrough,
});

export function getPreferenceValues<T = Preferences>(): T {
  return createDefaultPreferences() as T;
}

export async function showToast(options: Record<string, unknown> = {}) {
  return {
    style: options.style,
    title: options.title ?? "",
    message: options.message,
    hide: async () => undefined,
    show: async () => undefined,
  };
}

export async function showHUD() {
  return undefined;
}

export async function open() {
  return undefined;
}

export async function openCommandPreferences() {
  return undefined;
}

export async function openExtensionPreferences() {
  return undefined;
}

export async function closeMainWindow() {
  return undefined;
}

export async function confirmAlert() {
  return false;
}

export async function getApplications() {
  return [];
}

export async function getSelectedText() {
  return "";
}

export async function launchCommand() {
  return undefined;
}

export function useNavigation() {
  return {
    push: () => undefined,
    pop: () => undefined,
  };
}
