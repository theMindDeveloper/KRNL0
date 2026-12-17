# Skill: Plans and the timer

Use this when the user says something like:
- "Start the timer on this" / "I'm working on the spec now"
- "Change my pomodoro to 50/10"
- "I want a stopwatch, not pomodoros"
- "Make that a meeting" / "Make that a pomodoro"

---

## How it works

- **A task is one block of time.** It has a length and, if planned, a day and time. There are no kinds of task to switch between: `krnl task kind` only takes `event`, which every task is already, and the old "focus" kind is refused. Don't use it.
- **The timer is a window of its own.** It records what you do, and can be told which task that is. Starting, stopping or changing it never changes a task's plan.
- **It works one of two ways, for the whole board:** Observe (a stopwatch) or Pomodoro (sessions and breaks).

| The user wants | Command |
|---|---|
| A stopwatch | `krnl pomo config --mode observe` |
| Sessions and breaks | `krnl pomo config --mode pomodoro` |
| Other lengths | `krnl pomo config --session 50 --short 10 --long 20 --every 4` |
| Another face | `krnl pomo config --face lcd` |
| To see the settings | `krnl pomo config` |
| A longer or shorter task | `krnl task duration <ref> 90` |

Session and break lengths are one setting for the board, not one for each task.

---

## Work on a task

```bash
krnl task list --json                       # find it
krnl task pomo <ref>                        # the timer records for this task, and starts if it is idle
krnl pomo status                            # see that it runs
krnl pomo stop                              # done: the time is recorded
```

The timer runs already and only the task is missing: `krnl pomo tag <ref>`. `krnl pomo start` alone names no task. Something that is no task: `krnl pomo label "Reading papers"`.

---

## "Make that a meeting" / "Make that a pomodoro"

Neither is a switch on the task. Do what they mean:

- **"This is a meeting at 2":** the task keeps its block, give it the time: `krnl task schedule <ref> --at 2026-12-18T14:00 --duration 60`. Something new that just happens is an event: `krnl event add "Team meeting" --on 2026-12-18 --at 14:00 --for 60`.
- **"I want pomodoros for this":** set the timer to Pomodoro and start it on the task: `krnl pomo config --mode pomodoro`, then `krnl task pomo <ref>`. The whole board's timer works this way from then on, so say so.

---

## Reply templates

- "The timer is running on the spec."
- "Sessions are 50 minutes now, with 10-minute breaks."
- "It's a stopwatch now. Start it when you're ready."
- "The meeting is on your calendar at 2."
