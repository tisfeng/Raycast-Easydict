// @vitest-environment jsdom

import { getSelectedText, launchCommand, LaunchType, type List, LocalStorage, showHUD } from "@raycast/api";
import type * as raycastUtils from "@raycast/utils";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TranslationContent } from "@/core/content/types";
import { LanguageDetectType, TranslationType } from "@/core/results/kinds";
import type { QueryInput } from "@/core/results/types";
import { getLastQuery, setLastQuery } from "@/features/search/lastQuery";
import { getBuiltinProviderKey } from "@/providers/catalog";
import {
  AI_PROVIDER_STORAGE_KEY,
  createEmptyAIProviderState,
  saveAIProviderState,
} from "@/providers/profiles/repository";
import type { BuiltinEnabledOverrides, StoredAIProviderState } from "@/providers/profiles/types";
import type * as providerRegistry from "@/providers/registry";
import { createDeferred } from "@/test-support/deferred";
import type { createQueryProviders } from "@/test-support/queryProviders";

import Easydict from "./easydict";
import ManageProviders from "./manage-providers";
import command from "./search-selected-text";

const provider = vi.hoisted(() => ({ requests: [] as ReturnType<typeof createQueryProviders>["translationRequests"] }));
const storage = vi.hoisted(() => new Map<string, string>());

vi.mock("@/providers/registry", async (importOriginal) => {
  const actual = await importOriginal<typeof providerRegistry>();
  const { createQueryProviders } = await import("@/test-support/queryProviders");
  const providers = createQueryProviders();
  provider.requests = providers.translationRequests;
  return {
    resolveProviderServices: (state?: StoredAIProviderState) => ({
      dictionaryServices: [],
      translationServices: actual.resolveProviderServices(state).translationServices.map((service) => ({
        ...service,
        createProvider: providers.translationService({ type: service.type }).createProvider,
      })),
    }),
  };
});

vi.mock("@/core/detect", () => ({
  detectLanguage: async () => ({ type: LanguageDetectType.Bing, language: "en", confirmed: true }),
}));

vi.mock("@raycast/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof raycastUtils>()),
  useLocalStorage: () => ({ isLoading: true }),
}));

vi.mock("@raycast/api", async () => {
  const { createElement: h } = await import("react");
  const { createCacheMock, createLocalStorageMock } = await import("@/test-support/raycastStorage");
  const localStorage = createLocalStorageMock(storage);
  const group = ({ children }: { children?: ReactNode }) => h("div", null, children);
  const action = ({ title, onAction }: { title: string; onAction?: () => void }) =>
    h("button", { onClick: onAction }, title);
  const item = ({ title, actions, accessories }: Pick<List.Item.Props, "title" | "actions" | "accessories">) => {
    const label = typeof title === "string" ? title : title.value;
    const tags = accessories?.flatMap((accessory) => {
      if (!("tag" in accessory) || accessory.tag == null) return [];
      const { tag, tooltip } = accessory;
      const value = String(typeof tag === "object" && "value" in tag ? tag.value : tag);
      return h("span", { key: value, title: tooltip ?? undefined }, value);
    });
    return h("section", { "aria-label": label }, label, tags, actions);
  };
  const ignore = () => null;
  return {
    Action: Object.assign(action, { CopyToClipboard: ignore, OpenInBrowser: ignore, Push: ignore }),
    ActionPanel: Object.assign(group, { Section: group }),
    AI: { Model: {} },
    List: Object.assign(
      ({
        children,
        isLoading,
        searchBarPlaceholder,
        searchText,
        onSearchTextChange,
      }: {
        children: ReactNode;
        isLoading: boolean;
        searchBarPlaceholder: string;
        searchText?: string;
        onSearchTextChange?: (text: string) => void;
      }) =>
        h(
          "div",
          { role: "group", "aria-label": searchBarPlaceholder, "aria-busy": isLoading },
          onSearchTextChange &&
            h("input", {
              value: searchText,
              onChange: (event: { target: HTMLInputElement }) => onSearchTextChange(event.target.value),
            }),
          children,
        ),
      {
        Section: ({ title, children }: { title?: string; children: ReactNode }) =>
          h("section", { "aria-label": title }, children),
        EmptyView: ignore,
        Item: Object.assign(item, { Detail: ignore }),
      },
    ),
    Cache: createCacheMock(),
    Color: {},
    Icon: {},
    Keyboard: { Shortcut: { Common: {} } },
    LocalStorage: { ...localStorage, getItem: vi.fn(localStorage.getItem) },
    Detail: ignore,
    open: vi.fn(),
    openCommandPreferences: vi.fn(),
    openExtensionPreferences: vi.fn(),
    showToast: vi.fn(),
    getApplications: async () => [],
    getPreferenceValues: () => ({
      language1: "en",
      language2: "zh-CHS",
      queryCacheMode: "off",
      aiQueryCacheMode: "off",
      enableAutomaticQuerySelectedText: true,
      enableSelectTargetLanguage: true,
      enableBingTranslate: true,
      enableDeepLTranslate: false,
      enableYoudaoTranslate: false,
      enableYoudaoDictionary: true,
      openAIAPIURL: "",
      openAIModel: "",
      geminiAPIURL: "",
      geminiModel: "",
    }),
    environment: { isDevelopment: false, extensionName: "easydict", launchType: "userInitiated", commandMode: "view" },
    getSelectedText: vi.fn(),
    launchCommand: vi.fn(),
    LaunchType: { UserInitiated: "userInitiated" },
    showHUD: vi.fn(),
  };
});

