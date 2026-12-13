# Releasing KRNL0

How a change gets from `main` to every installed KRNL0. Decision 36 ·
[app-updates.md](../06-requirements/app-updates.md).

**The one idea:** installed apps compare **version numbers**, not files. They check GitHub
for the newest *published* release; if its version is higher than their own, they update
(Windows: download, then install on restart; macOS/Linux: show "Download"). So every
release needs a new, higher version number, and clicking **Publish** on GitHub is the
switch that ships it.

---

## 0. The release train — every release, in this order (app, server, website)

Three things ship together, and one script walks them (`scripts/release.mjs`, server-updates F10).
Every step that ships something waits for the owner's OK in the moment (AGENTS.md rule 11).
Nothing here needs a paid GitHub feature or a personal token.

| # | What | Command | Who |
|---|---|---|---|
| 1 | Release notes + What's new designed and approved; feature PRs merged. Feature release: its splash art too (see "Splash art" below) | — | owner approves |
| 2 | Release PR: version, CHANGELOG date, history; typecheck + tests | `npm run release -- prepare patch` or `minor` | agent |
| 3 | Merge the release PR | `gh pr merge <n> --merge` | agent, after green |
| 4 | Tag; CI builds the draft (installer, `latest.yml`, `krnl0-web-X.Y.Z.tar.gz` + `.sha256`) | `npm run release -- tag` | agent, with the owner's OK to release |
| 5 | Check the draft | `npm run release -- check` | agent |
| 6 | **Publish** (ships to every install) and start the server's follow workflow | `npm run release -- publish --yes` | only after the owner says yes |
| 7 | Server: `follow-krnl0.yml` opens a PR that pins this website (`web-version`) and bumps the server's patch version, with tests run | automatic (also every 6 h) | — |
| 8 | Server: merge that PR → `tag.yml` tags it → `release.yml` builds the signed draft (merging **is** tagging: the image `:X.Y.Z` is public from then on) | `gh pr merge <n> -R theMindDeveloper/krnl0-server --merge` | only with the owner's OK to release |
| 9 | Server: check the draft (bundles, `release.json`, signature verified in CI), owner's OK, **Publish** → `published.yml` moves `:latest`; updaters and the app's server-update notice see it. Then check `:latest` is the signed image: `docker buildx imagetools inspect ghcr.io/theminddeveloper/krnl0-server:latest` shows the digest in the release's `release.json` | `gh release edit vX.Y.Z -R theMindDeveloper/krnl0-server --draft=false --latest` | only after the owner says yes |
| 10 | Website: fallback version in `theminddev-site/krnl0/index.html` (`data-krnl-v`, `softwareVersion`); news section for feature releases | PR on the site repo | agent |
| 11 | History: a "vX.Y.Z published" entry in both repos | PR | agent |
| 12 | Microsoft Store: build the `.appx` from the tag and submit it in Partner Center (see "Microsoft Store build" below) | `npm run package:store`, then Partner Center | agent builds, **owner clicks Submit** |

`npm run release -- status` shows where everything stands in both repos. A server-only fix (no
new app) is a normal server PR with a patch bump in `package.json`; merging it lets `tag.yml` do the rest.

**One-time repo setting** (free): on `theMindDeveloper/krnl0-server`, Settings → Actions → General →
"Allow GitHub Actions to create and approve pull requests" must be on for step 7. Scheduled workflows
pause after 60 days without activity in a repo; step 6 starts the follow workflow directly, so
releases never depend on the schedule.

---

## 1. Pick the version (SemVer, before 1.0)

| Change | Bump | Example | Command |
|---|---|---|---|
| **Patch:** bug fixes, small polish, copy, performance. Nothing new to learn. | patch | `0.10.0 → 0.10.1` | `npm version patch --no-git-tag-version` |
| **Feature release:** new features, new node kinds, visible redesigns, board-schema changes. | minor | `0.10.3 → 0.11.0` | `npm version minor --no-git-tag-version` |
| **Pre-release** for testers only (optional). Never offered to normal installs. | prerelease | `0.11.0-beta.1` | `npm version prerelease --preid beta --no-git-tag-version` |

