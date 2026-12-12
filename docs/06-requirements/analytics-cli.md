# Analytics CLI: one read standard for Analytics, Health and the coach

*ADR: Decision 74 in [decisions.md](../03-architecture/decisions.md) (number to confirm at merge; parallel branches may take 74 first). Builds on [ai-full-visibility-cli.md](ai-full-visibility-cli.md) §3 (the JSON-or-human rule), Decision 29 §6 (analytics reads), [time-log.md](time-log.md) (Decision 35, the span history), [health-biometrics.md](health-biometrics.md) (Decision 76) and [analytics-window.md](analytics-window.md). Status: **built 2026-12-11: phase A (Analytics) and phase B (Health on the standard) done; phase C (the coach fills `suggestions`) waits for the coach engine; phase D (prompt) done for A and B. Questions answered by default (see the end).***

The in-app assistant can already read totals and a health brief. What it cannot do is the work the deterministic code cannot: look across habits, timer sessions, plans, calendar events, finished tasks, sleep and heart rate at once, and notice that, say, sessions after a two-hour lecture block run shorter, or that the gym habit is missed on days that start before 08:00. This file sets one standard for every analytics-style read so the assistant gets small summaries first, raw rows joined on time when it asks, the definitions of every number, the coach's suggestions with their evidence, and the rule that its own patterns are hypotheses.

---

## 1. Audit (2026-12-11)

Run on a scratch board (20 days of pomo spans and breaks, 2 habits, 6 finished tasks) plus `krnl health demo`, through `SysFacade`, on branch `TMD/analytics-cli-standard-50a7cb`.

### 1.1 What the CLI exposes today

| Command | Reads | Gives |
|---|---|---|
| `analytics show [--range N] [--json]` | board: pomo `history`, completion ledger, habit logs | totals, open counts, `byDay` zero-filled for every day of the range |
| `analytics show --view estimates` | board: plans, pomo history, ledger | plan vs actual per task and per day, accuracy ratio, time mix |
| `analytics show --view tags` | board: pomo history, ledger, todo tags + classifier | minutes and count per tag, per day |
| `analytics totals` / `streaks` / `summary` | board (engine) | totals; current streak per habit; headline, sentences, four stats with change |
| `analytics set|open|close|toggle|cards|hide|unhide|reset-cards|clear-history` | board | window control (not reads) |
| `time log --from --to` / `time report --month --by task|tag|day` | **time log** (`<boardDir>/timelog/`) | raw entries; month folded per task, tag or day |
| `cal show --from --to`, `habit list|show`, `routine list`, `todo list` | board | plans, events, habits, todos (each in its own shape) |
| `recap today|yesterday|week` | window | the day recap; **needs the window open** (refused headless) |
| `health brief|sessions|session|day|nights|tags|insights|export` | **time log** spans + `<boardDir>/health/` | load per session, readiness per night, findings, meaning |

Note: `krnl` always talks to the running app over RPC (`bin/krnl.js`); "headless" in the docs means "works without the window open", never "without the app".

### 1.2 What it misses

0. **`tasksDone` is always 0 in the CLI.** `loadBoard()` in `src/sys/commands/analytics.ts` keeps only `nodes` and drops the completion ledger, so `analytics show`, `totals` and `summary` report 0 tasks done (the run had 6; the `estimates` and `tags` views, which load the board themselves, counted them). The window is right; the CLI is wrong, and the skill sends "how many tasks did I do?" to exactly this command.
1. **Ignored flags.** `analytics show --view patterns` and `--view calendar` return the same 2,564 characters as the default view, and `--metric` is parsed but never read. The engine's weekday, hour-of-day and month buckets (`byDayOfWeek`, `byHourOfDay`, `byMonth`) never reach the CLI, and `--view insights|time|sources` (window pages) have no CLI read.
2. **No raw rows across sources.** There is no way to get sessions, breaks, finished tasks, habit ticks, plans, calendar events, sleep and heart-rate load **joined on time**. Each lives in its own command with its own shape; the assistant would have to join them by hand from five outputs.
3. **No habit analytics.** Streaks only. No ticks against the schedule (done vs due), no rate, no weekday pattern, no "what else happened on missed days".
4. **No calendar time.** Routines, one-time events and linked calendars never enter analytics: the assistant cannot see how full a day was before the work started.
5. **No definitions.** Nothing says what `focusMin`, `sessions`, accuracy `×1.50`, `load 57`, `drift`, `readiness 47` mean or which thresholds made them. The health skill explains some of it in prose; the analytics skill documents fields that do not exist (`sessionsCompleted`, `rangeStart`, `openTasks`).
6. **No `--from/--to` on analytics or health** (only "last N days"), so "the exam week" or "November" cannot be asked for.
7. **No place for the coach's suggestions** and nothing that tells the assistant its own patterns are guesses to test.
8. **`recap` needs the window**, though it is a read of stored data.

### 1.3 Where the outputs disagree

