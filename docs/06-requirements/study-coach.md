# Study coach: a local engine that learns your days and offers a few things to try

*ADR: [Decision 75](../03-architecture/decisions.md) (Proposed). Science: [study-coach-science.md](../research/study-coach-science.md) (on branch `research-study-coach` at commit `fc725f2f`, not yet on this branch; cited below as **R §x** and by its suggestion ids **SC-xx**). Builds on [time-log.md](time-log.md) (the spans it learns from), [health-biometrics.md](health-biometrics.md) (sleep, readiness and effort when a watch is connected), [pomo-node.md](pomo-node.md) (the timer), [habit-node.md](habit-node.md), [analytics-plan-vs-actual.md](analytics-plan-vs-actual.md) and [one-time-events.md](one-time-events.md). The CLI follows the analytics CLI standard (`analytics-cli.md`, branch `analytics-cli-standard`). Status: **design only, not built.** The window design comes later as real HTML drafts at the windows' true sizes; the owner picks one before any UI code.*

KRNL0 already records how you work: every block and break, its task and tag, what you planned, your habits and events, and with a watch how you slept and how hard your body worked. The study coach turns that into **a few well-grounded offers**: a break after a long stretch, planning closer to how long your tasks really take, a lighter plan after a short night, your hardest work in your good hours, a day off after two weeks without one, and trying another block length. It learns from **your own data only, on your computer**, and it checks afterwards, on your data, whether what it offered helped.

**How it works, in one paragraph.** Your spans, plans, ticks and nights become a few plain numbers about your days: your usual stretch without a break, your usual blocks per day, how often your blocks run their course, how long your tasks take against your plan, how much you sleep. Each kind of suggestion is a rule written from the research: *what it looks at, the threshold, how much history it needs, and when it must stay silent*. When a rule fires and nothing silences it, the coach may offer it, but at most **one a day**, at a natural moment (opening the app, ending a block, the first look in the morning), never during a block except the break nudge. Every offer is something to **try**: a setting you can undo, or a short personal experiment (alternating weeks, or days chosen by lot). Afterwards it compares the two on one measure fixed in advance and says, in plain words, "helped", "no clear difference" or "seemed worse", and acts on that: keep it, go quiet for 90 days, or offer it back the other way.

**What it is not.** No machine-learning model, no cloud, no training: medians, rates, counts and a resampling test that run in milliseconds and can explain every number. Not medical: it never names a condition, never says "stress", never judges the person, never predicts how you will do (R §5). The AI assistant may *propose* that something is worth testing; only the engine says that something is true of you (R §6).

## Inputs: every signal and where it lives

