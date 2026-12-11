# Study coach: a local engine that learns your rhythm and suggests a few things

*ADR: [Decision 75](../03-architecture/decisions.md) (Proposed). Builds on [time-log.md](time-log.md) (the spans it learns from), [health-biometrics.md](health-biometrics.md) (effort, sleep and readiness, when a watch is connected), [pomo-node.md](pomo-node.md) (the timer it tunes), [analytics-plan-vs-actual.md](analytics-plan-vs-actual.md) and [one-time-events.md](one-time-events.md) (plans and events). Science: `docs/research/study-coach-science.md` (being written on branch `research-study-coach`); every threshold that needs it is marked ⟦R#⟧ and listed in [Science placeholders](#science-placeholders). Status: **design only, not built.** The window design comes later as real HTML drafts at the window's true sizes; the owner picks one before any UI code.*

KRNL0 already records how you work: every block, every break, its tag, the plan, and with a watch, how hard each block was on your body and how you slept. The study coach turns that history into **a few well-grounded suggestions**: a longer or shorter block, a break now, a better break length, when to do your hardest work, going easy after a bad night, stopping for the day, sleeping enough before a heavy day. It learns from **your own data only**, on your computer, and it checks afterwards whether a suggestion it made actually helped you.

**How it learns, in one paragraph.** Every finished block becomes one small record: how long it was meant to be, how long it ran, whether it was a good block (it ran its course and was not abandoned), what came after it, and with a watch, how hard it was. The coach keeps simple running counts over these records, with old weeks counting less than recent ones, so it follows you when your life changes. From the counts it estimates, for each choice (a block length, a break length, an hour of the day), how much good focus that choice gives you and how sure it is. It only speaks when one choice beats what you do now by a margin worth noticing **and** it is sure enough, at a moment when the advice is useful, and not too soon after it last spoke. When you follow a suggestion, it compares the weeks before and after on the same measure and says, in plain words, whether it looks like it helped. When two choices are too close to call, it can offer a short experiment: alternate them day by day for a week or two, then tell you which worked better for you.

**What it is not.** No machine-learning model, no cloud, no training run: counts, averages and a few textbook formulas that run in milliseconds and can explain every number. It is not medical advice and never claims a cause ("looks like it helped", never "this made you better"). It never interrupts: no sounds, no system notifications, no pop-ups.

## Inputs: every signal and where it lives

| Signal | Where it lives | What the coach takes from it | Tier |
|---|---|---|---|
| Work and break spans | Time log of the open board, `<boardDir>/timelog/YYYY-MM.jsonl` (per board, Decision 49), `span.closed` / `span.edited` / `span.retagged` / `span.deleted` / `history.cleared` (Decision 35), folded by `foldTimeLog` into `FoldedSpan` | Blocks, breaks, tags, tasks, time of day, minutes per day | Timer |
| Timer settings and mode | Pomo mother node state/config on the board: `PomoConfig.sessionMin`, `shortBreakMin`, `longBreakMin`, `longBreakEvery`, `mode` (`pomodoro` / `observe`); `PomoState.history[].completed` | The block length set at the time (see F4), whether a block reached its threshold | Timer |
| The running block | Pomo `PomoState` (`status`, `startedAt`, `sessionWorkSec`, `label`, `tag`, `activeTaskId`), passed by the renderer like `LiveSpanInput` (health F35) | Live suggestions (break now) | Timer |
| Plans | Time log `plan.set` / `plan.cleared`; task `scheduledFor`, `plannedMin`, `tag` | Today's planned work, which tasks are hard, free time inside your best hours | Timer |
| Finished tasks | Completion ledger `Board.completions` (`plannedMin`, `completedAt`, `tag`), time log `task.completed` | Estimate vs actual per kind of work (`analytics/estimates.ts`) | Timer |
| Events | Routine records (`Habit` with `kind: 'routine'`, one-time and repeating, Decision 62); calendar-sync mirror | Busy time (no suggestion places work over an event), heavy days ahead | Timer |
| Habits | `Habit.log` (local dates, no time of day) | Not used in v1 (see "Later") | – |
| Session effort | Health engine `SessionScore` (`load`, `bins`, `drift`, `recovery`), `climbAt` (health F11/F32) | Effort per block, the climb point, effort in the last 10 minutes | Watch |
| Sleep and readiness | `<boardDir>/health/daily.json` (`SleepNight`), `readinessFor` (health F10) | Last night, your sleep need, how ready you are today | Watch |
| Live effort | `LiveSession.now`, `dataAgeMin` (health F35) | Break now, when the reading is fresh enough | Watch |
| The coach's own memory | `<boardDir>/coach/log.jsonl` (F37) | What it said, what you did with it, experiments, verdicts | – |

**Three tiers.** The coach must be useful without a watch: the shared Google project serves 100 people for its whole life (Decision 73), so most users will have the timer only.

| Tier | Has | Suggestions it can make |
|---|---|---|
| **Timer** | Time log, plans, tasks, events | block length, break now (by time), break length, hardest work in your best hours (by how your blocks go), enough for today, experiments |
| **Sleep** | + nights from the watch | + go easy today, sleep before a heavy day |
| **Watch** | + effort per block and live | every suggestion uses effort too: block length weighs how hard the end of a block was, break now reacts to effort climbing, best hours and hardest work use effort |

## Functional Requirements

### Clean history

| # | Requirement |
|---|---|
| F1 | **Sources and tiers.** The coach reads the sources in the table above through one pure input object (`CoachInput`, F35). Each suggestion kind declares the tier it needs; a missing source turns off only what needs it. The output says which tier it ran at (`tier: 'timer' \| 'sleep' \| 'watch'`). |
| F2 | **Only real, clean history teaches it.** Spans come from the folded time log, so edits, retags, deletions and "Clear focus history" are already applied. Manual spans (`manual: true`) count for minutes per day and hours of the day but not for block length or breaks (their target and exact times are unknown). Work spans over 4 hours (a timer left running) are left out ⟦product default⟧. Demo health data (health F16) is never learned from: with demo data the coach computes a sandboxed answer marked `demo: true` and writes nothing to its log. Live effort is used only when its newest minute is at most 10 minutes old (`dataAgeMin`, ⟦R8⟧); otherwise live rules fall back to time. |
| F3 | **Blocks.** A block is one stretch of work: consecutive work spans on the same local day with gaps under 3 minutes between them (a pause, a quick retag) ⟦product default⟧. A block carries: start, minutes worked, minutes from start to end, dominant tag and task, target length (F4), mode, the break after it (minutes until the next block the same day, `null` when over 60 minutes or the last block of the day), the minutes of focus already done that day before it started, and with a watch its load, its load in the last 10 minutes, whether it crossed your climb point, and its recovery. Blocks under 10 minutes are "abandoned" when a break or nothing follows and still count as abandoned blocks of their target. Blocks on a go-easy day (F18) are left out of block length and break length (bad days would make short blocks look worse) and count only for go easy's own verdict; experiment days (F33) count normally, because their length was assigned by lot. |
| F4 | **The target length of a block.** What the timer was set to when the block ran, from (1) a new optional `targetMin` on `span.closed`, written by the Pomo when it closes a work span in pomodoro mode (additive, older entries and older apps simply lack it, no schema bump; **owner decision O1**), else (2) the Pomo history record with the same id (a `span.closed` is written from the Pomo history record and carries its id; `completed` tells whether it reached the threshold), else (3) the `sessionMin` the coach saw in force at that time (its log records `config.seen` whenever the setting changes, F37), else unknown. Observe-mode blocks have no target. Blocks with an unknown target count for hours, volume and breaks, not for block length. |
| F5 | **A good block.** In pomodoro mode: it ran at least 90 % of its target ⟦R5⟧ and was not abandoned. In observe mode: it ran at least 20 minutes ⟦R5⟧. Other outcomes kept per block: the break after it, whether the next block was good, and with a watch whether its last 10 minutes were very high (load ≥ 75, ⟦R7⟧). |

