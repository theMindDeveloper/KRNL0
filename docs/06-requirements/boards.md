# Boards (one plan, a board per place you think)

*ADR: [Decision 74](../03-architecture/decisions.md), which supersedes Decision 49 (separate boards).*

Your day is one thing, so the plan is shared: every board shows the same todo list, habits, calendar, timer, time log and analytics. A board is a place to work and think: its cards, notes, images, shapes, drawings and wires are its own.

- **Shared by every board:** Todo, Habits, Calendar, Clock, Timer, Terminal, Analytics and all their data.
- **A card shows where you put it:** a task card or habit card is on the board where it was made, at its spot there. It can also be shown on other boards, each with its own spot.
- **Only on this board:** notes, images, media, shapes, frames, drawings and the wires drawn on it.

In storage a board is a canvas inside the one `board.json` (`canvases`, `activeCanvasId`; [canvases.md](canvases.md)).

## Functional Requirements

| # | Requirement |
|---|---|
| F1 | The top bar has a board menu, in every mode and on the phone. It lists the boards, each with one fact ("6 cards · 3 notes", "empty"), the open one marked. |
| F2 | **New board** asks for a name (unique) and opens the new, empty board. |
| F3 | Opening a board shows it at once, without a reload. The windows (Todo, Calendar, Timer, …) stay as they are: they are the same on every board. |
| F4 | A task card or habit card made on a board is on that board (its home). A task added from the Todo list or the CLI gets its card on the board that is open. |
| F5 | **Show a card on another board.** A card's menu has *Show on board* with the boards it is not on; the card then appears there too, at the same spot it has here (the view is the same on every board). On each board it has its own spot: moving it on one board does not move it on another. Ticking, renaming or planning it changes the one task everywhere. |
| F6 | **Remove a card from a board.** On a board that is not its home, the card's menu has *Remove from this board*: the card goes from that board only; the task and its other cards stay. |
| F7 | **Show here.** A task in the Todo list whose card is not on the open board has *Show card here* in its menu (More); the card appears in the middle of the view. |
| F8 | **Wires belong to the board they are drawn on.** A wire drawn on a board shows only there, and only while both ends are on it. Wires from before this change show wherever both ends are. |
| F9 | A board can be renamed. A board can be deleted after an in-menu confirm, except the last one. Deleting removes its notes, images, shapes, drawings and wires. Tasks and habits are never deleted with a board: a card whose home was the deleted board moves its home to another board it is shown on, else to the first board. |
| F10 | **Older versions, once.** Boards from the separate-boards version are merged into one on first start: the open board stays as it is; each other board becomes a board with its own notes, images, drawings and wires, its task and habit cards on it, its tasks added to the shared Todo list, its habits to the shared habits (a habit with the same name joins the existing one, ticks combined), and its recorded time to the shared time log. A copy of everything as it was is kept first (`board.json.before-one-plan-<date>`, `boards/.merged-<date>/`). The app says so once. Running it twice adds nothing. |
| F11 | CLI: `board list [--json]`, `board new <name>`, `board switch <id\|name>`, `board rename <id\|name> <new name>`, `board delete <id\|name>`; `card show <task\|habit> [board]`, `card hide <task\|habit> [board]` (board: the open one when left out). Every other command works on the shared plan; new cards and free content land on the open board. |

## Non-Functional Requirements

| # | Requirement |
|---|---|
| NF1 | One `board.json`, one `timelog/`, one timer: nothing is swapped on disk when changing boards. |
| NF2 | A card's position on its home board stays in `position`; its spots on other boards are in `shownOn` (board id → x, y). Every reader that places nodes on the open board uses the shared helpers in `shared/canvas.ts`. |
| NF3 | The merge (F10) never deletes a file: merged board folders are moved to `boards/.merged-<date>/`. A board folder that cannot be read is left where it was and listed. |
| NF4 | Each worktree's `KRNL0_BOARD_DIR` holds its own boards (unchanged). |

## Use Cases

- **UC-B1:** A student makes a "Uni" board, adds "Linear algebra lecture" there and sketches the proof around its card. "Main" has the same task in its Todo list and calendar, but not the sketch.
- **UC-B2:** They want the lecture card on "Main" too: *Show on board → Main*. On Main they put it next to "Review chapter 3" and draw a wire between them; the wire stays on Main.
- **UC-B3:** The AI runs `board list`, `board new Thesis`, `card show "Review chapter 3" Thesis`.
- **UC-B4:** Someone updates from the separate-boards version with "Main" and "Uni": after the notice, both boards are there, and the Todo list holds the plans of both.

## User Stories

- As a student, I want one plan for my whole day, so that my study time and my other plans show up in the same calendar and analytics.
- As a student, I want a board per course, so that my notes and drawings for it don't clutter my desk.
- As a user, I want to put the same task on two boards, so that I can think about it in both places.

## Gherkin Scenarios (ATDD)

```gherkin
Feature: One plan, many boards

  Scenario: F4 — a card shows where it was made
    Given the boards "Main" and "Uni" and "Uni" is open
    When I add the task "Lecture"
    Then its card is on "Uni" and not on "Main"
    And "Main"'s Todo list has "Lecture"

  Scenario: F5 — show a card on another board
    Given the card "Lecture" on "Uni"
    When I show it on "Main" and move it there
    Then it is on both boards
    And its spot on "Uni" has not changed

  Scenario: F6 — remove a card from a board
    Given the card "Lecture" on "Uni" and shown on "Main"
    When I remove it from "Main"
    Then it is only on "Uni" and the task still exists

  Scenario: F8 — a wire stays where it was drawn
    Given the cards "A" and "B" on both boards
    When I draw a wire from "A" to "B" on "Uni"
    Then "Uni" shows the wire and "Main" does not

  Scenario: F9 — deleting a board keeps the tasks
    Given the card "Lecture" with its home on "Uni"
    When I delete "Uni"
    Then the task "Lecture" still exists and its card is on "Main"

  Scenario: F10 — separate boards become one plan
    Given the separate boards "Main" (2 tasks) and "Uni" (3 tasks, a note)
    When the app starts for the first time
    Then there are two boards and the Todo list has 5 tasks
    And "Uni" has its note and its 3 cards
    And copies of both boards as they were are kept
    And starting again changes nothing
```

Tests: `tests/unit/shared/canvasCards.test.ts` (the card rules), `tests/unit/main/boardsMerge.test.ts` (F10), `tests/unit/sys/boardCards.test.ts` (F11).

## Known limits

- Calendar-sync settings, Timer settings and window layouts of a merged board are not merged; the open board's are kept (the copies keep the others).
- A habit of a merged board keeps only its ticks when it joins a habit of the same name; its counts and rest days stay in the copy.
- The website still lists boards from `boards.json`; it shows the one plan.
- A board list pushed back by an older device can list a merged board again; the next start merges it again, which adds nothing.
