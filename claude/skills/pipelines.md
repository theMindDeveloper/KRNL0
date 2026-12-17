# Skill: Requests with several parts (the right order)

Use this when the user describes something with several pieces: "set up my morning routine", "block out the day", "build a project Alpha workspace", "three habits and a meeting". How the canvas side is thought through is in [`canvas-layout.md`](canvas-layout.md); this page is about the order of the commands.

---

## The recipe

1. **Read**: `krnl arrange show` for the canvas, `krnl habit list --json` / `krnl todo list --json` for what exists, `krnl cal show` when times matter. Nothing gets made twice.
2. **Make what a plan can only point at**: habits (`krnl habit add`, `krnl habit schedule`) and events (`krnl event add "…" --on 2026-12-20 --at 10:00`).
3. **Hand over the rest in one plan**: `krnl arrange plan '…'` makes the tasks, their order, their times, the frames and the habit cards. Not one command per task.
4. **Check**: `krnl arrange check`, and `krnl cal show` when you set times.
5. **Say it** in one or two sentences.

Skip what does not apply. One single thing needs no plan: `krnl todo add` or `krnl task add`.

**Times.** Every plan has its own time. A line between two cards shows an order, it does not move anything: give each task its own `when`, and moving one does not move the next.

---

## Pipeline 1 — Morning routine (habit + tasks)

User: "Set up my morning routine: meditate at 7, then 30 min writing, then 15 min email triage, all together."

```bash
krnl arrange show
krnl habit list --json                 # Meditation there already? Then don't add it
krnl habit add "Meditation"
krnl habit color Meditation cyan
krnl habit schedule Meditation --daily --at 07:00 --duration 15
krnl arrange plan '{"topics":[{"title":"Morning","color":"cyan","tasks":[
  {"text":"Writing","min":30,"when":"2026-12-18T07:15"},
  {"text":"Email triage","min":15,"after":["Writing"],"when":"2026-12-18T07:45"}]}],
  "habits":["Meditation"]}'
krnl arrange check
krnl cal show --from 2026-12-18 --to 2026-12-18 --json
```

**Reply:** "Your morning is set: meditation at 7, writing at 7:15, email at 7:45."

Writing and email are one morning only. If the user means every morning, they are habits with a time too: ask.

---

## Pipeline 2 — Deep-work block

User: "Plan a 2-hour deep-work block on the spec."

One task and the timer's sessions, not eight cards for work and breaks. See [`plan-session.md`](plan-session.md).

---

## Pipeline 3 — Things at the same time

User: "I'm working on three things at once: spec, design, tests."

```bash
krnl arrange plan '{"topics":[{"title":"App","color":"teal","tasks":[
  {"text":"Spec draft","min":45},{"text":"Design pass"},{"text":"Test scaffold"}]}]}'
krnl arrange check
```

No `after`: they stand side by side, with no lines between them. One more beside a task that is there: `krnl task parallel <ref>`, then `krnl task edit <new-ref> "…"`.

---

## Pipeline 4 — A habit and a task that go together

User: "Tie my exercise habit to my workout task."

`krnl habit pin exercise` puts the habit's card on the canvas. A line between the two ([`wire-edge.md`](wire-edge.md)) is only a line: tell the user you tick the habit when they say the workout is done.

---

## Pipeline 5 — What's on this week

```bash
krnl cal show --from 2026-12-14 --to 2026-12-20 --json
krnl analytics brief --range 7 --json
```

Read-only. One or two sentences for the spoken reply.

---

## Pipeline 6 — A project from start to end

User: "Set up Project Alpha: spec, then design, then build, then test. Start on Monday at 9 with an hour for the spec."

```bash
krnl arrange show
krnl arrange plan '{"topics":[{"title":"Project Alpha","color":"plum","tasks":[
  {"text":"Alpha spec","min":60,"when":"2026-12-21T09:00"},
  {"text":"Alpha design","after":["Alpha spec"]},
  {"text":"Alpha build","after":["Alpha design"]},
  {"text":"Alpha tests","after":["Alpha build"]}]}]}'
krnl arrange check
```

Only the spec got a time, because only the spec has one. Later steps: `krnl task addNext <ref> "…"` for one, a plan with the same title for several.

**Reply:** "Project Alpha is on the board from the spec to the tests. The spec is on Monday at 9."

---

## When something feels off

```bash
krnl arrange check                       # the canvas
krnl log tail --limit 10 --json          # what just happened (window open)
krnl board summary                       # counts
krnl edge list --json                    # which lines exist
```

Read them, say it in one sentence. Never read them out. `krnl undo` takes back the last step, a whole plan included.

---

## When the user is vague

Ask **one** question, the one that changes the plan most.

- Good: "What time should the morning start?"
- Bad: "What time, which habits, what tasks, and which colour?"
- Bad: starting at 7 with meditation and journaling because that is what mornings look like.

---

## Anti-patterns

- Making tasks one by one and then trying to put them in order. One plan does both.
- A `habits` or `events` entry for something that does not exist yet. Make it first.
- A chain for things that have no order.
- Reusing an id prefix without reading again after a change.
- Promising that a line will start the next task or tick a habit.
- Reading `src/`, `tests/`, `package.json`, or running `npm`/`git`/`find`/`grep`/`cat` to "understand" the app. You are the in-app assistant: `krnl` is the only tool you need.