### Personal models

| # | Requirement |
|---|---|
| F6 | **Running counts that forget slowly.** Every model is a set of running counts over blocks (or days), each weighted `w = 0.5^(age in days / H)`, half-life `H` = 21 days ⟦R1⟧, so last week counts about twice as much as three weeks ago. Rates (a block was good) are a Beta count `a`, `b` started from your own overall rate with a weight of 4 blocks (`a0 = 4m`, `b0 = 4(1 − m)`, `m` = your decayed good-block rate over all blocks), so one lucky block never decides anything. Amounts (effort, minutes) are a weighted mean and variance. The effective amount of data is `n_eff = (Σw)² / Σw²`. Comparing two options uses the normal approximation of the difference of their means: `P(better) = Φ(Δ / sd)`. No randomness anywhere: the same input always gives the same output. |
| F7 | **Block length.** For each target length you have used (rounded to 5 minutes, 15 to 90 ⟦R4⟧): `p(L)` = chance a block of that length is good (F6), and **good focus per hour** `G(L) = 60 · p(L) · L / (L + B(L))`, where `B(L)` is your median break after blocks of that length (else your short-break setting). With a watch `G(L)` is multiplied by `1 − λ · h(L)`, `h(L)` the share of those blocks whose last 10 minutes were very high, `λ` = 0.5 ⟦R7⟧. An option needs `n_eff ≥ 6` ⟦R3⟧. The best length is the one with the highest `G`; it is suggested only per F14. In observe mode the same model runs on how long blocks actually lasted, and its answer is used only by break now (F15). **One length only** (the usual case: you always use 25): the evidence at that length decides. Its *run-over rate* (blocks that went 5 minutes or more past the target, Extend included, since F3 merges them) and its *early-stop rate* (blocks stopped under 90 % of the target): when either is above 30 % with `P ≥ 0.9` ⟦R4⟧, the coach proposes to **try** one step (10 minutes ⟦R4⟧) in that direction (F14). The try is then judged like any change (F30). |
| F8 | **Best hours.** Per hour of the local day (06 to 23): the decayed good-block rate of blocks starting in that hour (timer tier) and, with a watch, the average effort while working (`bestHoursOf`, health F31). An hour needs `n_eff ≥ 4` blocks ⟦R12⟧ (or 30 measured minutes for effort). The best window is the 2 to 3 hours with every hour known and the best average (highest good-block rate; with a watch, lowest effort among hours whose good-block rate is not below your average). Your hardest kind of work is F11's. |
| F9 | **Break length.** Breaks between two blocks on the same day, in bins under 3, 3 to 7, 8 to 12, 13 to 20 and 21 to 40 minutes ⟦R6⟧. Outcome: the next block was good; with a watch also its recovery. The best break is the shortest bin within 5 points of the best bin's rate ⟦R6⟧ (short breaks keep the day moving, so ties go to the shorter one). |
| F10 | **Sleep and readiness** (sleep tier). Next-day good-block rate and, with a watch, next-day effort by hours slept (the bins of health F34, 4 nights per bin ⟦R10⟧); your sleep need (the shortest bin within 6 % of the best, health F34); your usual sleep start (median over 28 nights); today's readiness (`readinessFor`). |
| F11 | **Kinds of work.** Per tag with `n_eff ≥ 4` blocks: good-block rate and, with a watch, average effort. The hardest kind of work is the one with the highest effort (watch) or the lowest good-block rate (timer), at least 10 points from your average ⟦R14⟧. |
| F12 | **How much a day holds.** The good-block rate by focus already done that day before the block started: 0 to 1 h, 1 to 2, 2 to 3, 3 to 4, 4 h or more. The day's limit is the first bin whose rate is below 50 % or 20 points under the first bin ⟦R13⟧, with `P ≥ 0.9` (F6). None found = no limit known. |
| F13 | **Still learning.** Before 15 work blocks of 10 minutes or more over 5 different days in the last 28 days ⟦R2⟧, the coach makes no suggestion and answers `status: 'learning'` with how far along it is ("Still learning your rhythm: 9 of 15 blocks"). Each kind has its own minimum on top (F7 to F12). |

### The suggestions (v1)

Each suggestion has a **kind**, a **moment** when it may appear, the **tier** it needs, a **trigger**, a **gain** (how much it is worth, 0 to 1, F23) and, where the app can do it in one step, an **action** that maps to an existing `krnl` command.

