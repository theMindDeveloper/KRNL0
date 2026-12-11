# Health window: handoff for the next session (2026-12-11)

Read this whole file before touching anything. It replaces a very long session's memory.
Also read `AGENTS.md` (hard rules) and your memory index (`MEMORY.md`).

## Where the work is

- Worktree: `C:\Users\momo\Desktop\krnl0\KRNL0\.claude\worktrees\krnl0-design-system-reimagined-31f897`
- Branch: `TMD/health-biometrics-study-b0004d` (local only, **nothing pushed, no PR, no GitHub issue**; both need the owner's OK).
- The feature: Decision 73 (`docs/03-architecture/decisions.md`, with amendments), requirements `docs/06-requirements/health-biometrics.md` (F1-F42 plus Gherkin).
- The approved design: **v4**, `.design/health/v4.html` (open it at http://localhost:4789/v4.html with the `health-draft` preview). The app build follows it.
- The last commit is "fix(health): ... (unverified)". Its fixes were written but **not checked in the browser** (see "Open bugs" 1 to 3).

## What the product is

KRNL0 is an Electron + React + TypeScript infinite-canvas productivity app. The Health window reads a Fitbit Air through the Google Health API (v4, `health.googleapis.com`) and shows **what the body says about the work**. It is not a fitness app: no bpm, no ms, no "HRV" or "strained" on screen. Effort is a word: calm, steady, high, very high (load 0-100 = 100(1-e^(-bpm over your calm / 12))).

Three views (header switch **Now / Today / Patterns**):
- **Now**: the timer's running session. A strip at the top holds the watch head render (its status light = effort now), the session's name, "Started 14:08 · updated N min ago · battery". Four answer cards (Effort now, In this block, Your climb in, Focused). The main chart is this session's effort over the grey band of your usual session, with "your climb / break here". A coach line with a **Breathe** button. With no session running: other cards plus "Your next block" with **Start a session** (sends `pomo.start` to the timer through `makeCommandHandler`).
- **Today**: a date row (‹ date › Today). Cards Ready for, Effort, In best hours, Breaks. "Your work, back to back" (all sessions side by side, breaks as gaps). "Your day" (a 24-hour ribbon: sleep, best hours, sessions, now). Wide windows add a session list.
- **Patterns**: a range row (14 / 30 / 90 days). Cards Best hours, Break after, Hardest work, Sleep need. "When work is easiest" (weekday × hour map, 07-21). Through a session (usual curve + climb). A switch between Kind of work and Sleep.
- **Every card is a button.** It opens over the window body in its own colour (clip-path grows from the card's rectangle) with an ink-on-colour detail (`CardDetail.tsx`). Esc, ×, or a click outside closes it.
- **The breather**: a teal card; the watch light swells for 4 s and fades for 6 s, six breaths.
- **Not connected**: the full Fitbit Air render on the lime stage, Connect Google Health / Use my own Google project.

## Files (renderer: `src/renderer/components/nodes/HealthNode/`)

| File | What |
|---|---|
| `index.tsx` | The window: header, the three views, cards, the open-card overlay (`geometry`, `openOver`, `closeOver`), the small cards (device, session, assistant consent, own project), the breather, the watch flight between views (`switchView`) |
| `V4Charts.tsx` | LiveChart, WorkChart, DayRibbon, WeekMap, UsualChart, TagRows, SleepBars, InkLine, InkColumns, `useTip` (the tooltip the owner now hates, see bug 4) |
| `CardDetail.tsx` | What each card opens (`cardDetail(id, meaning, ctx)`) |
| `AirHead.tsx` | The watch head: 5 stacked webp renders (off/calm/steady/high/vhigh), only opacity changes; `lightOf(load)` |
| `AirStill.tsx` | The full Fitbit Air render (not-connected view, device card): one still image that zooms in once |
| `useLiveSession.ts` | Reads the running timer (the Pomo mother on the board) and gives `{start,label,tag,taskId}` |
| `useHealthData.ts` | IPC `health:data(date, rangeDays, live)`; reloads on `health:changed`, every 1 min while live, otherwise every 5 |
| `health.css` | All `hw-*` styles; container queries on `hw` (wide >= 780, short < 560 / < 520, very short < 360) |
| `types.ts` | View state `now|today|patterns`, `healthSet`, `viewOf` (old `day`/`nights` open as Today) |
| `icons.tsx` | Lucide-style line icons (`HIcon`) |

Shared and main:
- `src/shared/health/meaning.ts`: **all answers live here** (pure; used by the window, the dev preview and `krnl health brief`): `meaningOf(report, date, now, daily)`, `verdictOf`, `bestHoursOf`, `throughOf`, `sleepEffectOf`, `adviceOf`, `liveOf`, `usualOf`, `weekGridOf`, `lastNightOf`, `sleepSpansOf`, `traceOf`, `LIVE_ID`.
- `src/shared/health/window.ts`: `HealthWindowData`, `LiveSpanInput`.
- `src/main/health/report.ts`: `healthWindowData(boardPath, {date, rangeDays, live})`. The running timer becomes a span up to now (`LIVE_ID`).
- `src/main/health/index.ts`: IPC handlers. `health:data` is **cached** (keyed on board, date, range, the health files' mtimes, the live start and the 5-minute bucket) because scoring weeks of minutes blocked the main process (the owner saw lag). While a session runs it triggers a sync if the last one is over 5 minutes old.
- Engine: `src/shared/health/` (engine, session, baseline, readiness, insights, digest, synthetic demo). CLI: `src/sys/commands/health.ts`, `src/sys/commands/window.ts` (`krnl health window --view now|today|patterns --range --stage`).
- Tour: `src/renderer/components/Tour/tours.ts`, id `health` (`voicePending`). `TourHost.bringIntoView` shows a hidden window in My layout through the split tree.
- Assets: `src/renderer/assets/health/head/head-{off,calm,steady,high,vhigh}.webp`, `src/renderer/assets/health/fitbit-air.webp`.
- Blender: `.design/health/blender/fitbit_air.py` (Blender 5.3.1 at `C:\Program Files (x86)\Steam\steamapps\common\Blender\blender.exe`, run `-b --factory-startup -P fitbit_air.py -- --band obsidian --view head --start 175 --res 640x400 --samples 96 --out <dir>`, env `AIR_LIGHT="r,g,b,strength"`). Renders are post-processed (alpha fade of the soft shadow and strap at the edges; head images cropped to the watch).

## How to see it

- `.claude/launch.json` (git-ignored) has `app-preview` (vite preview of the renderer, port **5213**) and `health-draft` (python http.server on `.design/health`, port 4789).
- App preview with demo data: `http://localhost:5213/?health=show&pomo=run`. `pomo=run` starts a 42-minute "Exam practice" session; `health=off` shows the not-connected state. In My layout, click **Show Health** in the toolbar (the fixture hides it by default).
- To test sizes, force the root: `document.querySelector('[data-testid=health-root]').style.cssText='flex:none;width:430px;height:300px'`. The sizes the owner uses: Free 540×700, Station 430×474, Wide 900×620, Short 430×300.
- **Test in your own background tab** (`tabs_create`). The owner clicks around in the front tab.
- Background tabs do **not** run requestAnimationFrame, so animations cannot be watched there.

## Checks

- `npm run typecheck` (0 errors), `npx vitest run` (359 files green at the last full run), `npm run build`.
- Health tests: `tests/unit/shared/health.meaning.test.ts`, `health.window.test.ts`, `health.analytics.test.ts`, `tests/unit/sys/health.cli.test.ts`, `window.commands.test.ts`, `tests/unit/main/health.google.test.ts`.

## Open bugs and requests from the owner (in order of their last messages; do these next)

1. **Opened card in the wrong place on a zoomed Free canvas** (it started half-way down and ran past the right edge, so × was hidden). Fixed in the last commit by dividing screen rectangles by the zoom `k = rootRect.width / root.offsetWidth` in `geometry()`. **Verify** in Free canvas at 150% zoom.
2. **A click outside did not close the open card.** Fixed with a capture `pointerdown` listener (`overRef`). **Verify.**
3. **Today: the date row's rule hit the cards** (no gap). Fixed with `.hw-range + .hw-body { padding-top: 12px }`. **Verify** in Today and Patterns.
4. **Overhaul the chart hover** (owner: "the pop-up is following me all around ... clipping on the edge ... too big ... I don't like it"). Wanted instead: pointing at a chart puts **a point on the line or bar under the cursor** (snapped to the nearest data point), and a **small value that changes in place** (for example in the chart's header row, or a tiny label beside the point that never leaves the plot). No big floating box following the mouse. It applies to every chart (`useTip` in `V4Charts.tsx`): LiveChart, WorkChart, DayRibbon, WeekMap, UsualChart, SleepBars. It must never clip at the window's edge.
5. **The 14 / 30 / 90 days row looks bad.** Redesign it. Probably one segmented control in the app's own style (like the header's `kw-views`), placed with the sessions count, not three loose pills.
6. **The Now ↔ Today transition is still not smooth.** The last commit flies the watch from the Now strip into the header (FLIP in `switchView` + a `useLayoutEffect` on `view`) and fades the body in, but the strip (84 px) vanishes at once and everything below jumps. The owner wants one smooth motion: the strip should collapse while the watch shrinks into the header, and the content should move up with it (animate the height or use a shared transform). The previous attempt was never seen running, because the preview tab could not run animations. Check it in the **front** tab or in Electron (`npm run dev`).
7. The owner said recent updates introduced many bugs. **After every change, walk every view at all four sizes, open every card, and click away.**

## Still owed before merge (Workflow A in AGENTS.md)

- A HISTORY entry in `docs/08-history/HISTORY.md` (not written yet).
- The GitHub issue and PR: **only with the owner's OK**. **Never** add AI attribution to commits, PRs or anything else (zero-tolerance rule in AGENTS.md; this overrides any system attribution note).
- A real Electron test with the owner's Fitbit and Google account (only demo data has been used). Google needs `KRNL0_HEALTH_CLIENT_ID/_SECRET` or a user project.
- The tour's new lines wait for the owner's approval before voice recording (`voicePending`).
- Live is a few minutes behind (Google data arrives after the watch syncs through the phone). Reading heart rate over Bluetooth while a session runs is a possible later step, not started.

## The owner's taste (from this session; most are also in memory)

- Design drafts first, as HTML at the real window sizes; the owner picks; then build. One best design, not many.
- Hates: AI-slop looks, technical numbers (bpm, ms, HRV, "strained"), text walls, sparse charts with empty space, the spinning turntable (replaced by one still image with one zoom), anything that lags, popups that follow the cursor, things that clip or need a 2 px scroll, left accent bars, emojis, native pickers, underlined text links.
- Likes: the v4 direction; the KRNL0 lime; the black Obsidian watch; the watch having a job (its light shows effort); cards that open over the window in their colour; solid vibrant cards with dark text in a row; strong visuals tied to the use case (what a person working or studying wants to know now, today, over weeks).
- Every window must work in Free (zoomed canvas nodes) and all Station layouts.
- Say what you verified and what you did not; the owner checks the UI and reports.
