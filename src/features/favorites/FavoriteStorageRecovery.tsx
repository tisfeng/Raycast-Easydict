/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import { readFile } from "node:fs/promises";
import { dirname } from "node:path";

import {
  Action,
  ActionPanel,
  confirmAlert,
  Detail,
  Form,
  Icon,
  Keyboard,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { useState } from "react";

import { decodeFavoriteBackup, exportFavoriteWords, type FavoriteStorageState } from "./repository";

type RecoveryState = Exclude<FavoriteStorageState, { kind: "ready" }>;

export function FavoriteStorageRecovery({
  state,
  onReload,
  onRestore,
  onRestoreLegacy,
}: {
  state: RecoveryState;
  onReload: () => Promise<unknown>;
  onRestore: (path: string) => Promise<string | undefined>;
  onRestoreLegacy: () => Promise<string | undefined>;
}) {
  const [backupPath, setBackupPath] = useState<string>();
  const exportRaw = async () => {
    try {
      const path = await exportFavoriteWords();
      setBackupPath(path);
      await showToast({ style: Toast.Style.Success, title: "Favorites Backup Saved", message: path });
    } catch (error) {
      await showFailureToast(error, { title: "Failed to Export Favorites" });
    }
  };

  const restoreLegacy = async () => {
    try {
      if (
        !(await confirmAlert({
          title: "Restore Previous-Version Favorites?",
          message:
            "Replace the current favorites with the collection saved by the previous version. Your current data will be backed up first.",
          primaryAction: { title: "Restore Previous Favorites" },
        }))
      )
        return;
      const path = await onRestoreLegacy();
      await showToast({
        style: Toast.Style.Success,
        title: "Favorites Restored",
        message: path ? `Previous data saved to ${path}` : undefined,
      });
    } catch (error) {
      await showFailureToast(error, { title: "Failed to Restore Favorites" });
    }
  };

  return (
    <Detail
      markdown={`# Favorites Could Not Be Loaded\n\n${state.message}\n\n${state.kind === "unsupported" ? "Use a compatible version of Easydict to open this data. You can export the original data below." : state.kind === "error" ? "Retry loading favorites after the storage error has been resolved. No saved data has been changed." : "You can retry loading or export the original data. To restore a valid backup, choose its JSON file; your current data will be backed up before replacement."}`}
      actions={
        <ActionPanel>
          {"source" in state && state.source.raw !== undefined && (
            <Action title="Export Original Data" icon={Icon.Download} onAction={exportRaw} />
          )}
          {state.kind === "invalid" && (
            <Action.Push
              title="Restore from Backup"
              icon={Icon.ArrowClockwise}
              target={<RestoreFavoriteBackup onRestore={onRestore} />}
            />
          )}
          {state.kind === "invalid" && state.source.key === "favorite-content-v1" && (
            <Action title="Restore Previous-Version Favorites" icon={Icon.ArrowClockwise} onAction={restoreLegacy} />
          )}
          <Action
            title="Reload Favorites"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={async () => {
              await onReload();
            }}
          />
          {backupPath && <Action.Open title="Open Backup Folder" target={dirname(backupPath)} />}
        </ActionPanel>
      }
    />
  );
}

function RestoreFavoriteBackup({ onRestore }: { onRestore: (path: string) => Promise<string | undefined> }) {
  const { pop } = useNavigation();
  const [isLoading, setIsLoading] = useState(false);
  const { handleSubmit, itemProps } = useForm<{ backup: string[] }>({
    initialValues: { backup: [] },
    validation: {
      backup: (value) => (!value?.length || !value[0] ? "Choose a favorites backup JSON file." : undefined),
    },
    async onSubmit({ backup }) {
      const path = backup[0];
      setIsLoading(true);
      try {
        const favorites = decodeFavoriteBackup(await readFile(path, "utf8"));
        if (
          !(await confirmAlert({
            title: `Restore ${favorites.length} Favorites?`,
            message: "Your current saved data will be backed up locally before it is replaced.",
            primaryAction: { title: "Restore Backup" },
          }))
        )
          return;
        const backupPath = await onRestore(path);
        await showToast({
          style: Toast.Style.Success,
          title: "Favorites Restored",
          message: backupPath ? `Previous data saved to ${backupPath}` : undefined,
        });
        pop();
      } catch (error) {
        await showFailureToast(error, { title: "Failed to Restore Favorites" });
      } finally {
        setIsLoading(false);
      }
    },
  });
  return (
    <Form
      navigationTitle="Restore Favorites"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Restore Backup" icon={Icon.ArrowClockwise} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        title="Backup File"
        allowMultipleSelection={false}
        canChooseDirectories={false}
        {...itemProps.backup}
      />
    </Form>
  );
}
