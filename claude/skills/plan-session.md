# Skill: Plan a Work Session

Use this when the user says something like:
- "Plan a 2-hour deep-work block"
- "Set up a focus session for the thesis"
- "I want to work for 90 minutes then take a break"

---

## Steps

### 1. Parse the intent

Extract:
- **Duration** — total time requested (e.g., 2 hours = 120 minutes)
- **Label** — what the work is about (e.g., "thesis", "deep-work")
- **Break preference** — default: 25-min pomodoros with 5-min breaks
- **Linked habit** — if the user said "and mark <habit> done after each", note the habit name

### 2. Put it on the board: one card

A block of work is one task with its length, not a card per pomodoro and break. The timer does the sessions.

```bash
krnl arrange show                                          # does the thesis have a frame already?
krnl task add "Thesis deep work" --duration 120 --frame "Thesis"   # no such frame: leave --frame out
krnl task schedule "Thesis deep work" --at 2026-12-18T14:00        # only if they said when
```

If the user names parts with an order ("outline, then the introduction, then references"), those are real steps: one `krnl arrange plan` with `after`, as in [`canvas-layout.md`](canvas-layout.md).

### 3. Set the timer

```bash
krnl pomo config --mode pomodoro --session 25 --short 5 --long 15 --every 4
```

Pomodoro changes the timer for the whole board. If it is on Observe (a stopwatch) and the user asked only for "two hours", leave it there.

### 4. Start, if they want to start now

```bash
krnl task pomo "Thesis deep work"
```

This tags the timer with the task and starts it if it is idle.

### 5. (Optional) Mark the habit

```bash
krnl habit done "<habit name or id-prefix>"
```

Offer it for after the block. Nothing ticks by itself.

### 6. Reply

> "Two hours for the thesis, in four sessions of 25 minutes with breaks. The timer is running. Tell me when you're done and I tick 'deep work'."

---

## Notes

- The main windows (Timer, Todo, Habits) are always there; never create them.
- Lines between cards are drawn only. When one session ends, the timer goes on by its own settings; the next task does not start by itself.
- No name given? Use "Focus session".
- Keep the spoken reply under 3 sentences.