Rules:
- **Never reuse a version, and never move a tag.** Re-releasing a different build as the same
  version never reaches installed apps (they think they're up to date), and a mismatched
  `latest.yml` makes Windows reject the download (sha512 check). A fix to a release is the
  next patch.
- **Never hand-upload an installer** to a release without the `latest.yml` and `.blockmap`
  from the *same* build. CI uploads all three together; let it.
- `1.0.0` is a deliberate decision (stable board format, public launch), not just "the next one".

## 2. Release PR (Workflow B is fine for a pure release)

On a branch `chore/release-vX.Y.Z`:

1. `npm version <patch|minor> --no-git-tag-version` — bumps `package.json` and
   `package-lock.json`. The status bar, `krnl version` and the updater all read this number.
2. `CHANGELOG.md` — new `## [X.Y.Z] — YYYY-MM-DD` section (Added / Fixed).
3. `docs/releases/vX.Y.Z.md` — the user-facing notes. CI uses this file as the GitHub
   release body, and the app's **What's new** opens that page. Write it for people planning
   their day, not for developers.
4. `docs/08-history/HISTORY.md` — a `Type: Release` entry (AGENTS.md rule 2).
5. `npm run typecheck` and `npm test` green. Merge the PR.

## 3. Tag `main` and let CI build

```bash
git checkout main && git pull
git tag vX.Y.Z
git push origin vX.Y.Z
```

`.github/workflows/release.yml` then:
- fails at once if the tag isn't `v` + `package.json`'s version;
- typechecks, tests and builds Windows (NSIS, on `windows-2022`). macOS is built by hand, see "macOS build" below;
- creates a **draft** release `vX.Y.Z` with `KRNL0-Setup-X.Y.Z.exe`, its `.blockmap`,
  `latest.yml` and the notes from `docs/releases/vX.Y.Z.md`.

Watch it with `gh run watch` (or the Actions tab). A red build means nothing was published.
Fix it on `main`, then delete the tag (`git push --delete origin vX.Y.Z && git tag -d vX.Y.Z`)
and tag again. That's the one time re-tagging is fine: nothing was published yet.

## 4. Check the draft, then Publish

1. Open the draft on GitHub. Check that the assets are there, **including `latest.yml`**, and
   that the notes read well.
2. Optional smoke test: download the `.exe` and install it over your current install.
3. Click **Publish release**.

Within ~4 h (or right away with Settings → Updates → **Check now**, or `krnl update check`)
every running Windows install downloads it and shows *"KRNL0 X.Y.Z is ready — Restart"*;
macOS/Linux show *"is out — Download"*. Apps that are closed pick it up on their next start.

**Pulling a bad release:** mark it as a draft again (or delete it) on GitHub. Apps stop
being offered it at once. Apps that already downloaded it will still install it, so ship
the fix as the next patch quickly. Never "fix" it under the same version.

---

## Splash art — every feature release

The startup splash (launch-experience.md F1) shows one piece of art per release, like a
Photoshop splash. A feature release adds its own; a patch keeps the art of its release.

1. Render it in Blender from the website's 3D objects — never drawn by hand. Pick the objects
   from the release's headline features (0.21, visuals and statistics: the chart bars, the colour
   fan, the notebook and the pencil), vibrant on a dark ground. `scripts/splash-art.py` is the 0.21 composition: copy it, change the objects, their places
   and the ground colour. It needs the website's studio scripts (`studio.py`, `objects.py`,
   in the krnl0-preview folder); see the header of the script.
2. Save it as `src/renderer/assets/splash/<major.minor>.webp`, 880 × 880, under ~60 KB.
3. Add one line to `src/renderer/splash/art.ts`: `since`, the image, a few-word `title`, and
   the render's `ground` colour.
4. Check it in the real splash (`npm run dev`), and show it to the owner with the release notes.

`tests/unit/splash.test.ts` fails if a line in `art.ts` has no image, or the table is empty. A release
that forgets its art still opens (it shows the newest art before it), so this step is on the checklist.

---

## Microsoft Store build (by hand, on Windows) — after every published release

The Store is a **second channel** next to GitHub. Store installs are updated by the Store, never
by our updater (`chooseBackend` turns it off when `process.windowsStore` is true), so a release
only reaches Store users once it is **submitted to Partner Center and passes Microsoft's review**
(hours to a couple of days). Requirements: [microsoft-store.md](../06-requirements/microsoft-store.md).

Account facts: individual Partner Center account, product **KRNL0**, Store ID `9NP2NNSWW7QQ`,
identity values already in `electron-builder.store.json`. Microsoft signs Store packages, so no
certificate is needed.

Do this only for a version that is already published on GitHub, from a checkout of **that tag**:

1. `npm ci` then `npm run package:store` -> `release-store/KRNL0-Store-X.Y.Z.appx`.
   The version in the package is `X.Y.Z.0` (the Store requires the last part to be 0; never
   hand-edit it). A Store version must be higher than the one in the Store, same rule as GitHub.
2. Partner Center -> Apps and games -> KRNL0 -> **Start update** (the first time: **Start submission**)
   -> Packages: upload the `.appx` -> Store listing: paste the release notes (`docs/releases/vX.Y.Z.md`,
   shortened) -> **Submit**. Never submit before the owner says yes.
3. Wait for certification. If it fails, read the report, fix on a branch, and ship the fix as the
   **next patch** on GitHub too (versions are shared; never reuse one).
4. The Store keeps its own copy of every version. Do not unpublish a Store version to "fix" it;
   submit a higher one.

