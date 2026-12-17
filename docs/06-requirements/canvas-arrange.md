# Arrange: cards placed so the canvas makes sense

The owner (2026-12-17): the assistant "adds nodes without actually having a spatial recognition about how to visualize them". "The AI knows where to draw the nodes and the engine draws them in a way that makes sense."

**The split.** The assistant says what belongs together and what comes after what. The engine alone decides where things go. Nobody, neither a person asking nor an assistant, ever has to think in coordinates.

## What a good canvas looks like (the owner's own board)

1. **Topics are bars.** A topic (a module, a project, an area) is a frame, wide and low. The bars stand under each other, same left edge, same width, so the board reads like a list of topics. Each keeps free room at its right end for what comes later, or for a note.
2. **Time runs left to right.** What comes after something stands to the right of it, never to the left or on top.
3. **At the same time means under each other.** Steps that can run in parallel share a column, evenly spaced, and the step that waits for them stands in the next column, centred on them. Wires do not cross where that can be avoided, and never run behind a card.
4. **Events in a row, by date**, in a frame of their own.
5. **Habit cards under the Habits window**, in a column, in the window's order.
6. **Nothing overlaps**: no card on a card, nothing on or under a window, nothing half out of its frame, no frame across another.
7. **A frame where it says something.** Two or more things of one topic get one. A single loose task does not. Not one frame per category just because categories exist.
8. **What a person placed stays** where it is. The engine fits new things around it. Only `tidy` moves existing cards, only where asked, and one undo brings everything back.

## Functional requirements

| # | Requirement |
|---|---|
| F1 | **One pure engine** (`src/shared/arrange/`), used by the app and by `krnl` alike: no React, no store, no file access. Input: the nodes and wires of one board, the windows where they are drawn (`spawnPlace.drawnMotherBoxes`), real card sizes (`boxOf`). Output: positions and frame sizes. Same input, same output. |
| F2 | **Steps** (a wired group of tasks) are laid out in columns by what they wait for, parallel ones stacked, order within a column chosen so wires cross as little as possible, a column centred on what it connects to. |
| F3 | **Bars.** Frames made or tidied by the engine share a left edge and a width, keep free room at the right, stand below the windows, and grow when something is added. |
| F4 | `krnl arrange show [--json]`: the board as an assistant can understand it: windows, frames (label, what is in them in reading order, by column), loose cards, habit cards, free room, and the problems (F7). In words, not only numbers. |
| F5 | `krnl arrange plan '<json>'` (or `--file <path>`, or `-` for stdin) `[--dry] [--json]`: makes and places a whole structure in one go. See the format below. Things that already exist (matched by id prefix or whole name) are used, not made twice. One undo step. |
| F6 | `krnl arrange tidy [<frame>...] [--all] [--topics] [--dry] [--json]`: lays out again what is there: the named frames, or the whole board. `--topics` also makes a frame for each kind of task that has two or more loose ones. Text, notes, pictures and drawings a person placed keep their place unless they would be covered. |
| F7 | `krnl arrange check [--json]`: the problems only, each with the cards it is about and the command that fixes it: overlap, under a window, out of its frame, step left of what it waits for, frames across each other, wire behind a card. Exit 0 when there are none. |
| F8 | `krnl task add "..." --frame <frame>` and `krnl arrange put <ref>... --frame <frame>`: into the next fitting place of that frame, which grows when it must. |
| F9 | **Every automatic spawn uses the engine**: `task addNext`, `task parallel`, `task subtask`, `task chain`, `habit pin`, a new task while one frame is clearly the place. |
| F10 | **In the app too**: right-click a frame, "Tidy up"; right-click the empty canvas, "Tidy up the board". The cards glide to their places; one undo. |

## `arrange plan` format

```json
{
  "topics": [
    {
      "title": "Software engineering",
      "color": "lilac",
      "note": "Exam on 12 February",
      "tasks": [
        { "text": "Read chapter 1", "min": 45, "kind": "Study" },
        { "text": "Read chapter 2", "min": 45 },
        { "text": "Summarise both", "min": 30, "after": ["Read chapter 1", "Read chapter 2"], "when": "2026-12-19T14:00" },
        { "ref": "a1b2", "after": ["Summarise both"] }
      ]
    }
  ],
  "events": { "title": "Events", "refs": ["KAS Semester project"] },
  "habits": ["Weight training", "Reading"]
}
```

- Only `topics[].title` and a task's `text` or `ref` are required. `topics` with the title of an existing frame adds to that frame.
- `after` names tasks in the same plan by their text, or existing ones by reference. No `after`: a step of its own, in the first column. A circle is refused with the names in it.
- `events.refs` and `habits` put the cards of existing events and habits on the canvas.
- `--dry` says in words what would be made and where, and changes nothing.

## Non-functional

| # | Requirement |
|---|---|
| NF1 | 300 cards and 400 wires in under 50 ms. |
| NF2 | Boards stay plain data: no new node kind, no schema change, older apps open the board. |
| NF3 | Easy mode: frames and cards work the same; no wires are made there by a tidy. |
