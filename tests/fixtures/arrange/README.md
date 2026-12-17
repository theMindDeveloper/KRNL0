# Evaluation set for `krnl arrange`

Twelve things a person says, the plan a good assistant makes of it, and what the picture must look like afterwards. Contract: `docs/06-requirements/canvas-arrange.md`.

`tests/unit/assistant/arrangeEval.test.ts` reads every `*.json` here. Without the engine it only checks the files themselves. As soon as `src/shared/arrange/index.ts` exists it also runs each case through the engine and looks at the result. The engine is called in one place there (`arrangeEngine.ts`).

| Field | Meaning |
|---|---|
| `id` | The file's name |
| `says`, `thinking`, `reply` | What the user says, why the plan is like this, what the assistant answers aloud |
| `run` | `plan`, `tidy`, or `none`: the right answer does not touch the canvas, only the assistant can get it wrong |
| `commands` | Everything the assistant runs, in order. `krnl arrange plan -` is the plan of this file |
| `start` | The board when the plan arrives, so after the other commands: `frames` (title, `at`, `size`, tasks), loose `tasks`, `notes`, `events`, `habits` |
| `plan` / `tidy` | What the engine gets. `tidy: {}` is `--all`; `topics: true` and `frames: []` are its options |
| `expect` | What must be true of the picture, see below |

`at` is measured from a point under the windows: their left edge, 80 below the lowest one.

| `expect` | True when |
|---|---|
| `frames` | These are all the frames on the board, no more |
| `notFrames` | None of these exists (the mistakes to fear) |
| `inFrame` | Exactly these cards are in that frame, wholly inside and in its list |
| `loose` | These tasks are in no frame |
| `bars` | These frames stand under each other: same left edge, same width, below the windows they pass under, room for one more card at the right end (a note may stand there) |
| `sameColumn` | Under each other, same left edge, even gaps |
| `leftToRight` | The first ends before the second begins |
| `centredOn` | The card stands at the middle height of these cards |
| `row` | One row, in this order: events by date, or tasks no line joins (they stand side by side, as named) |
| `wired` / `notWired` | A line from the first to the second / none between them, either way |
| `underHabits` | Habit cards below the Habits window, in one column, in this order |
| `notes` | A text in that frame holds these words |
| `unmoved` | Still where it was |
| `newTasks` | So many tasks were made; nothing was made twice |

Always checked: no card on a card, none on a window, no frame across another, no line running backwards inside a frame, and the engine's own `check` finds nothing.

Some numbers are this set's own, the contract gives none: gaps in a column equal to 2 px, "centred" within 24 px, "room for one more card" = 220 px, and in case 04 the note far to the right (3200 px) that no bar should reach. When only one of these fails, look at the picture first: the case may be wrong, not the engine.

To try an engine from another checkout: `ARRANGE_ENGINE=<path to its src/shared/arrange/index.ts> npx vitest run tests/unit/assistant/arrangeEval.test.ts`.

A new case is a new file. Names must differ within a case, because everything is found by its name.