function renderLastLaunch() {
  const launch = vi.mocked(launchCommand).mock.lastCall?.[0];
  if (launch?.name !== "easydict") throw new Error("Search Word was not launched");
  const queryText = launch.arguments?.queryText;
  return render(
    createElement(Easydict, {
      arguments: { queryText: typeof queryText === "string" ? queryText : "" },
      launchType: LaunchType.UserInitiated,
      launchContext: launch.context ?? undefined,
    }),
  );
}

async function completeTranslation(index: number) {
  await act(async () => {
    const { query, resolve } = provider.requests[index];
    const content: TranslationContent = { kind: "translation", query, paragraphs: ["Translation"] };
    resolve(content);
  });
}

function expectTranslation(index: number, query: Pick<QueryInput, "word" | "toLanguage">) {
  return waitFor(() => {
    expect(provider.requests[index]?.query).toMatchObject(query);
  });
}

const bingKey = getBuiltinProviderKey("translation", TranslationType.Bing);
const youdaoKey = getBuiltinProviderKey("translation", TranslationType.Youdao);

function saveBuiltinSettings(builtinEnabled: BuiltinEnabledOverrides) {
  return saveAIProviderState({ ...createEmptyAIProviderState(), builtinEnabled });
}

function holdProviderConfiguration() {
  const read = createDeferred<string | undefined>();
  vi.mocked(LocalStorage.getItem).mockImplementation(async (key) =>
    key === AI_PROVIDER_STORAGE_KEY ? read.promise : storage.get(key),
  );
  return () => {
    vi.mocked(LocalStorage.getItem).mockReset();
    read.resolve(storage.get(AI_PROVIDER_STORAGE_KEY));
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  provider.requests.length = 0;
  storage.clear();
  setLastQuery("");
});

afterEach(cleanup);