| # | Kind | Moment | Tier | Trigger | Gain | Action | Words (example) |
|---|---|---|---|---|---|---|---|
| F14 | `block.length` | When a block ends, the timer is idle, Patterns, brief | Timer | Pomodoro mode, and either (a) compare: best `L*` differs from the current setting by ≥ 5 min, `G(L*) − G(current) ≥ 3` good-focus minutes per hour ⟦R14⟧, `P(better) ≥ 0.9` ⟦R14⟧; or (b) try: the one-length rule of F7. A change is at most ±15 minutes from the current setting ⟦R4⟧; never over 90 ⟦R9⟧ | (a) `ΔG / 10`, at most 1; (b) `0.4` | `krnl pomo config --session L` | (a) "Try 40-minute blocks." Why: "Your 40-minute blocks ran their course 82 % of the time, your 25-minute ones 61 %. That is about 10 more minutes of focus an hour (31 blocks, last 3 weeks)." (b) "Your blocks often run past 25 minutes. Try 35?" Why: "14 of your last 20 blocks went on after the bell." |
| F15 | `break.now` | While a block runs, not before minute 20 ⟦R8⟧ | Timer (watch adds effort) | Observe mode past your best length (F7), or pomodoro mode extended past its target by 10 minutes ⟦R8⟧, or (watch, fresh reading) effort high or more for 10 minutes and above your usual session at this minute (`usualOf`) ⟦R8⟧, or past your climb point (health F32) | `0.5 + (minutes past the trigger) / 30`, at most 1 | `krnl pomo break` in pomodoro mode; `krnl pomo stop` in observe mode (it has no breaks, only Start and Stop) | "A break fits now." Why: "You have worked 52 minutes. Your blocks usually go best when you stop around 45." / "Your effort has been high for 10 minutes." With a watch the card also offers **Breathe** (health F41). |
| F16 | `break.length` | Timer idle, Patterns, brief | Timer | Your short-break setting is outside the best bin (F9); its rate beats the setting's bin by ≥ 8 points ⟦R6⟧ with `P ≥ 0.9` | `Δrate / 20` | `krnl pomo config --short B` | "Take 10-minute breaks." Why: "After breaks of 8 to 12 minutes your next block went well 80 % of the time; after under 3 minutes, 55 % (40 breaks)." |
| F17 | `hard.best` | Planning: the first look at the day, or up to 30 minutes before your best hours, if today has open work of your hardest kind (F11) not placed in them | Timer (watch sharpens it) | Best hours known (F8) and at least 45 free minutes inside them today (no event, no plan) | `0.6` | `krnl task schedule <task> --at <YYYY-MM-DDTHH:MM>` into the free slot | "Put 'Thesis chapter' at 09:00." Why: "Writing is your hardest work, and your blocks go best from 09:00 to 12:00." |
| F18 | `day.easy` | The first look at the day | Sleep | Readiness `strained`, or last night ≥ 60 minutes under your usual ⟦R11⟧, and your next-day rate after such nights is lower (F10) | `0.8` | Shorter blocks for today only: the coach runs `krnl pomo config --session S` and puts the old value back the next morning (`S` = ⅔ of your setting, at least 20 ⟦R11⟧) | "Go easy today: 25-minute blocks." Why: "You slept 5 h 40, an hour under your usual. After short nights your long blocks finish less often." |
| F19 | `day.enough` | When a block ends, after your day's limit (F12) | Timer | Focus today is past the limit and the last two blocks were not good, or (watch) the last block's effort was very high | `0.5` | None (Okay) | "You have done a lot today." Why: "After about 4 hours of focus your blocks rarely go well (2 of 9). Tomorrow's first block is usually a good one." |
| F20 | `sleep.tonight` | From 2 hours before your usual sleep start ⟦R10⟧, once | Sleep | Sleep need known (F10) and tomorrow is heavy: planned work ≥ your 75th-percentile day, or an event tagged exam-like ⟦R10⟧, or last night was short | `0.4`, `0.7` before a heavy day | None (Okay) | "Aim for 7 h+ tonight." Why: "Tomorrow has 4 h planned. After nights over 7 h your next day goes easier." |
| F21 | `experiment.offer` | Patterns, brief; never while a block runs | Timer | Two block (or break) lengths both have data (`n_eff ≥ 6`) but are too close to call (`0.3 < P(better) < 0.9`); or only your current length has data and a try (F7) was answered Not now, or a watch shows your climb is ≥ 15 minutes past your setting; no experiment in the last 30 days | `0.3` | `krnl coach experiment start block.length --a 25 --b 40` | "Not sure if 25 or 40 suits you better. Try both for 10 days?" |

