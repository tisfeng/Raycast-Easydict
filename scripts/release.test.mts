import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";

import { afterEach, describe, expect, it } from "vitest";

import { EASYDICT_VERSION, RELEASE_MARKDOWN } from "../src/release-notes.ts";
import {
  backfillZhDate,
  buildDraftFromCommits,
  buildReleaseMeta,
  checkReleaseNotes,
  commandBackfill,
  commandStore,
  compareVersions,
  composeStorePrBody,
  escapeTemplateLiteral,
  findLatestSemverTag,
  formatReleaseTag,
  generateReleaseNotes,
  isExternalContributor,
  isStoreExcluded,
  isValidDate,
  parseChangelogEntries,
  renderReleaseNotesModule,
  selectMatchingStorePr,
  suggestNextVersion,
} from "./release.mts";

const tempDirs: string[] = [];

function createTempRepo(enChangelog: string, zhChangelog: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "easydict-release-"));
  tempDirs.push(dir);
  mkdirSync(path.join(dir, "src"), { recursive: true });
  writeFileSync(path.join(dir, "CHANGELOG.md"), enChangelog, "utf8");
  writeFileSync(path.join(dir, "CHANGELOG_ZH.md"), zhChangelog, "utf8");
  return dir;
}

function evaluateGeneratedModule(source: string): { EASYDICT_VERSION: string; RELEASE_MARKDOWN: string } {
  const executable = `(() => {\n${source.replace(/^export /gm, "")}\nreturn { EASYDICT_VERSION, RELEASE_MARKDOWN };\n})()`;
  return vm.runInNewContext(executable) as { EASYDICT_VERSION: string; RELEASE_MARKDOWN: string };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("parseChangelogEntries", () => {
  it("parses standard headings and themed headings with dates or PR_MERGE_DATE", () => {
    const markdown = `# \`Easydict\` Changelog

## [v3.8.0 - AI Providers - Part 2] - {PR_MERGE_DATE}

### ✨ New Features

- Added feature A.

## [v3.7.0] - 2026-11-30

### 🐞 Bug Fixes

- Fixed bug B.

## [Bugfix] - 2025-07-09

- Legacy entry.
`;

    const entries = parseChangelogEntries(markdown);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      version: "3.8.0",
      theme: "AI Providers - Part 2",
      date: "{PR_MERGE_DATE}",
      body: "### ✨ New Features\n\n- Added feature A.",
    });
    expect(entries[1]).toMatchObject({
      version: "3.7.0",
      theme: undefined,
      date: "2026-11-30",
      body: "### 🐞 Bug Fixes\n\n- Fixed bug B.",
    });
  });

  it("throws when top heading is malformed or no entries exist", () => {
    expect(() => parseChangelogEntries("# Empty\n")).toThrow(/No changelog entries found/);
    expect(() => parseChangelogEntries("# Changelog\n\n## [3.7.0] - 2026-11-30\n")).toThrow(/Invalid top heading/);
  });
});

describe("version, date, and tag helpers", () => {
  it("validates PR_MERGE_DATE and real YYYY-MM-DD calendar dates", () => {
    expect(isValidDate("{PR_MERGE_DATE}")).toBe(true);
    expect(isValidDate("2026-11-30")).toBe(true);
    expect(isValidDate("2024-02-29")).toBe(true);
    expect(isValidDate("2025-02-29")).toBe(false);
    expect(isValidDate("2026-02-30")).toBe(false);
    expect(isValidDate("2026-13-01")).toBe(false);
    expect(isValidDate("TBD")).toBe(false);
    expect(isValidDate("2026/11/30")).toBe(false);
  });

  it("compares semantic versions, formats bare tags, and finds the latest tag", () => {
    expect(compareVersions("3.8.0", "3.7.0")).toBe(1);
    expect(compareVersions("3.10.0", "3.7.0")).toBe(1);
    expect(compareVersions("3.7.0", "3.7.0")).toBe(0);
    expect(compareVersions("3.7.0-rc.1", "3.7.0")).toBe(-1);
    expect(compareVersions("3.7.0", "3.7.0-rc.1")).toBe(1);

    expect(formatReleaseTag("3.7.0")).toBe("3.7.0");
    expect(formatReleaseTag("v3.8.0")).toBe("3.8.0");
    expect(findLatestSemverTag(["__raycast_latest__", "3.6.0", "3.10.0", "3.7.0", "v3.8.0"])).toBe("3.10.0");
  });

  it("filters out maintainers and bots from external contributors", () => {
    expect(isExternalContributor("alice")).toBe(true);
    expect(isExternalContributor("tisfeng")).toBe(false);
    expect(isExternalContributor("maxchang3")).toBe(false);
    expect(isExternalContributor("dependabot[bot]")).toBe(false);
    expect(isExternalContributor("app/dependabot")).toBe(false);
    expect(isExternalContributor(undefined)).toBe(false);
  });
});

