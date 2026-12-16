// @vitest-environment jsdom

import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WindowsRecognizerLanguage } from "@/core/ocr/windows";

import Command from "./ocr-language";

const mocks = vi.hoisted(() => ({
  getAvailableWindowsLanguages: vi.fn<() => Promise<WindowsRecognizerLanguage[]>>(),
  getWindowsRecognitionLanguage: vi.fn<() => Promise<string>>(),
  setWindowsRecognitionLanguage: vi.fn<(tag: string) => Promise<void>>(),
  showToast: vi.fn(),
}));

vi.mock("@raycast/api", () => {
  const Action = ({ title, onAction }: { title: string; onAction?: () => void }) => (
    <button type="button" onClick={() => onAction?.()}>
      {title}
    </button>
  );
  const ActionPanel = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const List = Object.assign(
    ({ isLoading, children }: { isLoading?: boolean; children?: ReactNode }) => (
      <div data-testid="list" data-loading={String(Boolean(isLoading))}>
        {children}
      </div>
    ),
    {
      Section: ({ title, children }: { title?: string; children?: ReactNode }) => (
        <section data-section={title ?? ""}>
          <h2>{title}</h2>
          {children}
        </section>
      ),
      Item: ({
        title,
        subtitle,
        accessories,
        actions,
      }: {
        title: string;
        subtitle?: string;
        accessories?: Array<{ text?: string; icon?: { source?: string } }>;
        actions?: ReactNode;
      }) => {
        const selected = Boolean(accessories?.some((item) => item.icon?.source === "checkmark"));
        return (
          <div data-item-title={title} data-selected={String(selected)}>
            <span>{title}</span>
            {subtitle ? <span>{subtitle}</span> : null}
            {actions}
          </div>
        );
      },
      EmptyView: ({ title, description }: { title: string; description?: string }) => (
        <div data-testid="empty-view">
          <span>{title}</span>
          {description ? <span>{description}</span> : null}
        </div>
      ),
    },
  );
  return {
    Action,
    ActionPanel,
    Clipboard: { copy: vi.fn() },
    Color: { Green: "green", Orange: "orange" },
    environment: { launchType: "userInitiated", commandName: "ocr-language" },
    Icon: { Checkmark: "checkmark", Warning: "warning" },
    LaunchType: { Background: "background", UserInitiated: "userInitiated" },
    List,
    showToast: mocks.showToast,
    Toast: { Style: { Success: "success", Failure: "failure" } },
  };
});

vi.mock("@/core/ocr/windows", () => ({
  getAvailableWindowsLanguages: mocks.getAvailableWindowsLanguages,
  getWindowsRecognitionLanguage: mocks.getWindowsRecognitionLanguage,
  setWindowsRecognitionLanguage: mocks.setWindowsRecognitionLanguage,
}));

const originalPlatform = Object.getOwnPropertyDescriptor(process, "platform");

function setPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, "platform", { value: platform, configurable: true });
}

beforeEach(() => {
  setPlatform("win32");
  mocks.getAvailableWindowsLanguages.mockReset();
  mocks.getWindowsRecognitionLanguage.mockReset();
  mocks.setWindowsRecognitionLanguage.mockReset().mockResolvedValue(undefined);
  mocks.showToast.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  if (originalPlatform) {
    Object.defineProperty(process, "platform", originalPlatform);
  }
});

describe("ocr-language command", () => {
  it("shows a Windows-only notice on non-Windows platforms", () => {
    setPlatform("darwin");

    const { getByText } = render(<Command />);

    expect(getByText("Windows Only")).toBeTruthy();
    expect(mocks.getAvailableWindowsLanguages).not.toHaveBeenCalled();
  });

  it("loads installed languages, marks the saved selection, and updates selection on action", async () => {
    mocks.getAvailableWindowsLanguages.mockResolvedValue([
      { tag: "en-US", displayName: "English (United States)" },
      { tag: "ja-JP", displayName: "Japanese" },
    ]);
    mocks.getWindowsRecognitionLanguage.mockResolvedValue("en-US");

    const { container } = render(<Command />);

    await waitFor(() => {
      expect(
        container.querySelector('[data-item-title="English (United States)"]')?.getAttribute("data-selected"),
      ).toBe("true");
    });

    const japaneseRow = container.querySelector('[data-item-title="Japanese"]');
    expect(japaneseRow?.getAttribute("data-selected")).toBe("false");

    const selectButton = japaneseRow?.querySelector("button");
    expect(selectButton).toBeTruthy();
    fireEvent.click(selectButton!);

    await waitFor(() => {
      expect(mocks.setWindowsRecognitionLanguage).toHaveBeenCalledWith("ja-JP");
      expect(container.querySelector('[data-item-title="Japanese"]')?.getAttribute("data-selected")).toBe("true");
      expect(
        container.querySelector('[data-item-title="English (United States)"]')?.getAttribute("data-selected"),
      ).toBe("false");
      expect(mocks.showToast).toHaveBeenCalledWith("success", "Recognition language set to Japanese");
    });
  });

  it("renders the error empty view and shows a failure toast when loading fails", async () => {
    const loadError = new Error("PowerShell OCR query failed");
    mocks.getAvailableWindowsLanguages.mockRejectedValue(loadError);
    mocks.getWindowsRecognitionLanguage.mockResolvedValue("auto");

    const { getByText } = render(<Command />);

    await waitFor(() => {
      expect(getByText("Windows OCR Languages Unavailable")).toBeTruthy();
      expect(getByText("PowerShell OCR query failed")).toBeTruthy();
      expect(mocks.showToast).toHaveBeenCalledWith(
        expect.objectContaining({
          style: "failure",
          title: "Could not load Windows OCR languages",
          message: "PowerShell OCR query failed",
        }),
      );
    });
  });

  it("renders an empty view when no Windows OCR languages are installed", async () => {
    mocks.getAvailableWindowsLanguages.mockResolvedValue([]);
    mocks.getWindowsRecognitionLanguage.mockResolvedValue("auto");

    const { getByText } = render(<Command />);

    await waitFor(() => {
      expect(getByText("No Windows OCR Languages Found")).toBeTruthy();
    });
  });

  it("renders the Unavailable Selection section when the saved language is not installed", async () => {
    mocks.getAvailableWindowsLanguages.mockResolvedValue([{ tag: "en-US", displayName: "English (United States)" }]);
    mocks.getWindowsRecognitionLanguage.mockResolvedValue("fr-FR");

    const { getByText } = render(<Command />);

    await waitFor(() => {
      expect(getByText("Unavailable Selection")).toBeTruthy();
      expect(getByText("fr-FR")).toBeTruthy();
    });
  });
});