| # | Requirement |
|---|---|
| F22 | **Words.** Every suggestion has a `text` (one short sentence, an instruction or an offer; the window's title) and a `why` (one or two sentences in plain words with the numbers that matter: minutes, times, counts, "82 %"). No bpm, ms, HRV, "load", p-values or "strained" in the window's words (health F22); those stay in `evidence` and `details` for the CLI and the assistant. Every number in `evidence` names the `krnl` command that prints it again (analytics CLI standard). Never a cause: "your blocks go best", "looks like it helped", never "because". A `confidence` word (`low`, `medium`, `high`, the health engine's `Confidence`) and `n` go with every suggestion. |

### Ranking

| # | Requirement |
|---|---|
| F23 | **Gates decide, the score ranks.** A candidate is *eligible* when its moment matches the surface (F24), its trigger holds (F14 to F21) and its own `P` reaches its gate (below); nothing else can keep an eligible suggestion out except the quiet rules (F25 to F28). Eligible candidates are ranked by `gain × certainty × trust × freshness`: `certainty` per kind as below; `trust` = 0.5 + the kind's helped rate (F31), 1.0 at first; `freshness = 0.5^(times this kind was dismissed in the last 30 days)`. Ties go in this order: break now, go easy, block length, hardest work, break length, enough for today, sleep tonight, experiment. Each kind's `P` and `certainty` are in the table below. The confidence word: `high` when `P ≥ 0.97` and `n_eff` ≥ twice the minimum, `medium` when `P ≥ 0.9` ⟦R14⟧; observations (break now) and experiment offers are `medium` by definition. Candidates under their gate are `low`: never in the window, listed by `coach list --all` with why. |

| Kind | Its `P` (gate) | `certainty` |
|---|---|---|
| block length | (a) `P(G(L*) > G(current))`; (b) `P(run-over or early-stop rate > 30 %)` (≥ 0.9) | `P` |
| break now | Pomodoro overrun and fresh effort are observations (no gate); observe mode: `P(blocks ended past this length were followed by worse blocks)` (≥ 0.9) | 1 for observations, else `P` |
| break length | `P(best bin's rate > the setting's bin)` (≥ 0.9) | `P` |
| hardest work | the smaller of `P(best hours beat your other hours)` and `P(the hardest kind differs from your average)` (≥ 0.9) | `P` |
| go easy | `P(next-day rate after such nights is lower)` (≥ 0.9) | `P` |
| enough for today | `P(the rate past your limit is lower)` (F12, ≥ 0.9) | `P` |
| sleep tonight | `P(next day is easier above your sleep need than below it)` (≥ 0.9) | `P` |
| experiment | none: it is offered *because* the answer is unclear | `1 − abs(2P − 1)` (highest at P = 0.5); 0.5 for one-length evidence |

| # | Requirement |
|---|---|
| F24 | **Surfaces and limits.** The output lists suggestions per surface: `now` (the running block: at most 1), `today` (at most 1), `patterns` (at most 2), `brief` (at most 2). Once shown, a suggestion stays for the rest of its moment while its `P` stays within 0.05 of its gate and its trigger holds ⟦product default⟧, so it does not flicker as numbers move. "Nothing to say" is a normal answer (`suggestions: []`). |

### Staying quiet

| # | Requirement |
|---|---|
| F25 | **Cooldowns and a daily cap.** After a suggestion is shown, its kind rests: block length and break length 7 days, hardest work, go easy, enough for today and sleep tonight 1 day, experiment 30 days ⟦R15⟧. Break now: at most 2 per block, 15 minutes apart. At most 3 different suggestions shown a day, all surfaces together (break now counts once per block) ⟦R15⟧. The same suggestion is shown at most once a day. |
| F26 | **Not now, and never again.** Every suggestion can be answered **Not now** (that kind's cooldown doubles, each time, for 30 days) or **Don't suggest this** (the kind is muted until unmuted in settings or with `krnl coach unmute <kind>`). Three Not now on one kind in 30 days quiet it for 30 days. Ignoring a suggestion is not an answer: it just rests. |
| F27 | **One lever at a time.** While a change you made (block length, break length) is being judged (F30), the coach does not suggest another change to the same setting, so the before-and-after means something. Its revert (F31) is the one exception. |
| F28 | **Never interrupts.** No sound, no system notification, no pop-up, nothing that takes the focus, nothing during a guided tour. A suggestion sits in its place (F42) and waits. Only break now may appear while a block runs. |

### Learning whether it helped

| # | Requirement |
|---|---|
| F29 | **Did you follow it?** A suggestion is followed when you press its action (or run it), or when what you do matches it within its window: block length, most of your next 5 blocks are within 5 minutes of `L`; break length, the median of your next 5 breaks is in the bin; hardest work, at least half of that day's hardest work fell in your best hours; go easy, that day's blocks averaged no more than the shorter length; break now, a break started within 10 minutes; enough for today, at most one more block that day. Followed suggestions start an evaluation (`exposure`). |
| F30 | **Before and after.** For a setting (block length, break length): the measure it promised (`G`, or the break rate) over the 21 days before against the time after, until 10 blocks over 5 days ⟦R16⟧, at most 28 days. For a day suggestion (hardest work, go easy, enough, sleep): days you followed it against comparable days you did not (strained mornings with and without shorter blocks), at least 5 of each ⟦R16⟧. The difference and `P(better)` as in F6. Verdict, written once to the log and never changed: **helped** (`P ≥ 0.9` and the difference is worth noticing, F14 to F20), **worse** (`P(worse) ≥ 0.9`), else **no clear difference**. In words: "Since you switched to 40-minute blocks, 78 % of them ran their course (61 % before). Looks like it helped." A one-line note says other things may have changed too (exam weeks, holidays). |
| F31 | **Trust, and going back.** Each kind keeps a count of its verdicts (Beta from 3 helped, 3 not); `trust` in F23 is 0.5 + its helped rate, so kinds that keep not helping you speak less. A **worse** verdict on a setting makes one `revert` suggestion of that kind ("Go back to 25-minute blocks?") that skips the cooldown once. |

### Experiments (n-of-1)

| # | Requirement |
|---|---|
| F32 | **Start.** An experiment compares two block lengths or two break lengths. It starts only with your yes: the offer's action, or `krnl coach experiment start <block.length\|break.length> --a X --b Y [--days N]` (N from 8 to 20, default 10 ⟦R16⟧). One experiment at a time; `krnl coach experiment stop` ends it. |
| F33 | **Schedule.** Days alternate between A and B in shuffled pairs (each pair is AB or BA), seeded from the experiment's id so it is the same on every run. Each morning the coach sets the timer to that day's value (`krnl pomo config`), and the timer and Now show "Experiment, day 3 of 10: 40-minute blocks". A day without work does not count and adds a day, up to twice the planned length. The day's value counts as followed only if most of that day's blocks used it. |
| F34 | **Result.** After the last day: the day measure (`G` per day) of A days against B days, with an exact randomization test over every possible A/B assignment of those days (at most 184,756 for 20 days, cached; deterministic). The result in words: "40-minute blocks gave you about 5 more minutes of focus an hour than 25 (10 days). Keep 40?" with **Keep 40** / **Keep 25**, or "No clear difference: keep the one you like." The result also feeds F7's counts like any other blocks. |

### Output, one voice, storage

| # | Requirement |
|---|---|
| F35 | **The output object.** One pure function `coachOf(input: CoachInput): CoachOutput` (shape below) is the only thing the window, the timer, the CLI and the assistant's brief read. Its suggestions are the shared `Suggestion` slot of the analytics CLI standard, so `krnl analytics brief` and `krnl health brief` carry them in `data.suggestions` unchanged. |
| F36 | **One voice.** The coach becomes the only part of KRNL0 that tells you to do something. The Health window's advice line (health F21, `adviceOf`) and the Now coach line (health F37) show the coach's suggestion for their surface; `adviceOf`'s rules move into the coach as break now, hardest work and block length. Health findings (`Finding.suggestion`) stay as descriptions; `krnl health brief` prints the coach's suggestions under `## What to try` and no longer prints the findings' own suggestions, so the window, the brief and `krnl coach` never disagree. |
| F37 | **Its memory.** `<boardDir>/coach/log.jsonl`, append-only, one event per line (zod, `v: 1`, `id`, `at`): `shown`, `acted` (`applied`, `notNow`, `mute`), `unmuted`, `followed`, `verdict`, `config.seen`, `experiment.started`, `experiment.day`, `experiment.stopped`, `experiment.result`, `revertDue` / `reverted` (go easy), `healthForgotten`, `reset`. Every event says whether health fed it (`usesHealth`). The coach's state is folded from it; everything else (models, candidates) is derived on read, never stored as truth. **Who writes.** User answers (`acted`, `unmuted`, experiment start and stop, `reset`) come from the window through IPC `coach:act` or from `krnl coach` commands the user runs. `shown` comes only from the window and the timer, never from a CLI read, so an assistant reading suggestions does not use up their cooldowns. Derived events (`followed`, `verdict`, `config.seen`, `experiment.day`, `experiment.result`, `revertDue`, `reverted`) are written by the coach service in the main process when the fold shows one is due and missing; their id is a hash of their content, so writing twice is harmless. Without the app, CLI reads compute them on the fly and write nothing. **Where.** The memory belongs to the board like the time log it learns from (Decision 49: parked in `boards/<id>/coach/` with the board; **owner decision O8**); each worktree has its own (`KRNL0_BOARD_DIR`, AGENTS.md rule 10). It is not sent to the KRNL0 server in v1 (**owner decision O4**). **Forget.** `krnl health forget` appends `healthForgotten`; the fold then drops the words and numbers of every earlier event marked `usesHealth` (it keeps only that something was shown, for cooldowns). |
| F38 | **Effort summaries.** So that months of history never re-read minute files, the health side keeps `<boardDir>/health/summaries.json`: per scored session, the fields the coach needs (`id`, start, end, tag, `load`, load in the last 10 minutes, the minute it crossed your climb, `recovery`). It is rebuilt for the days a sync touched, rebuilt in full when missing or when the baseline changes enough to matter, and deleted by `krnl health forget`. The coach reads it, never minute files. |

### The terminal and the assistant

| # | Requirement |
|---|---|
| F39 | **CLI** (AGENTS.md rule 8; the same JSON envelope, flags and glossary as the analytics CLI standard, `docs/06-requirements/analytics-cli.md` on the analytics-cli branch). `krnl coach` (the suggestions now, every surface), `coach list [--all] [--surface now\|today\|patterns]` (`--all` adds the candidates that did not make it, with why: gate, cooldown, muted, too unsure), `coach why <id>` (the evidence in numbers), `coach explain [<kind>\|<param>]` (every threshold and definition with its value and source, printed from the glossary the engine uses, NF7), `coach models` (your numbers: best length and its G, best hours, best break, day limit, sleep need, kinds of work, each with n and confidence), `coach history [--range N]` (what it said, what you did, verdicts), `coach apply <id>`, `coach dismiss <id> [--mute]`, `coach mute <kind>` / `unmute <kind>`, `coach experiment start\|status\|stop`, `coach on\|off`, `coach reset --yes` (forgets the log, keeps your data). Every read takes `--json` (bare JSON, `CoachOutput`). Writes go through the app when it runs and straight to the log otherwise (rule 5: never `board.json`; settings changes through `krnl pomo config`). |
| F40 | **The assistant asks once, here too** (health F17). When an AI assistant runs a coach read and the user has not allowed health reads, the coach runs at the timer tier only: sleep and effort are left out of the computation, not just hidden, so no word of it ("after short nights") reaches the assistant. The output carries `withheld: ['health']` and one line: "Suggestions from your health data are hidden from the assistant until you allow it." It is not refused (exit code 0): timer data is not gated. This is stricter than dropping the suggestions marked `usesHealth`: a timer-only suggestion is also computed without effort, so nothing about health shapes what the assistant sees. The same holds for `coach history`, `coach models`, `coach why` and the `verdicts` in the output: events and model fields marked `usesHealth` (sleep need, climb, effort-based best hours and hardest work, go easy and sleep verdicts) are left out of an assistant's read and counted in `withheld`. Reads the user types are never gated. |
| F41 | **The brief.** `krnl coach --json` is what the in-app assistant reads to answer "how should I study today?". `krnl health brief` and `krnl analytics show --view summary` point to it. The assistant prompt (`Codex/AGENTS.md`) and the krnl0 skill say when to use it. |

### Where it shows (words only; designed later)

| # | Requirement |
|---|---|
| F42 | **Its places.** (Sketch, to be designed as real HTML at the windows' true sizes: Free 540 × 700, Station 430 × 474, short 430 × 300, wide 900 × 620, and the Pomo's sizes; the owner picks before code.) **Health, Now**: the coach line under the chart is the `now` suggestion: its title, the action as a quiet filled button ("Take a break", "Breathe"), and Not now; the title opens a card over the window (health F40) with the why in words and a small chart of the evidence (your blocks by length, your breaks by length). With no block running, the `today` suggestion. **Health, Today**: the advice line is the `today` suggestion. **Health, Patterns**: a "For you" row of at most 2 suggestions, the running experiment ("day 3 of 10") and the last verdict ("Looks like it helped"). **Timer** (for everyone, watch or not): one slim line under the face when a block ends or the timer is idle ("Next block: 40 min? · Use · Not now"), and the break-now line while a block runs; nothing else changes on the face. **Settings**: Coach on or off, the muted kinds with Unmute. Never: a badge, a counter, a red dot. |
| F43 | **Off is off.** `coach off` (or the setting) hides every suggestion and stops experiments; the coach keeps learning silently so turning it on again does not start from zero. On by default (**owner decision O6**). |
| F44 | **Tour.** The Health tour (`health`) gains one step on the coach line and one on Patterns' "For you"; the Timer tour gains one on the coach line under the face. Each makes sense with no suggestion showing ("When KRNL0 has learned your rhythm, a suggestion appears here"). |

## Non-Functional Requirements

| # | Requirement |
|---|---|
| NF1 | **Pure and shared.** All logic lives in `src/shared/coach/` with no fs, no Electron, no React: `types.ts`, `blocks.ts` (spans to blocks, F3 to F5), `models.ts` (F6 to F12), `kinds/*.ts` (one file per kind, F14 to F21), `rank.ts` (F23 to F28), `outcome.ts` (F29 to F31), `experiment.ts` (F32 to F34), `log.ts` (schema and fold, F37), `brief.ts` (text). File loading is in `src/main/coach/` (shared by IPC and `src/sys/commands/coach.ts`, like `src/main/health/report.ts`). The renderer never writes coach files: actions go through IPC `coach:act` or `krnl coach`. |
| NF2 | **Fast.** `coachOf` over 365 days of blocks (about 12 spans a day), 365 effort summaries and the coach log runs in under 15 ms on the owner's laptop and never over 50 ms; a test with a synthetic year checks it (budget × 2 on CI). Reading the files is apart and under 30 ms for a year (time log months, `summaries.json`, `daily.json`, `coach/log.jsonl`). The coach never reads minute files and never scores sessions itself (F38). |
| NF3 | **Incremental where it matters.** Decayed counts scale by one factor as time passes (`w` is a power of 0.5), so adding a closed block is O(1): the main process keeps the models and adds blocks as spans close. Any edit, retag or deletion older than the newest block, or a `history.cleared`, rebuilds from scratch (cheap by NF2). While a block runs, only the live rules (break now) are evaluated each minute: under 1 ms. Results are cached on a key of the inputs' change times and the minute (like `health:data`). |
| NF4 | **Deterministic.** `now`, the local day and hour functions come in through `CoachInput` (as `HealthInput`). No `Math.random`; experiment schedules are seeded from their id. The same input gives byte-identical output. |
| NF5 | **Local.** Coach data stays in `<boardDir>/coach/`; nothing goes to the KRNL0 server or anywhere else except what an allowed assistant reads (F40). |
| NF6 | **Explainable.** Every suggestion's `details` holds every number its decision used (rates, counts, `n_eff`, `P`, the options compared), so `coach why` can show the whole reasoning; `evidence` holds the few numbers its words quote, each with its command. |
| NF7 | **Every threshold in one place.** All ⟦R#⟧ values and product defaults live in one `COACH_PARAMS` object, registered in the shared glossary (`src/shared/insight/glossary.ts`, analytics CLI standard) so `krnl coach explain` prints them from the same constants, with, for each, its value and its source (`product default`, `placeholder`, or `research: <section of study-coach-science.md>`). Changing a number never means hunting through code. |
| NF8 | TypeScript strict, no `any`; every F# has a test; the log schema tolerates unknown event types (newer app wrote them) and skips bad lines. |

## The output object

```ts
// src/shared/coach/types.ts — what the window, the timer, the CLI and the assistant read.
export type CoachKind =
  | 'block.length' | 'break.now' | 'break.length' | 'hard.best'
  | 'day.easy' | 'day.enough' | 'sleep.tonight' | 'experiment.offer';
export type CoachSurface = 'now' | 'today' | 'patterns' | 'brief';
export type CoachTier = 'timer' | 'sleep' | 'watch';
export type Confidence = 'low' | 'medium' | 'high';          // same words as health insights

/**
 * The shared suggestion slot of the analytics CLI standard (analytics-cli session,
 * `docs/06-requirements/analytics-cli.md` on its branch): `krnl analytics brief` and
 * `krnl health brief` carry `data.suggestions: Suggestion[]`, filled by the coach.
 * Copied here as drafted there; the coach produces exactly this shape.
 */
export interface Suggestion {
  /** Stable while the suggestion stands: `${kind}:${paramKey}:${ymd}`. */
  id: string;
  source: 'coach';
  kind: string;                       // a CoachKind
  /** One plain sentence, what to try: "Try 40-minute blocks." (the window's title) */
  text: string;
  /** What it rests on, in words, with the numbers that matter (no bpm, no "load"). */
  why: string;
  /** Every number shown, each reproducible by its command. */
  evidence: Array<{
    metric: string;                   // an id from the shared glossary (src/shared/insight/glossary.ts)
    value: number | string;
    unit: string;
    n: number;
    range: { from: string; to: string };
    command: string;                  // e.g. "krnl coach models --json"
  }>;
  confidence: Confidence;
  /** true = sleep or effort fed it; then it passes the assistant consent gate (F40). */
  usesHealth: boolean;
  createdAt: string;
  status?: 'new' | 'accepted' | 'dismissed' | 'expired';
  /** krnl commands that apply it (rule 8); the window sends the same through IPC coach:act; the AI asks the user first. */
  actions?: Array<{ label: string; command: string }>;
}

/** What the coach adds on top of the shared slot (the window and `coach why` use these). */
export interface CoachSuggestion extends Suggestion {
  kind: CoachKind;
  surfaces: CoachSurface[];
  /** 0–1 after gain × certainty × trust × freshness (F23). */
  score: number;
  /** Chance the change is better for you (F6). */
  pBetter: number;
  /** Blocks or days it rests on (effective). */
  n: number;
  /** The measure it promises to move, e.g. { metric: 'goodFocusPerHour', now: 24, then: 30, unit: 'min/h' }. */
  effect: { metric: string; now: number; then: number; unit: string };
  /** Every input of the decision (rates, n_eff, P, the options compared), for `coach why` (NF6). */
  details: Record<string, unknown>;
  sources: Array<'timer' | 'plans' | 'tasks' | 'events' | 'sleep' | 'effort'>;
  /** When it stops applying (end of the block, end of the day, the setting changed). */
  expiresAt: string;
  /** Set when the coach will put the old value back by itself (go easy). */
  revertsAt?: string;
  /** True for the one revert after a worse verdict (F31). */
  revert?: boolean;
}

export interface CoachExperimentView {
  id: string;
  kind: 'block.length' | 'break.length';
  a: number; b: number;
  day: number; days: number;
  /** Today's value, or null on a day without work yet. */
  today: number | null;
  status: 'running' | 'done' | 'stopped';
  /** When done: words and the numbers (F34). */
  result?: { title: string; better: 'a' | 'b' | 'none'; diff: number; p: number };
}

export interface CoachVerdictView {
  suggestionId: string;
  kind: CoachKind;
  verdict: 'helped' | 'worse' | 'unclear';
  /** "Since you switched to 40-minute blocks, 78 % of them ran their course (61 % before). Looks like it helped." */
  words: string;
  before: number; after: number; unit: string; n: number; at: string;
}

export interface CoachModelsView {
  blockLength: { current: number | null; best: number | null; options: Array<{ min: number; goodRate: number; goodFocusPerHour: number; n: number }> };
  bestHours: { from: string; to: string; basis: 'blocks' | 'effort' } | null;
  breakLength: { current: number | null; best: string | null; bins: Array<{ label: string; nextGoodRate: number; n: number }> };
  dayLimitMin: number | null;
  sleepNeedH: number | null;          // sleep tier
  hardestWork: { tag: string; basis: 'blocks' | 'effort' } | null;
  climbAtMin: number | null;          // watch tier
}

export interface CoachOutput {
  v: 1;
  generatedAt: string;
  status: 'learning' | 'ready' | 'off';
  tier: CoachTier;
  demo: boolean;
  /** F40: what was left out because the reader may not see it. */
  withheld: Array<'health'>;
  /** F13: "Still learning your rhythm: 9 of 15 blocks". */
  learning: { blocks: number; needBlocks: number; days: number; needDays: number } | null;
  /** Ranked, already limited per surface (F24). The window shows the first one for its surface. */
  suggestions: CoachSuggestion[];
  /** Only with `coach list --all`: the candidates that did not make it, and why. */
  passed?: Array<{ kind: CoachKind; reason: 'gate' | 'cooldown' | 'muted' | 'unsure' | 'lever-busy' | 'daily-cap' | 'moment'; detail: string }>;
  experiment: CoachExperimentView | null;
  /** Newest first, the last 5. */
  verdicts: CoachVerdictView[];
  models: CoachModelsView;
  muted: CoachKind[];
}
```

## Science placeholders

Every value below is a **provisional default** so the design is complete; the ones marked *research* wait for `docs/research/study-coach-science.md` (health-research session) and change in one place (NF7). Product defaults are design choices, not science.

| ⟦R#⟧ | What it decides | Provisional default | Source needed |
|---|---|---|---|
| R1 | How fast old weeks fade (half-life `H`) | 21 days | research (habit and rhythm stability) |
| R2 | History before any suggestion | 15 blocks over 5 days in 28 | research + product |
| R3 | Data per option compared | `n_eff ≥ 6` blocks | research (small-n reliability) |
| R4 | Block lengths considered, the largest step per change | 15 to 90 min, ±15 | research (Pomodoro vs self-paced breaks; Flowtime) |
| R5 | A good block | ≥ 90 % of target; observe ≥ 20 min | product, checked by research |
| R6 | Break bins, the margin for a better break | <3, 3–7, 8–12, 13–20, 21–40; 8 points; ties to shorter within 5 | research (micro-breaks, break length and vigour) |
| R7 | Weight of a very hard end of block `λ`; "very high" | 0.5; load ≥ 75 in the last 10 min | research (mental effort and heart rate) |
| R8 | Break now: earliest minute, overrun, effort trigger, freshness | minute 20; target + 10; high for 10 min above usual; data ≤ 10 min old | research (vigilance decrement, ultradian rhythm) |
| R9 | Longest block ever suggested | 90 min | research (ultradian cycles, sustained attention) |
| R10 | Sleep: nights per bin, need rule, evening lead, heavy day | 4 nights; within 6 %; 2 h before usual sleep; ≥ 75th-percentile planned day or exam-like event | research (sleep and next-day cognition; sleep hygiene timing) |
| R11 | Go easy: what counts as a short night, how much shorter | ≥ 60 min under usual or strained; ⅔ of the setting, at least 20 | research (sleep restriction and attention) |
| R12 | Hours: data per hour, lunch dip, chronotype | `n_eff ≥ 4` per hour | research (time-of-day effects, chronotype) |
| R13 | A day's limit | rate under 50 % or 20 points under the first hour | research (daily deliberate-practice limits) |
| R14 | Gates and the smallest change worth saying | `P ≥ 0.9`; high at `P ≥ 0.97`; ΔG ≥ 3 min/h; 10 points for hardest work | product + research (smallest worthwhile change) |
| R15 | How often it may speak | 3 a day; cooldowns as F25 | research (just-in-time adaptive interventions, alert fatigue, reactance) |
| R16 | Before-after and experiments: data needed, days per arm, carry-over | 10 blocks over 5 days; 8 to 20 days; no washout for block length | research (n-of-1 trial design) |

## Use Cases

- **UC-C1 First weeks.** A new user records blocks for a week. `krnl coach` and Patterns say "Still learning your rhythm: 9 of 15 blocks" and nothing else.
- **UC-C2 Longer blocks.** The user has only ever used 25-minute blocks, and 14 of the last 20 ran past the bell with Extend. A block ends and the timer shows "Your blocks often run past 25 minutes. Try 35? · Use · Not now". The user presses Use; the timer is set to 35. Weeks later, with data at 25 and 35, the comparison rule (F14 a) can suggest 40.
- **UC-C3 It looks like it helped.** Two weeks later, Patterns shows "Since you switched to 40-minute blocks, 78 % of them ran their course (61 % before). Looks like it helped."
- **UC-C4 Break now, no watch.** In Observe mode the user is 52 minutes into "Thesis". Their blocks go best when they stop around 45. The timer shows "A break fits now · Take a break".
- **UC-C5 Break now, with a watch.** Effort has been high for 10 minutes and above the usual curve at minute 35. Now's coach line: "Your effort has been high for 10 minutes · Take a break · Breathe".
- **UC-C6 A bad night.** The user slept 5 h 40. Today opens with "Go easy today: 25-minute blocks." They press it; tomorrow morning the timer is back at 40 by itself.
- **UC-C7 Hardest work first.** At 08:20, today has "Thesis chapter" (Writing, the hardest kind) unplanned and 09:00 to 12:00 free. Today shows "Put 'Thesis chapter' at 09:00 · Put it there".
- **UC-C8 An experiment.** 25 and 40 are too close to call. Patterns offers "Try both for 10 days?". The user says yes; each morning the timer is set for the day; after 10 working days: "40-minute blocks gave you about 5 more minutes of focus an hour. Keep 40?"
- **UC-C9 Ask the assistant.** "How should I study today?" The assistant runs `krnl coach --json` and `krnl coach models --json` and answers with the suggestions and the numbers. If the user has not allowed health reads, it gets timer-based advice only and is told why.
- **UC-C10 Leave me alone.** The user presses Don't suggest this on enough for today; it never comes back until they unmute it in settings or with `krnl coach unmute day.enough`.

## User Stories

- As a student, I want KRNL0 to tell me which block length works best for me, from my own history, so I stop guessing between 25 and 50 minutes.
- As a student without a fitness watch, I want useful suggestions from my timer alone.
- As a user, I want at most one suggestion at a time and never a sound or a pop-up, so the coach helps without nagging.
- As a user, I want to know whether a change it suggested actually helped me, in plain words.
- As a curious user, I want to try two options for a week or two and get a fair answer.
- As a user, I want to see every number behind a suggestion when I ask, and the assistant to see them too (only with my OK for health data).

## Gherkin Scenarios (ATDD)

```gherkin
Feature: Clean history
  Scenario: F1 Timer tier without a watch
    Given no Google Health connection
    When the coach runs
    Then its tier is "timer" and no suggestion uses sleep or effort

  Scenario: F2 Demo data teaches nothing
    Given health demo data is shown
    When the coach runs
    Then the output is marked demo and nothing is written to the coach log

  Scenario: F2 A forgotten timer is left out
    Given a 6-hour work span
    Then it is not a block for block length, hours or breaks

  Scenario: F3 Pauses do not split a block
    Given work 09:00-09:20 and 09:22-09:45 on the same day
    Then they are one block of 43 minutes worked

  Scenario: F4 The target comes from the span
    Given a span.closed with targetMin 40
    Then its block's target is 40 even if the setting is now 25

  Scenario: F5 A good block
    Given a 40-minute target and a block of 37 minutes
    Then it is a good block
    And a block of 8 minutes followed by a break is abandoned

Feature: Personal models
  Scenario: F6 Old weeks count less
    Given a good block today and a bad block 21 days ago
    Then today's block weighs twice as much as the old one

  Scenario: F6 Same input, same output
    When the coach runs twice on the same input
    Then both outputs are byte-identical

  Scenario: F7 Good focus per hour
    Given 25-minute blocks good 60 % with 5-minute breaks and 40-minute blocks good 80 % with 8-minute breaks
    Then G(25) is 30 and G(40) is 40 good-focus minutes per hour

  Scenario: F8 Best hours from blocks alone
    Given 30 days of blocks, the ones starting 09:00-11:00 good most often
    Then best hours are 09:00 to 12:00 on the basis of blocks

  Scenario: F9 Ties go to the shorter break
    Given next-block rates 78 % after 8-12 minutes and 80 % after 13-20 minutes
    Then the best break is 8 to 12 minutes

  Scenario: F10 Sleep need needs nights
    Given 3 nights under 6 hours
    Then that bin has no rate

  Scenario: F11 Hardest work
    Given Writing blocks good 50 % and the average 72 %
    Then Writing is the hardest kind of work on the basis of blocks

  Scenario: F12 A day's limit
    Given blocks good 80 % in the first hour of focus and 30 % after 4 hours
    Then the day's limit is 4 hours

  Scenario: F13 Still learning
    Given 9 blocks over 3 days
    Then the status is learning with 9 of 15 blocks and there are no suggestions

Feature: Suggestions
  Scenario: F14 Longer blocks
    Given the timer at 25 and G(40) beats G(25) by 6 with P 0.95
    When a block ends
    Then "Try 40-minute blocks." is shown with the action "krnl pomo config --session 40"

  Scenario: F14 One length only
    Given I have only used 25-minute blocks and 14 of the last 20 ran 5 minutes or more past the bell
    When a block ends
    Then "Your blocks often run past 25 minutes. Try 35?" is suggested

  Scenario: F14 Never a big jump
    Given the best length is 60 and the timer is at 25
    Then the suggestion is 40

  Scenario: F15 Break now never too early
    Given effort has been high since minute 5
    Then no break-now suggestion appears before minute 20

  Scenario: F15 Observe mode stops
    Given observe mode and 52 minutes into a block past my best length of 45
    Then break now offers "krnl pomo stop"

  Scenario: F15 Stale effort is not used
    Given the newest heart-rate minute is 25 minutes old
    Then break now uses time only

  Scenario: F16 Break length
    Given 40 breaks and the best bin 8-12 minutes beating the 5-minute setting by 25 points
    Then "Take 10-minute breaks." is suggested

  Scenario: F17 Hardest work into free best hours
    Given Writing is hardest, best hours 09:00-12:00 are free and "Thesis chapter" is open and unplanned
    When I first look at the day at 08:20
    Then "Put 'Thesis chapter' at 09:00." is suggested
    But when an event fills 09:00-12:00 nothing is suggested

  Scenario: F18 Go easy reverts itself
    Given last night was 70 minutes under my usual and the timer is at 40
    When I accept "Go easy today"
    Then the timer is at 25 today and back at 40 the next morning

  Scenario: F19 Enough for today
    Given a day's limit of 4 hours, 4 h 20 done and the last two blocks not good
    When a block ends
    Then "You have done a lot today." is shown with no action

  Scenario: F20 Sleep before a heavy day
    Given a sleep need of 7 h, my usual sleep at 23:30 and 4 h planned tomorrow
    Then from 21:30 "Aim for 7 h+ tonight." may show once

  Scenario: F21 Offer an experiment
    Given P(40 better than 25) is 0.6
    Then Patterns offers to try both, and never while a block runs

  Scenario: F22 Words, not readings
    Then no text or why contains bpm, ms, HRV, load or strained

Feature: Ranking and quiet
  Scenario: F23 Every kind can appear
    Given each kind's trigger holds and its P is exactly at its gate
    Then each kind is eligible and shown when no quiet rule stops it

  Scenario: F23 Kinds that do not help speak less
    Given block length suggestions had 0 helped verdicts out of 4
    Then their trust is below 1

  Scenario: F24 One at a time in Now
    Given three candidates for the now surface
    Then Now shows only the highest scored

  Scenario: F24 No flicker
    Given a suggestion shown with P 0.91 against a gate of 0.9
    When its P drops to 0.87 in the same moment
    Then it stays
    But at 0.84 it goes

  Scenario: F25 Daily cap
    Given 3 suggestions were shown today
    Then no new suggestion is shown until tomorrow

  Scenario: F26 Don't suggest this
    When I choose "Don't suggest this" on break length
    Then break length is muted until "krnl coach unmute break.length"

  Scenario: F27 One lever at a time
    Given I switched to 40-minute blocks 5 days ago and it is being judged
    Then no other block length is suggested

  Scenario: F28 Never interrupts
    When a suggestion appears
    Then no sound plays, no system notification is sent and focus does not move
    And nothing shows during a tour

Feature: Learning whether it helped
  Scenario: F29 Followed without pressing
    Given "Try 40-minute blocks" was shown
    When 4 of my next 5 blocks are set to 40 by hand
    Then it counts as followed

  Scenario: F30 Looks like it helped
    Given 61 % good blocks in the 21 days before and 78 % in 12 blocks after
    Then the verdict is helped and reads "Looks like it helped"
    And the verdict is written once and never changes

  Scenario: F31 Worse means one revert
    Given a worse verdict for 40-minute blocks after 25
    Then "Go back to 25-minute blocks?" is suggested despite the cooldown

Feature: Experiments
  Scenario: F32 Only with my yes
    Then no experiment starts without the offer's action or "krnl coach experiment start"

  Scenario: F33 The same schedule everywhere
    Given an experiment with id "x1" over 10 days
    Then its A/B days are the same on every run, in shuffled pairs

  Scenario: F34 A fair answer
    Given 10 working days, 5 at 25 and 5 at 40
    Then the result is computed over all 252 assignments and says which was better or "No clear difference"

Feature: Output and storage
  Scenario: F35 One object for everyone
    Then the window, the timer, "krnl coach --json" and the brief read the same CoachOutput
    And "krnl health brief --json" and "krnl analytics brief --json" carry the same suggestions in data.suggestions

  Scenario: F36 One voice
    Given the coach suggests a break
    Then Now's coach line and "krnl health brief" under "What to try" say the same thing

  Scenario: F37 A CLI read does not use up a suggestion
    When an assistant runs "krnl coach"
    Then no "shown" event is written

  Scenario: F37 Forget reaches the coach's memory
    Given a go-easy verdict in the coach log
    When I run "krnl health forget --yes"
    Then "krnl coach history" no longer shows its words or numbers

  Scenario: F38 Forget removes summaries
    When I run "krnl health forget --yes"
    Then health/summaries.json is gone and the coach falls back to the timer tier

Feature: The terminal and the assistant
  Scenario: F39 Why
    When I run "krnl coach why <id>"
    Then it lists every number the decision used

  Scenario: F40 Health withheld from the assistant
    Given the user has not allowed health reads
    When an assistant runs "krnl coach --json"
    Then the tier is "timer", withheld lists "health" and the exit code is 0
    And "krnl coach history --json" run by the assistant leaves out every event marked usesHealth

  Scenario: F41 The assistant's entry point
    When I ask the assistant "how should I study today?"
    Then it runs "krnl coach --json" and answers with the suggestions and their numbers

Feature: Where it shows
  Scenario: F42 The timer without a watch
    Given no watch and a block length suggestion
    When a block ends
    Then a slim line under the timer face offers it with Use and Not now

  Scenario: F43 Off is off
    When I run "krnl coach off"
    Then nothing is suggested anywhere and "krnl coach models" still shows my numbers

  Scenario: F44 Tour without suggestions
    Given the coach is still learning
    When the Health tour reaches the coach step
    Then it explains where suggestions will appear

Feature: Speed
  Scenario: NF2 A year in under 50 ms
    Given a synthetic year of blocks and effort summaries
    When coachOf runs
    Then it finishes in under 50 ms
```

## Later (not v1)

- **Estimates by kind of work** (`estimate.pad`): "Your Code tasks take ×1.5 your guess: plan 45 for this one" when a task is planned (data exists: `analytics/estimates.ts`).
- **Habits** (`habit.link`): "On days you tick Walk, your afternoon blocks go better" — needs a stricter test across many habits at once (false discoveries) and careful words; habits store dates only.
- **Start now**: "Your best hours start now and nothing is running." Risky as a nag; only if the owner wants it.
- **Weekday-specific best hours** and **long break after N blocks**.

## Open questions for the owner

- **O1** May the timer write the block's target length (`targetMin`) into the time log? It is an extra field older apps ignore, and it makes block-length learning exact from day one. Without it the coach relies on the timer's history and its own record of the setting.
- **O2** Where should people without a watch see the coach? Proposed: a slim line under the timer face. Also on the Analytics Summary?
- **O3** May **Use** change the timer setting in one click, and may an experiment set the timer each morning by itself?
- **O4** Should the coach's memory (what you dismissed, experiments) follow you to your other devices through the KRNL0 server, or stay on each computer like health data? Note: the timer setting itself syncs, so an experiment run on one computer also changes the timer on the others; kept local, only the computer that started it sets the timer each morning.
- **O5** A one-tap "How did that block go?" would make outcomes more accurate but asks you something after blocks. Proposed: no.
- **O6** Coach on by default (quiet, at most 3 a day), or off until turned on?
- **O7** Its name in the app: "Coach", "For you", or something else? The CLI is `krnl coach`.
- **O8** Should the coach learn per board (like the time log: each board its own rhythm and memory) or per person (like health: one rhythm across boards)? Proposed: per board, since its data is the board's time log.
- **O9** Habits are left out of v1 (they have a date but no time, and linking many habits to focus finds chance patterns). Want them in a later version ("On days you tick Walk, your afternoon blocks go better")?