describe("renderReleaseNotesModule and repository parity", () => {
  it("escapes backticks, template interpolations, and backslashes safely while keeping EASYDICT_VERSION headings", () => {
    const enEntries = parseChangelogEntries(`# \`Easydict\` Changelog

## [v3.8.0 - Safe Escaping] - {PR_MERGE_DATE}

### ✨ New Features

- Supports \`\${VAR}\` and C:\\temp\\path.
`);
    const zhEntries = parseChangelogEntries(`# \`Easydict\` 更新日志

## [v3.8.0 - 安全转义] - {PR_MERGE_DATE}

### ✨ 新特性

- 支持 \`\${VAR}\` 与 C:\\temp\\path。
`);

    expect(escapeTemplateLiteral("`${x}` \\y")).toBe("\\`\\${x}\\` \\\\y");

    const source = renderReleaseNotesModule(enEntries, zhEntries);
    expect(source).toContain("/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */");
    expect(source).toContain(
      "// Auto-generated from CHANGELOG.md and CHANGELOG_ZH.md by scripts/release.mts. Do not edit manually.",
    );
    expect(source).toContain("## [v${EASYDICT_VERSION} - Safe Escaping]");
    expect(source).toContain("## [v${EASYDICT_VERSION} - 安全转义]");

    const evaluated = evaluateGeneratedModule(source);
    expect(evaluated.EASYDICT_VERSION).toBe("3.8.0");
    expect(evaluated.RELEASE_MARKDOWN).toContain("- Supports `${VAR}` and C:\\temp\\path.");
    expect(evaluated.RELEASE_MARKDOWN).toContain("- 支持 `${VAR}` 与 C:\\temp\\path。");
    expect(evaluated.RELEASE_MARKDOWN).not.toContain("<details>");
  });

  it("matches the current src/release-notes.ts and evaluates to the same runtime values", () => {
    const repoRoot = path.resolve(import.meta.dirname, "..");
    const enEntries = parseChangelogEntries(readFileSync(path.join(repoRoot, "CHANGELOG.md"), "utf8"));
    const zhEntries = parseChangelogEntries(readFileSync(path.join(repoRoot, "CHANGELOG_ZH.md"), "utf8"));
    const generated = renderReleaseNotesModule(enEntries, zhEntries);
    const currentFile = readFileSync(path.join(repoRoot, "src", "release-notes.ts"), "utf8");

    expect(currentFile).toBe(generated);
    expect(currentFile).toContain("## [v${EASYDICT_VERSION}");

    const evaluated = evaluateGeneratedModule(generated);
    expect(EASYDICT_VERSION).toBe(enEntries[0].version);
    expect(RELEASE_MARKDOWN).toBe(evaluated.RELEASE_MARKDOWN);
  });
});

describe("checkReleaseNotes", () => {
  it("passes when versions, dates, and generated src/release-notes.ts are in sync", () => {
    const dir = createTempRepo(
      "# Changelog\n\n## [v3.8.0] - {PR_MERGE_DATE}\n\n### ✨ New Features\n\n- Added A.\n",
      "# 更新日志\n\n## [v3.8.0] - {PR_MERGE_DATE}\n\n### ✨ 新特性\n\n- 新增 A。\n",
    );
    generateReleaseNotes(dir);
    expect(checkReleaseNotes(dir)).toEqual({ version: "3.8.0", date: "{PR_MERGE_DATE}" });
  });

  it("fails on version mismatch, date mismatch, invalid date, or stale generated file", () => {
    const versionMismatchDir = createTempRepo(
      "# Changelog\n\n## [v3.8.0] - {PR_MERGE_DATE}\n\n- A\n",
      "# 更新日志\n\n## [v3.7.0] - 2026-11-30\n\n- A\n",
    );
    expect(() => checkReleaseNotes(versionMismatchDir)).toThrow(/Version mismatch/);

    const dateMismatchDir = createTempRepo(
      "# Changelog\n\n## [v3.8.0] - 2026-12-01\n\n- A\n",
      "# 更新日志\n\n## [v3.8.0] - {PR_MERGE_DATE}\n\n- A\n",
    );
    expect(() => checkReleaseNotes(dateMismatchDir)).toThrow(/Date mismatch/);

    const invalidDateDir = createTempRepo(
      "# Changelog\n\n## [v3.8.0] - 2026-02-30\n\n- A\n",
      "# 更新日志\n\n## [v3.8.0] - 2026-02-30\n\n- A\n",
    );
    expect(() => checkReleaseNotes(invalidDateDir)).toThrow(/Invalid date/);

    const staleDir = createTempRepo(
      "# Changelog\n\n## [v3.8.0] - 2026-12-01\n\n- A\n",
      "# 更新日志\n\n## [v3.8.0] - 2026-12-01\n\n- A\n",
    );
    expect(() => checkReleaseNotes(staleDir)).toThrow(/Run npm run release:notes/);

    generateReleaseNotes(staleDir);
    writeFileSync(path.join(staleDir, "src", "release-notes.ts"), "// stale\n", "utf8");
    expect(() => checkReleaseNotes(staleDir)).toThrow(/Run npm run release:notes/);
  });
});