| Signal | Where it lives | What the coach takes from it | Tier |
|---|---|---|---|
| Work and break spans | Time log of the open board, `<boardDir>/timelog/YYYY-MM.jsonl` (per board, Decision 49): `span.closed` / `span.edited` / `span.retagged` / `span.deleted` / `history.cleared`, folded by `foldTimeLog` into `FoldedSpan` | Blocks, stretches, breaks, tags, tasks, first and last work time, minutes per day | Timer |
| Timer settings and mode | Pomo mother: `PomoConfig` (`mode`, `sessionMin`, `shortBreakMin`, `longBreakMin`, `longBreakEvery`); `PomoState.history[]` (`completed`, `durationMin`; its `id` is the time log's `spanId`) | The length set at the time (F4), whether a block reached its threshold | Timer |
| The running block | `PomoState` (`status`, `startedAt`, `label`, `tag`, `activeTaskId`), passed by the renderer like `LiveSpanInput` (health F35) | The break nudge (SC-03) | Timer |
| Plans and tasks | Time log `plan.set` / `plan.cleared` / `task.completed` (`plannedMin`); task `scheduledFor`, `plannedMin`, `tag`; TodoItem `dueOn` (deadline) and `droppedAt`; completion ledger | Planned vs actual (SC-12), today's planned work (SC-14), deadlines that silence rest suggestions | Timer |
| Events | Routine records (`Habit`, `kind: 'routine'`, one-time and repeating, Decision 62) and linked calendars (calendar sync) | Busy time (SC-14, SC-10), exams and meetings that silence SC-03 | Timer |
| Habits | `Habit.log` (dates, no time), `schedule` (`timeOfDay`), `perWeek`, `rest`, `createdAt`, `archived` | Habit cues (SC-50) | Timer |
| Sleep | `<boardDir>/health/daily.json` `sleep` (`start`, `end`, `minutesAsleep`, `minutesInBed`) | Short night, short week, late-night work and sleep (SC-20, SC-21, SC-23). Duration and timing only: never stages or "restless" (R §2.3) | Watch |
| Readiness | `readinessFor` (health F10) | Later kinds only (SC-30); never "a good day for thinking" (R §2.4, audit A4) | Watch |
| Effort | Health `SessionScore.load`, live `LiveSession.now`, `dataAgeMin` | A second clause only (SC-03, SC-10): never the reason on its own; a rise is never called tiredness (R §2.4, audit A1) | Watch |
| The coach's own memory | `<boardDir>/coach/log.jsonl` (F28) | What it offered, what you did, experiments, verdicts | – |

**Tiers.** Most users will not wear a watch (the shared Google project serves 100 people for its whole life, Decision 76), so the first six kinds need the timer, tasks, habits and calendar only (R §4.10). The output says which tier it ran at (`timer` or `watch`).

## Functional Requirements

### Clean history, blocks and stretches

| # | Requirement |
|---|---|
| F1 | **Sources and tiers.** The coach reads the sources above through one pure input object (`CoachInput`). Each kind declares what it needs; a missing source turns off only the kinds (or clauses) that need it. |
| F2 | **Only clean history counts** (R §1, §4.1 rule 7). Spans come from the folded time log, so edits, retags, deletions and "Clear focus history" are already applied. Manual spans (`manual: true`) count for minutes and times of day, never as "stopped early". A block that ended when a calendar event started is not "stopped early". Work spans over 4 hours (a timer left running) are left out ⟦product default⟧. Watch kinds are silent when watch data is older than 36 hours; sleep kinds are silent on a broken night (in bed under 3 hours, or a gap in heart rate) (R SC-20). A demo board or demo health data: the coach computes a sandboxed answer marked `demo: true`, shows it so the window can be designed, and writes nothing to its log. |
| F3 | **Blocks and stretches.** A **block** is consecutive work spans on one local day with gaps under 3 minutes (a pause, a retag) ⟦product default⟧; a pomodoro that reached its threshold ends its block, so working straight on after the bell starts a new one (a skipped break, F5). A **stretch** is continuous work with gaps under 5 minutes (R SC-03): the time since your last real break. A **working day** is a local day with at least 30 minutes of work ⟦product default⟧. |
| F4 | **The length set for a block.** From (1) a new optional `targetMin` on `span.closed`, written by the Pomo in pomodoro mode (additive: older entries and apps lack it, no schema bump; **owner decision O7**), else (2) the Pomo history record with the same id, else (3) the `sessionMin` the coach saw in force then (its log records `config.seen` whenever the setting changes), else unknown. Observe-mode blocks have none. |
| F5 | **Finished and stopped early** (R SC-02). In pomodoro mode a block **finished** when it reached its threshold (`completed`, or worked at least its set length), and **stopped early** when it ended before 80 % of it (F2's exceptions apply). A **skipped break**: the next work block started within 2 minutes of the end of a finished one. Observe-mode blocks are neither: they are stretches. |
| F6 | **Your usual, in windows you can say.** Baselines are medians and rates over fixed recent windows, because "in your last 20 blocks" can be said in words and checked: usual stretch without a break (median over 10 working days), blocks per working day (4 weeks), focus minutes per day on days with similar calendar load (3 weeks), weekly work hours (8-week median), finished share by window of the day and by tag (4 weeks), planned vs actual (the last 10 planned and completed tasks, and per tag with ≥ 6), sleep length and timing (14 nights), usual sleep start and last work end. Each baseline carries its `n` and its window, and `krnl coach baselines` prints them. |

### The suggestions

Every kind is a research catalogue entry (R §4.3 to §4.8). Its **Says**, **Trigger**, **History** and **Silent when** are as written there; the tables add what KRNL0 needs to build it: the moment it may show, its one-step **Try it** (an existing `krnl` command or an experiment), and the primary outcome and design it is checked with (F24). Thresholds are the research's starting values (R §4.1 rule 9) and live in one place (NF6).

**v1, phase A (no watch; R §4.10 ranks 1 to 6):**

| # | Id | Name | Moment | Trigger (short; full text in R) | Try it | Primary outcome · check |
|---|---|---|---|---|---|---|
| F7 | SC-03 | A break after a long stretch | During a stretch: the only in-block nudge, once per stretch; can be turned off | Stretch ≥ 90 min (≥ 60 min when your usual stretch is under 40), and always by 120 min however long your usual is. With a fresh watch reading, "…and your effort has been high for half an hour" may be added, never the reason alone. Silent while any calendar event (KRNL0 or linked) overlaps now, and after Not now in this stretch | `krnl pomo break` (pomodoro) or `krnl pomo stop` (observe mode has no breaks) | Next block finished, stretch length · held-back nudges (**O3**) |
| F8 | SC-12 | Your tasks take longer than you plan | Inline, when a task gets a planned length (never a pop-up) | ≥ 10 planned and completed tasks; median actual / planned ≥ 1.3 (or ≤ 0.7: "you plan more time than you need"); per tag when a tag has ≥ 6. Silent when the task's work was mostly not timed | `krnl task duration <task> <minutes>` with the adjusted length | Actual / planned ratio, tasks done by `dueOn` · before / after |
| F9 | SC-14 | Too much planned today | The first look at the day, before 15:00 | Planned work > 1.3 × your usual focus minutes on days with similar calendar load (3 weeks of history) | Opens the day's plan to pick what moves (`krnl todo when <ref> tomorrow` per item) | Share of planned tasks done the same day · before / after |
| F10 | SC-50 | Give a habit a cue | The first look at the day | A habit with no time of day, done on < 50 % of scheduled days over 3 weeks (21 days since `createdAt`); silent when it meets its `perWeek`, or archived | `krnl habit schedule <habit> <its days> --at HH:MM` | Completion rate · before / after, 3 weeks each side |
| F11 | SC-41 / SC-40 | No day off / A heavy week | The first look at the day | SC-41: 14 days in a row with ≥ 2 h of work. SC-40: the last 7 days ≥ 1.4 × your 8-week median and ≥ 45 h, or ≥ 3 days of ≥ 10 h. Silent in a crunch period (**O2**) and when a deadline is due today or tomorrow | Mark a day off (`krnl coach dayoff <date>`, **O2**) | Work hours the next week, days off · before / after |
| F12 | SC-23 | Late-night work | The first look at the day | A work span ending after 00:00, or within 45 min of your usual sleep start, on ≥ 3 of the last 7 days (2 weeks of history). The watch clause ("on those nights you slept about an hour less") only with ≥ 6 such nights, ≥ 6 others and a difference ≥ 30 min | None | Nights with late work; sleep length with a watch · before / after |

**v1, phase B (R §4.10 ranks 7 to 10):**

| # | Id | Name | Moment | Trigger (short) | Try it | Primary outcome · check |
|---|---|---|---|---|---|---|
| F13 | SC-20 | After a short night, plan a lighter day | The first open of the day | Last sleep < 6 h, or < your median − 75 min and < 7 h (14 nights of history). Silent on a broken night, after a nap that made up for it, and when it fired yesterday (SC-21 speaks instead) | Shorter blocks today only: the coach runs `krnl pomo config --session S` and puts the old value back the next morning (S = ⅔ of your setting, at least 20 ⟦product default⟧) | Blocks finished that day · randomised days (on eligible days chosen by lot it stays silent) |
| F14 | SC-21 | A short week of sleep | The first look at the day | ≥ 5 of the last 7 nights < 7 h and the 7-night mean < 6 h 45 (14 nights of history; silent with fewer than 5 of 7 recorded) | None | Mean sleep over the next 2 weeks · before / after |
| F15 | SC-10 | Hard work in your good hours | The first look at the day, or the evening before | ≥ 20 blocks in each compared window of the day, finished share ≥ 15 points higher, holding within your most common tag; with a watch, the window must not be your highest-effort window (calm alone is never enough). Silent when the window is mostly taken by events, or falls before 07:00 or after 22:00 | `krnl task schedule <task> --at <YYYY-MM-DDTHH:MM>` for your hardest open task (the tag with the lowest finished share) into the window | Finished share of the hardest tag · before / after, or alternating weeks |
| F16 | SC-02 | Try a different block length | When a block ends, or the timer is idle | Pomodoro mode, 20 blocks at the current length. **Shorter**: ≥ 40 % of the last 20 stopped early. **Longer**: ≥ 85 % finished and ≥ 50 % of those with the break skipped. Silent when the length changed in the last 14 days or an experiment runs. It never claims a best length (R §2.1: none exists) | Starts an experiment (F24): your length against one step shorter or longer (10 min ⟦product default⟧), in alternating weeks. At the first open of each week the coach service sets the timer for that week (`krnl pomo config --session`, logged as `experiment.switch`). If you change the setting by hand meanwhile, the coach does not fight it: it notes it, adherence drops, and nothing asks you | Focus minutes in finished blocks per working day; finished share as "also" ⟦proposed; R names both⟧ · ABAB weeks |

**Later** (designed in R, not in v1): SC-01 fixed breaks for long Observe stretches, SC-04 better breaks (moving), SC-05 enough for today, SC-11 easier mornings for late types, SC-13 what takes the most out of you, SC-22 steadier sleep times, SC-24 a short nap, SC-30 your body looks less rested, SC-31 wind down after hard sessions, SC-32 effort rises after X minutes (experiment only), SC-51 a missed day is fine, SC-52 habits take time, SC-60 a pattern of yours (AI hypotheses tested by the engine, R §6.3), and **SC-42** (a hard stretch: the one mental-health-adjacent check-in, with the support card, R §5.2 to §5.4), which needs the owner's explicit OK and its own review.

### Quiet rules (R §4.1, §5.6)

| # | Requirement |
|---|---|
| F17 | **Learning period.** No proactive suggestion before 14 days of use (14 local days with recorded work in the time log; history from before the coach counts, so a user with months of history is past it on the first day), and none from the watch before 14 recorded nights; each kind also has its own history minimum (F7 to F16). Until then the coach answers `status: 'learning'` and the window says "Still getting to know your days". |
| F18 | **One a day.** At most one proactive suggestion a day across every surface, given at a natural moment. The day's slot goes to the first moment that has an eligible kind: the first open or first look of the day weighs the morning kinds (SC-14, SC-50, SC-41/40, SC-23, SC-20, SC-21, SC-10); if none is eligible the slot stays open, and a later block end or idle timer may give it to SC-02. Among several eligible at one moment, the order of R §4.10 decides, then the one whose data is newest; the rest wait. Once given, the slot is used for the day. "Nothing to say" is a normal answer. **Two exceptions** do not use the slot: the break nudge (SC-03: once per stretch, shown during a block, can be turned off on its own with `krnl coach nudges off`) and the planning offer (SC-12: an inline reply when you set a task's length, at most once a day per tag; quiet hours do not apply because you asked by acting). |
| F18a | **Confidence** (R §4.1 rule 4, §5.7). *Threshold kinds* (SC-03, SC-12, SC-14, SC-50, SC-41/40, SC-23, SC-20, SC-21, SC-02) compare a count with a research threshold: they are `high` when their history minimum is met and the data is fresh and trustworthy, else not eligible. *Comparison kinds* (SC-10, and SC-23's sleep clause) compare two groups of your own days or blocks with a seeded permutation test (2,000 shuffles; within your most common tag for SC-10): `high` when p < 0.01 and the effect passes its threshold with the minimum n, `medium` when p < 0.05, else `low` ⟦R: method; product: cut-offs⟧. Only `high` may be proactive or add a clause; `medium` may appear in Patterns as "something to watch", with no offer; `low` only in `coach brief`, marked low. |
| F19 | **Cooldowns.** Cooldowns are kept per kind and subject (the habit for SC-50, the tag for SC-12 and SC-10, the direction for SC-02; a suggestion's `id`, which carries the date, names only that day's instance). The same suggestion is not shown again for 7 days (SC-03: once per stretch instead); dismissed 3 times, it is off for 30 days; **Don't suggest this** turns it off until turned back on (settings, `krnl coach unmute <id>`). Ignoring is not an answer. **Fade**: 5 suggestions ignored in a row drop the budget to one every 3 days for 2 weeks. |
| F20 | **Quiet hours.** Nothing proactive from 30 minutes before your usual sleep start (watch) or 30 minutes after your usual last work end (no watch) until the app is first opened the next day; morning suggestions (SC-14, SC-20) wait for that first open. |
| F21 | **Silent days.** Every suggestion is silent on a day you marked as a day off, during a crunch period for the overload kinds (**O2**), on a demo board, and when its data is stale (F2). |
| F22 | **Never interrupts.** No sound, no system notification, no pop-up, nothing that takes the focus, nothing during a guided tour, no alarm colours. A suggestion sits in its place (F35 to F37) and waits. If notifications are ever added, sleep and overload kinds never appear on a lock screen (R §5.5). |

### Words

| # | Requirement |
|---|---|
| F23 | **Plain, safe words** (R §4.1 rule 6, §5.1, §5.2). Every suggestion has `text` (what was seen, then the offer: "You have worked 1 h 45 without a real break. A 10-minute break away from the screen can make the next block easier.") and `why` (its base and its research line: "Based on 23 of your blocks over 4 weeks. Research: people tire on long stretches without a real break."). It carries the research grades (science A to C, signal direct or proxy) and a confidence word. **Never**: a diagnosis or condition name, "stress" as something measured, body numbers (bpm, ms, HRV, resting heart rate, scores), sleep stages or "restless", predictions about the person ("you are tired", "you will do worse"), causes ("because you drank"), treatment or substance advice, comparison with other people, guilt or streak pressure. Sleep advice leads with the plan, never a verdict on the night. A test runs every template against this list. |

### Did it help? (R §7)

| # | Requirement |
|---|---|
| F24 | **Every offer is checked.** A check records an exposure with its primary outcome fixed in advance (F7 to F16). It starts when you press **Try it** (or run its command) for settings and experiments; for the two kinds whose design decides by lot whether to show at all (SC-03 held-back nudges, SC-20 randomised days), it starts at each eligible moment, when the lot is drawn and logged (`shown` or `heldBack`), before any Try it. The design is the research's, best first: **alternating weeks** (ABAB over 4 weeks) for settings you can switch, such as block length, with a 1 to 2 day wash-out at each switch for sleep-related changes; **randomised days** (by lot, at least 10 days per arm) for day-level suggestions (SC-20); **held-back nudges** (1 in 3 eligible moments recorded but not shown, **O3**) for the break nudge; **before / after** (at least 3 weeks each side, reported as weaker evidence) when nothing else fits. Lots and week orders are seeded from the experiment's id, so they are the same on every run. One experiment at a time; `krnl coach experiment stop` ends it. |
| F25 | **Following.** Every check reports adherence (blocks at the new length, the break taken, the time set) beside the result; a change you did not follow is never counted as a success. Days in a crunch period are left out or marked; weekdays are compared with weekdays. |
| F26 | **The verdict** (R §7.4). The effect is the difference in the primary outcome between the arms, with an interval from a seeded bootstrap (2,000 resamples), or an exact permutation when there are 20 units or fewer. **Helped** needs the interval to exclude zero *and* the effect to pass the kind's practical threshold (e.g. 10 points of finished share, 30 minutes of sleep); **seemed worse** the reverse; otherwise **no clear difference**. Until there is enough data: "Still collecting (9 of 14 days)". In words: "Over 4 weeks, with 35-minute blocks you finished 8 of 10 blocks, with 25-minute blocks 6 of 10. Keep 35?" The verdict is written once to the log. |
| F27 | **What a verdict does.** Helped: the setting stays and the suggestion retires. No clear difference: the suggestion goes quiet for 90 days. Seemed worse: it is offered back the other way once ("Go back to 25-minute blocks?"), or retired. |

### Memory, output, one voice

| # | Requirement |
|---|---|
| F28 | **Its memory.** `<boardDir>/coach/log.jsonl`, append-only (zod, `v: 1`, `id`, `at`): `shown`, `acted` (`tried`, `notNow`, `dontSuggest`), `unmuted`, `exposure`, `experiment.started` / `switch` / `stopped`, `verdict`, `config.seen`, `revertDue` / `reverted`, `heldBack`, `dayOff`, `crunch`, `healthForgotten`, `reset`. Each event says whether health fed it (`usesHealth`). The state is folded from it; baselines and candidates are derived on read, never stored as truth. **Who writes**: your answers come from the window (IPC `coach:act`) or `krnl coach` commands you type; `shown` only from the window and the timer, never from a CLI read (an assistant reading does not use up cooldowns); derived events (`exposure` by detection, `verdict`, `config.seen`, `experiment.switch`, `reverted`) are written by the coach service in the main process when due, with an id that hashes their content so writing twice is harmless; without the app, CLI reads compute them and write nothing. **Where**: it sits beside the open board like the time log (Decision 49 parked it in `boards/<id>/coach/`; **O11**). Since Decision 80 there is one plan: when the separate boards of an older version are combined, each merged board's coach log joins the open one, event by event (a second run adds nothing), and the merged folders set aside in `boards/.merged-<day>/` are still reached by `krnl health forget`. Each worktree has its own (AGENTS.md rule 10). It is part of `krnl health export`, is never sent to the KRNL0 server with health-derived words in it (R §5.5; **O10**), and `krnl health forget` appends `healthForgotten` to the open board's coach log and to every parked board's (`boards/<id>/coach/log.jsonl`), since health is per person; the fold then drops the words and numbers of every earlier `usesHealth` event. |
| F29 | **The output object.** One pure function `coachOf(input: CoachInput): CoachOutput` (below) is the only thing the window, the timer, the CLI and the assistant read. Its suggestions are the shared `Suggestion` slot of the analytics CLI standard, so `krnl analytics brief` and `krnl health brief` carry them in `data.suggestions` unchanged. |
| F30 | **One voice.** The coach is the only part of KRNL0 that tells you to do something. The Health window's advice line (health F21, `adviceOf`) and the Now coach line (health F37) show the coach's suggestion or nothing; `adviceOf`'s break advice gives way to SC-03 (time on task, not the heart-rate climb; R audit A1, A2). Health findings stay descriptions in charts; `krnl health brief` prints the coach's suggestions under `## What to try` and no longer prints the findings' own suggestions. Whether the window's chart words change too ("calmest hours", "your body looks well rested", R audit A3, A4) is the owner's call (**O1**); suggestions always use the safe words. |
| F31 | **Effort summaries.** So that the watch clauses never re-read minute files, the health side keeps `<boardDir>/health/summaries.json` (per scored session: id, start, end, tag, load), rebuilt for the days a sync touched and deleted by `krnl health forget`. The coach reads it and `daily.json`, never minute files. |

### The terminal and the assistant

| # | Requirement |
|---|---|
| F32 | **CLI** (AGENTS.md rule 8; the analytics CLI standard's JSON envelope, flags and glossary). `krnl coach` (today's suggestion and any running check), `coach list [--all]` (`--all` adds every kind with why it is silent: history, threshold, cooldown, muted, quiet hours, budget, stale data), `coach why <id>` (its base, numbers, window and grades, each number with the command that prints it again), `coach explain [<id>\|<threshold>]` (every threshold and definition with its value and source, from the glossary the engine uses), `coach baselines` (F6), `coach history [--range N]` (what it offered, what you did, verdicts), `coach try <id>`, `coach dismiss <id> [--never]`, `coach unmute <id>`, `coach experiment status\|stop`, `coach nudges on\|off` (SC-03), `coach dayoff [date]`, `coach crunch on --until <date>\|off` (**O2**), `coach on\|off`, `coach reset --yes` (forgets the coach's memory, keeps your data), and `coach brief`, the assistant's entry (R §6.2: coverage, baselines, active and recent suggestions, silent ones and why, experiments, the 28-day day table from `krnl analytics series --by day`, tags, findings, and the rules the AI must follow). Every read takes `--json`. Writes go through the app when it runs and to the coach log otherwise; settings change only through their own commands (`krnl pomo config`, `krnl task …`, `krnl habit …`), never `board.json` (rule 5). |
| F33 | **The assistant asks once, here too** (health F17). When an AI assistant reads the coach and the user has not allowed health reads, the coach computes without sleep and effort (left out, not just hidden), drops every `usesHealth` event and baseline from `history`, `baselines`, `why` and `brief`, and says so once: `withheld: ['health']` and "Suggestions from your health data are hidden from the assistant until you allow it." It is not refused (exit 0): timer, task and habit data are not gated. Reads the user types are never gated. |
| F34 | **The AI proposes, the engine decides** (R §6). The assistant's prompt (`Codex/AGENTS.md`) and the krnl0 skill say: read `krnl coach brief`; explain in words; never compute a statistic from text; never present a pattern as a finding; stop coaching and show the support options when the user says they are not okay (R §5.3). Testing the AI's hypotheses (`coach test`: a permutation test and a false-discovery register, R §6.3) is SC-60, after v1. |

### Where it shows (words only; designed later)

| # | Requirement |
|---|---|
| F35 | **The timer** (for everyone, watch or not): one slim line under the face when a block ends or the timer is idle, with that day's suggestion ("Try 35-minute blocks for four weeks? · Try it · Not now"); the break nudge during a long stretch; and "Experiment, week 2 of 4: 35-minute blocks" while one runs. Nothing else on the face changes. |
| F36 | **Health and the task card.** Health Now and Today: the coach line is the coach's suggestion or nothing (F30). Health Patterns: "What the coach has suggested" (offered, tried, dismissed, off, with Turn back on) and the running check. The planning offer (SC-12) appears inline where a task's length is set (the add row's "how long?" chips, the task card), never as a pop-up. |
| F37 | **Its card.** Text, **Try it**, **Not now**, and a small menu with **Don't suggest this** and **Why?** (the base and research line in words; the evidence as a small chart). The same calm card for every kind; no other colour for sleep or overload. Drafts at Free 540 × 700, Station 430 × 474, short 430 × 300, wide 900 × 620 and the Pomo's sizes; the owner picks before code. |
| F38 | **Settings.** Coach on or off (on by default, **O5**), the break nudge on or off, the muted list with Turn back on, a day off today, a crunch period, and one line saying that some nudges are held back to check they help (if **O3** is yes). |
| F39 | **Tour.** The Timer tour (`pomo`) gains a step on the coach line under the face, the Health tour one on Patterns' "What the coach has suggested". Each makes sense with no suggestion showing ("When KRNL0 knows your days, an idea to try appears here"). |

### Coach v2 in the Health window (built 2026-12-11)

*Design: `.design/health/coach-v2.html` (owner, 2026-12-11: "build it"; it replaces coach-v1, rejected as "a small bubble at the bottom"). Owner on the box: "make it a fixed size and make sure the text inside it is not clipping." Supersedes the sketch in F35 to F38 for the Health window; the timer's own coach line (F35) waits for its own draft.*

| # | Requirement |
|---|---|
| F45 | **A Coach view.** A fourth view beside Now, Today and Patterns (`HealthView` `coach`; `krnl health window --view coach`). It needs no watch: it is the one view shown when Google Health is not connected. Four solid cards (Learned, Trying, Helped, Next result) switch the section below. **Today's idea** is the day's one suggestion with its headline, what it rests on, and Try it / Not now / Why?; a block-length idea shows the last 20 blocks as dots (finished, finished and went on past the bell, stopped early). With no idea: "Nothing new today" or "Getting to know your days (day N of 14)". |
| F46 | **What it learned** (`learnedOf`, `src/shared/coach/learned.ts`): up to five rules, each a comparison on your own data with two bars, its base ("Based on 38 blocks over 4 weeks") and how sure (Sure / Fairly sure / Checking, from a seeded permutation test): when your blocks run their course (windows with 10 blocks or more each, 10 points apart); your usual stretch against when a break is due (`breakRuleOf`); time taken against planned (5 tasks or more, 15 % off); blocks finished after nights of 7 hours or more against under 7 (watch; 5 days each); and a habit's new time while it is being tried. Never "best", never "stress". |
| F47 | **What it is trying, and what came of each idea.** Every check with its title: an ABAB experiment as four week columns (its length, focus in finished blocks a day, which week is now, the weeks to come hatched); before / after and lots as two bars; a finished check's verdict as a chip (Helped / No clear difference / Seemed worse) and its words. History lists each idea offered (from the log's `shown` events, which keep the headline), what you did (tried, not now, turned off) and what came of it. Wide windows (780 px and up) show Trying beside Learned / History. |
| F48 | **The coach service** (`src/main/coach/`, IPC `coach:get`): computes for the window's moment (open; in-block while a block runs, except in the Coach view, which is a natural moment of its own), writes the due events once (verdicts, `config.seen`, experiment weeks), runs due commands through the same `krnl` path as the terminal (`runSys`), and logs `shown` for what it returns, with the headline. The window answers through `krnl coach try|dismiss|rate` (sys:run), so the window and the CLI are one path. |
| F49 | **The time-on-task ring** beside the watch in Now: minutes since the last real break (`LiveSession.stretch`) against when one is due (`breakAfter`), lime up to it and coral past it, "on task" / "break due" inside. The watch's light still shows effort. |
| F50 | **The coach box in Now**, one fixed height in every state (72 px; 60 px at 520 px tall and under; 44 px at 360 and under), in this order: **break due** (SC-03; Take a break, Breathe), **rate the block** (a block of 10 minutes or more ended in the last 20 minutes and is not rated), **an idea** (the day's one; Try it, Not now), **an experiment's week** (its four weeks small; Open), **on track** (or "Getting to know your days"; Coach). Its words come in up to four lengths; the box shows the longest that fits, measured after every resize (`FitWords`), so no word is ever cut. Secondary buttons become icons at 500 px wide and under; at 360 px tall only the first line shows. |
| F51 | **The block rating**: three equal one-tap choices (Hard, Okay, Good) that fill with their colour, then "Thanks". `krnl coach rate hard|okay|good` (rule 8) logs `rated` for the block that just ended; once per block. Ratings are kept for later checks (O9: research §7.5); v1 checks do not use them yet. |
| F52 | **Narrow Station cells.** Four views fit the header down to 340 px: at 500 px wide and under Sync now moves to the device card (it is there already) and the tabs tighten; at 380 px and under the small header watch steps aside (the device button opens its card), the cards go two by two without icons, and the Coach panel's title gives way to its switch. |
| F53 | **Links with the rest of the app (audit 2026-12-12).** (1) The coach's log moves with its board on a board switch (`coach/` beside `board.json` and `timelog/`). (2) What is due (an experiment's weekly length, SC-20's revert) is done by the main process every 10 minutes, with no window asking; a due command's log event (`reverted`, `experiment.switch`) is written only after it worked, so a failure is tried again; SC-20's revert records the length the coach set (`revertDue.set`) and is skipped when the timer no longer has it (the user's own length stays). (3) "Extend" at the bell continues its block (the finished piece and the next of the same task with no gap): one block, finished, break not skipped (F3). (4) A task with "no set time" (`timeOpen`) is planned 0 in the time log and in today's open tasks (F4, SC-12, SC-14), as Analytics reads it. (5) Linked calendars (`calendarLinks`) are events, timing only: their titles are never read (Decision 73). (6) Health writes `health/summaries.json` (F31) whenever it scores sessions, rows outside the scored days kept; the running session's effort comes from Health's own score of it. (7) The break rule is one function (`recentBreakRule`: the last 10 working days, timers left over 4 h out) for Health and the coach. (8) Span tags come from one rule (`makeTagResolver`, now in `shared/tags/resolver.ts`) for the running timer, logged spans, Health, the coach and Analytics. (9) A task switch during a pause stays one coach block (a retag, F3) and two Health rows (F70, one per task); their minutes agree. (10) Until the away question is answered, the running session counts from the return, not the unseen hours. |

## Non-Functional Requirements

| # | Requirement |
|---|---|
| NF1 | **Pure and shared.** All logic lives in `src/shared/coach/` with no fs, no Electron, no React: `types.ts`, `days.ts` (spans, plans, ticks and nights into blocks, stretches and day rows, F2 to F5), `baselines.ts` (F6), `kinds/sc-03.ts` and so on (one file per kind: trigger, history, silence, words), `rules.ts` (F17 to F22), `words.ts` (templates and the never-list check, F23), `checks.ts` (F24 to F27), `log.ts` (schema and fold, F28), `brief.ts`. File loading is in `src/main/coach/` (shared by IPC and `src/sys/commands/coach.ts`, like `src/main/health/report.ts`). The renderer never writes coach files. |
| NF2 | **Fast.** `coachOf` over a year of spans (about 12 a day), plans, habits, 365 nights and the coach log: under 15 ms on the owner's laptop, never over 50 ms, checked by a test on a synthetic year (budget × 2 on CI). A 2,000-resample bootstrap of a 28-day check is part of that budget. Reading the files is separate and under 30 ms. The coach never reads health minute files and never scores sessions (F31). |
| NF3 | **Incremental where it matters.** Day rows are built once per closed day and kept in memory in the main process; a new span rebuilds only its day; an edit, retag, deletion or `history.cleared` rebuilds from scratch (cheap by NF2). While a block runs, only SC-03 is evaluated each minute: under 1 ms. Results are cached on the inputs' change times and the minute (like `health:data`). |
| NF4 | **Deterministic.** `now` and the local day and hour functions come in through `CoachInput`; every random draw (lots, week order, held-back moments, bootstrap) comes from a generator seeded by the experiment's or the moment's id. The same input gives byte-identical output. |
| NF5 | **Local.** Coach data stays in the board folder; nothing goes anywhere except what an allowed assistant reads (F33). |
| NF6 | **Every threshold in one place.** Each threshold and minimum lives in `COACH_PARAMS` with its value and source (`R SC-03`, `R §4.1`, or `product default`), registered in the shared glossary (`src/shared/insight/glossary.ts`, analytics CLI standard), so `krnl coach explain` prints the same constants the engine uses and following the research means changing one file. |
| NF7 | **Explainable.** Every suggestion's `details` holds every input of its decision (values, `n`, window, threshold), so `coach why` shows the whole reasoning; `evidence` holds the numbers its words quote, each with the command that prints it again. |
| NF8 | TypeScript strict, no `any`; every F# has a test; the log schema tolerates unknown event types and skips bad lines. |

## The output object

```ts
// src/shared/coach/types.ts: what the window, the timer, the CLI and the assistant read.

/** Research catalogue ids (study-coach-science.md §4), stable across the engine, the CLI and the AI. */
export type CoachKind =
  | 'SC-03' | 'SC-12' | 'SC-14' | 'SC-50' | 'SC-41' | 'SC-40' | 'SC-23'   // phase A
  | 'SC-20' | 'SC-21' | 'SC-10' | 'SC-02';                                // phase B
export type Confidence = 'low' | 'medium' | 'high';

/**
 * The shared suggestion slot of the analytics CLI standard (analytics-cli.md):
 * `krnl analytics brief` and `krnl health brief` carry `data.suggestions: Suggestion[]`.
 */
export interface Suggestion {
  id: string;                         // `${kind}:${paramKey}:${ymd}`, stable while it stands
  source: 'coach';
  kind: string;                       // a CoachKind
  text: string;                       // what was seen, then the offer
  why: string;                        // its base and its research line
  evidence: Array<{ metric: string; value: number | string; unit: string; n: number; range: { from: string; to: string }; command: string }>;
  confidence: Confidence;
  usesHealth: boolean;
  createdAt: string;
  status?: 'new' | 'accepted' | 'dismissed' | 'expired';
  actions?: Array<{ label: string; command: string }>;   // "Try it" and what it runs
}

export interface CoachSuggestion extends Suggestion {
  kind: CoachKind;
  name: string;                       // "A break after a long stretch"
  /** Research grades (R §0). */
  grades: { science: 'A' | 'B' | 'C'; signal: 'direct' | 'proxy' };
  moment: 'in-block' | 'block-end' | 'idle' | 'morning' | 'inline';
  /** How Try it is checked (F24) and on what. */
  check: { design: 'abab' | 'random-days' | 'held-back' | 'before-after'; outcome: string; threshold: number; unit: string };
  /** Every input of the decision (F7 to F16, NF7). */
  details: Record<string, unknown>;
  expiresAt: string;
  revertsAt?: string;                 // SC-20's shorter blocks for today
  offeredBack?: boolean;              // F27: after "seemed worse"
}

export interface CoachCheckView {
  id: string;
  kind: CoachKind;
  design: 'abab' | 'random-days' | 'held-back' | 'before-after';
  /** "35-minute blocks" against "25-minute blocks". */
  arms: { a: string; b: string };
  /** Today's arm, or null when the design has none (before / after). */
  today: 'a' | 'b' | null;
  progress: { have: number; need: number; unit: 'days' | 'blocks' | 'moments' };
  /** Share followed, 0–1 (F25). */
  adherence: number | null;
  status: 'running' | 'done' | 'stopped';
  verdict?: { result: 'helped' | 'unclear' | 'worse'; words: string; effect: number; interval: [number, number]; unit: string };
}

export interface CoachOutput {
  v: 1;
  generatedAt: string;
  status: 'learning' | 'ready' | 'off';
  tier: 'timer' | 'watch';
  demo: boolean;
  /** F33: left out because the reader may not see it. */
  withheld: Array<'health'>;
  /** F17: "Still getting to know your days" (day 9 of 14). */
  learning: { days: number; needDays: number; nights: number | null; needNights: number } | null;
  /** At most one proactive suggestion today, plus the break nudge while it applies (F18). */
  suggestions: CoachSuggestion[];
  /** Only with `coach list --all`: every kind and why it is silent. */
  silent?: Array<{ kind: CoachKind; reason: 'history' | 'threshold' | 'cooldown' | 'muted' | 'quiet-hours' | 'budget' | 'stale' | 'day-off' | 'crunch' | 'experiment' | 'retired'; detail: string }>;
  /** Running, then the last 5 finished. */
  checks: CoachCheckView[];
  baselines: Array<{ id: string; label: string; value: number | string; unit: string; n: number; window: string; usesHealth: boolean }>;
  muted: CoachKind[];
}
```

## Thresholds and their sources

The research's thresholds are its own cautious starting values (R §4.1 rule 9), to be tuned with the coach's own evaluation (R §7.6). The values this design adds, which the research does not set:

| What | Value | Source |
|---|---|---|
| A pause that does not split a block | < 3 min | product default |
| A timer left running | work span > 4 h left out | product default |
| A working day | ≥ 30 min of work | product default |
| SC-20's shorter blocks | ⅔ of the setting, at least 20 min, today only | product default |
| SC-02's step | 10 min | product default (R: "one step") |
| SC-02's primary outcome | focus minutes in finished blocks per working day | proposed; R names finished share and focus minutes |
| Bootstrap | 2,000 resamples, seeded; exact permutation at ≤ 20 units | R §7.4 (method); product (counts) |
| Practical threshold per kind | finished share 10 points, sleep 30 min, planned ratio 0.15 | R §6.3 / §7.4 examples; per kind in `COACH_PARAMS` |

## Use Cases

- **UC-C1 First two weeks.** A new user records for 9 days. Nothing proactive appears; Patterns says "Still getting to know your days (9 of 14)".
- **UC-C2 A long stretch.** In Observe mode the user has worked 1 h 45 without a break, with no exam event. The timer shows "You have worked 1 h 45 without a real break. A 10-minute break away from the screen can make the next block easier. · Stop for a break".
- **UC-C3 Plans that run long.** The user gives a Writing task "30 min". Inline: "Your Writing tasks usually take about a third longer than you plan. Plan 40?" They press it.
- **UC-C4 Too much today.** At 08:30 the plan holds 7 hours of tasks beside 3 hours of classes; on such days the user does about 4. "Pick what can move to tomorrow?" opens the plan.
- **UC-C5 Another block length.** 25-minute blocks finish 90 % of the time and the break is skipped after most. When a block ends: "You almost always finish your 25-minute blocks and often skip the break to keep going. Try 35-minute blocks for four weeks, alternating?" Try it starts weeks A B A B; after four: "With 35-minute blocks you got about 20 more minutes of focus a day. Keep 35?"
- **UC-C6 A short night** (watch). The user slept 5 h 40. At the first open: "After a shorter night focus can slip even when you don't feel it. Put your hardest task early and keep blocks shorter today." Try it sets 25 for today; tomorrow the timer is back at 40.
- **UC-C7 Ask the assistant.** "How should I study this week?" The assistant runs `krnl coach brief --json`, explains in words and offers what the coach offers; it does not invent a pattern. Without the user's OK for health it gets the timer part and is told why.
- **UC-C8 Leave me alone.** The user presses Don't suggest this on SC-50. It never comes back until they turn it back on in "What the coach has suggested" or with `krnl coach unmute SC-50`.

## User Stories

- As a student, I want a nudge after a long stretch without a break, from my own timer, without needing a watch.
- As a student, I want KRNL0 to tell me my tasks take longer than I plan, at the moment I plan them.
- As a user, I want at most one suggestion a day, and never a sound or a pop-up.
- As a user, I want every suggestion to be something I can try and undo, and to be told afterwards, plainly, whether it helped me.
- As a user, I want the coach never to tell me what is wrong with me, that I slept "badly" or that I am stressed.
- As a user, I want to see every number behind a suggestion when I ask, and the assistant to see them too, with my OK for health data.

## Gherkin Scenarios (ATDD)

```gherkin
Feature: Clean history
  Scenario: F1 No watch, no watch kinds
    Given no Google Health connection
    Then the tier is "timer" and SC-20 and SC-21 are silent with reason "history"

  Scenario: F2 Manual spans are never stopped early
    Given a manual 10-minute span with a 25-minute setting
    Then it is not counted as stopped early

  Scenario: F2 An event ends a block
    Given a block that ended when a class started
    Then it is not counted as stopped early

  Scenario: F2 Demo writes nothing
    Given health demo data
    When the coach runs
    Then the output is marked demo and the coach log is unchanged

  Scenario: F3 A pause does not split a block
    Given work 09:00-09:20 and 09:22-09:45
    Then they are one block and one stretch of 45 minutes

  Scenario: F4 The length comes from the span
    Given a span.closed with targetMin 40 and the setting now 25
    Then that block's set length is 40

  Scenario: F5 Stopped early and a skipped break
    Given a 25-minute setting
    Then a block ending at 19 minutes is stopped early
    And a finished block followed by work within 2 minutes has its break skipped

  Scenario: F6 Baselines say their window
    When I run "krnl coach baselines"
    Then each value shows its n and its window, e.g. "usual stretch 52 min (10 working days)"

Feature: The suggestions
  Scenario: F7 A break after a long stretch
    Given my usual stretch is 50 minutes and I have worked 90 minutes without a 5-minute gap in Observe mode
    Then the break nudge shows once in this stretch with "krnl pomo stop"

  Scenario: F7 Always by 120 minutes, never in an exam
    Given my usual stretch is 150 minutes
    Then the nudge shows at 120 minutes
    But during a calendar event named "Exam" it stays silent

  Scenario: F7 Effort is never the reason alone
    Given a fresh reading of high effort for 30 minutes and a 40-minute stretch
    Then no break nudge shows

  Scenario: F8 Plans that run long
    Given 12 planned and completed tasks with a median actual / planned of 1.35
    When I give a task 30 minutes
    Then the task offers "Plan 40?" inline with "krnl task duration <task> 40"

  Scenario: F9 Too late to replan
    Given 7 hours planned against my usual 4 on such days
    When I first look at the day at 15:30
    Then SC-14 is silent

  Scenario: F10 A habit without a cue
    Given "Read 20 pages" has no time and was done on 2 of 7 days for 3 weeks
    Then "Set a time for it?" may show
    But a habit meeting its perWeek is silent

  Scenario: F11 No day off, silent in a crunch
    Given 14 days in a row with 2 hours or more of work
    Then "A full day off often makes the next week go better" may show
    But with a crunch period set it is silent

  Scenario: F12 Late-night work
    Given work ending after midnight on 4 of the last 7 days
    Then "You worked past midnight on 4 nights this week" may show

  Scenario: F13 A short night
    Given 14 nights of history and last night 5 h 40
    Then at the first open "Put your hardest task early and keep blocks shorter today" may show
    And no text says "you slept badly"

  Scenario: F13 A broken night is silent
    Given last night's record shows 2 h 30 in bed
    Then SC-20 is silent with reason "stale"

  Scenario: F14 A short week
    Given 5 of the last 7 nights under 7 hours and a mean of 6 h 30
    Then "You averaged 6 h 30 of sleep this week" may show

  Scenario: F15 Calm alone is never enough
    Given my calmest hours while working are the hours where I finish the fewest blocks
    Then it is not offered as good hours

  Scenario: F16 Longer blocks as an experiment
    Given 20 blocks at 25 minutes, 90 % finished, the break skipped after 60 % of them
    When a block ends
    Then "Try 35-minute blocks" is offered and Try it starts alternating weeks
    And no text claims a best length

Feature: Quiet rules
  Scenario: F17 Months of history count
    Given 60 days with recorded work before the coach existed
    Then the learning period is already over on the first day

  Scenario: F17 Learning period
    Given 9 days of use
    Then status is learning and nothing proactive shows

  Scenario: F18 One a day
    Given SC-14 and SC-50 are both eligible at the first look of the day
    Then only SC-14 shows today, by the research's order

  Scenario: F18 The planning offer is a reply
    Given SC-14 was shown this morning
    When I give a Writing task 30 minutes
    Then the SC-12 offer may still appear inline

  Scenario: F18a Only high is proactive
    Given SC-10's morning window beats the afternoon with p 0.03
    Then it is not offered, and Patterns may show it as something to watch

  Scenario: F18 The nudge does not use up the day
    Given SC-14 was shown this morning
    Then the break nudge may still show during a long stretch

  Scenario: F19 Fade
    Given I ignored 5 suggestions in a row
    Then at most one shows every 3 days for 2 weeks

  Scenario: F20 Quiet hours
    Given my usual sleep start is 23:30
    Then nothing proactive shows after 23:00 until I open the app tomorrow

  Scenario: F21 A day off
    When I run "krnl coach dayoff"
    Then nothing is suggested today

  Scenario: F22 Never interrupts
    When a suggestion appears
    Then no sound plays, no notification is sent, the focus does not move, and nothing shows during a tour

Feature: Words
  Scenario: F23 The never-list
    Then no template contains a condition name, "stress", bpm, ms, HRV, a sleep stage, "restless", "you are tired" or "you will do worse"

Feature: Did it help
  Scenario: F24 A lot before any Try it
    Given SC-20 is eligible this morning and the lot says hold back
    Then nothing is shown and a heldBack event is logged

  Scenario: F24 The same lots everywhere
    Given an experiment with id "x1"
    Then its weeks and lots are the same on every run

  Scenario: F25 Not followed is not a success
    Given the B weeks of a block-length experiment in which half the blocks used the old length
    Then the result shows adherence 50 % beside the effect

  Scenario: F26 Helped needs both
    Given an effect of 6 focus minutes a day with an interval of -2 to 14
    Then the verdict is "no clear difference"

  Scenario: F27 No clear difference means quiet
    Given a "no clear difference" verdict on SC-02
    Then SC-02 is silent for 90 days

Feature: Memory, output and one voice
  Scenario: F28 A CLI read is not "shown"
    When an assistant runs "krnl coach"
    Then no "shown" event is written

  Scenario: F28 Forget reaches the coach
    Given an SC-20 verdict in the coach log
    When I run "krnl health forget --yes"
    Then "krnl coach history" no longer shows its words or numbers

  Scenario: F29 One object for everyone
    Then the window, the timer, "krnl coach --json" and "krnl health brief --json" data.suggestions carry the same suggestion

  Scenario: F30 One voice
    Given the coach has nothing to suggest now
    Then the Health Now coach line is empty, not a climb-based break

  Scenario: F31 Never minute files
    When the coach runs with a watch
    Then it reads health/summaries.json and daily.json only

Feature: Terminal and assistant
  Scenario: F32 Why
    When I run "krnl coach why <id>"
    Then it lists its base, window, grades and each number with the command that prints it

  Scenario: F33 Health withheld
    Given the user has not allowed health reads
    When an assistant runs "krnl coach brief --json"
    Then withheld lists "health", no sleep or effort appears, and the exit code is 0

  Scenario: F34 The engine decides
    When the user asks the assistant "does running help my focus?"
    Then it says this is worth testing and does not state it as a finding

Feature: Where it shows
  Scenario: F35 The timer without a watch
    Given SC-02 is today's suggestion
    When a block ends
    Then a slim line under the face offers it with Try it and Not now

  Scenario: F36 Inline planning
    Given SC-12 applies
    Then it appears beside the task's length, never as a pop-up

  Scenario: F38 The nudge can be turned off
    When I run "krnl coach nudges off"
    Then no break nudge shows and other suggestions are unchanged

  Scenario: F39 Tour without suggestions
    Given the coach is still learning
    When the Timer tour reaches the coach step
    Then it explains where ideas to try will appear

Feature: Coach v2 in the Health window
  Scenario: F45 Coach without a watch
    Given Google Health is not connected
    When I open Health and choose Coach
    Then I see what the coach learned, what it is trying and what came of each idea

  Scenario: F50 One height in every state
    Given the Now view at 540x700, 430x474, 900x620 and 430x300, dark and light
    When the box shows a break, a rating, an idea, an experiment or nothing new
    Then the box keeps one height for that size and no word in it is cut off

  Scenario: F51 One tap
    Given a 25-minute block ended four minutes ago
    When I press Good
    Then it fills lime, says Thanks, and the coach log holds one rating for that block

Feature: Speed
  Scenario: NF2 A year in under 50 ms
    Given a synthetic year of spans, plans, habits and nights
    When coachOf runs, including a 28-day bootstrap
    Then it finishes in under 50 ms
```

## Open questions for the owner

**First, a conflict with the Health window you approved on 2026-12-11.** The research audit (R §3, A1 to A4) and F30 change three things in it: the climb-based "break here" and Break after (a rise is not tiredness: keep the chart, say "your effort usually rises after about X min", and let breaks come from time on task, SC-03); "Best hours" as the calmest hours (calm is not good: call them "calmest hours", or base best hours on finished blocks, SC-10); and the verdict "A good day for deep work" (night HRV does not predict thinking: "Your body looks well rested"). **O1: change the window's words too, or only the coach's?** (research Q6) **Decided (owner, 2026-12-11): yes, the window follows the research** (done on `TMD/health-biometrics-study-b0004d`: break advice from time on task, "calmest hours", no "good day for deep work", one effort word set: calm, steady, high, very high).

O2 to O7 take the research's recommended answer (owner, 2026-12-11: "go").

**Blocks phase A:**
- **O2** A crunch flag and a day-off mark (research Q2): new and small, needed by SC-41/40 and F21. **Decided (default): yes.** Both live in the coach log (`dayOff`, `crunch` events), not on the board: `krnl coach dayoff [date]`, `krnl coach crunch on --until <date>|off`.
- **O3** Held-back lots (research Q3): hold back 1 in 3 break nudges, and SC-20 on half its eligible days, at random to check they help, said in settings? **Decided (default): yes** (R §7.2.3), with the line in settings.
- **O4** People without a watch see the coach on the timer and inline on tasks (F35, F36). Anywhere else, such as the Analytics Summary? **Decided (default): no**; the timer, the task's length, and the Health window (Now, Today, Patterns), plus `krnl coach` and both briefs.
- **O5** Coach on by default (quiet, one a day), or off until turned on? **Decided (default): on**, under the quiet rules (R §4.1).
- **O6** Build phase A (six no-watch kinds) first, then phase B? **Decided (default): phase A first** (R §4.10). The engine carries all ten kinds; phase B kinds stay silent without their data (sleep, 20 blocks at one length).

**Can wait:**
- **O7** May the timer write the block's set length (`targetMin`) into the time log? An extra field older apps ignore; it makes block-length checks exact from day one (needed by SC-02, phase B). **Decided (default): yes** (R §1: block outcomes need the length set at the time). `targetMin` is optional on `span.closed` and on the Pomo history record.
- **O8** May **Try it** change a setting in one click (SC-02's weeks, SC-20 for today) and put it back by itself?
- **O9** The one-tap "How did that block go?" (research Q1, R §7.5): the research calls it the single biggest improvement. Add it?
- **O10** Should the coach's memory follow you to your other devices? Proposed: no (it may hold health-derived words; R §5.5). The timer setting itself syncs, so an experiment changes the timer on every device.
- **O11** Per board (like the time log it learns from) or per person (like health)? Proposed: per board.
- **O12** Its name in the app: "Coach", "Ideas to try", something else? The CLI is `krnl coach`.
- **O13** SC-42 (the check-in with the support card) is left for later; it needs your explicit OK and a review of its words and help lines (R §5). Research Q5 (help-line countries) comes with it. Research Q4 (Easy mode) no longer applies: Easy mode was retired (Decision 66).