| Topic | Analytics | Time log (`time report`) | Health |
|---|---|---|---|
| Span source | board pomo `history` | time log, folded (edits, retags, deletes) | time log, folded |
| Tag of an untagged "Reading" span | `reading` (classifier on the text) | `untagged` | `untagged` |
| Range flag | `--range N` | `--from/--to`, `--month` | `--range N` (1–365) |
| Range in JSON | `range: {days, start, end}` | `month` | `from`, `to` (no days) |
| Default range | 30 days | a month | brief 14, sessions 7, tags/insights 30, nights 14 |
| JSON root | object | array (`time log`) or object | object (`brief`, `day`) or **bare array** (`sessions`, `tags`, `insights`, `nights`) |
| Text-mode `data` | differs from the JSON | differs | differs (`brief` returns only a count) |
| Durations | `focusMin: 1000` | `"8h20"` in text, minutes in JSON | `minutes`, `focusMin`, `sleepMin` |
| Units given | never | never | only in the brief's text |

Effects seen in the run: the same health finding reads "70 against 63" in `health brief` and "70 against 52" in `health insights` because their default ranges differ; on demo data `health brief` says the best hours are 10:00–13:00 and, two sections later, a finding says to plan the hardest subject for the afternoon (reported to the health-research session, not fixed here); `health session w1` fails with "matches 11 sessions" because an exact id does not win over ids that start with it. The same load has two band names: `engaged` for 25–49 in the session bands (`bandOf`) and `steady` in the window's effort words (`effortOf`).

### 1.4 Sizes measured

| Read | Size |
|---|---|
| `analytics show --json --range 365` | 28.4 KB (365 zero-filled days) |
| `analytics show --json` (30 days) | 2.6 KB |
| `health brief` text, 14 / 30 days | 3.5 / 4.3 KB |
| `health brief --json`, 14 / 30 days | 10.3 / 15.1 KB |
| `health sessions --json --range 30` | 15.7 KB |
| `health nights --json --range 30` | 9.1 KB |
| `analytics summary --json` | 0.65 KB |

The JSON briefs are three times the size of their text and grow with the range. A brief should not.

### 1.5 Verdict

The Analytics CLI is the weak half: it is narrower than its own window, partly broken (`--view`, `--metric`), undocumented in its numbers, and reads a different span store from Health. So the plan (below, "Plan") builds the shared standard and the Analytics reads first, then moves Health onto it, then the coach slot, then the prompt.

---

## 2. The standard

### 2.1 Command shape

```
krnl <area> <read> [range] [filters] [--json | --csv] [--fields a,b] [--limit N] [--offset N]
```

`<area>` is `analytics`, `health` or `coach`. Each area has the same core reads, so the assistant learns one pattern:

| Read | Meaning | Analytics | Health |
|---|---|---|---|
| `brief` | Everything in one page. Start here. | new | exists, moves to the standard |
| `days` | One row per day | new | new (`nights` stays: readiness only) |
| `sessions` | One row per work span | new | exists |
| `patterns` | Weekday, hour, weekday × hour, month | new | none: `insights` and the brief's best hours and break-after answer it |
| `series` | Rows joined across sources (§2.6) | new | via `analytics series --sources …,health` |
| `explain [topic]` | What a number means, how it is made, its thresholds | new | new |

Area-specific reads stay (`analytics tasks|habits|tags|series|timeline`, `health session|day|nights|tags|insights`).

### 2.2 Ranges

- `--range N`: the last N local days ending today, inclusive, 1–365.
- `--from YYYY-MM-DD --to YYYY-MM-DD`: inclusive, at most 366 days. `today`, `yesterday`, `mon`…`sun` (the last one) are accepted.
- `--date D` for one-day reads (`health day`, `analytics timeline`).
- `--compare`: adds the period of the same length just before, with changes in the field's own unit.
- One default per kind of question: **30 days** for summaries and patterns (`brief`, `patterns`, `tags`, `insights`, `habits`, `tasks`), **7 days** for lists of items (`sessions`, `series --by span`), **today** for one-day reads. (Today `health brief` defaults to 14; see question Q4.)
- Days are local calendar days in the system time zone, weeks start on Monday, and every JSON answer says which time zone it used.

### 2.3 The JSON envelope

Every new read, with `--json`, prints exactly one object:

```json
{
  "schema": "krnl.read/1",
  "command": "analytics brief",
  "range": { "from": "2026-11-12", "to": "2026-12-11", "days": 30, "tz": "Europe/Berlin" },
  "generatedAt": "2026-12-11T09:14:00+01:00",
  "sources": { "spans": "timelog", "tasks": "timelog", "habits": "board", "events": "board+linked", "health": "allowed" },
  "demo": false,
  "data": { },
  "units": { "focusMin": "min", "load": "score 0-100" },
  "notes": [],
  "more": ["krnl analytics days --range 30", "krnl analytics explain focusMin"],
  "truncated": null
}
```

