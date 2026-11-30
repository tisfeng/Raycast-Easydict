#!/usr/bin/env node
/**
 * Release tooling for Raycast Easydict.
 *
 *   node scripts/release.mts notes
 *   node scripts/release.mts check
 *   node scripts/release.mts draft [--since <ref>] [--all]
 *   node scripts/release.mts store [--checkout <path>] [--title <title>] [--branch <branch>] [--remote <name>] [--apply]
 *   node scripts/release.mts backfill [--checkout <path>] [--ref <git-ref>] [--no-fetch] [--apply]
 *   node scripts/release.mts release-meta [version] [--require-dated] [--body-file <path>] [--github-output <path>]
 *
 * Running a .mts file directly requires Node with TypeScript support (>= 22.18).
 * See docs/development/releasing.md for the full process.
 */

import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

export const PR_MERGE_DATE_PLACEHOLDER = "{PR_MERGE_DATE}";

const DEFAULT_REPO_ROOT = path.resolve(import.meta.dirname, "..");
const EXTENSION_DIR = "extensions/easydict";
const CHECKOUT_ENV_VAR = "RAYCAST_EXTENSIONS_CHECKOUT";
const ENTRY_HEADING_RE = /^## \[v([^\s\]]+)(?:\s+-\s+([^\]]+))?\]\s+-\s+(.+)$/;
const ANY_H2_BRACKET_RE = /^## \[/;
const SEMVER_TAG_RE = /^v?(\d+\.\d+\.\d+)$/;
const CONVENTIONAL_RE = /^([a-z]+)(?:\(([^)]+)\))?(!)?:\s+(.+)$/;
const PR_NUMBER_RE = /\(#(\d+)\)/;

const MAINTAINERS = new Set(["tisfeng", "maxchang3"]);
const NOISE_COMMIT_TYPES = new Set(["docs", "test", "ci", "style", "refactor", "chore", "build"]);

/** Repository-only paths relative to the extension root (excluded from Raycast Store sync/backfill). */
export const STORE_EXCLUDED_PATHS = [
  ".agents/",
  ".claude/",
  ".github/",
  ".greptile/",
  "AGENTS.md",
  "CHANGELOG_ZH.md",
  "CLAUDE.md",
  "docs/development/",
  "greptile.json",
  "raycast-env.d.ts",
  "scripts/release.mts",
  "scripts/release.test.mts",
  "scripts/tsconfig.json",
];

const MIRROR_EXCLUDES = [
  "--exclude=.git/",
  ...STORE_EXCLUDED_PATHS.map((file) => `--exclude=/${file}`),
  "--filter=:- .gitignore",
];

/** Paths that must never reach the Store mirror, matched against the path part of an rsync item. */
const IGNORED_MIRROR_PATHS = /(^|\/)(node_modules|dist|coverage)\/|(^|\/)\.env/;

export interface ChangelogEntry {
  version: string;
  theme?: string;
  date: string;
  rawHeading: string;
  body: string;
  startLine: number;
  endLine: number;
}

export interface CommitSummary {
  hash: string;
  subject: string;
  author: string;
  contributor?: string;
}

export interface ReleaseMeta {
  version: string;
  tag: string;
  title: string;
  body: string;
}

function info(message: string) {
  console.log(message);
}

function ok(message: string) {
  console.log(`✔ ${message}`);
}

function warn(message: string) {
  console.log(`▲ ${message}`);
}

function git(dir: string, args: string[]): string {
  return execFileSync("git", ["-c", "core.quotepath=false", "-C", dir, ...args], { encoding: "utf8" }).trim();
}

export function isStoreExcluded(file: string): boolean {
  return STORE_EXCLUDED_PATHS.some((excluded) =>
    excluded.endsWith("/") ? file.startsWith(excluded) : file === excluded,
  );
}

export function isValidDate(date: string): boolean {
  if (date === PR_MERGE_DATE_PLACEHOLDER) {
    return true;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

export function compareVersions(a: string, b: string): number {
  const [aMain, aPre] = a.replace(/^v/, "").split("-", 2);
  const [bMain, bPre] = b.replace(/^v/, "").split("-", 2);
  const left = aMain.split(".").map(Number);
  const right = bMain.split(".").map(Number);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const diff = (left[index] || 0) - (right[index] || 0);
    if (diff !== 0) {
      return Math.sign(diff);
    }
  }
  if (aPre === bPre) return 0;
  if (!aPre) return 1;
  if (!bPre) return -1;
  return aPre < bPre ? -1 : 1;
}

/** Format a release tag as bare semver (consistent with historical tags such as 3.7.0). */
export function formatReleaseTag(version: string): string {
  return version.replace(/^v/, "");
}

export function findLatestSemverTag(tags: string[]): string | undefined {
  const parsed = tags
    .map((tag) => {
      const match = SEMVER_TAG_RE.exec(tag.trim());
      return match ? { tag: tag.trim(), version: match[1] } : null;
    })
    .filter((entry): entry is { tag: string; version: string } => entry !== null)
    .sort((left, right) => compareVersions(right.version, left.version));

  return parsed[0]?.tag;
}

export function isExternalContributor(login?: string): boolean {
  if (!login) return false;
  const normalized = login.trim();
  if (!normalized || MAINTAINERS.has(normalized)) return false;
  if (normalized.endsWith("[bot]") || normalized.startsWith("app/") || normalized === "dependabot") return false;
  return true;
}

export function parseChangelogEntries(markdown: string, label = "changelog"): ChangelogEntry[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const entries: ChangelogEntry[] = [];

  let current: {
    version: string;
    theme?: string;
    date: string;
    rawHeading: string;
    startLine: number;
  } | null = null;
  let seenFirstHeading = false;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    if (!ANY_H2_BRACKET_RE.test(line)) {
      continue;
    }

    if (current) {
      entries.push({
        ...current,
        body: lines
          .slice(current.startLine + 1, lineIndex)
          .join("\n")
          .trim(),
        endLine: lineIndex,
      });
      current = null;
    }

    const match = ENTRY_HEADING_RE.exec(line.trim());
    if (match) {
      seenFirstHeading = true;
      current = {
        version: match[1].trim(),
        theme: match[2]?.trim() || undefined,
        date: match[3].trim(),
        rawHeading: line.trim(),
        startLine: lineIndex,
      };
    } else if (!seenFirstHeading) {
      throw new Error(`Invalid top heading in ${label}: "${line.trim()}"`);
    }
  }

  if (current) {
    entries.push({
      ...current,
      body: lines
        .slice(current.startLine + 1)
        .join("\n")
        .trim(),
      endLine: lines.length,
    });
  }

  if (entries.length === 0) {
    throw new Error(`No changelog entries found in ${label}`);
  }

  return entries;
}

export function formatEntryHeading(entry: Pick<ChangelogEntry, "version" | "theme" | "date">): string {
  const label = entry.theme ? `v${entry.version} - ${entry.theme}` : `v${entry.version}`;
  return `## [${label}] - ${entry.date}`;
}

export function escapeTemplateLiteral(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("`", "\\`").replaceAll("${", "\\${");
}

function renderSection(topHeading: string, topBody: string, summaryPrefix: string, prevEntry?: ChangelogEntry): string {
  const parts = [topHeading, "", escapeTemplateLiteral(topBody)];
  if (prevEntry) {
    const prevLabel = prevEntry.theme
      ? `${escapeTemplateLiteral(prevEntry.version)} - ${escapeTemplateLiteral(prevEntry.theme)}`
      : escapeTemplateLiteral(prevEntry.version);
    parts.push(
      "",
      "---",
      "",
      "<details>",
      `<summary>${summaryPrefix} [v${prevLabel}]</summary>`,
      "",
      escapeTemplateLiteral(prevEntry.body),
      "",
      "</details>",
    );
  }
  return parts.join("\n");
}

export function renderReleaseNotesModule(enEntries: ChangelogEntry[], zhEntries: ChangelogEntry[]): string {
  const enTop = enEntries[0];
  const enPrev = enEntries[1];
  const zhTop = zhEntries[0];
  const zhPrev = zhEntries[1];

  if (!enTop || !zhTop) {
    throw new Error("Both CHANGELOG.md and CHANGELOG_ZH.md must contain at least one entry");
  }
  if (enTop.version !== zhTop.version) {
    throw new Error(`Version mismatch: CHANGELOG.md has v${enTop.version} while CHANGELOG_ZH.md has v${zhTop.version}`);
  }

  const enTopHeading = enTop.theme
    ? `## [v\${EASYDICT_VERSION} - ${escapeTemplateLiteral(enTop.theme)}]`
    : "## [v${EASYDICT_VERSION}]";
  const zhTopHeading = zhTop.theme
    ? `## [v\${EASYDICT_VERSION} - ${escapeTemplateLiteral(zhTop.theme)}]`
    : "## [v${EASYDICT_VERSION}]";

  const enSection = renderSection(enTopHeading, enTop.body, "Recent Updates", enPrev);
  const zhSection = renderSection(zhTopHeading, zhTop.body, "最近更新", zhPrev);

  return [
    "/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */",
    "// Auto-generated from CHANGELOG.md and CHANGELOG_ZH.md by scripts/release.mts. Do not edit manually.",
    "",
    `export const EASYDICT_VERSION = ${JSON.stringify(enTop.version)};`,
    "",
    "export const RELEASE_MARKDOWN = `",
    enSection,
    "",
    "---",
    "",
    zhSection,
    "",
    "---",
    "`;",
    "",
  ].join("\n");
}

function resolvePaths(rootDir = DEFAULT_REPO_ROOT) {
  return {
    enPath: path.join(rootDir, "CHANGELOG.md"),
    zhPath: path.join(rootDir, "CHANGELOG_ZH.md"),
    outputPath: path.join(rootDir, "src", "release-notes.ts"),
  };
}

export function generateReleaseNotes(rootDir = DEFAULT_REPO_ROOT): {
  version: string;
  outputPath: string;
  content: string;
} {
  const { enPath, zhPath, outputPath } = resolvePaths(rootDir);
  const enEntries = parseChangelogEntries(readFileSync(enPath, "utf8"), "CHANGELOG.md");
  const zhEntries = parseChangelogEntries(readFileSync(zhPath, "utf8"), "CHANGELOG_ZH.md");
  const content = renderReleaseNotesModule(enEntries, zhEntries);
  writeFileSync(outputPath, content, "utf8");
  return {
    version: enEntries[0].version,
    outputPath,
    content,
  };
}

export function checkReleaseNotes(rootDir = DEFAULT_REPO_ROOT): { version: string; date: string } {
  const { enPath, zhPath, outputPath } = resolvePaths(rootDir);
  const enEntries = parseChangelogEntries(readFileSync(enPath, "utf8"), "CHANGELOG.md");
  const zhEntries = parseChangelogEntries(readFileSync(zhPath, "utf8"), "CHANGELOG_ZH.md");
  const enTop = enEntries[0];
  const zhTop = zhEntries[0];

  if (!isValidDate(enTop.date)) {
    throw new Error(
      `Invalid date "${enTop.date}" in CHANGELOG.md top entry (v${enTop.version}); expected ${PR_MERGE_DATE_PLACEHOLDER} or YYYY-MM-DD`,
    );
  }
  if (!isValidDate(zhTop.date)) {
    throw new Error(
      `Invalid date "${zhTop.date}" in CHANGELOG_ZH.md top entry (v${zhTop.version}); expected ${PR_MERGE_DATE_PLACEHOLDER} or YYYY-MM-DD`,
    );
  }
  if (enTop.version !== zhTop.version) {
    throw new Error(
      `Version mismatch between CHANGELOG.md (v${enTop.version}) and CHANGELOG_ZH.md (v${zhTop.version})`,
    );
  }
  if (enTop.date !== zhTop.date) {
    throw new Error(
      `Date mismatch for v${enTop.version}: CHANGELOG.md has "${enTop.date}" while CHANGELOG_ZH.md has "${zhTop.date}"`,
    );
  }

  const expected = renderReleaseNotesModule(enEntries, zhEntries);
  if (!existsSync(outputPath)) {
    throw new Error("src/release-notes.ts does not exist. Run npm run release:notes");
  }
  const actual = readFileSync(outputPath, "utf8");
  if (actual !== expected) {
    throw new Error(
      "src/release-notes.ts is out of sync with CHANGELOG.md and CHANGELOG_ZH.md. Run npm run release:notes",
    );
  }

  return { version: enTop.version, date: enTop.date };
}

export function backfillZhDate(rootDir = DEFAULT_REPO_ROOT): { version: string; date: string; updated: boolean } {
  const { enPath, zhPath } = resolvePaths(rootDir);
  const enEntries = parseChangelogEntries(readFileSync(enPath, "utf8"), "CHANGELOG.md");
  const zhRaw = readFileSync(zhPath, "utf8");
  const zhEntries = parseChangelogEntries(zhRaw, "CHANGELOG_ZH.md");

  const enTop = enEntries[0];
  const zhTop = zhEntries[0];

  if (!/^\d{4}-\d{2}-\d{2}$/.test(enTop.date) || !isValidDate(enTop.date)) {
    throw new Error(
      `CHANGELOG.md top entry (v${enTop.version}) must have a valid YYYY-MM-DD date, found "${enTop.date}"`,
    );
  }
  if (enTop.version !== zhTop.version) {
    throw new Error(
      `Cannot backfill date: CHANGELOG.md top version (v${enTop.version}) does not match CHANGELOG_ZH.md (v${zhTop.version})`,
    );
  }

  const lines = zhRaw.replace(/\r\n/g, "\n").split("\n");
  const nextHeading = formatEntryHeading({
    version: zhTop.version,
    theme: zhTop.theme,
    date: enTop.date,
  });

  let updated = false;
  if (lines[zhTop.startLine] !== nextHeading) {
    lines[zhTop.startLine] = nextHeading;
    writeFileSync(zhPath, lines.join("\n"), "utf8");
    updated = true;
  }

  generateReleaseNotes(rootDir);
  return { version: enTop.version, date: enTop.date, updated };
}

export function buildReleaseMeta(
  versionArg?: string,
  options: { rootDir?: string; requireDated?: boolean } = {},
): ReleaseMeta {
  const rootDir = options.rootDir ?? DEFAULT_REPO_ROOT;
  const checked = checkReleaseNotes(rootDir);
  const { enPath, zhPath } = resolvePaths(rootDir);
  const enEntries = parseChangelogEntries(readFileSync(enPath, "utf8"), "CHANGELOG.md");
  const zhEntries = parseChangelogEntries(readFileSync(zhPath, "utf8"), "CHANGELOG_ZH.md");

  const targetVersion = versionArg ? versionArg.replace(/^v/, "") : checked.version;
  const enEntry = enEntries.find((entry) => entry.version === targetVersion);
  const zhEntry = zhEntries.find((entry) => entry.version === targetVersion);

  if (!enEntry) {
    throw new Error(`CHANGELOG.md has no entry for v${targetVersion}`);
  }
  if (!zhEntry) {
    throw new Error(`CHANGELOG_ZH.md has no entry for v${targetVersion}`);
  }
  if (options.requireDated && (!/^\d{4}-\d{2}-\d{2}$/.test(enEntry.date) || enEntry.date !== zhEntry.date)) {
    throw new Error(
      `Release v${targetVersion} must have a matching YYYY-MM-DD merge date before publishing (found "${enEntry.date}" / "${zhEntry.date}")`,
    );
  }

  const tag = formatReleaseTag(enEntry.version);
  const title = enEntry.theme ? `v${enEntry.version} - ${enEntry.theme}` : `v${enEntry.version}`;
  const enHeading = enEntry.theme ? `## [v${enEntry.version} - ${enEntry.theme}]` : `## [v${enEntry.version}]`;
  const zhHeading = zhEntry.theme ? `## [v${zhEntry.version} - ${zhEntry.theme}]` : `## [v${zhEntry.version}]`;
  const body = [enHeading, "", enEntry.body, "", "---", "", zhHeading, "", zhEntry.body].join("\n");

  return { version: enEntry.version, tag, title, body };
}

function capitalizeFirst(text: string): string {
  return text ? `${text[0].toUpperCase()}${text.slice(1)}` : text;
}

export function suggestNextVersion(baseVersion: string, hasFeature: boolean): string {
  const parts = baseVersion.replace(/^v/, "").split(".").map(Number);
  if (parts.length !== 3 || parts.some((part) => Number.isNaN(part))) {
    return "X.Y.Z";
  }
  return hasFeature ? `${parts[0]}.${parts[1] + 1}.0` : `${parts[0]}.${parts[1]}.${parts[2] + 1}`;
}

export function buildDraftFromCommits(
  commits: CommitSummary[],
  baseVersion: string,
  includeAll = false,
): { suggestedVersion: string; markdown: string } {
  const breaking: string[] = [];
  const features: string[] = [];
  const fixes: string[] = [];
  const other: string[] = [];

  for (const commit of commits) {
    const match = CONVENTIONAL_RE.exec(commit.subject);
    if (!match) {
      if (includeAll) other.push(`- ${commit.subject} (${commit.hash.slice(0, 7)})`);
      continue;
    }

    const [, type, scope, bang, description] = match;
    if (type === "chore" && (scope === "release" || scope === "store")) {
      continue;
    }

    const bullet = [`- ${capitalizeFirst(description)}`];
    if (isExternalContributor(commit.contributor)) {
      bullet.push(`  - Thanks to [@${commit.contributor}](https://github.com/${commit.contributor})!`);
    }
    const line = bullet.join("\n");

    if (bang) {
      breaking.push(line);
    } else if (type === "feat") {
      features.push(line);
    } else if (type === "fix" || type === "perf" || type === "revert") {
      fixes.push(line);
    } else if (includeAll && NOISE_COMMIT_TYPES.has(type)) {
      other.push(`- ${commit.subject}`);
    }
  }

  const suggestedVersion = suggestNextVersion(baseVersion, features.length > 0 || breaking.length > 0);
  const sections: string[] = [`## [v${suggestedVersion}] - ${PR_MERGE_DATE_PLACEHOLDER}`];

  if (breaking.length > 0) {
    sections.push("", "### ⚠️ Behavioral Changes", "", ...breaking);
  }
  if (features.length > 0) {
    sections.push("", "### ✨ New Features", "", ...features);
  }
  if (fixes.length > 0) {
    sections.push("", "### 🐞 Bug Fixes", "", ...fixes);
  }
  if (other.length > 0) {
    sections.push("", "### Other", "", ...other);
  }
  if (sections.length === 1) {
    sections.push("", "No user-facing commits found.");
  }

  return { suggestedVersion, markdown: sections.join("\n") };
}

export function composeStorePrBody(template: string, version: string, section: string): string {
  const description = `Release v${version}.\n\n${section}`;
  return template
    .replace(/<!-- A summary of your change[\s\S]*?-->/, description)
    .replace(/^- \[ \] /gm, "- [x] ")
    .trim();
}

function resolveCheckout(argument?: string): string {
  const value = argument ?? process.env[CHECKOUT_ENV_VAR];
  if (!value) {
    throw new Error(`Pass --checkout <path> or set ${CHECKOUT_ENV_VAR}`);
  }
  const checkout = path.resolve(value);
  if (!existsSync(path.join(checkout, ".git"))) {
    throw new Error(`${checkout} is not a git checkout`);
  }
  if (!existsSync(path.join(checkout, EXTENSION_DIR))) {
    throw new Error(`${checkout} does not contain ${EXTENSION_DIR}`);
  }
  return checkout;
}

function summarizeMirror(listing: string[]): string {
  const created = listing.filter((line) => /^>f\+/.test(line)).length;
  const changed = listing.filter((line) => /^>f(?!\+)/.test(line)).length;
  const deleted = listing.filter((line) => line.startsWith("*deleting")).length;
  return `${created} new, ${changed} changed, ${deleted} deleted`;
}

function itemPath(line: string): string {
  const space = line.indexOf(" ");
  return (space === -1 ? line : line.slice(space)).trim();
}

function treeBlobs(dir: string, revision: string): Map<string, string> {
  const output = execFileSync("git", ["-c", "core.quotepath=false", "-C", dir, "ls-tree", "-r", revision], {
    encoding: "utf8",
  });
  const blobs = new Map<string, string>();
  for (const line of output.split("\n")) {
    const match = /^\d+ blob ([0-9a-f]+)\t(.+)$/.exec(line);
    if (match) blobs.set(match[2], match[1]);
  }
  return blobs;
}

function ignoredFiles(files: string[], rootDir = DEFAULT_REPO_ROOT): Set<string> {
  if (!files.length) return new Set();
  try {
    const output = execFileSync("git", ["-C", rootDir, "check-ignore", "--no-index", "--stdin"], {
      input: files.join("\n"),
      encoding: "utf8",
    });
    return new Set(output.split("\n").filter(Boolean));
  } catch {
    return new Set();
  }
}

function forkRemote(checkout: string, override?: string): { remote: string; account: string } {
  const remotes = git(checkout, ["remote"]).split("\n").filter(Boolean);
  const candidates = override
    ? [override]
    : ["fork", ...remotes.filter((name) => name !== "fork" && name !== "origin")];
  for (const remote of candidates) {
    if (!remotes.includes(remote)) continue;
    const url = git(checkout, ["remote", "get-url", remote]);
    const match = /github\.com[:/]([^/]+)\/(?:raycast-)?extensions(?:\.git)?$/.exec(url);
    if (match) return { remote, account: match[1] };
  }
  throw new Error(
    override
      ? `Remote '${override}' does not point at a fork of raycast/extensions`
      : "No fork remote found; add one: git remote add fork git@github.com:<you>/raycast-extensions.git",
  );
}

function latestSemverTag(rootDir = DEFAULT_REPO_ROOT): string {
  const tags = git(rootDir, ["tag", "--list"]).split("\n").filter(Boolean);
  const latest = findLatestSemverTag(tags);
  if (!latest) {
    throw new Error("Could not find a previous semver tag; pass --since <git-ref>");
  }
  return latest;
}

function lookupPrAuthor(prNumber: string): string | undefined {
  try {
    const login = execFileSync("gh", ["pr", "view", prNumber, "--json", "author", "--jq", ".author.login"], {
      cwd: DEFAULT_REPO_ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return login || undefined;
  } catch {
    return undefined;
  }
}

export interface StorePrCandidate {
  number?: number;
  url?: string;
  headRepositoryOwner?: { login?: string } | null;
}

export function selectMatchingStorePr(
  prs: StorePrCandidate[],
  owner: string,
): { number: number; url: string } | undefined {
  const expectedOwner = owner.toLowerCase();
  const match = prs.find(
    (pr) =>
      typeof pr.number === "number" &&
      typeof pr.url === "string" &&
      pr.headRepositoryOwner?.login?.toLowerCase() === expectedOwner,
  );
  return match && typeof match.number === "number" && typeof match.url === "string"
    ? { number: match.number, url: match.url }
    : undefined;
}

function findOpenStorePr(owner: string, branch: string): { number: number; url: string } | undefined {
  try {
    const raw = execFileSync(
      "gh",
      [
        "pr",
        "list",
        "-R",
        "raycast/extensions",
        "--head",
        branch,
        "--state",
        "open",
        "--json",
        "number,url,headRepositoryOwner",
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    ).trim();
    const prs = JSON.parse(raw) as StorePrCandidate[];
    return selectMatchingStorePr(prs, owner);
  } catch {
    return undefined;
  }
}

function branchExists(dir: string, branchName: string): boolean {
  try {
    execFileSync("git", ["-C", dir, "rev-parse", "--verify", "--quiet", `refs/heads/${branchName}`], {
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

function mirrorHeadIntoTarget(target: string, apply: boolean, rootDir = DEFAULT_REPO_ROOT): string[] {
  const base = ["-a", "--delete", ...MIRROR_EXCLUDES];
  const stage = mkdtempSync(path.join(os.tmpdir(), "easydict-mirror-"));
  const archive = `${stage}.tar`;
  try {
    execFileSync("git", ["-C", rootDir, "archive", "--format=tar", "-o", archive, "HEAD"]);
    execFileSync("tar", ["-xf", archive, "-C", stage]);

    const listing = execFileSync("rsync", ["-n", "-c", "-i", ...base, `${stage}/`, `${target}/`], {
      encoding: "utf8",
    })
      .split("\n")
      .filter(Boolean);

    const leaked = listing.map(itemPath).filter((item) => IGNORED_MIRROR_PATHS.test(item));
    if (leaked.length) {
      throw new Error(`Ignored paths leaked through the filter:\n${leaked.join("\n")}`);
    }

    if (apply && listing.length > 0) {
      execFileSync("rsync", ["-c", ...base, `${stage}/`, `${target}/`], { stdio: "inherit" });
    }
    return listing;
  } finally {
    rmSync(archive, { force: true });
    rmSync(stage, { recursive: true, force: true });
  }
}

function commandDraft(sinceArg: string | undefined, includeAll: boolean) {
  const since = sinceArg ?? latestSemverTag();
  const raw = git(DEFAULT_REPO_ROOT, ["log", "--reverse", "--format=%H%x1f%s%x1f%an", `${since}..HEAD`]);
  const prAuthorCache = new Map<string, string | undefined>();
  const commits: CommitSummary[] = raw
    ? raw.split("\n").map((line) => {
        const [hash, subject, author] = line.split("\x1f");
        const prMatch = PR_NUMBER_RE.exec(subject);
        let contributor: string | undefined;
        if (prMatch) {
          const prNumber = prMatch[1];
          if (!prAuthorCache.has(prNumber)) {
            prAuthorCache.set(prNumber, lookupPrAuthor(prNumber));
          }
          contributor = prAuthorCache.get(prNumber);
        }
        return { hash, subject, author, contributor };
      })
    : [];

  const draft = buildDraftFromCommits(commits, since, includeAll);
  info(`Commits since ${since} (${commits.length} total, suggested next version: v${draft.suggestedVersion}):\n`);
  info(draft.markdown);
}

export function commandStore(
  checkoutArgument: string | undefined,
  title: string | undefined,
  branchOverride: string | undefined,
  remote: string | undefined,
  apply: boolean,
  rootDir = DEFAULT_REPO_ROOT,
) {
  const prefix = git(rootDir, ["rev-parse", "--show-prefix"]);
  if (prefix) {
    throw new Error("Run store from the Easydict repository root, never from the copy inside the Store checkout.");
  }

  const localStatus = git(rootDir, ["status", "--porcelain"]);
  if (localStatus) {
    if (apply) {
      throw new Error("Working tree has uncommitted changes; commit or stash them before running store --apply.");
    }
    warn(
      "Working tree has uncommitted changes; only committed HEAD will be mirrored and --apply requires a clean worktree.",
    );
  }

  const checked = checkReleaseNotes(rootDir);
  const { enPath } = resolvePaths(rootDir);
  const enTop = parseChangelogEntries(readFileSync(enPath, "utf8"), "CHANGELOG.md")[0];
  const checkout = resolveCheckout(checkoutArgument);

  const fork = forkRemote(checkout, remote);
  const headBranch = branchOverride ?? `ext/easydict-v${checked.version}`;
  const hasBranch = branchExists(checkout, headBranch);

  info(`Fetching origin in ${checkout}...`);
  execFileSync("git", ["-C", checkout, "fetch", "origin"], { stdio: "inherit" });

  let template: string;
  try {
    template = git(checkout, ["show", "origin/main:.github/pull_request_template.md"]);
  } catch {
    throw new Error("Could not read .github/pull_request_template.md from origin/main");
  }

  const pullRequestTitle = title ?? "Update easydict extension";
  const body = composeStorePrBody(template, checked.version, enTop.body);
  const prHeadSpec = `${fork.account}:${headBranch}`;
  const existingPr = findOpenStorePr(fork.account, headBranch);

  const target = path.join(checkout, EXTENSION_DIR);
  if (!apply) {
    const listing = mirrorHeadIntoTarget(target, false, rootDir);
    info(`\nStore branch: ${headBranch} (${hasBranch ? "update existing" : "create from origin/main"})`);
    info(`Remote:       ${fork.remote} (${fork.account})`);
    info(
      `Store PR:     ${existingPr ? `update #${existingPr.number} (${existingPr.url})` : `create ${prHeadSpec} -> raycast/extensions:main`}`,
    );
    info(`Title:        ${pullRequestTitle}`);
    if (listing.length > 0) {
      info(`\nMirror preview against current checkout (${listing.length} changes: ${summarizeMirror(listing)}):`);
      for (const line of listing.slice(0, 20)) info(`  ${line}`);
      if (listing.length > 20) info(`  … ${listing.length - 20} more`);
    } else {
      ok("Current checkout already matches HEAD");
    }
    info(`\n${body}\n`);
    info("Pass --apply to commit, push to fork, and open or update the Store PR.");
    return;
  }

  const checkoutDirty = git(checkout, ["status", "--porcelain"]);
  if (checkoutDirty) {
    throw new Error(`Store checkout ${checkout} has uncommitted changes; clean or reset it before running --apply.`);
  }

  if (hasBranch) {
    execFileSync("git", ["-C", checkout, "checkout", headBranch], { stdio: "inherit" });
  } else {
    execFileSync("git", ["-C", checkout, "checkout", "-b", headBranch, "origin/main"], { stdio: "inherit" });
  }

  const listing = mirrorHeadIntoTarget(target, true, rootDir);
  if (listing.length > 0) {
    ok(`Mirrored HEAD into ${target} (${summarizeMirror(listing)})`);
  } else {
    ok("Store branch already matches HEAD");
  }

  execFileSync("git", ["-C", checkout, "add", EXTENSION_DIR], { stdio: "inherit" });
  const staged = git(checkout, ["diff", "--cached", "--name-only"]);
  if (staged) {
    const commitMessage = hasBranch
      ? `chore(easydict): update v${checked.version} release`
      : `feat(easydict): release v${checked.version}`;
    execFileSync("git", ["-C", checkout, "commit", "-m", commitMessage], { stdio: "inherit" });
    ok(`Committed ${commitMessage}`);
  } else {
    ok("No new file changes to commit on the Store branch");
  }

  execFileSync("git", ["-C", checkout, "push", "-u", fork.remote, "HEAD"], { stdio: "inherit" });
  ok(`Pushed ${headBranch} to ${fork.remote}`);

  const bodyFile = path.join(os.tmpdir(), `easydict-store-pr-v${checked.version}.md`);
  writeFileSync(bodyFile, `${body}\n`, "utf8");

  if (existingPr) {
    const editArgs = [
      "pr",
      "edit",
      String(existingPr.number),
      "-R",
      "raycast/extensions",
      "--body-file",
      bodyFile,
      ...(title ? ["--title", title] : []),
    ];
    execFileSync("gh", editArgs, { stdio: "inherit" });
    ok(`Updated Store PR #${existingPr.number}: ${existingPr.url}`);
  } else {
    execFileSync(
      "gh",
      [
        "pr",
        "create",
        "-R",
        "raycast/extensions",
        "--base",
        "main",
        "--head",
        prHeadSpec,
        "--title",
        pullRequestTitle,
        "--body-file",
        bodyFile,
      ],
      { stdio: "inherit" },
    );
  }
}

export function commandBackfill(
  checkoutArgument: string | undefined,
  ref = "origin/main",
  apply = false,
  skipFetch = false,
  rootDir = DEFAULT_REPO_ROOT,
) {
  const localDirty = git(rootDir, ["status", "--porcelain"]);
  if (localDirty) {
    if (apply) {
      throw new Error("Working tree has uncommitted changes; commit or stash them before running backfill --apply.");
    }
    warn(
      "Working tree has uncommitted changes; backfill compares against committed index files and requires a clean worktree for --apply.",
    );
  }

  const checkout = resolveCheckout(checkoutArgument);
  if (!skipFetch) {
    info(`Fetching origin in ${checkout}...`);
    execFileSync("git", ["-C", checkout, "fetch", "origin"], { stdio: "inherit" });
  }

  const merged = treeBlobs(checkout, `${ref}:${EXTENSION_DIR}`);
  if (!merged.size) {
    throw new Error(`Could not read ${ref}:${EXTENSION_DIR} in the checkout`);
  }

  const localFiles = git(rootDir, ["ls-files"]).split("\n").filter(Boolean);
  const ignored = ignoredFiles(localFiles, rootDir);
  const local = new Map<string, string>();
  for (const line of git(rootDir, ["ls-files", "-s"]).split("\n")) {
    const match = /^\d+ ([0-9a-f]+) \d+\t(.+)$/.exec(line);
    if (match) local.set(match[2], match[1]);
  }

  const skipped = (file: string) => ignored.has(file) || isStoreExcluded(file);

  const changed: string[] = [];
  const added: string[] = [];
  const missingInStore: string[] = [];

  for (const [file, blob] of [...local].sort()) {
    if (skipped(file)) continue;
    const stored = merged.get(file);
    if (!stored) missingInStore.push(file);
    else if (stored !== blob) changed.push(file);
  }
  for (const file of [...merged.keys()].sort()) {
    if (!skipped(file) && !local.has(file)) added.push(file);
  }

  if (!changed.length && !added.length && !missingInStore.length) {
    ok(`No differences against ${ref}`);
    return;
  }

  info(`Differences against ${ref}:`);
  for (const file of changed) info(`  changed in Store    ${file}`);
  for (const file of added) info(`  only in Store       ${file}`);
  for (const file of missingInStore) info(`  missing from Store  ${file}`);

  if (!apply) {
    info("\nPass --apply to pull changed/added files back, sync the CHANGELOG_ZH.md date, and regenerate notes.");
    return;
  }

  for (const file of [...changed, ...added]) {
    const content = execFileSync("git", ["-C", checkout, "show", `${ref}:${EXTENSION_DIR}/${file}`]);
    const destination = path.join(rootDir, file);
    mkdirSync(path.dirname(destination), { recursive: true });
    writeFileSync(destination, content);
    ok(`Pulled ${file}`);
  }

  if (missingInStore.length > 0) {
    warn(`Skipped deleting ${missingInStore.length} file(s) missing from Store; review and remove manually if needed.`);
  }

  const enTop = parseChangelogEntries(readFileSync(resolvePaths(rootDir).enPath, "utf8"), "CHANGELOG.md")[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(enTop.date)) {
    const synced = backfillZhDate(rootDir);
    ok(
      synced.updated
        ? `Synced date ${synced.date} into CHANGELOG_ZH.md and regenerated src/release-notes.ts`
        : `CHANGELOG_ZH.md already had date ${synced.date}; regenerated src/release-notes.ts`,
    );
  } else {
    warn(`CHANGELOG.md top entry still uses "${enTop.date}"; skipped CHANGELOG_ZH.md date sync.`);
  }
}

function commandReleaseMeta(
  versionArg: string | undefined,
  requireDated: boolean,
  bodyFile?: string,
  githubOutput?: string,
) {
  const meta = buildReleaseMeta(versionArg, { requireDated });
  if (bodyFile) {
    writeFileSync(bodyFile, `${meta.body}\n`, "utf8");
  }
  if (githubOutput) {
    appendFileSync(githubOutput, `version=${meta.version}\ntag=${meta.tag}\ntitle=${meta.title}\n`, "utf8");
  }
  if (!bodyFile && !githubOutput) {
    info(`Tag:   ${meta.tag}`);
    info(`Title: ${meta.title}\n`);
    info(meta.body);
  } else {
    ok(`Prepared GitHub Release metadata for ${meta.tag} (${meta.title})`);
  }
}

function parseArgs(argv: string[]) {
  const [command, ...rest] = argv;
  let checkout: string | undefined;
  let ref: string | undefined;
  let since: string | undefined;
  let title: string | undefined;
  let branch: string | undefined;
  let remote: string | undefined;
  let bodyFile: string | undefined;
  let githubOutput: string | undefined;
  let positional: string | undefined;
  let apply = false;
  let all = false;
  let noFetch = false;
  let requireDated = false;
  let help = false;

  const nextValue = (flagIndex: number, flag: string): string => {
    const candidate = rest[flagIndex + 1];
    if (!candidate || candidate.startsWith("--")) {
      throw new Error(`Missing value for ${flag}`);
    }
    return candidate;
  };
  const inlineValue = (argument: string, flag: string): string => {
    const value = argument.slice(flag.length + 1);
    if (!value) {
      throw new Error(`Missing value for ${flag}`);
    }
    return value;
  };

  for (let index = 0; index < rest.length; index += 1) {
    const argument = rest[index];
    if (argument === "--apply") apply = true;
    else if (argument === "--all") all = true;
    else if (argument === "--no-fetch") noFetch = true;
    else if (argument === "--require-dated") requireDated = true;
    else if (argument === "--help" || argument === "-h") help = true;
    else if (argument === "--checkout") checkout = nextValue(index++, "--checkout");
    else if (argument.startsWith("--checkout=")) checkout = inlineValue(argument, "--checkout");
    else if (argument === "--ref") ref = nextValue(index++, "--ref");
    else if (argument.startsWith("--ref=")) ref = inlineValue(argument, "--ref");
    else if (argument === "--since") since = nextValue(index++, "--since");
    else if (argument.startsWith("--since=")) since = inlineValue(argument, "--since");
    else if (argument === "--title") title = nextValue(index++, "--title");
    else if (argument.startsWith("--title=")) title = inlineValue(argument, "--title");
    else if (argument === "--branch") branch = nextValue(index++, "--branch");
    else if (argument.startsWith("--branch=")) branch = inlineValue(argument, "--branch");
    else if (argument === "--remote") remote = nextValue(index++, "--remote");
    else if (argument.startsWith("--remote=")) remote = inlineValue(argument, "--remote");
    else if (argument === "--body-file") bodyFile = nextValue(index++, "--body-file");
    else if (argument.startsWith("--body-file=")) bodyFile = inlineValue(argument, "--body-file");
    else if (argument === "--github-output") githubOutput = nextValue(index++, "--github-output");
    else if (argument.startsWith("--github-output=")) githubOutput = inlineValue(argument, "--github-output");
    else if (!argument.startsWith("-") && !positional) positional = argument;
    else throw new Error(`Unknown argument: ${argument}`);
  }

  return {
    command,
    checkout,
    ref,
    since,
    title,
    branch,
    remote,
    bodyFile,
    githubOutput,
    positional,
    apply,
    all,
    noFetch,
    requireDated,
    help,
  };
}

function printUsage() {
  info(`Usage: node scripts/release.mts <command> [options]

Commands:
  notes                         Generate src/release-notes.ts from CHANGELOG.md and CHANGELOG_ZH.md.
  check                         Validate CHANGELOG.md, CHANGELOG_ZH.md, and src/release-notes.ts.
  draft [--since <ref>] [--all] Print a changelog draft since the last tag (auto-adds Thanks via gh).
  store [--checkout <path>]     Fetch Store upstream, create/update ext/easydict-vX.Y.Z, mirror HEAD,
        [--title <title>]       push to fork, and open or update the Store PR (dry run unless --apply).
        [--branch <branch>]
        [--remote <name>]
        [--apply]
  backfill [--checkout <path>]  Fetch Store upstream and compare against it; --apply pulls files back,
           [--ref <git-ref>]    syncs the merge date into CHANGELOG_ZH.md, and regenerates notes.
           [--no-fetch]
           [--apply]
  release-meta [version]        Print or write GitHub Release tag, title, and bilingual body.
               [--require-dated]
               [--body-file <path>]
               [--github-output <path>]

The checkout path can also be set with ${CHECKOUT_ENV_VAR}.`);
}

function runCli(argv: string[]) {
  const args = parseArgs(argv);
  if (args.help || !args.command) {
    printUsage();
    return;
  }

  switch (args.command) {
    case "notes": {
      const result = generateReleaseNotes();
      ok(`Generated src/release-notes.ts for v${result.version}`);
      break;
    }
    case "check": {
      const result = checkReleaseNotes();
      ok(`Release notes are valid and in sync (v${result.version}, ${result.date})`);
      break;
    }
    case "draft":
      commandDraft(args.since, args.all);
      break;
    case "store":
      commandStore(args.checkout, args.title, args.branch, args.remote, args.apply);
      break;
    case "backfill":
      commandBackfill(args.checkout, args.ref, args.apply, args.noFetch);
      break;
    case "release-meta":
      commandReleaseMeta(args.positional, args.requireDated, args.bodyFile, args.githubOutput);
      break;
    default:
      printUsage();
      throw new Error(`Unknown command: ${args.command}`);
  }
}

const isMain = process.argv[1] ? import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href : false;
if (isMain) {
  try {
    runCli(process.argv.slice(2));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`✖ ${message}`);
    process.exitCode = 1;
  }
}
