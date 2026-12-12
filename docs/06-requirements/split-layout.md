# My layout, any way you like (split layout)

> **Narrowed by Decision 79 ([layout-maker.md](layout-maker.md), 2026-12-11):** two rows at most (a place in a row may be a stack), good per-window minimums instead of the 240 px floor (F6), the screen's edge adds a row only while a second row is free (F4), and the default and Reset are *Laptop* (F8). Everything else here stands.

*Issue [#317](https://github.com/theMindDeveloper/KRNL0/issues/317). Decision 70. Replaces the two-row My layout of [station-layouts.md](station-layouts.md) (Decisions 54, 58–60); Free canvas is unchanged.*

The owner (2026-12-03): "I want to make sure that the user can do the layout however he wants." And a new default: **the Calendar from the very top to the bottom**, with the Clock, the Timer and the Todos stacked on the left, so the Calendar has all the height and nothing looks cluttered (draft A, picked on the layout drafts canvas).

My layout becomes a **split layout**: the screen is split into columns or rows, and any part can be split again, as deep as needed. Each part holds one window. You build it by dragging a window onto another one: onto its **edge** to sit beside it (left, right, above, below), onto its **middle** to swap the two. Every divider resizes.

```
Default (draft A)               Draft B                         Draft C
┌───────┬───────────────┐       ┌────┬────┬───────────┐         ┌────┬────┬───────────┐
│ Clock │               │       │Timer│Clock│          │         │Clock│Todos│          │
├───────┤               │       ├────┴────┤ Calendar  │         ├────┤    │ Calendar  │
│ Timer │   Calendar    │       │  Todos  │           │         │Timer│    │           │
├───────┤               │       │         │           │         │    │    │           │
│ Todos │               │       └─────────┴───────────┘         └────┴────┴───────────┘
└───────┴───────────────┘
```

## Functional Requirements

| # | Requirement |
|---|---|
| F1 | **A tree of splits.** My layout is a tree: a split is a row (side by side) or a column (stacked) of two or more parts, each part is a window or another split, and each part has a share of its split (all shares add up to 100 %). Any arrangement of the Station's windows (Timer, Todos, Habits, Calendar, Clock, Analytics, Terminal, Canvas) can be made. |
| F2 | **Drag onto an edge: split there** (the common practice of VS Code's editor groups and browser tab docking; owner: "use the standard"). Picking a window up by its handle (as today) and holding it over another window, the pointer's place decides: within a quarter of the window's width or height from an edge (at least 44 px), that side; else the middle. No zones are drawn; a see-through preview in the accent colour fills exactly the area the carried window will take (that half of the window), with a short label ("Beside the Clock, left"). Letting go puts it there, taking half of that window's place. |
| F3 | **Drag onto the middle: swap.** Letting go over the middle swaps the two windows (each takes the other's place and size), as today. |
| F4 | **Drag onto the outer edge of the Station: a full-height or full-width part.** Holding a window near the Station's own left, right, top or bottom edge offers that whole side: letting go there makes the window a full-height column (left, right) or a full-width row (top, bottom) beside everything else. This is how the Calendar becomes "top to bottom". |
| F5 | **Nothing is left behind.** When a window moves out of a split, the split closes up: its neighbours share the freed space in their proportions, and a split left with one part is replaced by that part. No empty space, no empty split. |
| F6 | **Every divider resizes**, with the soft snap of today (a divider let go near another divider's line or its default spot clicks onto it). A window keeps at least 240 × 150 px; a divider stops there. |
| F7 | **Show and hide.** Hiding a window (the toolbar, `krnl window hide`) takes it out of the layout and its neighbours fill the space; the layout remembers where it was (its split and side). Showing it again puts it back there; if that place is gone, it joins the right edge of the layout's largest part. |
| F8 | **The default and Reset.** A new board, a board arriving on a device that has no layout of its own (sync, the website), and **Reset** all give draft A: a row of two parts, a column of Clock (37 %), Timer (27 %) and Todos (36 %) at 31 % on the left and the Calendar at 69 % on the right, top to bottom; Habits, Analytics, the Terminal and the Canvas hidden. |
| F9 | **The Calendar opens zoomed in.** On the default and after Reset the Calendar's hours are at zoom 2 (56 px an hour, about twelve hours on a laptop screen), scrolled so the current hour is in view; the owner's zoom is kept after that. |
| F10 | **Old layouts carry over.** A board saved on the two-row My layout opens with the same arrangement as a tree (a column of the top row and the bottom row, each a row of its windows, with their saved sizes). Nothing is lost; the first change saves the tree. |
| F11 | **Per device, as today.** The layout is saved in `layoutGeometry.station.tree` and never synced (`layoutGeometry` is a per-device key): each computer and each browser keeps its own. |
| F12 | **CLI** (AGENTS.md rule 8): `krnl window move <window> <left\|right\|top\|bottom> <other\|screen>` (beside another window, or along the Station's own edge), `krnl window swap <a> <b>` (unchanged), `krnl window show\|hide <window>` (unchanged), `krnl settings layout reset`, and `krnl window list` prints the tree (`row 31/69 [ column 37/27/36 [ clock, timer, todos ], calendar ]`), `--json` for the AI. |
| F13 | **Keyboard.** A window's grip is reached with Tab. Enter or Space picks the window up; Tab and Shift+Tab choose the window to drop on (and, last, the screen's own edges); the arrow keys choose its side; Space or M its middle (swap); Enter drops, Escape puts it back. The same see-through box shows the spot and a screen reader hears its label. |
| F14 | ~~A tour~~ — not wanted for this (owner, 2026-12-03). The layout tour keeps its recorded steps; its Reset step (which described the old default) is gone. |
| F15 | (Owner, 2026-12-09: "I hate this white line that appears whenever you swipe your mouse between two nodes … and the mouse cursor changes all the time"; no edit mode wanted.) **The line between windows shows only when you mean it.** Passing over the gap shows nothing and leaves the cursor alone. Resting on it for 280 ms shows a faint 1 px line (22 % ink) and the resize cursor; pressing shows both at once (40 % ink while dragged), and the resize cursor stays on the whole page until it is let go. Nothing shows while a window is being carried. The resize library's own page-wide cursor is off (`disableCursor`); `Station/sashIntent.ts`. |

## Non-Functional Requirements

| # | Requirement |
|---|---|
| NF1 | **One engine.** The tree replaces the slot system (`stationSlot`, `SLOT_DEFAULTS`, the classic two-row component). The window, its handle and its frame stay the same; only where it sits is new. |
| NF2 | **Pure model.** The tree and every change to it (split, swap, move, close up, resize, hide, show, migrate) are pure functions in `src/shared/` with unit tests, shared by the app and the CLI. The renderer only draws a tree and calls them. |
| NF3 | **Always valid.** Every function returns a valid tree: each window at most once, every split with two or more parts, shares positive and adding up to 100 %. A saved tree that fails the check is replaced by the default (and the board is never touched). |
| NF4 | **Smooth.** Dragging a divider or a window moves no React state per pointer move (the drop zones and the preview are drawn by the pointer handler, as the Calendar drag is); the tree is saved once, when the gesture ends. |
| NF5 | **Free and Station.** Free canvas is unchanged; switching between the two keeps each one as it was. |
| NF6 | Drop zones and previews use the design system (acid outline, a faint wash), never a left accent bar; touch targets are the zones themselves (a quarter of the window, at least 44 px). |
| NF7 | **No stutter while carrying** (owner, 2026-12-08: "it has always this lag or stutter when you point it at other windows"). Every frame of a carry stays on the GPU: the held window only moves and scales (no rotation: a tilt or lean changed each frame made Chromium re-decide every layer of the page, 4.1–4.4 s of layer work in a 5 s drag); the drop preview is slid with `transform` on its own layer (it animated left/top/width/height: layout every frame) and its label is written only when it changes; no `:has()` sits on `<body>` (the phone layout sets `body.krnl-phone` instead), because a text change re-checked it against the whole page. Measured with Sweep on, before → after: drag layer work 2.0–2.3 s → 0.9–1.3 s, styles 1.4–1.9 s → 0.18–0.22 s, worst frame 104–145 ms → 38–71 ms (`dragSmoothness.test.ts`). |
| NF8 | **Nothing clips** (owner, 2026-12-09: "the timer clipping whenever the node is too small … unacceptable; make everything have a minimal size"). A window in My layout is at least 240 px tall (MIN_WINDOW, still capped at a fair share of its column). The Timer face is scaled to fit whatever room it has, with no floor: it was widened by 1/scale (its digits are sized from the width, so they grew as it shrank) and stopped at 0.45, so in a 219 px window a 152 px face overflowed 45 px of room and lost its top (`FaceFit.fitScale`). |

## Use Cases

- **UC-S1:** A new user opens KRNL0: the Calendar fills the right side from top to bottom, zoomed in on the current hours; Clock, Timer and Todos are stacked on the left.
- **UC-S2:** The owner wants the Timer and the Clock side by side: they drag the Timer onto the Clock's left edge; the two share the Clock's old place, and the Todos below stay.
- **UC-S3:** They drag the Todos onto the Station's left edge: the Todos become a full-height column on the far left (draft C).
- **UC-S4:** They hide the Clock, then show it again: it comes back where it was.
- **UC-S5:** The AI in the terminal runs `krnl window move habits bottom todos`: Habits appear under the Todos.
- **UC-S6:** The owner presses Reset: draft A is back.
- **UC-S7:** A board from 0.17 opens: Timer, Clock and Todos over the full-width Calendar, as before, now as a tree.

## User Stories

- As a user, I want to place each window wherever I like, side by side or stacked, so that my screen fits how I work.
- As a user, I want my Calendar to take the whole height, so that I can see my day without scrolling.
- As a new user, I want a calm default that already works, so that I do not have to arrange anything first.

## Gherkin Scenarios (ATDD)

```gherkin
Feature: Split on an edge (F2, F5)
  Scenario: Timer beside the Clock
    Given the default layout
    When I drag the Timer onto the left edge of the Clock and let go
    Then the left column is Clock row [Timer | Clock] over Todos
    And no part of the layout is empty

Feature: Swap (F3)
  Scenario: Calendar and Todos change places
    Given the default layout
    When I drag the Todos onto the middle of the Calendar and let go
    Then the Todos take the right side and the Calendar the Todos' place

Feature: Outer edge (F4)
  Scenario: A full-height column
    Given the default layout
    When I drag the Todos to the Station's left edge and let go
    Then the layout is a row: Todos, then the column of Clock and Timer, then the Calendar

Feature: Close up (F5)
  Scenario: A split with one part left
    Given a column of Clock and Timer
    When I move the Timer out of it
    Then the column is replaced by the Clock alone

Feature: Show and hide (F7)
  Scenario: Back to its place
    Given the default layout
    When I hide the Clock and show it again
    Then the Clock is back at the top of the left column

Feature: Default and Reset (F8, F9)
  Scenario: A new board
    When I open a new board
    Then the Calendar is a full-height column on the right at 69 %
    And the left column holds Clock, Timer and Todos
    And the Calendar's hours are at zoom 2 with the current hour in view
  Scenario: A synced board on a new computer
    Given a board that arrives by sync with no layout for this device
    Then it opens on the default layout

Feature: Old layouts (F10)
  Scenario: A two-row layout
    Given a board saved with Timer, Clock and Todos over the Calendar at a 45 % row
    When it opens
    Then the tree is a column 45/55 of row [Timer, Clock, Todos] and Calendar

Feature: CLI (F12)
  Scenario: Move beside another window
    When I run "krnl window move habits bottom todos"
    Then Habits are shown under the Todos
  Scenario: Print the tree
    When I run "krnl window list"
    Then it prints "row 31/69 [ column 37/27/36 [ clock, timer, todos ], calendar ]"

Feature: Always valid (NF3)
  Scenario: A broken saved tree
    Given a saved tree with the Calendar twice
    When the layout opens
    Then it shows the default layout
```