- `data` holds the answer; lists are always inside an object, never a bare array at the root.
- `units` lists the unit of every numeric field in `data`, taken from the glossary (§2.5).
- `sources` says where each kind of data came from and, for health, the assistant consent state (`allowed`, `denied`, `unasked`, `absent` = no health data, `user` = the user ran it).
- `notes` carries caveats in plain words ("demo data", "health left out: the user chose not to share it", "3 days have no time-log entries").
- `more` lists the drill-down commands that go one level deeper.
- `truncated` is `null` or `{ "shown": 50, "total": 212, "next": "<the same command with --offset 50>" }`.
- Fields are only ever added inside `krnl.read/1`; a rename or removal needs `krnl.read/2` (the same rule as the Views API, Decision 69).
- Errors keep ai-full-visibility-cli §3: a message on stderr, nothing on stdout, and the exit code: 1 user error (bad range, unknown ref, ambiguous ref), 2 needs the window, 3 needs the user's OK (health).

### 2.4 The text brief

Without `--json`, a read prints a compact text made **from the same object** (one renderer), so text and JSON never disagree:

```
# Analytics brief · 2026-11-12 → 2026-12-11 (30 days, Europe/Berlin)
## Focus
  16h40 in 20 sessions (+3h10 on the 30 days before) · breaks 3h20 · active 20 of 30 days
## …
## Suggestions (coach)
  1. [medium] …  why: …  (krnl coach why <id>)
## More
  krnl analytics days · sessions · habits · patterns · series · explain <metric>
```

Rules: a title line with the range and time zone; `##` sections; one fact per line, number then unit; findings and suggestions numbered with `[confidence, n=…]`; the drill-down commands last. A brief is at most 60 lines and 4 KB.

### 2.5 Field names, units and the glossary

- camelCase. Durations end in `Min` (minutes), times of day are `…At` (ISO 8601 with the local offset, e.g. `2026-12-10T10:00:00+01:00`), dates are `date` (`YYYY-MM-DD`, local), `hour` is 0–23 local, `dow` is 0 = Monday … 6 = Sunday (as the engine), shares are 0–1 (`…Share`), percentages 0–100 end in `Pct`, heart rate ends in `Bpm`, HRV in `Ms`, counts are plain nouns (`sessions`, `tasksDone`), `n` is how many items a number rests on.
- Existing fields keep their names (`elevation`, `drift`, `restingHr`, `hrv`): the envelope's `units` gives their units, so nothing has to be renamed now.
- **One glossary** (planned: `src/shared/insight/glossary.ts`, pure) holds every metric: id, label, unit, definition, how it is computed, thresholds, which store it reads, which module computes it, caveats. Thresholds are imported from the constants the algorithms use (`LOAD_SCALE_BPM`, `MIN_COVERAGE`, `MIN_SESSION_MIN`, `STILL_MAX_STEPS`, `SETTLE_MIN`, `BASELINE_DAYS`, `MIN_NIGHTS`, `MAX_FINDINGS`, the load bands, the pomo threshold that makes a span a "session", …), never retyped. `explain`, `units` and the prompt's glossary table are all made from it.

### 2.6 Series: raw rows joined on time

`krnl analytics series --by day|hour|span [--sources a,b,…] [range] [--fields …] [--json|--csv]`

Sources: `focus` (work spans), `breaks`, `tasks` (finished tasks), `plans` (planned blocks), `habits`, `events` (routines and one-time events of this board), `linked` (other calendars: start, end and calendar name; their event titles only with `--fields title`), `health` (§2.7). Default: every source except `linked` and `health`, which are given only when named (other people's calendars and the user's body are not sent to the AI provider unasked; Q8).

| Grain | One row per | Example columns |
|---|---|---|
| `day` | local date | `date, dow, focusMin, breakMin, sessions, firstFocusAt, lastFocusAt, longestSpanMin, tasksDone, plannedMin, plannedDoneShare, habitsDone, habitsDue, habitsMissed[], eventsMin, eventCount, firstEventAt`; health: `sleepMin, sleepStartAt, sleepEndAt, readiness, readinessScore, restingHrBpm, hrvMs, meanLoad, scoredSessions, steps` |
| `hour` | local date × hour with anything in it (max 14 days a call) | `date, hour, focusMin, breakMin, tasksDone, eventsMin, inPlan`; health: `medianHrBpm, steps, stillMin` |
| `span` | work or break span from the time log | `id, kind, startAt, endAt, minutes, taskId, task, tag, inPlan, plannedMin, indexInDay, minSinceLastBreak, eventsMinBefore, focusMinBefore`; health: `load, band, elevation, drift, recovery, coverage, status, sleepMinBefore, readiness` |

`krnl analytics timeline --date D | --from --to` (max 7 days) lists everything in time order: spans starting and ending, tasks finished, plans, events, habit ticks (as "that day", no time), nights. It is the "what actually happened" view.

