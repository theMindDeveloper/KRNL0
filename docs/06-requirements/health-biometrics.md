# Study biometrics: Google Health (Fitbit Air) × study sessions

*ADR: [Decision 76](../03-architecture/decisions.md). Builds on [time-log.md](time-log.md) (the work spans this reads) and [calendar-sync.md](calendar-sync.md) (the same "Sign in with Google" pattern). Status: backend built 2026-12-10; the window (a Health node, or pages in Analytics) is the next step and gets its own design drafts.*

A wearable already knows your heart, your sleep and your steps. KRNL0 already knows what you were studying, and when. Together they answer questions nobody else can: which subject costs you the most, how long you can work before your body starts climbing, whether a bad night shows up in tomorrow's study, and whether your breaks actually bring you down. This is a biometric tracker for **study sessions**, not workouts.

**What it is not.** It is not medical and it is not a stress diagnosis. It measures *physiological load*: how far your heart rate rises above your own calm, still baseline while you work. Caffeine, heat, illness, posture and excitement raise it too. Every view and the AI brief say so in one line.

## Where the data comes from

- **Google Health API** (`health.googleapis.com/v4`), which replaced the Fitbit Web API (turned off 2026-11-02). Fitbit Air is a listed device for heart rate, HRV, resting heart rate, sleep, steps, SpO2, breathing rate and sleep temperature.
- **KRNL0's time log** (Decision 35): every work and break span, with its task, tag, start and end. Spans are the "sessions".
- Health data is fetched, never pushed: KRNL0 only reads (`.readonly` scopes).

## Two ways to connect

**Privacy.** Health data is stored only on the user's computer (`<boardDir>/health/`), never on the KRNL0 server. When the user asks the in-app assistant about it, the assistant reads a summary with `krnl health …`, and that text goes to the user's AI provider like the rest of the conversation. Google's Limited Use rules call this a transfer; it is allowed as a user-facing feature with the user's consent, so the user is asked once before the assistant may read health data (F17; owner, 2026-12-10: "Yes, ask once").

| Mode | Who | How | Limit |
|---|---|---|---|
| **Shared** | Anyone with the official build | The owner's Google Cloud project; its OAuth client is in the build (`KRNL0_HEALTH_CLIENT_ID` / `_SECRET`) | Google caps an unverified project at **100 users, for its whole life**. Verification (a paid third-party security review) lifts it |
| **Own** | Anyone, unlimited | The user's own Google project, made with Google's **Personal mode** in three guided steps (`krnl health setup`); KRNL0 reads the downloaded client file | None: a Personal key works only for the person who made it, needs no verification, no domain and no publishing, shows no "unverified app" page and is never signed out after 7 days |

## Functional Requirements

