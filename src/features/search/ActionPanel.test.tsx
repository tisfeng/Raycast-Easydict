// @vitest-environment jsdom

import type * as raycastApi from "@raycast/api";
import { cleanup, fireEvent, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ViewRow } from "@/core/content/viewTypes";
import { TranslationType } from "@/core/results/kinds";
import { createCacheMock } from "@/test-support/raycastStorage";

import { ListActionPanel } from "./ActionPanel";

const mocks = vi.hoisted(() => ({
  open: vi.fn(),
  openExtensionPreferences: vi.fn(),
  showToast: vi.fn(),
  playQueryWordAudio: vi.fn(),
  playTTS: vi.fn(),
  preferences: {
    showOpenInEudicFirst: false,
    enableSelectTargetLanguage: false,
    flagsAreNotLanguages: false,
    queryCacheMode: "off" as "off" | "words" | "all",
    aiQueryCacheMode: "off" as "off" | "words" | "all",
  },
}));

vi.mock("@raycast/api", async (importOriginal) => {
  const actual = await importOriginal<typeof raycastApi>();
  const Action = Object.assign(
    ({ title, onAction }: { title: string; onAction?: () => void }) => (
      <button type="button" data-action-title={title} onClick={() => onAction?.()}>
        {title}
      </button>
    ),
    {
      CopyToClipboard: ({ title, onCopy }: { title: string; onCopy?: () => void }) => (
        <button type="button" data-action-title={title} onClick={() => onCopy?.()}>
          {title}
        </button>
      ),
      OpenInBrowser: ({ title }: { title: string }) => (
        <button type="button" data-action-title={title}>
          {title}
        </button>
      ),
      Push: ({ title, onPush }: { title: string; onPush?: () => void }) => (
        <button type="button" data-action-title={title} onClick={() => onPush?.()}>
          {title}
        </button>
      ),
    },
  );
  const ActionPanel = Object.assign(
    ({ children }: { children?: ReactNode }) => <div data-testid="action-panel">{children}</div>,
    {
      Section: ({ title, children }: { title?: string; children?: ReactNode }) => (
        <section data-section-title={title ?? ""}>{children}</section>
      ),
    },
  );
  return {
    ...actual,
    Action,
    ActionPanel,
    Cache: createCacheMock(),
    getPreferenceValues: () => mocks.preferences,
    open: mocks.open,
    openExtensionPreferences: mocks.openExtensionPreferences,
    showToast: mocks.showToast,
  };
});

vi.mock("@/core/audio", () => ({
  playQueryWordAudio: mocks.playQueryWordAudio,
  playTTS: mocks.playTTS,
}));

function createDisplayItem(): ViewRow {
  return {
    kind: "translation",
    title: "hello",
    subtitle: "",
    copyText: "你好",
    textLanguage: "zh-CHS",
    renderBody: () => "你好",
    service: {
      serviceId: "static:google",
      serviceLabel: "Google Translate",
      kind: "translation",
      type: TranslationType.Google,
      query: {
        word: "hello",
        fromLanguage: "en",
        toLanguage: "zh-CHS",
      },
    },
  };
}

function renderPanel(overrides: Partial<Parameters<typeof ListActionPanel>[0]> = {}) {
  return render(
    <ListActionPanel
      displayItem={createDisplayItem()}
      isInstalledEudic={true}
      isShowingReleasePrompt={false}
      isFavorite={false}
      onToggleFavorite={vi.fn()}
      onHideReleasePrompt={vi.fn()}
      onLanguageUpdate={vi.fn()}
      onRequery={vi.fn()}
      {...overrides}
    />,
  );
}

beforeEach(() => {
  mocks.open.mockReset().mockResolvedValue(undefined);
  mocks.openExtensionPreferences.mockReset().mockResolvedValue(undefined);
  mocks.showToast.mockReset().mockImplementation(async (options) => ({ ...options }));
  mocks.playQueryWordAudio.mockReset().mockResolvedValue(undefined);
  mocks.playTTS.mockReset().mockResolvedValue(undefined);
  mocks.preferences.showOpenInEudicFirst = false;
});

afterEach(() => {
  cleanup();
});

describe("ListActionPanel", () => {
  it("keeps primary actions first even when the release prompt is active", () => {
    const onHideReleasePrompt = vi.fn();
    const { container, getByText } = renderPanel({
      isShowingReleasePrompt: true,
      onHideReleasePrompt,
    });

    const buttons = Array.from(container.querySelectorAll("button[data-action-title]"));
    const titles = buttons.map((button) => button.getAttribute("data-action-title"));

    expect(titles[0]).toBe("Copy Text");
    expect(titles[1]).toBe("Add to Favorites");
    expect(titles).toContain("Show Stroke Order");
    expect(titles).toContain("Open in Google Translate");
    expect(titles).toContain("✨ New Version Released");
    expect(titles).not.toContain("Recent Updates");
    expect(titles.indexOf("✨ New Version Released")).toBeGreaterThan(titles.indexOf("Requery All Services"));

    fireEvent.click(getByText("✨ New Version Released"));
    expect(onHideReleasePrompt).toHaveBeenCalledOnce();
  });

  it("shows Open in Eudic App first when configured and reports failure through Raycast toast", async () => {
    mocks.preferences.showOpenInEudicFirst = true;
    const failure = new Error("application missing");
    mocks.open.mockRejectedValueOnce(failure);

    const { container, getByText } = renderPanel({ isShowingReleasePrompt: true });

    const firstAction = container.querySelector("button[data-action-title]");
    expect(firstAction?.getAttribute("data-action-title")).toBe("Open in Eudic App");

    fireEvent.click(getByText("Open in Eudic App"));

    await vi.waitFor(() => {
      expect(mocks.showToast).toHaveBeenCalledWith(
        expect.objectContaining({
          style: "failure",
          title: "Failed to Open Eudic",
          message: "application missing",
        }),
      );
    });
  });

  it("opens extension preferences from the Preferences action", () => {
    const { getByText } = renderPanel();

    fireEvent.click(getByText("Preferences"));

    expect(mocks.openExtensionPreferences).toHaveBeenCalledOnce();
  });

  it("formats rejected query and result audio playback through the real error toast boundary", async () => {
    mocks.playQueryWordAudio.mockRejectedValueOnce(new Error("query tts failed"));
    mocks.playTTS.mockRejectedValueOnce(new Error("result tts failed"));

    const { getByText } = renderPanel();

    fireEvent.click(getByText("Read Query Text"));
    fireEvent.click(getByText("Read Result Text"));

    await vi.waitFor(() => {
      expect(mocks.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ style: "failure", title: "Error", message: "query tts failed" }),
      );
      expect(mocks.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ style: "failure", title: "Error", message: "result tts failed" }),
      );
    });
  });
});