describe("backfillZhDate", () => {
  it("syncs YYYY-MM-DD from CHANGELOG.md to CHANGELOG_ZH.md and regenerates src/release-notes.ts", () => {
    const dir = createTempRepo(
      `# \`Easydict\` Changelog

## [v3.8.0 - Theme] - 2026-12-05

### ✨ New Features

- Added something.

## [v3.7.0] - 2026-11-30

- Old.
`,
      `# \`Easydict\` 更新日志

## [v3.8.0 - 主题] - {PR_MERGE_DATE}

### ✨ 新特性

- 新增某功能。

## [v3.7.0] - 2026-11-30

- 旧内容。
`,
    );

    const result = backfillZhDate(dir);
    expect(result).toEqual({ version: "3.8.0", date: "2026-12-05", updated: true });

    const zhUpdated = readFileSync(path.join(dir, "CHANGELOG_ZH.md"), "utf8");
    expect(zhUpdated).toContain("## [v3.8.0 - 主题] - 2026-12-05");
    expect(zhUpdated).toContain("## [v3.7.0] - 2026-11-30");
    expect(checkReleaseNotes(dir)).toEqual({ version: "3.8.0", date: "2026-12-05" });
  });

  it("throws when CHANGELOG.md still has PR_MERGE_DATE or mismatched version", () => {
    const unmergedDir = createTempRepo(
      "# Changelog\n\n## [v3.8.0] - {PR_MERGE_DATE}\n\n- A\n",
      "# 更新日志\n\n## [v3.8.0] - {PR_MERGE_DATE}\n\n- A\n",
    );
    expect(() => backfillZhDate(unmergedDir)).toThrow(/valid YYYY-MM-DD date/);

    const mismatchDir = createTempRepo(
      "# Changelog\n\n## [v3.8.0] - 2026-12-05\n\n- A\n",
      "# 更新日志\n\n## [v3.7.0] - {PR_MERGE_DATE}\n\n- A\n",
    );
    expect(() => backfillZhDate(mismatchDir)).toThrow(/does not match/);
  });
});

describe("buildReleaseMeta", () => {
  it("extracts bare tag, title, and bilingual body and enforces requireDated when requested", () => {
    const dir = createTempRepo(
      `# \`Easydict\` Changelog

## [v3.8.0 - Quick Lookup] - {PR_MERGE_DATE}

### ✨ New Features

- Added quick lookup.

## [v3.7.0] - 2026-11-30

### 🐞 Bug Fixes

- Fixed cache bug.
`,
      `# \`Easydict\` 更新日志

## [v3.8.0 - 快速查词] - {PR_MERGE_DATE}

### ✨ 新特性

- 新增快速查词。

## [v3.7.0] - 2026-11-30

### 🐞 修复

- 修复缓存问题。
`,
    );
    generateReleaseNotes(dir);

    const topMeta = buildReleaseMeta("3.8.0", { rootDir: dir });
    expect(topMeta.tag).toBe("3.8.0");
    expect(topMeta.title).toBe("v3.8.0 - Quick Lookup");
    expect(topMeta.body).toContain("## [v3.8.0 - Quick Lookup]");
    expect(topMeta.body).toContain("## [v3.8.0 - 快速查词]");

    expect(() => buildReleaseMeta("3.8.0", { rootDir: dir, requireDated: true })).toThrow(/matching YYYY-MM-DD/);

    const prevMeta = buildReleaseMeta("v3.7.0", { rootDir: dir, requireDated: true });
    expect(prevMeta.tag).toBe("3.7.0");
    expect(prevMeta.title).toBe("v3.7.0");
    expect(prevMeta.body).toContain("- 修复缓存问题。");

    expect(() => buildReleaseMeta("9.9.9", { rootDir: dir })).toThrow(/CHANGELOG\.md has no entry/);
  });
});

