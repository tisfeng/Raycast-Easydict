/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import { Action, ActionPanel, Color, Icon, List, showToast, Toast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";

import {
  getAvailableWindowsLanguages,
  getWindowsRecognitionLanguage,
  setWindowsRecognitionLanguage,
  type WindowsRecognizerLanguage,
} from "@/core/ocr/windows";

const AUTOMATIC_LANGUAGE: WindowsRecognizerLanguage = {
  tag: "auto",
  displayName: "Automatic (Windows profile)",
};

export default function Command() {
  return process.platform === "win32" ? <WindowsLanguageList /> : <WindowsOnlyNotice />;
}

function WindowsOnlyNotice() {
  return (
    <List>
      <List.EmptyView
        icon={Icon.Warning}
        title="Windows Only"
        description="OCR language selection applies to OCR Translate on Windows. On macOS, text recognition uses Apple Vision and detects the language automatically."
      />
    </List>
  );
}

function WindowsLanguageList() {
  const { data, error, isLoading, mutate } = usePromise(
    async () => {
      const [available, saved] = await Promise.all([getAvailableWindowsLanguages(), getWindowsRecognitionLanguage()]);
      return { languages: available, selected: saved };
    },
    [],
    { failureToastOptions: { title: "Could not load Windows OCR languages" } },
  );

  const languages = data?.languages ?? [];
  const selected = data?.selected ?? "auto";

  const select = async (language: WindowsRecognizerLanguage) => {
    try {
      await setWindowsRecognitionLanguage(language.tag);
      await mutate(Promise.resolve({ languages, selected: language.tag }), {
        optimisticUpdate: (current) => ({ languages: current?.languages ?? [], selected: language.tag }),
        shouldRevalidateAfter: false,
      });
      await showToast(Toast.Style.Success, `Recognition language set to ${language.displayName}`);
    } catch (saveError) {
      await showFailureToast(saveError, { title: "Could not save recognition language" });
    }
  };

  const tagsMatch = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();
  const selectedIsUnavailable = selected !== "auto" && !languages.some((language) => tagsMatch(language.tag, selected));
  const items = isLoading ? [] : [AUTOMATIC_LANGUAGE, ...languages];

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search installed OCR languages">
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Windows OCR Languages Unavailable"
          description={error.message || "Windows OCR languages could not be loaded."}
        />
      ) : !isLoading && languages.length === 0 ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="No Windows OCR Languages Found"
          description="Install an OCR language pack in Windows Settings, then reopen this command."
        />
      ) : (
        <>
          {selectedIsUnavailable ? (
            <List.Section title="Unavailable Selection">
              <List.Item
                icon={{ source: Icon.Warning, tintColor: Color.Orange }}
                title={selected}
                subtitle="This selected OCR language pack is not installed."
                accessories={[{ text: "Selected" }]}
              />
            </List.Section>
          ) : null}
          <List.Section title="Windows Recognition Language">
            {items.map((language) => (
              <List.Item
                key={language.tag}
                title={language.displayName}
                subtitle={language.tag === "auto" ? undefined : language.tag}
                keywords={[language.tag]}
                accessories={
                  tagsMatch(selected, language.tag)
                    ? [
                        {
                          icon: {
                            source: Icon.Checkmark,
                            tintColor: Color.Green,
                          },
                        },
                      ]
                    : []
                }
                actions={
                  <ActionPanel>
                    <Action title="Use Recognition Language" icon={Icon.Checkmark} onAction={() => select(language)} />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}
