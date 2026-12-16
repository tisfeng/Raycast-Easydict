# Raycast Easydict

Easydict is a multi-provider dictionary, translation, and OCR extension for Raycast on macOS and Windows. Guard OS-specific APIs, paths, and shells across both platforms, check Raycast API usage against the installed `@raycast/api` and `@raycast/utils` types, and consult the [Raycast docs](https://developers.raycast.com/llms.txt) when manifest or runtime behavior is unclear.

## Verification

- Local Vitest suites use in-memory Raycast stubs with no external access; run focused tests freely while iterating. On final code changes, run `npm run lint`, `npm test`, and `npm run build` (includes type checking).
- Test observable behavior through entry points, mocking only external boundaries (Raycast host APIs, network, OS processes) so real parsing, caching, and migration run.
- For UI, shortcut, or lifecycle changes, verify with `npm run dev` in Raycast and report any native platform checks you could not run. See [Debugging Raycast behavior](docs/development/debugging-raycast.md) for launch, input, selection, or shortcut bugs.
- For docs-only changes, check formatting, links, and `git diff --check`, and report skipped code checks.

## Conventions

- Use `@/` imports across modules and relative imports within a directory. Narrow `unknown`; never use `any` or `as unknown as`.
- Use generated `Preferences` and `Arguments` (`raycast-env.d.ts`) via `getPreferenceValues<Preferences>()`, without fallbacks for manifest-guaranteed defaults.
- Group `ActionPanel` actions by purpose and frequency. Raycast binds default shortcuts to the first two actions; preserve primary/secondary actions, shortcuts, and root navigation unless intentionally changing them.

## Architecture invariants

- **Compatibility.** Preserve upgrade paths for persisted data (`LocalStorage` profiles/favorites) and settings from released versions. Replace branch-only intermediate formats directly without migrations or fallbacks.
- **Boundaries.** Providers decode vendor payloads into semantic `ProviderContent`; base classes own timing, cancellation (`CancelledError`), and `RequestError` normalization, while UI boundaries surface errors via `showErrorToast` / `showFailureToast`. `core` must not import from `providers` or `features`.
- **State & storage.** `QueryRunner` owns active requests, latest-request publication, cancellation, and cache-generation isolation. Compose visibility and supplements without mutating per-service results or caches, and render Markdown only at the UI boundary. Dynamic AI profiles rely on Raycast's encrypted `LocalStorage` (keep config logic independent of React). Favorites serialize mutations against freshly read data, fall back to the legacy key only when the new key is absent, back up invalid data before explicit recovery, and keep unknown future versions read-only.

## Docs, commits, and releases

- For user-facing changes, update both `README.md` and `README_ZH.md` (brief Features; put setup, defaults, and retention under Configuration). Keep each Markdown paragraph or list item on one physical line and regenerate `<!-- automd -->` blocks with `npm run docs:gen`.
- Keep each commit to one logical change using `type(scope): summary` (`feat`, `fix`, `docs`, `chore`, `refactor`, `test`). Fold fixes into your own unpushed commits; never rewrite pushed history without permission.
- Target `main` for feature PRs and leave `CHANGELOG.md`, `CHANGELOG_ZH.md`, and `src/release-notes.ts` untouched. Only when explicitly preparing a release, follow [Releasing to the Raycast Store](docs/development/releasing.md).