**Known gotcha on this dev PC:** electron-builder's cached `makeappx.exe` (in
`%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0\windows-10d`) fails with
"side-by-side configuration is incorrect" when that folder holds stale files. Fix: make a *clean* copy
of the cache with the Windows SDK's `x64` tools (`C:\Program Files (x86)\Windows Kitsin\<ver>d`)
in `windows-10d`, and run `ELECTRON_BUILDER_CACHE=<that folder> npm run package:store`. A fresh
machine or CI runner does not have this problem.

**Testing a Store build on this PC:** an `.appx` only installs when it is signed with a certificate
Windows trusts (and Developer Mode on). That is a Windows setting: ask the owner first. The Store
build never shows the update dialog; `krnl update check` answers "Updates are off (this copy is
updated by the Microsoft Store)".

---

## macOS build (on a Mac) — every release, before Publish

CI builds Windows only (GitHub's shared macOS runners queued for too long on v0.10.1). The
`.dmg` is built on an Apple silicon Mac and attached to the draft. krnl0.com's download page
reads the releases from GitHub and offers the newest `*arm64*.dmg` as the Mac download, so
attaching it is all the website needs. macOS installs are notify-only (they open the release
page), so there is no `latest-mac.yml` to match.

After `tag` has built the draft, on the Mac, from a checkout of **that tag**:

```bash
git checkout vX.Y.Z
npm ci
npm run release -- mac
```

`mac` checks that HEAD is the tag and the draft exists, fetches Electron and rebuilds node-pty
(npm 11+ skips dependency install scripts it hasn't been told to allow, which leaves no
Electron binary and no terminal), builds, ad-hoc signs (`build/afterPack.js`), verifies the
signature and the image, and uploads `KRNL0-X.Y.Z-arm64.dmg` + `.blockmap` to the release.
`check` says when the `.dmg` is still missing.

- Google sign-in (Calendar) comes from `KRNL0_GOOGLE_CLIENT_ID` / `_SECRET` at build time.
  CI has them as GitHub secrets. The Mac keeps them in its **Keychain**: run
  `npm run release -- mac-keys` **once per Mac** and paste each value (Google Cloud Console >
  APIs & Services > Credentials > the Desktop OAuth client; GitHub never shows a saved secret
  again). `security` asks for them hidden, so they never land in a file, shell history or a chat.
  After that every `mac` build reads them by itself. `mac` **stops** if they are missing, so a
  release never ships to Mac without Google sign-in by accident; `mac --no-google` builds
  without it on purpose. Agents building on the Mac: never ask the owner to paste the keys
  into a chat; point them at `mac-keys`.
- Smoke test before Publish: `release/mac-arm64/KRNL0.app` with
  `KRNL0_USER_DATA=<tmp> KRNL0_BOARD_DIR=<tmp>` (keeps your real board out of it). Start the
  Pomo, minimise: the floating timer must appear; restore: it hides. Run `krnl pomo start` in
  its terminal.
- To build macOS in CI again instead, restore the commented `macos-15` entry in `release.yml`.

## First release with the updater

Apps on **v0.10.0 or older have no updater**. The first updater-enabled version (`0.10.1`
or `0.11.0`) has to be installed by hand once, the old way. From then on every published
release arrives by itself. The first *automatic* update can be seen only once a second
updater-enabled version is published.

## Platform notes

- **Windows:** unsigned installers show SmartScreen ("Windows protected your PC → More info →
  Run anyway") on the *first manual* install only; updates install silently. Signing (an
  Authenticode certificate, or free SignPath for open source) removes it: add
  `WIN_CSC_LINK` / `WIN_CSC_KEY_PASSWORD` secrets. No code change.
- **macOS:** notify-only. Real auto-update needs an Apple Developer ID ($99/yr) + notarisation
  (`MAC_CSC_LINK`, `APPLE_ID`, … secrets), a `zip` target next to the `dmg` (Squirrel.Mac
  installs from the zip; electron-builder then writes `latest-mac.yml`), and switching the
  macOS backend in `src/main/updater/index.ts` to electron-updater.
- **Microsoft Store:** see "Microsoft Store build" above. Store installs update through the Store.
- **Dev builds and worktrees never update** (`app.isPackaged`, `KRNL0_USER_DATA`).
  `KRNL0_UPDATES=notify npm run dev` runs the notify-only check against the real releases,
  to see the flow; `KRNL0_DISABLE_UPDATES=1` turns it off in an installed build.

## Board compatibility (every release)

An update replaces the app, never the board (`~/Documents/krnl0`). A new version must open
every older `board.json`: schema changes need a migration in
`src/main/persistence/board.ts` plus a test in `tests/unit/main/` (see the
`*-migration.test.ts` files). There is no downgrade path, so a newer board format must not
make the app before it lose data silently.
