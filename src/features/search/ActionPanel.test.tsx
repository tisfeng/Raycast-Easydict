// @vitest-environment jsdom

import { cleanup, fireEvent, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ViewRow } from "@/core/content/viewTypes";
import { TranslationType } from "@/core/results/kinds";

import { ListActionPanel } from "./ActionPanel";

const mocks = vi.hoisted(() => ({
  open: vi.fn(),
  openExtensionPreferences: vi.fn(),
  showToast: vi.fn(),
  showFailureToast: vi.fn(),
  showErrorToast: vi.fn(),
  playQueryWordAudio: vi.fn(),
  playTTS: vi.fn(),
  clearQueryCache: vi.fn(),
  hasEnabledQueryCache: vi.fn(() => false),
  preferences: {
    showOpenInEudicFirst: false,
    enableSelectTargetLanguage: false,
    flagsAreNotLanguages: false,
  },
}));

vi.mock("@raycast/api", () => {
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
    Action,
    ActionPanel,
    Color: { Yellow: "yellow" },
    Detail: () => null,
    Icon: {
      ArrowClockwise: "arrow-clockwise",
      ArrowRight: "arrow-right",
      Brush: "brush",
      Document: "document",
      Eye: "eye",
      Gear: "gear",
      Globe: "globe",
      MagnifyingGlass: "magnifying-glass",
      Play: "play",
      QuestionMark: "question-mark",
      Star: "star",
      Stars: "stars",
      Trash: "trash",
    },
    Keyboard: {
      Shortcut: {
        Common: {
          Pin: { modifiers: ["cmd", "shift"], key: "p" },
          Open: { modifiers: ["cmd"], key: "o" },
        },
      },
    },
    open: mocks.open,
    openExtensionPreferences: mocks.openExtensionPreferences,
    showToast: mocks.showToast,
    Toast: { Style: { Success: "success", Failure: "failure" } },
  };
});

vi.mock("@raycast/utils", () => ({
  showFailureToast: mocks.showFailureToast,
}));

vi.mock("@/consts", () => ({
  EASYDICT_VERSION: "2.0.0",
  FEEDBACK_URL: "https://example.com/feedback",
  RELEASE_MARKDOWN: "# Release",
  getReleaseTagUrl: (version: string) => `https://example.com/releases/${version}`,
  myPreferences: mocks.preferences,
}));

vi.mock("@/core/audio", () => ({
  playQueryWordAudio: mocks.playQueryWordAudio,
  playTTS: mocks.playTTS,
}));

vi.mock("@/core/content/render", () => ({
  renderStandaloneRow: vi.fn(() => "details"),
}));

vi.mock("@/core/query/cache", () => ({
  clearQueryCache: mocks.clearQueryCache,
  hasEnabledQueryCache: mocks.hasEnabledQueryCache,
}));

vi.mock("@/core/results/icons", () => ({
  getQueryTypeIcon: vi.fn(() => "icon"),
}));

vi.mock("@/features/stroke-order", () => ({
  StrokeOrderPage: () => null,
  getStrokeOrderCharacters: vi.fn(() => []),
}));

vi.mock("@/providers/web", () => ({
  webQueryServices: [],
}));

vi.mock("@/shared/errors", () => ({
  showErrorToast: mocks.showErrorToast,
}));

vi.mock("@/shared/logger", () => ({
  logError: vi.fn(),
  logTrace: vi.fn(),
}));

vi.mock("./lastQuery", () => ({
  clearLastQuery: vi.fn(),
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
  mocks.showToast.mockReset();
  mocks.showFailureToast.mockReset().mockResolvedValue(undefined);
  mocks.showErrorToast.mockReset().mockResolvedValue(undefined);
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
    expect(titles).toContain("✨ New Version Released");
    expect(titles).not.toContain("Recent Updates");
    expect(titles.indexOf("✨ New Version Released")).toBeGreaterThan(titles.indexOf("Requery All Services"));

    fireEvent.click(getByText("✨ New Version Released"));
    expect(onHideReleasePrompt).toHaveBeenCalledOnce();
  });

  it("shows Open in Eudic App first when configured and passes raw errors to showFailureToast", async () => {
    mocks.preferences.showOpenInEudicFirst = true;
    const failure = new Error("application missing");
    mocks.open.mockRejectedValueOnce(failure);

    const { container, getByText } = renderPanel({ isShowingReleasePrompt: true });

    const firstAction = container.querySelector("button[data-action-title]");
    expect(firstAction?.getAttribute("data-action-title")).toBe("Open in Eudic App");

    fireEvent.click(getByText("Open in Eudic App"));

    await vi.waitFor(() => {
      expect(mocks.showFailureToast).toHaveBeenCalledWith(failure, { title: "Failed to Open Eudic" });
    });
  });

  it("opens extension preferences from the Preferences action", () => {
    const { getByText } = renderPanel();

    fireEvent.click(getByText("Preferences"));

    expect(mocks.openExtensionPreferences).toHaveBeenCalledOnce();
  });

  it("routes rejected query and result audio playback through showErrorToast", async () => {
    const queryAudioError = new Error("query tts failed");
    const resultAudioError = new Error("result tts failed");
    mocks.playQueryWordAudio.mockRejectedValueOnce(queryAudioError);
    mocks.playTTS.mockRejectedValueOnce(resultAudioError);

    const { getByText } = renderPanel();

    fireEvent.click(getByText("Read Query Text"));
    fireEvent.click(getByText("Read Result Text"));

    await vi.waitFor(() => {
      expect(mocks.showErrorToast).toHaveBeenCalledWith(queryAudioError);
      expect(mocks.showErrorToast).toHaveBeenCalledWith(resultAudioError);
    });
  });
});