describe("buildDraftFromCommits and store helpers", () => {
  it("groups user-facing conventional commits, includes external contributor Thanks, and suggests the next version", () => {
    expect(suggestNextVersion("3.7.0", true)).toBe("3.8.0");
    expect(suggestNextVersion("3.7.0", false)).toBe("3.7.1");

    const draft = buildDraftFromCommits(
      [
        { hash: "1111111", subject: "chore(release): prepare v3.7.0", author: "max", contributor: "maxchang3" },
        { hash: "2222222", subject: "docs: update README", author: "max", contributor: "maxchang3" },
        {
          hash: "3333333",
          subject: "feat(search)!: change shortcut behavior",
          author: "max",
          contributor: "maxchang3",
        },
        {
          hash: "4444444",
          subject: "feat(providers): add foo provider (#128)",
          author: "alice",
          contributor: "alice",
        },
        {
          hash: "5555555",
          subject: "fix(ocr): handle empty region (#129)",
          author: "dependabot",
          contributor: "dependabot[bot]",
        },
      ],
      "3.7.0",
    );

    expect(draft.suggestedVersion).toBe("3.8.0");
    expect(draft.markdown).toContain("## [v3.8.0] - {PR_MERGE_DATE}");
    expect(draft.markdown).toContain("### ⚠️ Behavioral Changes\n\n- Change shortcut behavior");
    expect(draft.markdown).toContain(
      "### ✨ New Features\n\n- Add foo provider (#128)\n  - Thanks to [@alice](https://github.com/alice)!",
    );
    expect(draft.markdown).toContain("### 🐞 Bug Fixes\n\n- Handle empty region (#129)");
    expect(draft.markdown).not.toContain("Thanks to [@maxchang3]");
    expect(draft.markdown).not.toContain("Thanks to [@dependabot");
    expect(draft.markdown).not.toContain("update README");
  });

  it("composes the Store PR template and excludes repository-only paths", () => {
    const template = `## Description

<!-- A summary of your change -->

## Checklist

- [ ] I read the extension guidelines
- [ ] I tested the build`;

    const body = composeStorePrBody(template, "3.8.0", "### ✨ New Features\n\n- Added foo.");
    expect(body).toContain("Release v3.8.0.\n\n### ✨ New Features\n\n- Added foo.");
    expect(body).toContain("- [x] I read the extension guidelines");
    expect(body).toContain("- [x] I tested the build");

    expect(isStoreExcluded("CHANGELOG_ZH.md")).toBe(true);
    expect(isStoreExcluded("scripts/release.mts")).toBe(true);
    expect(isStoreExcluded("scripts/release.test.mts")).toBe(true);
    expect(isStoreExcluded(".github/workflows/release.yml")).toBe(true);
    expect(isStoreExcluded("CHANGELOG.md")).toBe(false);
    expect(isStoreExcluded("src/release-notes.ts")).toBe(false);
  });

  it("matches an open Store PR by fork owner case-insensitively", () => {
    const prs = [
      {
        number: 101,
        url: "https://github.com/raycast/extensions/pull/101",
        headRepositoryOwner: { login: "someone-else" },
      },
      {
        number: 102,
        url: "https://github.com/raycast/extensions/pull/102",
        headRepositoryOwner: { login: "MaxChang3" },
      },
    ];

    expect(selectMatchingStorePr(prs, "maxchang3")).toEqual({
      number: 102,
      url: "https://github.com/raycast/extensions/pull/102",
    });
    expect(selectMatchingStorePr(prs, "tisfeng")).toBeUndefined();
  });
});

function initGitRepo(dir: string) {
  execFileSync("git", ["-C", dir, "init", "-b", "main"], { stdio: "ignore" });
  execFileSync("git", ["-C", dir, "config", "user.name", "Test User"], { stdio: "ignore" });
  execFileSync("git", ["-C", dir, "config", "user.email", "test@example.com"], { stdio: "ignore" });
  execFileSync("git", ["-C", dir, "config", "commit.gpgsign", "false"], { stdio: "ignore" });
}