describe("Search Selected Text", () => {
  beforeEach(async () => {
    await saveBuiltinSettings({ [youdaoKey]: false });
  });
  it("restores the manually selected target without applying it to the next selection", async () => {
    setLastQuery("previous");
    vi.mocked(getSelectedText).mockResolvedValue("  house \n");
    await command();
    const first = renderLastLaunch();
    await expectTranslation(0, { word: "house", toLanguage: "zh-CHS" });
    await completeTranslation(0);

    fireEvent.click(screen.getByRole("button", { name: "Japanese" }));
    await expectTranslation(1, { word: "house", toLanguage: "ja" });
    first.unmount();

    vi.mocked(getSelectedText).mockRejectedValue(new Error("Unable to get selected text"));
    await command();
    const reopened = renderLastLaunch();
    await expectTranslation(2, { word: "house", toLanguage: "ja" });
    reopened.unmount();

    vi.mocked(getSelectedText).mockResolvedValue("garden");
    await command();
    renderLastLaunch();
    await expectTranslation(3, { word: "garden", toLanguage: "zh-CHS" });
  });

  it("reopens the last search when nothing is selected", async () => {
    setLastQuery("house");
    vi.mocked(getSelectedText).mockRejectedValue(new Error("Unable to get selected text"));

    await command();
    renderLastLaunch();

    await expectTranslation(0, { word: "house", toLanguage: "zh-CHS" });
  });

  it("reopens a displayed launch text that is still waiting for providers", async () => {
    setLastQuery("previous");
    const finishLoading = holdProviderConfiguration();
    const search = searchWord("original");

    vi.mocked(getSelectedText).mockRejectedValue(new Error("Unable to get selected text"));
    await command();

    expect(launchCommand).toHaveBeenCalledWith(
      expect.objectContaining({ context: { selection: { text: "original" } } }),
    );

    await act(async () => finishLoading());
    search.unmount();
  });

  it("opens an empty search without taking a second selection when the last search was cleared", async () => {
    setLastQuery("house");
    setLastQuery("");
    vi.mocked(getSelectedText).mockResolvedValueOnce("   ").mockResolvedValue("another selection");

    await command();
    await act(async () => {
      renderLastLaunch();
    });

    expect(getSelectedText).toHaveBeenCalledTimes(1);
    expect(provider.requests).toHaveLength(0);
  });

  it("shows a HUD when Search Word cannot be launched", async () => {
    vi.mocked(getSelectedText).mockResolvedValue("house");
    vi.mocked(launchCommand).mockRejectedValue(new Error("launch failed"));

    await command();

    expect(showHUD).toHaveBeenCalledWith("⚠️ Failed to query Easy Dictionary");
  });

  it.each([
    { queryText: "  argument  ", fallbackText: "fallback", word: "argument", selectionReads: 0 },
    { queryText: "", fallbackText: "  fallback  ", word: "fallback", selectionReads: 0 },
    { queryText: "", fallbackText: undefined, word: "selected", selectionReads: 1 },
  ])("looks up $word for a regular Search Word launch", async ({ queryText, fallbackText, word, selectionReads }) => {
    vi.mocked(getSelectedText).mockResolvedValue("  selected  ");

    render(createElement(Easydict, { arguments: { queryText }, fallbackText, launchType: LaunchType.UserInitiated }));

    await expectTranslation(0, { word, toLanguage: "zh-CHS" });
    expect(getSelectedText).toHaveBeenCalledTimes(selectionReads);
  });
});

function searchWord(queryText: string) {
  return render(createElement(Easydict, { arguments: { queryText }, launchType: LaunchType.UserInitiated }));
}

function translationResults(type: TranslationType) {
  return within(screen.getByRole("region", { name: (name) => name.startsWith(type) }));
}

describe("Search Word provider startup", () => {
  it.each([TranslationType.DeepL, TranslationType.Youdao])(
    "shows a standalone %s result when enabled only in Manage Providers",
    async (type) => {
      await saveBuiltinSettings({ [bingKey]: false, [getBuiltinProviderKey("translation", type)]: true });
      searchWord("sample sentence");
      await expectTranslation(0, { word: "sample sentence", toLanguage: "zh-CHS" });
      await completeTranslation(0);

      expect(translationResults(type).getByText("Translation")).toBeTruthy();
    },
  );

  it("keeps the search empty if the user clears the launch text while providers load", async () => {
    setLastQuery("previous");
    const finishLoading = holdProviderConfiguration();
    searchWord("original");
    const input = screen.getByRole<HTMLInputElement>("textbox");
    expect(input.value).toBe("original");
    fireEvent.change(input, { target: { value: "" } });

    await act(async () => finishLoading());

    expect(input.value).toBe("");
    expect(provider.requests).toHaveLength(0);
    expect(getLastQuery()).toBeUndefined();
  });

  it("keeps edits made while providers and the launch selection are still loading", async () => {
    await saveBuiltinSettings({ [youdaoKey]: false });
    const selection = createDeferred<string>();
    vi.mocked(getSelectedText).mockReturnValueOnce(selection.promise);
    const finishLoading = holdProviderConfiguration();
    searchWord("");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "typed" } });

    await act(async () => finishLoading());
    await expectTranslation(0, { word: "typed", toLanguage: "zh-CHS" });
    await act(async () => selection.resolve("previous selection"));
    expect(provider.requests).toHaveLength(1);
    expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("typed");
  });
});

async function providerActions(type: TranslationType) {
  return within(await screen.findByRole("region", { name: type }));
}