**Join rules** (the same in every read, written in `explain join`):
1. A day is a local calendar day.
2. **One span source: the time log**, folded with its edits, retags and deletes (Decision 35). The span id is the same in the time log, the pomo history and health (`#w1`), so it is the join key.
3. A span that crosses midnight splits its minutes between the two days; it counts as one session on the day it ends (as the window does today).
4. Health minutes are stored per UTC day and are turned into local minutes before any join.
5. A night belongs to the local date it **ends** on: "the sleep before this day".
6. Habit ticks have a date and no time: they join on the day only and never get an hour.
7. A finished task joins at its completion time; a plan joins on the day and hours it was planned for (the last `plan.set` in effect).
8. **One tag resolver** for every reader: the todo item's tag (the user's latest choice), else the span's stored tag, else the completion ledger's, else the classifier on the task text, else one no-tag id (today Analytics says `other`, Health and `time report` say `untagged`; A2 picks one). (Today Analytics does this and `time report` and Health do not; see Q3.)
9. **Board scope.** Every read covers the open board: its `board.json` and its own `timelog/` (Decision 49: boards share nothing). Health minutes and nights belong to the person and are shared by every board of the folder, so sleep and resting heart rate are the same whichever board is open, while session load is scored only for the open board's spans.

### 2.7 Health inside analytics reads, and consent

Health data needs the user's OK before an assistant reads it (health-biometrics F17). That gate covers every output that carries a health-derived number, not only `krnl health …`:
- `analytics series` and `timeline` include health only when `health` is named in `--sources`.
- When an assistant runs them and the answer is still `unasked`, the health columns are left out, `sources.health` is `unasked`, a note says to ask the user (the window shows the question, as for `health` reads), and the rest of the answer comes back with exit code 0.
- When the user said no (`denied`), health is left out and the note says the user chose not to share it; the assistant must not ask again.
- Coach suggestions with `usesHealth: true` are held back the same way; the brief says how many were held back, not what they say.

**Finest grain for the assistant:** one span (with its 5-minute bins through `health session <id>`) or one hour of one day. Never per-minute samples: `health export` writes them to a file the user asked for, and the assistant does not read that file. This amends Decision 76 §7 ("AI reads a brief, not samples"): a brief first, then per-span and per-hour rows when the question needs them (Q1).

### 2.8 The coach's slot

Both briefs carry `data.suggestions` (empty until the coach engine exists). A suggestion:

```ts
{ id, source: 'coach', kind, text, why,
  evidence: [{ metric, value, unit, n, range: { from, to }, command }],
  confidence: 'low' | 'medium' | 'high', usesHealth, createdAt,
  status?: 'new' | 'accepted' | 'dismissed' | 'expired',
  actions?: [{ label, command }] }
```

`metric` is a glossary id; `command` prints the number again, so the assistant can check every piece of evidence. `krnl coach …` reads follow the same envelope; the coach-engine work owns those commands.

### 2.9 Size budget

| Read | Budget |
|---|---|
| A brief (text) | ≤ 60 lines, ≤ 4 KB, whatever the range |
| A brief (JSON) | ≤ 8 KB, whatever the range (per-day rows move to `days` / `series`) |
| A list (`sessions`, `series`, `timeline`, `days`) | 50 rows by default (`--limit` up to 500); any answer over 16 KB is cut at a whole row with `truncated.next` |
| `explain <topic>` | ≤ 40 lines |

`--fields` picks columns; `--csv` gives the same rows as CSV (about half the size of JSON) for the assistant's own counting.

### 2.10 Compatibility

- `analytics show | totals | streaks | summary` keep their JSON exactly (tests and older prompts read them). `show --view patterns|calendar|insights|time|sources` gets the data its name promises, added beside the existing keys, and `--metric` is honoured. The skill points to `brief` instead.
- Health is not released yet (not on `main`), so its reads move to the envelope without a compatibility layer.
- `time log` / `time report` stay as they are (raw log and the month table); `series` and `sessions` are the analysis reads.

### 2.11 Which store each read uses