describe("commandBackfill", () => {
  it("rejects a dirty local worktree on --apply and succeeds cleanly when committed, including non-ASCII paths", () => {
    const localDir = createTempRepo(
      `# \`Easydict\` Changelog

## [v3.8.0] - {PR_MERGE_DATE}

### ✨ New Features

- Added feature A.
`,
      `# \`Easydict\` 更新日志

## [v3.8.0] - {PR_MERGE_DATE}

### ✨ 新特性

- 新增功能 A。
`,
    );
    mkdirSync(path.join(localDir, "docs"), { recursive: true });
    writeFileSync(path.join(localDir, "docs", "指南🍎.md"), "old guide\n", "utf8");
    generateReleaseNotes(localDir);
    initGitRepo(localDir);
    execFileSync("git", ["-C", localDir, "add", "."], { stdio: "ignore" });
    execFileSync("git", ["-C", localDir, "commit", "--no-verify", "-m", "initial"], { stdio: "ignore" });

    const storeDir = mkdtempSync(path.join(os.tmpdir(), "easydict-store-"));
    tempDirs.push(storeDir);
    const extDir = path.join(storeDir, "extensions", "easydict");
    mkdirSync(path.join(extDir, "docs"), { recursive: true });
    mkdirSync(path.join(extDir, "src"), { recursive: true });
    writeFileSync(
      path.join(extDir, "CHANGELOG.md"),
      `# \`Easydict\` Changelog

## [v3.8.0] - 2026-12-05

### ✨ New Features

- Added feature A.
`,
      "utf8",
    );
    writeFileSync(path.join(extDir, "docs", "指南🍎.md"), "updated guide\n", "utf8");
    writeFileSync(
      path.join(extDir, "src", "release-notes.ts"),
      readFileSync(path.join(localDir, "src", "release-notes.ts")),
    );
    initGitRepo(storeDir);
    execFileSync("git", ["-C", storeDir, "add", "."], { stdio: "ignore" });
    execFileSync("git", ["-C", storeDir, "commit", "--no-verify", "-m", "store merge"], { stdio: "ignore" });

    // Uncommitted local edit must not be overwritten by backfill --apply
    const dirtyChangelog = `${readFileSync(path.join(localDir, "CHANGELOG.md"), "utf8")}- Uncommitted local bullet.\n`;
    writeFileSync(path.join(localDir, "CHANGELOG.md"), dirtyChangelog, "utf8");

    expect(() => commandBackfill(storeDir, "HEAD", true, true, localDir)).toThrow(/uncommitted changes/);
    expect(readFileSync(path.join(localDir, "CHANGELOG.md"), "utf8")).toBe(dirtyChangelog);

    // Restore clean worktree and apply backfill
    execFileSync("git", ["-C", localDir, "checkout", "--", "CHANGELOG.md"], { stdio: "ignore" });
    commandBackfill(storeDir, "HEAD", true, true, localDir);

    expect(readFileSync(path.join(localDir, "CHANGELOG.md"), "utf8")).toContain("## [v3.8.0] - 2026-12-05");
    expect(readFileSync(path.join(localDir, "CHANGELOG_ZH.md"), "utf8")).toContain("## [v3.8.0] - 2026-12-05");
    expect(readFileSync(path.join(localDir, "docs", "指南🍎.md"), "utf8")).toBe("updated guide\n");
    expect(checkReleaseNotes(localDir)).toEqual({ version: "3.8.0", date: "2026-12-05" });
  });
});

describe("commandStore", () => {
  it("rejects uncommitted release-note changes on --apply so Store metadata always matches HEAD", () => {
    const localDir = createTempRepo(
      "# `Easydict` Changelog\n\n## [v3.7.0] - 2026-11-30\n\n- Old release.\n",
      "# `Easydict` 更新日志\n\n## [v3.7.0] - 2026-11-30\n\n- 旧版本。\n",
    );
    generateReleaseNotes(localDir);
    initGitRepo(localDir);
    execFileSync("git", ["-C", localDir, "add", "."], { stdio: "ignore" });
    execFileSync("git", ["-C", localDir, "commit", "--no-verify", "-m", "v3.7.0"], { stdio: "ignore" });

    // Prepare v3.8.0 notes in the working tree without committing them
    writeFileSync(
      path.join(localDir, "CHANGELOG.md"),
      "# `Easydict` Changelog\n\n## [v3.8.0] - {PR_MERGE_DATE}\n\n- New feature.\n",
      "utf8",
    );
    writeFileSync(
      path.join(localDir, "CHANGELOG_ZH.md"),
      "# `Easydict` 更新日志\n\n## [v3.8.0] - {PR_MERGE_DATE}\n\n- 新功能。\n",
      "utf8",
    );
    generateReleaseNotes(localDir);

    expect(() => commandStore(undefined, undefined, undefined, undefined, true, localDir)).toThrow(
      /uncommitted changes/,
    );
  });
});
