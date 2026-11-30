# Releasing to the Raycast Store

Check the current Store submission requirements before opening a Store PR. See [Raycast's Store preparation guide](https://developers.raycast.com/basics/prepare-an-extension-for-store.md).

## Branch model

Feature and fix PRs merge directly into `main`. When preparing a release, cut a short-lived `release/vX.Y.Z` branch from `main`, keep a draft PR open until the Raycast Store PR merges, backfill Store changes onto the release branch, and merge the PR into `main`. Merging a `release/*` PR into `main` triggers [`.github/workflows/release.yml`](../../.github/workflows/release.yml) to tag the release (`X.Y.Z`) and publish the bilingual GitHub Release automatically with `GITHUB_TOKEN`.

```mermaid
flowchart LR
    features["feature branches"] --> main["main"]
    main --> rel["release/vX.Y.Z (draft PR)"]
    rel -- "store --apply" --> store["raycast/extensions PR"]
    store -- "backfill --apply" --> rel
    rel -- "merge PR" --> main
    main -- "auto tag X.Y.Z + release" --> gh["GitHub Release"]
```

## Release steps

1. **Draft and generate release notes.** From `release/vX.Y.Z` branched off `main`, run `node scripts/release.mts draft` to list user-facing commits since the last tag (external PR authors are automatically looked up via `gh` for `Thanks` links when available). Add the new top entry to [`CHANGELOG.md`](../../CHANGELOG.md) and [`CHANGELOG_ZH.md`](../../CHANGELOG_ZH.md) using `## [vX.Y.Z] - {PR_MERGE_DATE}` (or `## [vX.Y.Z - Theme] - {PR_MERGE_DATE}`). Run `npm run release:notes` to regenerate [`src/release-notes.ts`](../../src/release-notes.ts), verify with `npm run release:check && npm run lint && npm test && npm run build`, and test the distribution build in Raycast.
2. **Open a draft release PR.** Commit and push `release/vX.Y.Z`, then open a draft PR against `main`. Keep it as a draft until the Store PR merges.
3. **Submit or update the Store PR.** Run `node scripts/release.mts store` to preview the mirror diff and Store PR, then `node scripts/release.mts store --apply` to fetch upstream, create or update `ext/easydict-vX.Y.Z`, mirror committed `HEAD`, push to your fork, and open or update the Store PR. During Store review, push fixes to `release/vX.Y.Z` and re-run `node scripts/release.mts store --apply`.
4. **Backfill Store changes.** After the Store PR merges, run `node scripts/release.mts backfill --apply`. It fetches upstream, pulls back Store edits (such as the real merge date in `CHANGELOG.md` and recompressed metadata images), syncs the merge date into `CHANGELOG_ZH.md`, and regenerates `src/release-notes.ts`. Review `git diff`, verify with `npm run release:check`, and push to `release/vX.Y.Z`.
5. **Merge to publish.** Mark the draft PR ready and merge `release/vX.Y.Z` into `main`. The `Publish GitHub Release` workflow verifies that both changelogs have a matching `YYYY-MM-DD` date, creates the bare semver tag `X.Y.Z` (tagging the merge commit when `main` stayed linear, or the PR head if `main` received newer commits during Store review), and publishes the bilingual GitHub Release via `softprops/action-gh-release@v3`.

## Release notes

[`CHANGELOG.md`](../../CHANGELOG.md) and [`CHANGELOG_ZH.md`](../../CHANGELOG_ZH.md) are the single sources of truth for English and Chinese release notes. `npm run release:notes` generates [`src/release-notes.ts`](../../src/release-notes.ts), which supplies `EASYDICT_VERSION` and `RELEASE_MARKDOWN` (including the collapsed previous release section). `npm run release:check` runs in CI and verifies that both changelogs agree on the top version and date and that `src/release-notes.ts` is up to date.

Keep `{PR_MERGE_DATE}` in both changelogs until the Store PR merges; Raycast's bot replaces it in `CHANGELOG.md`, and `backfill --apply` propagates that date into `CHANGELOG_ZH.md`.

## Store checkout (once)

Fork `raycast/extensions` on GitHub, then clone upstream as a partial, sparse checkout that only materializes `extensions/easydict` (a full clone is several GB):

```bash
git clone --filter=blob:none --sparse git@github.com:raycast/extensions.git <checkout>
# Keep `origin` on upstream so `origin/main` is the PR target; push release branches to `fork`
cd <checkout>
git remote add fork git@github.com:<your-account>/raycast-extensions.git
git sparse-checkout set extensions/easydict
```

Set `RAYCAST_EXTENSIONS_CHECKOUT=<checkout>` in your shell profile to omit `--checkout` in the commands below.

## Store and backfill commands

```bash
# Preview and submit (or update during review) the Store PR
node scripts/release.mts store
node scripts/release.mts store --apply
# Optional flags: --title '[Easydict] <summary>' --branch <name> --remote <name> --checkout <path>

# Preview and apply Store merge backfill
node scripts/release.mts backfill
node scripts/release.mts backfill --apply
# Optional flags: --ref <git-ref> --no-fetch --checkout <path>
```

The `store` command validates `npm run release:check`, fetches `origin` in the Store checkout, reads `.github/pull_request_template.md` from `origin/main`, fills `## Description` with the latest English changelog entry, ticks the checklist, detects the fork remote automatically, and either creates a new PR against `raycast/extensions:main` or updates the existing open PR for that branch.

Confirm the checklist items before passing `--apply` — the distribution build must be tested in Raycast. Review the Store PR diff for manifest changes (command IDs, preferences, defaults, shortcuts), platform support, and screenshots. See [Raycast's review rules](https://github.com/raycast/extensions/blob/main/.greptile/config.json).

## Notes

- `store` copies committed content via `git archive HEAD` and mirrors with `rsync --delete`, skipping repository-only files listed in `STORE_EXCLUDED_PATHS` inside [`scripts/release.mts`](../../scripts/release.mts) (such as `.github/`, `CHANGELOG_ZH.md`, `AGENTS.md`, `docs/development/`, and the release script/tests).
- `backfill --apply` never deletes files that are missing from the Store copy automatically; it reports them for manual review.
- You can re-run or publish any existing version manually from **Actions → Publish GitHub Release → Run workflow**.
- Avoid `ray publish`: it re-clones upstream and merges the published branch into your working directory. `npm run build` covers the same local validation.