| Data | Store | Reads |
|---|---|---|
| Work and break spans (focus, breaks, sessions, tracked time per task, time per tag, weekday and hour patterns) | the folded time log (Decision 35) | `brief, days, sessions, tasks, tags, patterns, series, timeline`, all of Health |
| Finished tasks | the completion ledger in `board.json` (#169), as the window | `brief, days, tasks, tags, series, timeline` |
| Plans and deadlines | `board.json` (the tasks' plans and `dueOn`) and the time log's `plan.set` for past days | `tasks, days, series, timeline` |
| Habits | habit logs in `board.json` | `brief, days, habits, series, timeline` |
| Events | routines and one-time events in `board.json`; linked calendars from the app's calendar cache | `days, series, timeline` (and `brief` as hours only) |
| Health | `<boardDir>/health/` | Health reads; `series` / `timeline` with `--sources health` |

The legacy `analytics show|totals|streaks|summary` keep the engine. If the owner says no to Q2 (Analytics stays on the timer history in `board.json`), every Analytics read above uses the engine's board history instead, `sources.spans` says `board`, Health keeps the time log, and `series` joins the two by span id (the same id in both); the F15 parity test then becomes a check that both stores hold the same spans.

---

## 3. Commands (all reads; `--json`, `--csv` on lists)

**Analytics** (Phase A)
```
krnl analytics brief    [range] [--compare]                  # start here
krnl analytics days     [range] [--fields …]                  # one row per day, every source but health
krnl analytics sessions [range] [--tag t] [--task ref]        # each work span: task, tag, length, plan, breaks around it
krnl analytics tasks    [range] [--open|--done]               # plan vs actual per task, deadlines met or missed
krnl analytics habits   [range] [--habit ref]                 # due vs done, rate, streak, weekday pattern, missed days
krnl analytics tags     [range]                               # time and tasks per tag (one resolver)
krnl analytics patterns [range] [--metric focusMin|tasksDone|habitsDone|sessions]   # weekday, hour, weekday×hour, month
krnl analytics series   --by day|hour|span [--sources …] [range]
krnl analytics timeline --date D | --from D --to D
krnl analytics explain  [topic|metric]
```

**Health** (Phase B; the existing commands move onto the envelope)
```
krnl health brief | sessions | session <id> | day [D] | nights | tags | insights   [range]
krnl health days     [range]                                  # nights + day load in one row per day
krnl health explain  [topic|metric]                           # still minutes, baseline, load, bands, drift, recovery, readiness, findings, meaning
```

**Coach** (Phase C, built by the coach-engine work; this file fixes only the shape)
```
krnl coach list [--status new|accepted|dismissed] · coach why <id> · coach explain [kind]
```

**Recap** (Phase A, small): `recap today|yesterday|week` read stored data without the window; `recap show` still needs it.

---

## Functional Requirements

| # | Requirement |
|---|---|
| F1 | **One envelope.** Every read named in §3 with `--json` prints one `krnl.read/1` object (§2.3): `schema, command, range{from,to,days,tz}, generatedAt, sources, demo, data, units, notes, more, truncated`. No bare arrays at the root. |
| F2 | **One text renderer.** Without `--json` the same object is printed as the compact text of §2.4. Text and JSON are made from one object; the text's figures equal the JSON's. |
| F3 | **Ranges.** `--range N`, `--from/--to` (with `today`, `yesterday`, weekday names), `--date` and `--compare` work the same on every read; invalid input exits 1 with the accepted forms. Defaults follow §2.2. |
| F4 | **Units and glossary.** Every numeric field in `data` has a glossary entry, and `units` lists its unit. The glossary takes thresholds from the algorithms' exported constants. |
| F5 | **Explain.** `krnl analytics explain [topic]` and `krnl health explain [topic]` print, from the glossary, what a number means, how it is computed (formula in words), its thresholds with their values, the store it reads and its caveats. Without a topic: the list of topics. Topics include `join` (the join rules of §2.6) and `sources`. |
| F6 | **Analytics brief.** `krnl analytics brief` gives in one page: focus, breaks and sessions with their change, tasks done and open (with overdue deadlines), plan vs actual (accuracy), habits (due vs done per habit, streaks), top tags, best weekday and hour, calendar load (event hours), data quality (days with no log entries), suggestions, and the drill-down commands. |
| F7 | **Days.** `krnl analytics days` gives one row per local day with the day-grain columns of §2.6 for every source but health. |
| F8 | **Sessions.** `krnl analytics sessions` gives one row per work span from the folded time log, with the span-grain columns of §2.6; `--tag` and `--task` filter; breaks are listed with `--kind break|all`. |
| F9 | **Tasks.** `krnl analytics tasks` gives plan vs actual per task (planned, tracked, ratio, done, deleted, deadline, finished before the deadline or not), with the accuracy figures of the estimates view. |
| F10 | **Habits.** `krnl analytics habits` gives per habit: days due (from its schedule, rest days left out), days done, rate, current and best streak (habitStreak), done rate per weekday, and the dates missed; routines are left out (never ticked). |
| F11 | **Tags.** `krnl analytics tags` gives minutes and finished tasks per tag with the one tag resolver (§2.6 rule 8); the same resolver serves `time report --by tag` and `health tags`. |
| F12 | **Patterns.** `krnl analytics patterns` returns weekday, hour-of-day, weekday × hour and month buckets for `--metric`, made with the engine's bucket functions over the span source of §2.11; `analytics show --view patterns|calendar` and `--metric` give the data their names promise (added keys only). |
| F13 | **Series.** `krnl analytics series --by day|hour|span --sources …` returns rows joined on time by the rules of §2.6, with `--fields`, `--limit`, `--offset` and `--csv`. |
| F14 | **Timeline.** `krnl analytics timeline` lists every event of up to 7 days in time order: span start and end, task finished, plan, routine, one-time and linked events, habit ticks (no time), nights. |
| F15 | **One span source.** `sessions`, `series`, `timeline`, `days` and Health read spans from the folded time log. A test asserts that, on a board whose log was backfilled, `analytics days` focus minutes per day equal the window's (engine) figures. |
| F16 | **Health in analytics reads.** Health columns appear only when `health` is named in `--sources`, and pass the consent gate of §2.7: `unasked` and `denied` leave them out with a note and exit 0; `allowed` or a user-run command includes them. |
| F17 | **Finest grain.** No read gives an assistant per-minute health samples; the finest are one span (with 5-minute bins) and one hour of a day. `health export` (per-minute CSV) is refused when an assistant runs it: it is for the user. |
| F18 | **Health on the standard.** `health brief|sessions|session|day|nights|tags|insights` print the envelope with `--json`, accept the ranges of F3, and `health days` and `health explain` exist. An exact session id wins over ids that start with it. |
| F19 | **Suggestions slot.** `analytics brief` and `health brief` carry `data.suggestions` in the shape of §2.8 (empty while no coach runs); the text brief lists them with confidence and `krnl coach why <id>`. Health-based ones follow F16. |
| F20 | **Size.** Briefs stay inside the budget of §2.9 at every range; lists default to 50 rows and cut at 16 KB with `truncated.next`. |
| F21 | **Compatibility.** `analytics show|totals|streaks|summary` JSON keeps every existing key (tests pin them). Values change where they were wrong: `tasksDone` counts the completion ledger (§1.2 item 0). |
| F22 | **Recap headless.** `recap today|yesterday|week` read stored data without the window. |
| F23 | **Registry and prompt.** Every new read is in `commandRegistry.ts` (help is generated from it); `claude/CLAUDE.md` and the skills (`analytics-and-log.md` rewritten, `health.md`, a new `patterns.md`) carry the text of §"Prompt text" when the commands ship, not before. |

## Non-Functional Requirements

| # | Requirement |
|---|---|
| NF1 | The building blocks are pure (`src/shared/insight/`: envelope, ranges, glossary, join, text renderer): no fs, no Electron, no React. The window and the CLI can share them. |
| NF2 | Deterministic: the same files and the same clock give byte-identical output (a fixed clock is injectable; `generatedAt` comes from it). |
| NF3 | A brief over 365 days of a heavy board (10 spans a day, 10 habits, 200 events) builds in under 300 ms; `series --by span` over 90 days in under 500 ms. |
| NF4 | TypeScript strict, no `any`. Every F# has a test; a test walks every read's JSON and fails when a numeric field has no glossary entry, and a test fails when a glossary threshold differs from its constant. |
| NF5 | Privacy: health-derived values never appear in an assistant's output without consent (F16); `notes` never quote held-back values. |
| NF6 | Wording follows the app: plain words, no jargon in text output, no "stress" for load, no cause claimed in any finding or suggestion. |

## Use Cases

- **UC-A1 First question.** "How was my month?" The assistant runs `krnl analytics brief --range 30` and answers from it in three sentences with the numbers.
- **UC-A2 Cross-source pattern.** "Why do I keep skipping the gym?" The assistant runs `analytics habits --habit gym`, sees the missed dates, then `analytics series --by day --sources habits,events,focus --range 60 --fields date,dow,habitsMissed,firstEventAt,focusMin`, notices that 9 of 11 missed days had an event before 08:30, says it as a hypothesis with the count, and suggests a test ("try the gym on the evening of early-lecture days for two weeks").
- **UC-A3 What a number means.** "What does accuracy ×1.5 mean?" The assistant runs `analytics explain accuracy` and repeats the definition.
- **UC-A4 Health beside work.** "Do my long lecture days make studying harder?" The assistant runs `analytics series --by span --sources focus,events,health --range 30`; consent is `unasked`, so the health columns are missing and the note says to ask; it asks the user once, the user allows it in the window, the assistant runs it again and compares `load` against `eventsMinBefore`.
- **UC-A5 Coach evidence.** The brief lists a suggestion "Break after 45 minutes"; the user asks why; the assistant runs `krnl coach why <id>` and re-runs one evidence `command` to check the number.
- **UC-A6 A named week.** "How did the exam week go?" `analytics brief --from 2026-12-01 --to 2026-12-07 --compare`.

## User Stories

- As a user, I want the assistant to find patterns across my habits, sessions, plans, calendar and sleep that the app's own charts cannot see, and to tell me how sure it is.
- As a user, I want every number the assistant quotes to be one I can check with a command.
- As a user, I want my health data left out of anything the assistant reads until I said yes, even when it asks about my analytics.
- As the assistant, I want one command shape, one JSON shape and the meaning of every field, so I read less and guess nothing.
- As the owner, I want Analytics and Health to answer in one standard so new sources (the coach, a future journal) fit in without new rules.

## Gherkin Scenarios (ATDD)

```gherkin
Feature: One read standard

  Scenario: F1 Envelope on every read
    Given a board with 20 days of spans
    When I run "krnl analytics days --range 7 --json"
    Then stdout is one JSON object with schema "krnl.read/1"
    And range is {"from": 7 days ago, "to": today, "days": 7, "tz": the system time zone}
    And data.rows has 7 rows

  Scenario: F2 Text and JSON agree
    When I run "krnl analytics brief" and "krnl analytics brief --json"
    Then the focus minutes in the text equal data.focus.focusMin in the JSON

  Scenario: F3 A named range
    When I run "krnl analytics brief --from 2026-12-01 --to 2026-12-07 --json"
    Then range.days is 7
    When I run "krnl analytics brief --from 2026-12-07 --to 2026-12-01"
    Then it exits 1 and says the start must be on or before the end

  Scenario: F4 Every number has a unit
    When I run every read of section 3 with --json on the test board
    Then every numeric field in data has an entry in units and in the glossary

  Scenario: F5 Explain comes from the constants
    When I run "krnl health explain load --json"
    Then data.thresholds.scaleBpm equals LOAD_SCALE_BPM
    And the bands are calm < 25, engaged < 50, high < 75, very high from 75, under one name each (Q6)

  Scenario: F6 The analytics brief fits and points deeper
    Given 365 days of a heavy board
    When I run "krnl analytics brief --range 365"
    Then the text has at most 60 lines
    And its last section lists "krnl analytics days" and "krnl analytics explain"

  Scenario: F7 Days include calendar time
    Given a routine "Lecture" on Mondays 08:00-10:00
    When I run "krnl analytics days --range 7 --json"
    Then the Monday row has eventsMin 120 and firstEventAt 08:00 local

  Scenario: F8 Sessions from the time log
    Given a span edited in the time log from 50 to 40 minutes
    When I run "krnl analytics sessions --json"
    Then that span has minutes 40

  Scenario: F9 Deadlines in tasks
    Given a task due yesterday and finished today
    When I run "krnl analytics tasks --json"
    Then that task has metDeadline false

  Scenario: F10 Habits against their schedule
    Given a habit due Mon, Wed, Fri, done on Mon and Fri of last week, with Wednesday not a rest day
    When I run "krnl analytics habits --range 7 --json"
    Then it has due 3, done 2, rate 0.67 and missed ["<Wednesday>"]

  Scenario: F11 One tag resolver
    Given an untagged span on the task "Reading chapter 3"
    Then "analytics tags", "time report --by tag" and "health tags" all book it under "reading"

  Scenario: F12 Patterns reach the CLI
    When I run "krnl analytics show --view patterns --json"
    Then it has the old keys and also dow, hour and month buckets

  Scenario: F13 Series joined on time
    Given a span 10:00-10:50 and a routine 08:00-09:30 on the same day
    When I run "krnl analytics series --by span --sources focus,events --json"
    Then that span has eventsMinBefore 90 and indexInDay 1

  Scenario: F14 Timeline in order
    When I run "krnl analytics timeline --date today --json"
    Then the entries are sorted by time and habit ticks have no time

  Scenario: F15 One span source
    Given a board whose time log was backfilled from its pomo history
    Then "analytics days" focus minutes per day equal the window engine's byDay focusMin

  Scenario: F16 Health left out without consent
    Given the assistant has not been allowed to read health data
    When the assistant runs "krnl analytics series --by day --sources focus,health --json"
    Then it exits 0 with no health columns
    And sources.health is "unasked" and a note says to ask the user
    And the window shows the consent question

  Scenario: F16 Denied stays denied
    Given the user chose not to share health data
    When the assistant runs "krnl analytics series --by day --sources health"
    Then no health columns appear, the note says the user chose not to share, and no question is shown

  Scenario: F17 No per-minute samples
    When the assistant runs any read with --sources health
    Then no row is finer than one hour or one span
    When the assistant runs "krnl health export --out x.csv"
    Then it is refused and no file is written

  Scenario: F18 Exact id wins
    Given sessions w1, w10 and w11
    When I run "krnl health session w1"
    Then it shows session w1

  Scenario: F19 Suggestions in the brief
    Given the coach has one medium suggestion that uses health and one that does not
    And the assistant has not been allowed health data
    When the assistant runs "krnl analytics brief --json"
    Then data.suggestions has the one without health
    And a note says one suggestion was held back

  Scenario: F20 Lists are cut at a whole row
    Given 400 spans in range
    When I run "krnl analytics sessions --range 90 --json"
    Then data.rows has 50 rows and truncated.next ends with "--offset 50"

  Scenario: F21 Old shapes stay
    When I run "krnl analytics totals --json"
    Then it has range, tasksDone, habitCheckins, focusMin, sessions and breakMin as before
    And tasksDone counts the finished tasks in the completion ledger

  Scenario: F22 Recap without the window
    Given the app is open with no window
    When I run "krnl recap week"
    Then it prints last week from the stored data

  Scenario: F23 Help lists the new reads
    When I run "krnl help analytics"
    Then brief, days, sessions, tasks, habits, tags, patterns, series, timeline and explain are listed
```

---

## Prompt text (for `claude/CLAUDE.md` and the skills, when the commands ship)

To go into the assistant's prompt in place of the "Analytics & Log" and the top of the "Health" sections; the long version becomes `skills/patterns.md`. Not added to `claude/` yet, because it names commands that do not exist yet.

> ### Reading analytics, health and the coach
> Every read follows one standard: `krnl <analytics|health|coach> <read> [--range N | --from D --to D] [--json]`.
> **Start with the brief** (`krnl analytics brief`, or `krnl health brief` for body questions). It is one page with the drill-down commands at the end. Go deeper only as far as the question needs: `days`, `sessions`, `habits`, `tasks`, `tags`, `patterns`, then `series` and `timeline` for raw rows joined on time.
> **Never guess what a number means.** Run `krnl analytics explain <metric>` (or `health explain`). Every JSON answer lists its units.
> **Looking for patterns across sources** (habits, sessions, plans, calendar, tasks, sleep, load): use `krnl analytics series --by day` or `--by span` with `--sources` and `--fields` to keep it small, and `--csv` to count yourself. Join rules are in `krnl analytics explain join` (local days; a night belongs to the day it ends on; habit ticks have no time).
> **Your patterns are hypotheses, not facts.** The app's own findings and the coach's suggestions come with `n` and a confidence; yours must too. Say how many days or sessions a pattern rests on, say it could be chance when the count is small (under about 8 per group) or when you looked at many columns to find it, never claim a cause, and offer a small test ("try X for two weeks, then we look again") instead of a rule. If the user's experience disagrees with a pattern, believe the user.
> **Coach suggestions** are in the brief under Suggestions. Each has evidence with a command that prints the number again; check one before you lean on it. Apply a suggestion's `actions` only after the user says yes.
> **Health needs the user's OK once.** A health column missing with `sources.health: "unasked"` means: ask the user in one sentence (what you will read; that it goes to their AI provider). `"denied"` means answer without it and do not ask again. Never run `krnl health assistant allow` yourself.
> **Keep the conversation small.** Briefs first; ask for `--fields` you need; follow `truncated.next` only when you need the rest. Never read per-minute health data.

---

## Plan (after the owner's OK)

Analytics first, then Health, then the coach slot, then the prompt. Each phase is one PR with its HISTORY entry; the multi-agent loop of AGENTS.md Workflow A applies.

| Phase | Cards | Depends on |
|---|---|---|
| **A1 Foundation** | `src/shared/insight/`: envelope + text renderer (F1, F2), ranges (F3), glossary with constants (F4), explain (F5); size cutter (F20) | — |
| **A2 Analytics reads** | fix `tasksDone` = 0 in the CLI (F21, first, a one-line bug), one tag resolver (F11), span source = folded time log + parity test (F15), `brief` (F6), `days` (F7), `sessions` (F8), `tasks` (F9), `habits` (F10), `tags` (F11), `patterns` + the `show --view` fix (F12, F21), recap headless (F22), registry (F23) | A1 |
| **A3 Joined rows** | `series` (F13), `timeline` (F14), calendar events source (routines, one-time, linked) | A2 |
| **B Health on the standard** | envelope on every health read, ranges, `health days`, `health explain` from the health constants, exact id (F18); health columns in `series` behind consent (F16, F17); brief inside the budget (F20) | A1, A3; health-research's changes to the algorithms land first or alongside |
| **C Coach slot** | `data.suggestions` in both briefs, held back by consent (F19); `krnl coach …` shapes checked against the envelope | A1, coach-engine |
| **D Prompt** | `claude/CLAUDE.md`, `skills/analytics-and-log.md` (rewrite; fix the fields that do not exist), `skills/health.md`, new `skills/patterns.md` (F23); a tour only if the owner wants one for a feature with no UI (Q9) | A–C as shipped |

## Questions for the owner (decided by default 2026-12-11, owner can change)

- **Q1 Raw rows for the assistant.** May the assistant get per-session and per-hour rows that include health numbers (with your one-time OK), which changes Decision 76's "a brief, not samples" to "a brief first, then sessions and hours, never minutes"?
  Decided (default): yes. A brief first, then per-session and per-hour rows; never minutes.
- **Q2 One span source.** Analytics (and its window) read the timer history inside `board.json`; the time log is what Health and `time report` read. Should Analytics move onto the time log (Decision 35 expected this), so the window and every read count the same spans?
  Decided (default): yes. The new reads take spans from the folded time log; the legacy `show|totals|streaks|summary` and the window stay on the engine until a parity check passes.
- **Q3 One tag rule.** An untagged session on "Reading chapter 3" counts as `reading` in Analytics and as `untagged` in Health and `time report`. Use Analytics' rule (auto tag from the text) everywhere?
  Decided (default): yes. One resolver everywhere; the no-tag id is `untagged`.
- **Q4 Default range.** 30 days for summaries and patterns everywhere, which changes `health brief` from 14 to 30 days?
  Decided (default): 30 days for summaries and patterns; `health brief` and `health insights` share it.
- **Q5 The assistant's own hypotheses.** Should the assistant be able to save a pattern it found (`krnl coach hypothesis add "…"`), so the coach checks it over the next weeks and reports back?
  Decided (default): later, with the coach engine (not in this build).
- **Q6 One word per band.** Load 25–49 is "engaged" in session rows and "steady" in the Health window. Which word should both use (and `explain`)?
  Decided (default): "steady" (the owner approved calm / steady / high / very high on the health branch).
- **Q7 Issues.** Open GitHub issues for phases A–D (AGENTS.md rule 7), and one now for the `tasksDone` = 0 bug?
  Decided (default): no issues opened by the assistant; listed for the owner.
- **Q8 Other calendars.** Linked calendars (Google, iCloud) hold other people's meetings. Keep them out of the assistant's rows unless it names them, and send their titles only when it asks for them?
  Decided (default): yes. `linked` only when named; titles only with `--fields title`.
- **Q9 Tour.** Every big feature ends with a guided tour; this one has no window. Skip the tour, or show the assistant using it (a short tour in the terminal)?
  Decided (default): no tour; the feature has no window. The prompt and skill carry it.
