# Skill: Analytics + Event log (which read, when)

Use this when the user says something like:
- "How was my week?" / "How many tasks did I finish this month?"
- "What's my longest streak?" / "Why do I keep skipping the gym?"
- "When do I focus best?" / "Do my estimates hold?"
- "What did I do on Tuesday?"
- "What just happened?" / "Did the last command actually do anything?"

---

## Two surfaces

| Surface | Scope | Needs the window? | Use when… |
|---|---|---|---|
| `krnl analytics …` | Everything recorded: timer spans (time log), finished tasks, plans, habits, events | No | "How many?", "when?", "which?", patterns |
| `krnl log …` | Last 200 window events, cleared on reload | Yes (exit 2) | "Did that just work?" |

Trust analytics for history, the log only for what just happened.

---

## The read standard (Decision 74)

```
krnl analytics <read> [--range N | --from D --to D | --date D] [--compare] [--json | --csv] [--fields a,b] [--limit N] [--offset N]
```

- Ranges: `--range 30` = the last 30 days ending today. `--from`/`--to` take `YYYY-MM-DD`, `today`, `yesterday` or a weekday (`mon` = the last Monday). Defaults: 30 days for `brief`, `tasks`, `habits`, `tags`, `patterns`; 7 days for `sessions` and `series`; today for `timeline`.
- `--json` gives one object: `schema` (`krnl.read/1`), `range {from, to, days, tz}`, `data`, `units` (the unit of every number in `data`), `notes`, `more` (the next commands), `truncated` (`null`, or `{shown, total, next}`: run `next` only if you need the rest).
- Without `--json` you get a short text made from the same object.

| Read | Gives |
|---|---|
| `brief` | **Start here.** Focus and breaks with the change on the period before, tasks done/open/overdue, plan vs spent, every habit (done of due, streak), top tags, the weekday and hour with the most focus, calendar time, data quality, coach suggestions |
| `days` | One row per day: `focusMin, breakMin, sessions, firstFocusAt, lastFocusAt, longestSpanMin, tasksDone, plannedMin, plannedDoneShare, habitsDone, habitsDue, habitsMissed[], eventsMin, firstEventAt` |
| `sessions` | One row per timer span: start, minutes, task, tag, `session` (reached the timer length), `inPlan`, `indexInDay`, `minSinceLastBreak`, `eventsMinBefore`, `focusMinBefore`. `--kind break|all`, `--tag`, `--task` |
| `tasks` | Planned vs spent per task (`ratio` 1.5 = took half as long again), `dueOn`, `metDeadline`, `overdue`, deleted ones too. `--open`, `--done` |
| `habits` | Per habit: `due`, `done`, `rate`, `current`/`best` streak, done and due by weekday, `missed` dates. `--habit <name>` |
| `tags` | Focus and finished tasks per tag (one tag rule for every read) |
| `patterns` | Weekday, hour, weekday × hour grid and month for `--metric focusMin|tasksDone|habitsDone|sessions` |
| `series` | Rows joined on time across sources: `--by day|hour|span`, `--sources focus,breaks,tasks,plans,habits,events` (`linked` = the user's other calendars, only when needed) |
| `timeline` | Everything of up to 7 days in time order |
| `explain [x]` | What a number means, how it is made, its thresholds and store. `explain join` = how sources line up; `explain hypotheses` = how to talk about your own patterns |

---

## Pick the right read

| User asks | Run |
|---|---|
| "How was my week / month?" | `analytics brief --range 7` (or 30) |
| "How did the exam week go?" | `analytics brief --from 2026-12-01 --to 2026-12-07 --compare` |
| "How many tasks did I do today?" | `analytics days --range 1 --json` |
| "What's my longest streak?" / "How are my habits?" | `analytics habits` |
| "Why do I skip the gym?" | `analytics habits --habit gym`, then `series --by day` (see `patterns.md`) |
| "When do I focus best?" | `analytics patterns` |
| "Do my estimates hold?" | `analytics tasks` (the note gives the accuracy) |
| "Where did my time go?" | `analytics tags` |
| "What did I do on Tuesday?" | `analytics timeline --date tue` |
| "What does ×1.5 / load / streak mean?" | `analytics explain <word>` |
| "Did my pomo just complete?" | `log tail --limit 5 --json` (window open) |

---

## Things to say when they matter

1. **Focus is what the timer recorded**, not what was planned. A plan never started adds 0 focus.
2. **A session** is a span that reached the timer's length. A span stopped early is focus but not a session.
3. **Habit ticks have a date, no time.** Never say "you did it in the morning".
4. **Deleted and archived tasks still count** once they were finished.
5. **The log clears on reload.** For history use analytics.

## Anti-patterns

- Reading `board.json` or `timelog/` files yourself. The reads join them by fixed rules (`explain join`); you would get midnight, edits and tags wrong.
- Pulling a year of rows to answer a one-line question. Brief first, then `--fields` you need.
- Long JSON in a spoken reply. Say the number and what it means.
- Guessing what a field means. `analytics explain <field>`.