| # | Requirement |
|---|---|
| F1 | **Sign in (shared).** `krnl health connect` opens Google's sign-in in the system browser (loopback `127.0.0.1`, PKCE, `access_type=offline`) with the build's client. Scopes: `googlehealth.health_metrics_and_measurements.readonly` (required), `googlehealth.activity_and_fitness.readonly`, `googlehealth.sleep.readonly`, `googlehealth.settings.readonly`, plus `openid email`. Only the first is required; a missing optional scope turns off the views that need it, never the whole connection. |
| F2 | **Own app.** `krnl health setup` prints the steps with direct console links (Google's Personal mode page, which makes a project and a Desktop OAuth client at once; download its JSON; enable the Google Health API in that project). Revised 2026-12-14: the older route (consent screen External + **Publish app**) is blocked for many personal projects since late 2026, and a project left in Testing signs out after 7 days. `krnl health setup --client <file>` reads that JSON (`installed` or `web` client), checks it, seals it in the OS keychain and makes it this device's client. `krnl health connect own` signs in with it. The secret never travels in a command line. |
| F3 | **Not linked yet.** When Google answers `ACCOUNT_NOT_LINKED`, the message says to open the Google Health (Fitbit) app once with that Google account, then connect again. |
| F4 | **Sync.** Every 15 minutes while the app is open, and on `krnl health sync`: heart rate, HRV, steps (per minute), and the daily values (resting heart rate, nightly HRV, sleep with stages, breathing rate, SpO2, sleep temperature). The first sync reads the last 14 days (`--days` up to 90). Later syncs re-read from the last synced day and back to the last day that has heart rate, 7 days at most (a watch away from its phone syncs days late). `connect` returns after sign-in; the first read runs in the background. Whole UTC days are rebuilt, so a re-sync never doubles a value. |
| F5 | **Stored per minute.** Raw samples are folded into minutes (mean / min / max / count of heart rate, steps, HRV) in `<boardDir>/health/minutes/YYYY-MM-DD.json` (UTC days), daily values in `health/daily.json`, sync state in `health/state.json`. `<boardDir>/health/` is shared by all boards of this folder (it is the person's, not a board's), is not part of board backups, and goes to the owner's own KRNL0 server only when sync is connected ([health-server-sync.md](health-server-sync.md), Decision 77). Each worktree has its own (KRNL0_BOARD_DIR). |
| F6 | **Device.** `krnl health status` shows the account, the mode, the paired devices (model, battery, last device sync), the last KRNL0 sync, how many days are stored and the granted scopes. |
| F7 | **Still minutes.** A minute counts for load only when it has heart rate, at most 3 steps (typing and fidgeting move the wrist), and no minute with more than 20 steps in the 8 minutes before it (the heart needs time to settle after walking). Without step data (scope not granted), Google's motion context on each heart-rate sample stands in. Minutes inside a sleep period never count for the awake baseline. |
| F8 | **Personal baseline.** From the last 28 days: still minutes outside work spans and outside sleep. Robust centre (median) and spread (MAD × 1.4826) per 4-hour block of the local day when a block has ≥ 60 minutes, else the whole-day value. Below 120 still minutes in total there is no baseline and nothing is scored ("still learning your baseline"). |
| F9 | **Session score.** Each work span of 10 minutes or more: heart-rate coverage (still minutes with heart rate ÷ span minutes). Scored only with ≥ 40 % coverage and ≥ 8 still minutes. **Elevation** = the session's median still heart rate minus your calm baseline (bpm). **Load** 0–100 = `100 × (1 − e^(−elevation / 12))`: +5 bpm → 34, +10 → 57, +20 → 81 (mental effort while sitting typically lifts the heart 5–15 bpm). Bands: calm < 25, engaged < 50, high < 75, very high ≥ 75. Also given: **above** (share of your calm minutes below the session median), **z** (elevation ÷ calm spread), **peak** (90th percentile elevation), **drift** (Theil–Sen slope, bpm per 10 minutes, sessions of 20+ minutes), **warm-up** (first 5 still minutes minus the session median), **recovery** (last 5 work minutes minus minutes 3–8 after, still minutes only), **movement** (steps during the span), and 5-minute bins. *Changed 2026-12-10 after the first demo run: load as a percentile of calm minutes put nearly every session at 95–100, because calm heart rate varies only ±3 bpm; the percentile stays as `above`.* |
| F10 | **Readiness (per night).** Nightly HRV (RMSSD) on a log scale against its last 28 days: the 7-day rolling mean compared with the baseline's normal band (mean ± 0.5 SD). Resting heart rate against its 28-day median. Sleep minutes and efficiency against the personal median. A score 0–100 and a state: *recovered*, *normal*, *strained*, *unknown* (fewer than 5 nights), each with the reasons in words. |
| F11 | **Findings.** Computed over a range (default 30 days), only when there is enough data, each with n, the effect and a confidence: load by tag (≥ 3 sessions per tag); load by time of day; session length and drift (the minute where load starts climbing); sleep and next-day load / focus minutes (Spearman, ≥ 7 days); readiness and focus output; break recovery; long sessions without a break. At most 6, strongest first. Wording never claims a cause. |
| F12 | **AI brief.** `krnl health brief [--range N] [--json]` gives the in-app assistant everything it needs in about 60 lines: data status and quality, baseline, last night's readiness, the range in numbers, the findings with their evidence, the most loaded sessions, load per tag, and the commands to dig deeper. It never prints raw minute lists. `--json` gives the same as structured data. |
| F13 | **Drill-down.** `health sessions [--range N] [--tag t]`, `health session <id>` (5-minute bins with a text sparkline), `health day [date]` (readiness, sleep, sessions, heart rate per hour), `health tags`, `health insights`, all with `--json`. They read files only, so they work without the window. |
| F14 | **Probe.** `krnl health probe [--date d]` (app open) fetches one day of every type and prints the raw field shapes, so the first real sign-in checks the adapter in one step. |
| F15 | **Your data.** `krnl health export --out <file.csv>` writes every stored minute with the session it belongs to. `krnl health forget --yes` deletes the stored health data. `krnl health disconnect` signs out and deletes the tokens (stored data stays until `forget`). |
| F16 | **Demo data.** `krnl health demo [--days N]` writes synthetic minutes and nights around the board's real work spans (only when not connected, and over stored real data only with `--yes`), marked as demo everywhere, so the window can be designed and tested without a watch. `forget` removes it. |
| F17 | **The assistant asks once.** `bin/krnl.js` marks a command run by an AI assistant (`CLAUDECODE`, `AI_AGENT`, `CODEX_SANDBOX`, `GEMINI_CLI` or `KRNL0_ASSISTANT` in its environment). Until the user has answered, every health read from an assistant (`brief`, `sessions`, `session`, `day`, `nights`, `tags`, `insights`, `export`, `probe`) is refused with exit code 3 and words for the assistant to ask the user; the app sends `health:assistantConsentRequested` to the window, which shows the question once (its design comes with the Health window). The answer is kept in `health/state.json` (`assistant: allowed / denied`). Only the user answers: in the window (IPC `health:assistantConsent`) or by typing `krnl health assistant allow|deny|reset`, which is refused when an assistant runs it. Denied: the assistant is told not to ask again. Commands the user types are never gated. This is a privacy guard, not a security wall: a program that hides its environment is not caught. |

### The Health window (design approved by the owner, 2026-12-11: draft "KRNL0 Health window", black Obsidian Fitbit Air on the KRNL0-lime stage)

| # | Requirement |
|---|---|
| F18 | **A window of its own.** A fixed window `mother-health` (like Analytics): Station toolbar toggle **Health**, Free canvas node (540 x 700), My layout, phone window slot, `krnl window show health`, `krnl show health`; `krnl health window --view … --range … --stage …` sets what it shows. Hidden by default in the Classic Station layout. Older boards get it by migration. |
| F19 | **The frame standard.** Header: status dot, **Health**, the view switch **Today / Patterns** (owner, 2026-12-11: what the data means for work, not technical numbers), Sync, Device. A time row under it (the day with ‹ › and Today; on Patterns the range 14 / 30 / 90 days). No footer unless not connected. |
| F20 | **Every view fits its window.** Rows add up to the window: no clipping and no empty bands from a 300 px Station cell to a wide window. Wide windows (760 px and up) put the chart on the left and the device and sessions on the right. Short windows fold the device strip and put the stats in one row; long lists scroll inside their own panel; at 400 px and under the Day chart takes the height (every session stays a clickable label on it). Cards always fit whole. |
| F21 | **Today.** A verdict on the stage with the Fitbit Air ("A good day for deep work" / "A usual day" / "Go easy today", from last night's recovery and sleep) and why; one row per work session on the day's time axis, its strip going from light to strong as effort rises, with a sentence of what happened ("steady, then high after 50 min"); your best hours shaded and now marked; one advice line (take a break now, your best hours start at …, or what the day came to). Wide windows add **So far today** (worked, in your best hours, breaks, longest without a break). A session opens its card. |
| F22 | **Words, not readings.** HRV, resting heart rate, "strained" and bpm are not shown in the window; they feed the verdict and the effort. Effort is one hue in four steps: calm, steady, high, very high. One exception, at the owner's request: the newest heart rate (F51). |
| F23 | **Patterns.** Four answers as solid cards (Best hours, Break after, Drains you most, Sleep you need), each backed by a chart: effort by hour of the day (best window bracketed), effort through a session ("break here"), effort by kind of work, and effort the day after by hours slept. |
| F24 | **Not connected.** Superseded by F45 and F46 (2026-12-11): one calm intro, then the guided setup. |
| F25 | **Device card.** The Fitbit Air, battery, last sync, account, the assistant's access (**May read** / **Off**), the stage colour (Lime / Dark), **Sync now**, **Disconnect**. The session card says the session in words: time, effort, how it went, and whether you came back down quickly after. |
| F26 | **The assistant's question (F17) in the window.** When the assistant asks for health data the Health window opens with the one-time card: what it reads, where it goes, **Allow** / **Not now**. |
| F27 | **The device is a real render.** The Fitbit Air is a Blender model built from Google's product photos (`.design/health/blender/fitbit_air.py`), shown as one still render that comes a little closer once when it appears (owner, 2026-12-11: no turning, just a zoom); still under reduced motion. |
| F28 | **A guided tour.** `health` (Help, desktop only): the window, where to connect, the two views, what effort and calm mean, and the assistant's question. Its steps make sense whether or not a watch is connected. |
| F29 | **The verdict** (`meaningOf`, `src/shared/health/meaning.ts`): recovered → a good day for deep work; usual → hard work fits in your best hours; not recovered → go easy, short blocks; unknown → wear the watch tonight. Reasons name the sleep and the best hours. |
| F30 | **Session rows.** Load per 10 minutes from the session's bins; the story names the first and the highest step and when it was reached. |
| F31 | **Best hours.** Average load while working per hour of the day (an hour needs 30 measured minutes); the calmest window of three hours (else two) with every hour known. |
| F32 | **Break after.** Five minutes before the climb point (F11), at least 20 minutes; load by 10 minutes into a session needs 3 sessions per point. |
| F33 | **What drains you.** Kinds of work (tags with 2 or more scored sessions) by average effort. |
| F34 | **Sleep you need.** Next-day effort by hours slept (under 6, 6 to 7, 7 to 8, 8 or more; 2 days per group); the need is the shortest group within 6% of the easiest. The assistant's brief opens with the same answers (`## What it means for work`). |
| F35 | **Now: the running session** (design v4, owner 2026-12-11). While the timer runs, the window passes its start, label and tag to the main process, which scores it like any session up to now (`LIVE_ID`) and syncs every 5 minutes instead of 15. |
| F36 | **The watch has a job.** The Fitbit Air's head (a Blender render in five light states: off, teal, lime, amber, coral) sits in the Now strip; its status light shows your effort now (calm, steady, high, very high), with its word beside it. In Today and Patterns a small watch in the header shows the data is fresh and opens the device card. The light bar is drawn larger than the real one so it reads at window size. | *Amended by F56: the light is Blender renders of the real status dot; the lit layer fades over the unlit one.*
| F37 | **Now.** Four cards (Effort now with a four-step meter, In this block, Your climb in, Focused), this session's effort over the grey band of your usual session (the middle half of your sessions every 5 minutes) with your climb marked "break here", and a coach line with **Breathe**. With no session running: Focused, Since last block, Best hours, Break after, and "Your next block" with **Start a session** (starts the timer). |
| F38 | **Today.** Cards Ready for, Effort, In best hours, Breaks; your work placed back to back (no empty hours), each session named and in its tag colour, breaks as gaps; "Your day": sleep, best hours, sessions and now on one 24-hour ribbon. Wide windows add the session list with a small effort line per session. |
| F39 | **Patterns.** Cards Best hours, Break after, Hardest work, Sleep need; "When work is easiest": effort while working by weekday and hour (07 to 21), the best hours marked; through a session (your usual curve and its climb); kind of work or sleep (a switch; wide windows show both). |
| F40 | **Cards open over the window.** A card grows from where it sits to fill the body in its own colour (clip-path, 0.46 s, still under reduced motion) and shows its question in detail in ink: effort now and what brings it down; blocks against the climb and the breaks between; the climb and how long blocks ended; the day split by effort; last night's sleep stages and the last 7 nights; each session's effort; best hours by hour; best two hours per weekday; kinds of work and time on each; the last 14 nights against the sleep need and effort the day after. Esc or × closes it. Secondary parts step aside in short windows; nothing scrolls. |
| F41 | **The breather.** **Breathe** opens a teal card with the watch: its light swells for 4 seconds and fades for 6, six breaths, with "Breathe in" / "Breathe out" written under it. |
| F42 | **The CLI** `krnl health window --view now|today|patterns` and the tour follow the three views. |
| F43 | **Research corrections** (owner, 2026-12-11; `docs/research/study-coach-science.md` section 3). Supersedes the wording of F29, F31, F32, F34 and F37 to F40. (a) **Breaks come from time on task**, never from the heart rate, since a rise is not tiredness: a real break by 90 minutes of work in a row, by 60 when your usual stretch without a break is under 40 minutes over 10 or more working days (`breakRuleOf`; blocks with gaps under 5 minutes are one stretch). Now shows *Without a break / In this block*, *Break in*, the chart's mark "real break, by here", and the coach line from the stretch. Effort alone never calls a break. The climb point stays only as a chart mark ("rises at"). (b) **Calmest hours**, never "best hours": calm can also mean easy tasks. (c) **The verdict says how rested the body looks** (well rested / as usual / less rested) and makes no claim about what work you can do. Today's card is *Rested*. (d) **Sleep** is never presented under 7 hours. Your own number needs 5 or more days in each of 3 or more groups, and the card shows "7 h+" until then. (e) No sleep stages and no fixed recovery minutes. (f) **One set of effort words** everywhere: the engine's bands are calm, steady, high, very high (no "engaged"). |
| F44 | **The Coach view** (Decision 75, study-coach F45 to F52): a fourth view, Coach, beside Now, Today and Patterns, hidden like the others until connected (F45); Now gains the time-on-task ring beside the watch and the coach box (one fixed height, five states) in place of the coach line. `krnl health window --view now\|today\|patterns\|coach`. |
| F45 | **Not connected is one calm intro** (owner, 2026-12-11). The header shows only the dot, *Health* and *Not connected* (never cut off), with no view switch, no device button and no cards. The body holds a smaller Fitbit Air on its stage, one heading, one sentence and two facts (stays on this computer; Fitbit Air and other Fitbits). The footer is the frame standard (`kw-foot`, `kw-action`, same height and corners as every window): with this build's shared key, **Use my own project** and **Connect Google Health** (one click); without one, a single **Set up Google Health** that opens the guided setup. A shared connect that finds no key goes straight into the setup with no notice. |
| F46 | **The guided setup** replaces the link list. It starts with an overview: the three steps, about 3 minutes once, and why (a Google key that works only for you, so the data goes from Google to this computer and nowhere else; no website or domain), plus two notes (open the phone app once; turn on 2-Step Verification, which Google Cloud requires). Then one step at a time: a progress bar, *Step N of 3*, the title and what to do, a picture of that Google page (an HTML/SVG drawing of the console panel with the button or field to use ringed in lime), copy buttons for what to type (the project to pick), **Open this page** (or one button per page when a step has two), and Back / Next. The steps are one list (`src/shared/health/setupSteps.ts`) for the window and the CLI. In short windows the sentence steps aside; the title, picture and copy buttons stay. |
| F47 | **The key step watches Downloads.** From step 3 the window looks every 2.5 s for a `client_secret_*.json` downloaded up to 30 minutes before the step began (it is downloaded in step 1), and moves on to Connect by itself when it appears. **Find it now** checks at once. Back from Connect returns to step 2. |
| F48 | **Withdrawn 2026-12-14.** The gcloud shortcut made an ordinary project, which cannot be a Personal one and so would need publishing. Personal mode makes the project itself, so the shortcut is gone from the window and the CLI. |
| F49 | **Connect and the first sync.** The last screen says to pick the same account and allow every box (a Personal key shows no "not verified" page) and has **Connect**. After it the window says it is reading the last 14 days with a moving bar, and the views take over as soon as the first day is stored. Every failure is a plain sentence (not set up, sign-in not finished, no Fitbit data on this account yet, a box not ticked, Google not answering), never the technical message. |
| F50 | **CLI parity.** `krnl health setup` prints the same three steps with their pages and the two notes; `--find` and `--client` take the key; `krnl health connect own` connects. |
| F51 | **Live heart rate** (owner, 2026-12-11). The newest heart rate Google has, in bpm, shows beside the watch in Now (with a session and without), with the last hour as a sparkline and its age ("4 min ago"); the device card has it as a line. It is never shown as live: Google has the minutes only after the watch syncs through the phone, so the age is always written, and nothing pulses. Older than 12 hours, it is not shown. It carries the same effort word as everything else (over your calm heart rate for that time of day). Narrow windows show it as one line under the session name. `krnl health now [--json]` gives the reading, its time, its age, the effort word and the last hour in the read envelope. *Amended by F66: while the watch sends over Bluetooth in a session, the reading is shown as "live" instead of an age.* |
| F52 | **Labels fit any app font.** Card labels, pane titles and the strip's name take a second line instead of being cut; the day's date is short in narrow windows; checked with the monospace app font at every size. |
| F53 | **The sync button tells every sync** (owner, 2026-12-11). Any sync (Sync now, the 15-minute one, the 5-minute one while a session runs) turns the button lime with its arrows turning, says "Syncing since HH:MM" beside it in wide windows, and lights the watch; when it ends the button shows a check and "Synced HH:MM" for a few seconds, with no pop-up. A failed sync turns the button coral until the next one and says why in one plain sentence; hovering the button gives the last sync time, the newest reading's time and how often KRNL0 syncs. The main process sends `health:syncState` at each start and end. |
| F54 | **Heart rate through the day, zoomable** (owner, 2026-12-11). Today's main chart switches between Your work and Heart rate. Heart rate draws the day minute by minute with your calm heart rate as a dashed line, sleep shaded and the sessions as a strip under it; drag across a stretch (a game, a lecture) to zoom to it, double-click or Whole day to go back; pointing reads the time, the bpm and the session. A short Station cell keeps the line and the times. `krnl health hr [DAY] [--from HH:MM] [--to HH:MM] [--json]` gives the lowest, average and highest heart rate of a stretch, when it peaked, the minutes well above calm and 10-minute averages. |
| F55 | **Start a session always starts or resumes; one switch in Coach** (owner, 2026-12-11). Now's Start a session starts the timer when it is idle and resumes it when it is paused or on a break; with no timer on the board it says so. The Coach view's four cards are its only switch: pressing one shows its list below (the shown one wears a ring), with no second row of tabs. |
| F56 | **A small, honest watch light** (owner, 2026-12-11). The light is Blender renders of the real status dot (the small round light, a little shiny): an unlit render of the watch and one lit layer per colour (calm, steady, high, very high, error, saved, sync) at the same size, so the lit layer fades over the unlit one and the body never moves; the same on the large watch in Now and the small header watch (`.design/health/blender/fitbit_air.py --view head`, `AIR_LED`; `post_head.py` cuts the layers). First match wins: **error** red, held until the next good sync or until the device card is opened (the coral sync button stays); **syncing** a soft blink, about 1 s on and 1 s off, for automatic syncs too (a steady dim light with reduced motion); **saved** green for about 3 s after a good sync; **normal** your effort colour in a session, dim when the data is fresh, off otherwise. Hover and the screen-reader label say the state in plain words ("Syncing", "Saved 22:41", "Sync failed: ..."). The breather's swelling light is the same LED. |
| F57 | **Syncs after what you do** (owner, 2026-12-11). On top of the 15-minute sync (5 while a session runs), KRNL0 syncs when a session starts (the timer's work span opens), when it ends, and once more 10 minutes after the end, because the phone uploads late; that follow-up is dropped when a new session starts or another sync ran after the end. Coming back to KRNL0 (app focus) or opening Health syncs when the last sync is more than 5 minutes old. No automatic sync starts within 2 minutes of the last one's start (a running sync is shared, not doubled); Sync now ignores this. Only when connected, never on demo data. Every one goes through the same sync, so the sync button and the watch light show it. Google allows 300 requests a minute per user with no daily cap, and a routine sync is about a dozen, so the limit is never near. |
| F58 | **The assistant gets fresh data.** `krnl health now`, `hr`, `day`, `brief` and `status` sync first when the newest sync is more than 10 minutes old; `--fresh` always syncs, `--no-sync` never does. The sign-in is sealed inside the app, so the sync runs through the running app (as `krnl health sync` does); with the app closed the stored data is read and the answer says so in one line. Every such answer says how old the data is (a last line, or a note in the `--json` envelope). The `analytics` health columns do not sync yet. |
| F59 | **A lighter routine sync.** The current UTC day's minutes are read from the last stored minute minus 60 minutes, not from midnight, and merged into the stored day (earlier minutes kept). Earlier days are read whole as before (yesterday until complete, back to the last day with heart rate, at most 7 days), nights from 3 to 4 nights back; `sync --days N` reads whole days. The parse counts count what was read. |
| F60 | **How long a sync takes.** Each sync records its duration and its number of requests (`lastSyncMs`, `lastSyncRequests` in `health/state.json`); the sync button's hover and `krnl health status` show them ("took 2.4 s, 13 requests"). |
| F61 | **Health files stay unencrypted, like board.json** (Decision 76 amendment). The CLI and the assistant read the files directly; an OS-keychain key is tied to the Windows account, so a new PC or a Windows reinstall would lose the coach log; the Google sign-in is already sealed. To protect the files at rest, turn on Windows Device encryption (BitLocker) or FileVault on a Mac. |
| F62 | **Sharp on a zoomed canvas** (owner, 2026-12-12: the window went blurry after zooming, again and again). Nothing in the Health window runs a compositor animation (canvas-smoothness F14, Decision 65): every blink, breath, spin, fade, press and the view switch animate registered custom properties (`--hw-a`, `--hw-s`, `--hw-ty`, `--hw-tx`, `--hw-r`, `--hw-fx`, `--hw-fy`) that opacity and transform only read; no `will-change`, `translateZ` or `backdrop-filter`; the view switch removes every animation and inline style when it ends. `tests/unit/renderer/healthNoLayers.test.ts` fails if a keyframe or transition names opacity, transform, rotate, scale, translate or filter again. |
| F63 | **Live heart rate over Bluetooth** (owner, 2026-12-11: true live heart rate in a session). While a study session runs, KRNL0 reads the watch's standard Bluetooth heart rate (GATT Heart Rate Service `0x180D`, Heart Rate Measurement `0x2A37`) about once a second, straight from the computer: nothing goes through the phone or Google. Web Bluetooth in the window, steered by the main process (`executeJavaScript` with a user gesture, the chooser answered in the main process, never the system chooser); "just works" pairing is confirmed for the watch KRNL0 connects to, a PIN is never guessed. The watch is remembered by id and by name (its address rotates). Research: [live-heart-rate-bluetooth.md](../research/live-heart-rate-bluetooth.md). |
| F64 | **A guided setup**, only from the device card's **Live heart rate** line (Set up), in the Google Health setup's style: three steps with a progress bar and a picture each, no links. 1: in Google Health, Connections, Fitbit Air, Share heart rate, with Always visible on (a drawing of the three phone screens, the thing to tap ringed); a line on the battery cost. 2: pick the watch from an app-styled list of watches sharing heart rate nearby (one found: "Use this watch"); KRNL0 connects to test it and moves on by itself at the first reading; nothing after 25 s says what to check, a chosen watch silent for 20 s says to allow pairing. 3: done, with the reading live. The first reading remembers the watch and turns live heart rate on. |
| F65 | **Only while a session runs.** KRNL0 connects when the timer runs and lets go on pause, a break or stop (also when the app opens with a session running). A dropped link is retried quietly (3, 5, 10, 20, then every 30 s); 15 s without a reading counts as dropped; a connect not up in 30 s is retried. Meanwhile, and whenever no reading came in the last 10 s, the window shows Google's reading with its age, with no message. The device card's line has an On/Off switch and a word: Live now, Looking for the watch, Reconnecting, Connects when a session starts, Off. |
| F66 | **Live in Now.** The heart rate beside the watch (and its one-line form, and the device card's Heart rate line) shows the Bluetooth reading, the mean of the last 5 s, with "live" in place of an age and the last minute second by second as its line; nothing pulses. The effort now (the card, the watch light, the strip's word, the header watch) comes from the last 30 s of readings. The live chart draws the session's effort from the per-second readings (15-second steps, 30 after an hour) where it has them, Google's five-minute trace before that. Only these parts redraw as readings come. |
| F67 | **No new store.** The per-second readings stay in memory for the session (at most 4 hours). Each finished minute with at least 10 readings is merged into `health/minutes/` as one value (mean, min, max, count), marked `ble`, only where Google has no minute; Google's minute replaces it when the phone syncs. The routine sync's "last stored minute" (F59) ignores `ble` minutes; a sync re-reads the day just before writing; nothing is written into demo data. A Bluetooth minute has no steps, so until Google's steps for it arrive the session's score counts it as still (a walk during the session counts as effort until the phone syncs). |
| F68 | **CLI parity.** `krnl health live [status\|on\|off] [--json]` through the running app: the state, the watch, the newest bpm and its age; with the app closed, the setting and "nothing is read now". `krnl health live pick [NAME]` scans for a watch sharing heart rate whose name holds NAME (default fitbit), tests it and turns live heart rate on. `status` gives a heart rate, so an assistant needs the user's OK (F17); on, off and pick do not read. |
| F69 | **A fake source for development.** A development build started with `KRNL0_FAKE_HR=1` reads a made-up, repeatable study heart rate instead of Bluetooth (`=drop` also drops the link 45 s after each connect, to watch the reconnect); the browser preview has the same through the real controller (`?live=on`, `?live=drop`). Never in a packaged build. |
| F70 | **What you worked is what Health counts** (QA 2026-12-12). **Blocks:** work spans of the same task less than 3 minutes apart (a pause) are one block (`joinBlocks`, the coach's `blockGapMin`) for scoring, the day's rows and the session list. **Focused** is the time log's work minutes in the day, short blocks and the part of a block over midnight included (a block from 23:50 counts its minutes after 00:00 today); only effort scoring needs 10 minutes, and a shorter block shows as a row "too short to score". **The running timer** is sent from its current segment, and the live span never starts before logged work it would overlap, so nothing is counted twice; Now follows it from its first minute (`anyLength`). **A pause records the work at once** (the timer's `pauseRecordId`; resume, stop, break and cancel use that record, discard removes it), so the Clock, Calendar, Analytics and Health see it during the pause, and Now shows "Paused · task" with the block's minutes and Resume instead of the idle view. **Time on task** is one rule (`runningStretchStart`: the time log's work spans of any length, gaps under 5 minutes, across midnight) for Now's ring, cards, break countdown and the coach's SC-03; the ring counts on by itself between reloads; no number in Now can show NaN. |
| F71 | **Syncs whatever window is open.** While the timer runs, AutoSync syncs every 5 minutes whether or not the Health window is open (the window reports the timer app-wide); the 15-minute timed sync skips a tick when a sync started less than 2 minutes before. |
| F72 | **The device card fits a short window.** At 360 px high and below (430 × 300) the card drops Stage (the watch picture it colours is hidden there), the sync time (it is in the sync button's hover) and the account, so it never scrolls. The Coach view's lists may scroll inside their panel as they grow; the last item is always fully reachable. |
| F73 | **Health files are never lost to a bad write** (QA 2026-12-12). A file that is there but unreadable is told apart from a missing one: it is moved aside (`daily.corrupt-<ts>.json`), never written over. `state.json` and `daily.json` keep a last-good `.bak`, written with every save, and come back from it. With no good copy, `state.json` is rebuilt from the files (minutes through the newest minute file) and the app confirms the connection from the sealed sign-in; `daily.json` asks the next sync to read 90 days of nights again. An unreadable minute file is moved aside and its day (within 90 days) is read whole again on the next sync. |
| F74 | **Time is counted once.** Focused is the union of the work spans, so an hour logged by the timer and by hand, or a duplicated span, counts once. A block under a minute (a Start then Stop) makes no row (its seconds still count); a span ending in the future ends now, and one starting after now makes no row. |
| F75 | **A timer left running.** One rule (`FORGOTTEN_MIN`, 4 h, the coach's `forgottenTimerMin`): a block longer than that is "timer left running?": it counts in Focused (as Analytics counts it) but is not scored for effort, is no usual stretch, does not carry a stretch, and gets no break nudge. While it runs, Now keeps the session (it no longer vanishes after 12 h) and the coach box asks "Still working? The timer has run N h without a break." with Keep and Stop. |
| F76 | **A pomodoro break is not "no session".** Now says "On a break · N min left" with the block before it, and Back to work. |
| F77 | **Stopwatch (observe) mode** starts and ends sessions like pomodoro mode (the session syncs and live heart rate follow the timer's status), and switching task mid-run keeps the stretch going (each task keeps its own row). |
| F78 | **Every minute Google has is read** (data audit 2026-12-12). The routine sync's look-back for late days ignores Bluetooth minutes (a day the phone has not uploaded stays "missing" and is read when it arrives). On the current day each type resumes from its own last stored minute minus an hour (steps can run hours ahead of heart rate), and the two are merged separately. |
| F79 | **Numbers match the wearer's days.** The day view ends a local day at the next local date's start (23 or 25 hours on daylight-saving days) and places every point by clock time, the Today ribbon's work blocks and sleep included. A step interval that began before midnight (or before the resume point) is read too and folded by overlap, so both days keep their part. A night is filed by Google's civil end date when given; a night already stored keeps its date when read again after travel. Minute data may page up to 200 times (a day of per-second heart rate); a list cut short by the page limit is said in the sync's errors and its day is read again on the next sync, never marked complete. |
| F80 | **Syncs that do not lie.** A routine request shares a running sync; one asking for more (`--days`, a forced read) runs after it. `forget` during a sync stops it: nothing more is written (`forgetGen`). `forget` keeps the Google connection; syncs go on from that moment and read nothing from before it (health-server-sync F25), and the CLI says so (disconnect to stop syncing). A sync where no request was answered (no network) fails and keeps the last sync time. A network error or a 500/502 is tried once more after a short wait. "Connected" is written only while the sign-in still exists (a disconnect during a sync wins). Signing in to a different Google account clears the stored days of the first (`dataAccount`). The window's cache key includes the time log, so a span logged by hand shows at once. |
| F81 | **The coach's log keeps every action.** Events the coach derives (shown, held back, verdict, a scheduled switch, a revert due, a day off) have a content id and a repeat the same day is skipped; everything the person does (coach off or on, mute, unmute, nudges, reset, health forget, experiments started or stopped, crunch, revert, a rating) and the timer settings the coach saw (written only when they changed: 25, 30, then 25 again the same day ends at 25) get a unique id and are always kept. A line torn by a crash is closed before the next append, so the next event is never lost. |
| F82 | **Privacy for an assistant (audit 2026-12-12).** Every `krnl health` answer to an assistant leaves out the Google email (also inside error texts), the Google user id, device ids and the text of a sync error (`status` says the sync failed, not why), in text and in JSON (keys dropped); `status` never starts a sync for an assistant. `forget`, `demo`, `disconnect` and `coach reset` run by an assistant only ask: the Health window shows a confirm card and the app runs the command on the user's yes (one request, 10 minutes); with no app, the assistant is told only the user can do it. On the consent card "Not now" only closes it (asked again after 30 minutes at most); "Don't allow" stores the no. Before consent the coach says "not asked" and "not shared" for nights and scored sessions. A run that is not the window's own leaves Google-linked calendars out of the analytics reads' `linked` source (Decision 73). `forget` deletes every health file but the state and the time of the forget (`forgotten.json`, health-server-sync F9) (summaries, backups, files moved aside) and blanks the coach log's health-based headlines and verdict words. Every fresh read states the data's age: demo data says DEMO DATA, stored data without a connection says how old it is. `health day` and `health hr` refuse dates after today. `status --json` and `live --json` are `krnl.read/1` envelopes. |
| F83 | **Live heart rate and the window, second pass.** A window reload tells main nothing about the timer until the board is loaded, and ends a setup left open. A session resumed within 5 minutes keeps its readings and its unfinished minute; a minute cut by a pause is added to (n and mean), never overwritten; fewer than 10 readings on each side still make a minute together. The newest reading is cleared when a session ends and when the setup scans or chooses; the setup and `live pick` count only a reading from the chosen watch's id after the choice. The remembered watch's id wins; a name match is used only when no other nearby watch shares the name (3-second settle), else none is used and the log says to pick in the setup; a link never changes the remembered watch. The setup lists watches without dropping a session's link. The device card's live line has "Change watch" (opens the setup). The live settings are read from disk once and refreshed on change. At 240 px the setups' buttons stay inside the window (icon-only Back and Open this page / Look again, no trailing arrow); the Coach view scrolls as one page below 360 x 520 so its list keeps its height; the web build hides the watch and device buttons. The tour's Coach and Now steps switch the view they talk about. |
| F84 | **Health agrees with the rest of the app (audit 2026-12-12).** A joined block's minutes are its pieces summed (`worked`): day focus, the session's minutes, "Time on each", the block list and "after X, N min" leave the pauses out (44, not 53); a minute logged twice counts once. The break rule is the coach's (`recentBreakRule`, last 10 working days). Span tags use the one tag rule of Analytics (`makeTagResolver`): the running timer, logged spans and the coach carry the same tag. A task switch in a pause is two rows (one per task, F70) and one coach block; the minutes agree. Health writes `summaries.json` for the coach (study-coach F31). Until the away question is answered, Now counts the session from the return. |
| F85 | **Every click, in plain words** (owner, 2026-12-14: "as detailed as possible for what the user must do"). The setup has four steps: 2-Step Verification (Google Cloud blocks accounts without it), make the personal key (Personal mode, Download JSON), turn on the Google Health API in `personal-mode-app`, KRNL0 finds the key. Each step lists every click in order beside its picture (the list stays and the picture steps aside in short windows); the CLI guide prints the same clicks. |
| F86 | **Let my AI help.** The overview has **Let my AI help** beside **Do it myself**. It shows what the person still does themselves (sign in, the 2-Step code, Google's agreement box, Allow), one **Copy** button for a prompt, and the AI's log. The prompt (`aiSetupPrompt`, also `krnl health setup --prompt`) tells the person's own AI tool to connect through `~/.krnl0/bin/krnl` (Decision 84; Settings › AI tools), report `krnl health setup ai start --agent <name>`, say first what it will do and what the person does, offer to click through Google if it can use the browser or screen (announcing each page, stopping at every sign-in, code, terms and Allow), never type a password or code, never open the key file, and report each step. |
| F87 | **The AI's log, live.** `krnl health setup ai <start|twostep|personal|api|key|connect|user|done|stuck> [--agent N] [--note T]` adds a line to an in-memory log in the app (newest 40, last two hours; a new `start` begins a new log); the Health window shows it with times, the newest line strong, and a line waiting for the person (`user`, `stuck`) tinted. An assistant's `setup --find` / `--client` logs `key`, its `connect own` logs `connect` and then `done` or `stuck`. The key watch runs in this view too; when an AI is connected it does not jump to Connect, and `done` moves on to the first sync. |
| F88 | **Sleep and naps on the Calendar** (owner, 2026-12-17). Day and week show each night and nap from the watch as a soft band behind everything else, in a blue nothing else on the Calendar uses; a nap is lighter with an outline. It never takes room from a plan, and a night cut by midnight says its words once. The Calendar's menu has **Sleep and naps** (shown / hidden; "needs your Fitbit" while there is none), also `krnl cal layers sleep on\|off`. The sync now keeps naps (`DailyHealth.naps`: every sleep that is not the night's main one); readiness still goes by the night alone. Data from before this reads 90 days of sleep once. `krnl health nights` shows nap minutes. **On the Clock** (owner, same day) a night or a nap is a soft wedge in the same colour inside the face, under the recorded time, with a small moon; the week's small clocks show it too. One switch for both windows: the Calendar's menu, or a right-click on the dial. Both read sleep when they draw (`healthSleep`); none of it is written to the board |
| F89 | **Sleep stages in colour** (owner, 2026-12-17). The sync keeps each night's stages (`DailyHealth.stages`: one short text, `stages.ts`, from Google's `stages[]`; a "classic" sleep and a nap have none). Awake is orange, REM violet, light sky blue, deep indigo. **On the Clock, one band as a ring** at the edge of the face: its length is time, its width is depth (awake the narrowest, then REM, light, and deep the widest), with how long you slept and when you got up inside it. Its edge is one soft line at any zoom (`bandWidth`), and each colour keeps its stage, running only about a minute into the next (`stageBlocks`; owner: "reduce the gradient, you don't know where the stages are"). **On the Calendar the nights are quiet** (owner, 2026-12-17: "cluttering the calendar too much for 90 % of the usage"): a calm block with the moon and the length. The stages come where they are wanted: on a single day always, in a week on the night you point at, and on every night only when asked (`sleepStagesWeek`, "Stages on every night", off). A nap looks the same as a night. **The stages are the same band unrolled** down the right side of a quiet night block, about half the day's width (owner: no "huge empty space"), slimmer where the hours are short. Each stage is a block with sharp edges, drawn in real pixels, so it is crisp at every zoom. The words have their own room beside it, never under it: the name and length, when you fell asleep, the colours' key (with a bar each on a wide day), and on a tall night "up at" where you got up. Stripes across the whole day were rejected three times (blurred, as lanes, and solid): do not bring them back. Where a night is its own chart (its card, the Health window) it has four lanes with names and times, as Apple Health draws it (`ui/SleepGraph.tsx`). **Sleep stages** is a switch under Sleep and naps in the Calendar's menu, on by default; `krnl cal layers stages on\|off`, `krnl cal layers week-stages on\|off` |
| F90 | **A night can be opened** (owner, 2026-12-17). A click on sleep or a nap, on the Calendar or the Clock, opens its card (`ui/SleepCard.tsx`): how long you slept against your usual (the middle of the last 30 nights, from five on), the night's chart (F89); pointing at a stage picks it out of the night; **More in Health** (the Sleep view, F91). It opens with the click itself (`SleepCardHost` holds it, so the week is not drawn again); a double-click on the Calendar closes it and adds an event there. A right-click starts with the night's name and times, then See this night, More in Health, Hide stage colours, Hide sleep, and the window's own New here… and Log time here… |
| F91 | **A Sleep view in Health, for study and work** (owner, 2026-12-17: "how can we make it study, work related?"). Between Today and Patterns. It is built on what holds up (`docs/research/study-coach-science.md` 2.3): sleep length over a week and its regularity go with better results; a single night, and the exact stages a watch gives, do not, so nothing is advised from them. **Each part answers one question, and its heading says the answer** (owner, 2026-12-17: "with one look, I don't really understand what's going on"). **The night:** its chart; a press on a night below shows that one. **"2 of 7 nights reached 7 hours":** the week as hours asleep, a column a night with its time in it, against a line at 7 hours. **Sleep and focus:** one number ("+26m") and one bar, a day after a short night with what a full night adds on its end; focus a day on working days after 7 hours or more and after less, once there are 3 of each (`sleepStudy.ts`; today and days off are left out); a difference under 10 minutes or a tenth is called the same. **Tonight:** the night ahead on a clock's face, as the Clock shows the one behind you, its length in the middle and the two times beside it; up at your usual time, or an hour before tomorrow's first plan, event or lecture when that is earlier; asleep by then minus your usual sleep (7 to 9 hours). **The four cards open like every Health card** (`SleepDetail.tsx`): last night (each stage against your usual, asleep, up, times woken), a night this week (two weeks against 7 hours, what was missing, naps, focus and effort the day after), how far the bedtime moves (each night from asleep to awake, earliest and latest, weeknights and weekends), tonight (how much you get for falling asleep earlier or later, the first plan). Planning help, never a verdict. A phone shows it as one page. `krnl health window --view sleep` |

## Non-Functional Requirements

| # | Requirement |
|---|---|
| NF1 | Tokens and an own client's secret are sealed with the OS keychain (`safeStorage`) in `userData/health-auth.json`. Nothing secret is in `health/`, the board or argv. |
| NF2 | Every Google Health wire detail (paths, field names, filters, paging, error reasons) lives in one file, `src/main/health/googleHealth.ts`, and its parsers accept numbers as strings and unknown fields. Each sync counts values sent and values read per type; a type sent but never read is reported in `status` and the brief, never silent. |
| NF3 | At most 5 requests a second per user (Google allows 300 a minute); 429 / 503 / 504 retry with backoff. A 14-day first sync is under 100 requests. |
| NF4 | The analytics are pure functions (`src/shared/health/`) with no fs, no Electron, no React, shared by the CLI and the window. |
| NF5 | A year of minutes is under 15 MB. Reading 30 days and scoring them takes under 300 ms. |
| NF6 | TypeScript strict, no `any`; every F# has a test. |

## Use Cases

- **UC-H1 Connect (shared).** The user runs `krnl health connect` (or presses Connect in the window later), signs in with Google, comes back, and the first sync fills 14 days.
- **UC-H2 Own app.** The user runs `krnl health setup`, follows three short steps in the Google console (Personal mode), then `krnl health setup --client ~/Downloads/client_secret_….json` and `krnl health connect own`.
- **UC-H3 After a session.** The user ends a 50-minute "Thesis draft" session. Within 15 minutes of the watch syncing, `krnl health sessions` shows it: load 60 (high), +11 bpm, drift +1.8 bpm / 10 min.
- **UC-H4 Ask the assistant.** "Which subject stresses me most, and should I study after a bad night?" The assistant runs `krnl health brief`, then `health tags` and `health insights`, and answers with the numbers and their confidence.
- **UC-H5 Morning check.** `krnl health day` shows last night's readiness (strained: HRV under its band, resting HR +4) before planning the day.
- **UC-H6 Leave.** `krnl health disconnect` then `krnl health forget --yes`.
- **UC-H7 Live heart rate in a session.** The user turns on Share heart rate (Always visible) on the phone once, opens the device card, presses Set up beside Live heart rate and picks "Google Fitbit Air". Later they start a 50-minute block: KRNL0 connects, Now shows "71 bpm · live" and the session's effort second by second; they walk out of range for a minute and Now quietly shows Google's reading until the link is back; they pause and KRNL0 lets go of the watch.

## User Stories

- As a student, I want to see which subjects cost my body the most, so I can plan the hard ones for my best hours.
- As a student, I want to know when a session stops paying off, so I take the break before my heart rate climbs.
- As a user, I want the assistant to explain my data in plain words with the numbers behind them, without me reading thousands of samples.
- As an open-source user, I want to connect with my own Google project in a few steps, so the 100-user limit never stops me.
- As a student, I want to see my heart rate live while I study, without waiting for the phone to sync, so I notice a climb while it happens.
- As a user, I want my health data stored only on my computer, to know that the assistant sends what it reads to its AI provider, and to be able to export or delete it.

## Gherkin Scenarios (ATDD)

```gherkin
Feature: Connect Google Health
  Scenario: F1 Partial consent still connects
    Given Google grants only the health metrics scope
    When the sign-in finishes
    Then KRNL0 is connected
    And status says sleep and steps are off because their boxes were not ticked

  Scenario: F2 Own client file
    Given a downloaded client JSON with an "installed" client
    When I run "krnl health setup --client <file>"
    Then the client is sealed on this device and "krnl health connect own" uses it

  Scenario: F3 Account not linked
    Given Google answers ACCOUNT_NOT_LINKED
    When I connect
    Then the message tells me to open the Google Health app with that account first

Feature: Sync
  Scenario: F4 Re-sync never doubles
    Given a day already synced
    When the same day is synced again with one more sample
    Then each minute holds one value folded from all samples of that minute

  Scenario: F5 Per-minute storage
    Given heart-rate samples every 5 seconds
    When they are stored
    Then each minute keeps mean, min, max and count, and the day file is under 60 KB

Feature: Session load
  Scenario: F7 Walking is not stress
    Given 30 steps at 10:00 and a heart rate of 110 until 10:03
    Then 10:03 is not a still minute

  Scenario: F8 No baseline yet
    Given fewer than 120 still minutes outside work
    Then no session is scored and the brief says the baseline is still being learned

  Scenario: F9 A loaded session
    Given a calm baseline of 62 bpm with a spread of 4
    And a 50-minute session whose still heart rate is 72
    Then its elevation is about +10 bpm and its load is high (about 57)

  Scenario: F9 Too little data
    Given a session with heart rate on 20% of its minutes
    Then it is listed as "not enough heart-rate data" and not scored

Feature: Readiness
  Scenario: F10 Strained night
    Given nightly HRV under its normal band and resting HR 5 bpm over its median
    Then readiness is strained and both reasons are listed

Feature: Findings and AI brief
  Scenario: F11 Tag needs three sessions
    Given two sessions tagged "reading"
    Then no finding about "reading" is made

  Scenario: F12 Brief is compact
    Given 30 days of data
    When I run "krnl health brief"
    Then it is under 80 lines and lists at most 6 findings, each with n

Feature: The assistant asks once
  Scenario: F17 Not answered yet
    Given the user has not answered
    When the assistant runs "krnl health brief"
    Then it is refused with exit code 3, the window is asked to show the question
    And "krnl health assistant allow" run by the assistant is refused

  Scenario: F17 Allowed
    Given the user typed "krnl health assistant allow"
    When the assistant runs "krnl health brief"
    Then the brief is shown

Feature: Your data
  Scenario: F15 Forget
    When I run "krnl health forget --yes"
    Then the health folder is empty and status says nothing is stored

Feature: The Health window
  Scenario: F18 An older board gets the window, hidden
    Given a board saved before the Health window
    When it is opened
    Then it has one window "mother-health", hidden in the Station
    And "krnl window show health" shows it

  Scenario: F18 The window from the terminal
    When I run "krnl health window --view nights --range 90 --stage dark"
    Then the Health window shows Nights over 90 nights on the dark stage
    And "krnl health window --range 7" is refused

  Scenario: F20 Every size fits
    Given demo data
    When the window is 300, 474 or 700 px tall, and 320 to 1200 px wide
    Then no panel is cut off and nothing sits outside the window
    And long lists scroll inside their own panel

  Scenario: F21 A past day
    Given demo data
    When I press Earlier day
    Then the date reads yesterday, each of yesterday's sessions has a row with its story
    And the advice says what the day came to

  Scenario: F29 The verdict
    Given last night's recovery was "recovered"
    Then Today opens with "A good day for deep work" and how I slept

  Scenario: F31 Best hours
    Given sessions over 30 days
    Then Patterns shows the calmest three-hour window while working as Best hours, bracketed on the hour chart

  Scenario: F34 Sleep you need
    Given next-day effort is higher after nights under 7 hours
    Then Sleep you need says 7 h+

  Scenario: F45 Not connected is one calm intro
    Given no Google account is connected
    Then the header shows Health and Not connected whole, with no view switch and no device button
    And the window shows a small Fitbit Air, one sentence and frame-standard footer buttons
    And without a shared key in this build, Set up Google Health opens the guided setup with no error

  Scenario: F46 The guided setup, one step at a time
    When I press Set up Google Health
    Then I see the three steps, about 3 minutes, why my data stays on this computer, and the 2-Step Verification note
    When I press Start
    Then I see Step 1 of 3, a picture of Google's Personal mode page with the agreement and Download JSON ringed, and Open this page
    And Next and Back move one step, and the progress bar follows

  Scenario: F47 The key is found by itself
    Given I am on step 3
    When client_secret_123.json appears in my Downloads folder
    Then the window moves on to Connect without a click

  Scenario: F49 Connect and the first sync
    When I press Connect and allow Google
    Then the window says it is reading my last 14 days
    And the views appear when the first day is stored
    And a failed sign-in reads as a plain sentence, never a technical message

  Scenario: F51 Live heart rate, honest about its age
    Given my watch synced through the phone 4 minutes ago
    Then Now shows my heart rate in bpm beside the watch with "4 min ago" and the last hour as a line
    And it shows with no session running, and in the device card
    And "krnl health now" prints the reading, its time and its effort word
    And a reading older than 12 hours is not shown

  Scenario: F52 Labels fit any app font
    Given the app font is monospace
    Then no card label, pane title or session name in the Health window is cut off at any window size

  Scenario: F53 The sync button tells every sync
    When a sync starts, by my click or by itself
    Then the sync button turns lime and its arrows turn, and the watch lights
    When it ends well
    Then the button shows a check and "Synced HH:MM" for a few seconds, with no pop-up
    When it fails
    Then the button turns coral and one plain sentence says why

  Scenario: F54 Zoom into the heart rate of an evening
    Given I played a stressful game from 20:00 to 21:30
    When I open Today, choose Heart rate and drag across 20:00 to 21:30
    Then the chart shows those minutes with the time axis in minutes
    And pointing at a minute reads its time and bpm
    And "krnl health hr --from 20:00 --to 21:30" prints the lowest, average and highest heart rate of that stretch

  Scenario: F55 Start a session resumes a paused timer
    Given the timer is paused
    When I press Start a session in Now
    Then the timer runs again and Now follows the session

  Scenario: F56 The watch light says what is happening
    When a sync runs
    Then the small light on the watch blinks softly, on both watches
    When it ends well
    Then the light is green for about 3 seconds, and hovering says "Saved HH:MM"
    When it fails
    Then the light stays red until the next good sync or until I open the device card
    And with no sync news it shows my effort colour in a session, and is dim or off otherwise

  Scenario: F57 A session's end syncs twice
    Given I am connected to Google Health
    When I stop a work session
    Then KRNL0 syncs at once and again 10 minutes later
    But if I start a new session before then, the second sync is dropped
    And no automatic sync starts within 2 minutes of the last one

  Scenario: F57 Coming back to KRNL0
    Given the last sync was 20 minutes ago
    When I switch back to KRNL0
    Then it syncs, and the sync button and the watch light show it

  Scenario: F58 The assistant reads fresh data
    Given the last sync was 30 minutes ago and KRNL0 is open
    When the assistant runs "krnl health now"
    Then KRNL0 syncs first and the answer says the data was synced just now
    And with KRNL0 closed the answer says it is the stored data and how old it is

  Scenario: F59 A routine sync reads only the new part of today
    Given today is stored up to 11:00
    When the 15-minute sync runs
    Then it reads today's minutes from 10:00 on and keeps what was stored before

  Scenario: F60 How long a sync takes
    When I hover the sync button or run "krnl health status"
    Then I see how long the last sync took and how many requests it sent

  Scenario: F61 Where the health files live
    Then the health files are plain files beside the board, readable by the CLI
    And the docs tell me to turn on Device encryption or FileVault to protect them at rest

  Scenario: F62 Sharp after a zoom, while the light blinks
    Given the Health window is on the Free canvas and a sync is running
    When I zoom out and back in
    Then the window is as sharp as at rest
  Scenario: F63 Live heart rate straight from the watch
    Given Share heart rate is on for my Fitbit Air and live heart rate is set up
    When I start a session
    Then KRNL0 reads the watch's Bluetooth heart rate about once a second, without the phone or Google

  Scenario: F64 Set up live heart rate step by step
    When I open the device card and press Set up beside Live heart rate
    Then step 1 shows the Google Health screens to Share heart rate with Always visible ringed
    And step 2 lists the watches sharing heart rate nearby in the app's own list
    When I pick "Google Fitbit Air"
    Then KRNL0 connects, and at the first reading moves to step 3 with my heart rate live
    And live heart rate is on

  Scenario: F65 Only while a session runs, and quiet when the link drops
    Given live heart rate is on
    When the timer runs, KRNL0 connects; when I pause, take a break or stop, it lets go of the watch
    When the link drops during the session
    Then Now shows Google's reading with its age, without a message
    And KRNL0 connects again by itself, and Now is live again

  Scenario: F66 Live in Now
    Given the watch is sending
    Then the heart rate beside the watch says "live" instead of an age
    And the effort now and the watch light come from the last 30 seconds
    And the session chart draws the effort from the per-second readings

  Scenario: F67 One value per minute, Google's wins
    Given a session read over Bluetooth from 10:00 to 10:50 and Google has nothing after 09:58
    Then the minutes 10:00 to 10:49 are stored, marked as Bluetooth
    When the phone syncs later
    Then the routine sync still reads from 08:58, and Google's minutes replace the Bluetooth ones

  Scenario: F68 The CLI
    When I run "krnl health live"
    Then it says whether live heart rate is on, which watch, its state and the newest bpm
    And "krnl health live off" turns it off, "krnl health live pick Fitbit" picks the watch
    And an assistant asking "krnl health live" needs my OK first

  Scenario: F69 Try it without a watch
    Given a development build started with KRNL0_FAKE_HR=1
    Then the setup finds "Google Fitbit Air" and Now shows a made-up live heart rate

  Scenario: F70 A paused block is one block, and Focused is what I worked
    Given I worked 14:00 to 14:20, paused 2 minutes and worked on until 15:00
    Then Focused says 58 minutes and Today shows one block 14:00 to 15:00
    And an 8-minute session counts in Focused as a block too short to score
    And a session from 23:50 yesterday counts its 20 minutes after midnight today
    When I pause the timer
    Then the work so far is saved at once and Now says "Paused" with the block's minutes

  Scenario: F71 Syncs while I work in another window
    Given a session runs and the Health window is closed
    Then KRNL0 still syncs every 5 minutes
    And the 15-minute sync never runs within 2 minutes of another sync

  Scenario: F72 The device card fits at 430 by 300
    When I open the device card in a 430 by 300 window
    Then it shows battery, heart rate, live heart rate and the assistant without scrolling

  Scenario: F73 A half-written daily.json
    Given daily.json was cut off while being written
    Then KRNL0 moves it aside and reads the last good copy, and no night is lost
    And with no good copy the next sync reads 90 days of nights again

  Scenario: F74 The same hour logged twice
    Given a timer session 10:00 to 11:00 and the same half hour logged by hand
    Then Focused says 90 minutes, not 120

  Scenario: F75 A timer left running
    Given the timer has run 5 hours without a break
    Then Now asks "Still working?" with Keep and Stop, and the block is not scored for effort
    And it still counts in Focused

  Scenario: F76 On a break
    When I take a pomodoro break
    Then Now says "On a break" with the minutes left

  Scenario: F78 The phone uploads days late
    Given live heart rate stored minutes today and the phone uploads two missed days later
    Then the next routine sync reads those days

  Scenario: F79 Travel and daylight saving
    When I fly from Berlin to Los Angeles
    Then every stored night keeps its date
    And on the day the clocks change, 12:00 is drawn at 12:00 and the day has 23 or 25 hours

  Scenario: F80 A sync without network
    Given the laptop is offline
    When a sync runs
    Then it fails and the last sync time stays as it was

  Scenario: F81 Turning the coach off twice in a day
    When I turn the coach off, on, and off again the same day
    Then the coach is off

  Scenario: F82 The assistant asks to forget my health data
    Given KRNL0 is running
    When the assistant runs "krnl health forget --yes"
    Then nothing is deleted
    And the Health window asks me "The assistant asks to delete your stored health data"
    And it is deleted only if I press "Yes, do it"

  Scenario: F82 The assistant reads my status
    When the assistant runs "krnl health status"
    Then the answer has no email, no Google user id and no device id

  Scenario: F83 I reload the window during a session
    Given live heart rate shows 5 minutes of readings
    When I press Ctrl+R
    Then the live chart still shows those readings

  Scenario: F83 My roommate wears the same watch
    Given two watches named "Fitbit Air" share heart rate nearby
    When a session starts
    Then KRNL0 uses neither until I pick mine in the setup

  Scenario: F86 Let my AI help
    Given I open the guided setup
    When I press Let my AI help and copy the prompt into Claude Code
    Then the window lists what I still do myself: sign in, the 2-Step code, Google's agreement box, Allow
    And when Claude Code runs "krnl health setup ai start --agent 'Claude Code'" the window says "Claude Code is connected to KRNL0"

  Scenario: F87 I watch my AI work
    Given my AI is connected to the setup
    When it reports "personal" and then "user" with "Tick the agreement box and press Create"
    Then the log shows both with their times and the waiting line stands out
    And when it runs "krnl health connect own" and I allow, the log says Connected and the window reads my first days

  Scenario: F50 The CLI follows the same steps
    When I run "krnl health setup"
    Then it prints the same three steps with their pages
    And it never mentions publishing or gcloud

  Scenario: F25 Assistant access in the device card
    Given I am connected
    When I open the device card and pick Off under Assistant
    Then "krnl health brief" run by an assistant is refused

  Scenario: F35 A running session is Now
    Given the timer has been running for 30 minutes on "Exam practice"
    Then Now shows "Exam practice", 30 min in, its effort so far over my usual session
    And the watch's light shows my effort now

  Scenario: F40 A card opens over the window
    When I click "Sleep need"
    Then it grows to fill the window in its colour with the last 14 nights and the effort the day after
    And Esc closes it

  Scenario: F41 The breather
    When I press Breathe
    Then the window turns teal and the watch light swells and fades: four seconds in, six out, six breaths

  Scenario: F28 The tour
    When I start the Health tour from Help
    Then it rings the window, the device button, the views and the session rows in turn
    And a part that is not shown yet (no views before connecting) rings the window instead
```

  Scenario: F43 Breaks come from time on task
    Given I have worked 100 minutes with gaps under 5 minutes
    When I look at the Health window
    Then it says it is time for a real break
    And a high effort after 40 minutes of work does not call a break on its own
    And no text says "best hours", "deep work", a sleep need under 7 hours or a fixed recovery time

## Sleep that moves around (2026-12-17)

- **F92** The Sleep view shows the last sleep when none ended on the day; two arrows go through all of them, with their times. A sleep of three hours or more counts whatever hour it was, also when the watch calls it a nap.
- **F93** When bedtimes lie two hours or more from the usual one on average, "Tonight" becomes "Next sleep": 24 hours less the sleep needed after the last waking, brought forward when a plan falls into it. It says it is a suggestion. Without a sleep in the last 30 hours it says nothing.