it("honors a disabled built-in from startup and restores its default without resetting other providers", async () => {
  await saveBuiltinSettings({ [youdaoKey]: false });

  const manage = render(createElement(ManageProviders));
  const bing = await providerActions(TranslationType.Bing);
  expect(bing.getByText("Enabled")).toBeTruthy();
  fireEvent.click(bing.getByRole("button", { name: "Disable Provider" }));
  await bing.findByRole("button", { name: "Enable Provider" });
  expect(bing.getByText("Disabled*")).toBeTruthy();
  manage.unmount();

  const finishLoading = holdProviderConfiguration();
  const search = searchWord("house");
  await act(async () => {});
  expect(provider.requests).toHaveLength(0);
  await act(async () => finishLoading());
  await screen.findByRole("group", { name: "Search word or translate text...", busy: false });
  expect(provider.requests).toHaveLength(0);
  search.unmount();

  const reopened = render(createElement(ManageProviders));
  const savedBing = await providerActions(TranslationType.Bing);
  fireEvent.click(savedBing.getByRole("button", { name: "Follow Extension Settings" }));
  await savedBing.findByRole("button", { name: "Disable Provider" });
  expect(savedBing.getByText("Enabled")).toBeTruthy();
  const youdao = await providerActions(TranslationType.Youdao);
  expect(youdao.getByRole("button", { name: "Enable Provider" })).toBeTruthy();
  expect(youdao.getByRole("button", { name: "Follow Extension Settings" })).toBeTruthy();
  reopened.unmount();

  searchWord("house");
  await expectTranslation(0, { word: "house", toLanguage: "zh-CHS" });
  await completeTranslation(0);
  expect(translationResults(TranslationType.Bing).getByText("Translation")).toBeTruthy();
  expect(provider.requests).toHaveLength(1);
});

describe("Manage Providers built-in overrides", () => {
  it("drops the redundant override when toggling a default-enabled provider off and back on", async () => {
    render(createElement(ManageProviders));
    const bing = await providerActions(TranslationType.Bing);
    expect(bing.getByText("Enabled")).toBeTruthy();
    expect(bing.queryByRole("button", { name: "Follow Extension Settings" })).toBeNull();

    fireEvent.click(bing.getByRole("button", { name: "Disable Provider" }));
    await bing.findByRole("button", { name: "Enable Provider" });
    expect(bing.getByText("Disabled*")).toBeTruthy();
    expect(bing.getByRole("button", { name: "Follow Extension Settings" })).toBeTruthy();

    fireEvent.click(bing.getByRole("button", { name: "Enable Provider" }));
    await bing.findByRole("button", { name: "Disable Provider" });
    expect(bing.getByText("Enabled")).toBeTruthy();
    expect(bing.queryByText("Enabled*")).toBeNull();
    expect(bing.queryByRole("button", { name: "Follow Extension Settings" })).toBeNull();
  });

  it("supports promoting, restoring, and disabling a supplement-enabled provider", async () => {
    render(createElement(ManageProviders));
    const youdao = await providerActions(TranslationType.Youdao);
    expect(youdao.getByText("Enabled via Youdao Dictionary")).toBeTruthy();
    expect(youdao.getByRole("button", { name: "Enable Provider" })).toBeTruthy();
    expect(youdao.getByRole("button", { name: "Disable Provider" })).toBeTruthy();
    expect(youdao.queryByRole("button", { name: "Follow Extension Settings" })).toBeNull();

    fireEvent.click(youdao.getByRole("button", { name: "Enable Provider" }));
    await youdao.findByRole("button", { name: "Follow Extension Settings" });
    expect(youdao.getByText("Enabled*")).toBeTruthy();
    expect(youdao.getByRole("button", { name: "Disable Provider" })).toBeTruthy();
    expect(youdao.queryByRole("button", { name: "Enable Provider" })).toBeNull();

    fireEvent.click(youdao.getByRole("button", { name: "Follow Extension Settings" }));
    await youdao.findByText("Enabled via Youdao Dictionary");
    expect(youdao.queryByRole("button", { name: "Follow Extension Settings" })).toBeNull();

    fireEvent.click(youdao.getByRole("button", { name: "Disable Provider" }));
    await youdao.findByRole("button", { name: "Follow Extension Settings" });
    expect(youdao.getByText("Disabled*")).toBeTruthy();
    expect(youdao.getByRole("button", { name: "Enable Provider" })).toBeTruthy();
    expect(youdao.queryByRole("button", { name: "Disable Provider" })).toBeNull();
  });
});
