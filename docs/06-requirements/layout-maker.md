# The layout maker (My layout, two rows)

*Issue [#343](https://github.com/theMindDeveloper/KRNL0/issues/343). Decision 73. Narrows Decision 70 / [split-layout.md](split-layout.md): My layout keeps its split tree, but at most two rows, and a new default.*

The owner (2026-12-11): "when the user clicks on My layout … a [place] to appear where you drag and drop the nodes and create your own layout … adjustable after it has been created … you can put it on the top, on the bottom. You have maximum 2 rows … the default preset … another default preset that I actually really liked [on my laptop]: the clock in the middle, the to-do on the right, timer on the left, and at the bottom the calendar … the calendar should be big enough … either the length is big or the width … the minimum should be much bigger." And: "really smooth animations of dragging, dropping, leaving it … the backend should be dynamic enough to work on phone, on iPad, on the app, on multiple screen sizes … modular … new themes should also apply."

**Reading** (stated to the owner): "two rows" means the screen holds one or two rows; a row holds windows side by side, and a place in a row may hold a **stack** (windows on top of each other), which is how "Calendar first" keeps Clock, Timer and Todos in one column.

## Functional Requirements

| # | Requirement |
|---|---|
| F1 | **Shape.** My layout is one row, or two rows stacked. A row is one or more places side by side; a place is a window or a stack of windows. Nothing deeper. Every way to change the layout (the maker, dragging in the Station, the keyboard, showing a window, `krnl window`) goes through one check and refuses a third row or a deeper nesting. |
| F2 | **Good minimums.** Each window has the smallest size at which its whole design shows (`shared/windowSizes.ts`). The Calendar has two: **wide** (960 × 260, a full-width strip) or **large** (720 × 520). A layout fits a screen when some choice of these fits. |
| F3 | **No room, no change.** A change that leaves a window under its minimum on this screen is refused (when the screen never fitted, a change that makes it no worse is allowed). Dividers stop at the minimums. |
| F4 | **Presets.** *Laptop* (the new default and Reset): Timer, Clock, Todos side by side on top, the Calendar across the whole bottom. *Calendar first*: Clock, Timer, Todos stacked on the left, the Calendar on the right top to bottom. A preset's sizes are worked out for this screen from the minimums. A preset that cannot fit this screen is shown but not offered ("Needs a taller screen"). |
| F5 | **The maker.** My layout in the layout menu has **Arrange**; it opens the maker over the Station: the presets, a board drawn in this screen's proportions with your current layout, and the windows not in it. You drag windows from the list onto the board, move them on the board, or drag them off to hide them. Nothing changes in the Station until **Use this layout**; Cancel or Escape leaves it as it was. |
| F6 | **Where a window can go.** Beside a window (left or right), above or below a window (a stack), at the start or end of a row, or as a new row on top or at the bottom (when there is one row). Only places that pass F1 and F3 open; others stay shut while you hover them. |
| F7 | **Motion.** Picking up lifts the window (scale, shadow); the board makes room for it while you hover (the others slide aside, only when the place changes, never per pointer move); letting go settles it into place; letting go nowhere flies it back; switching presets morphs every window to its new place; Use this layout morphs the real Station into the new layout. Only transform and opacity animate. Reduced motion turns it off. |
| F8 | **Any screen.** The board takes the Station area's proportions; the maker works by mouse, touch and pen (pointer events), at 1024 × 640 and up, and lays its list under the board on narrow screens. Phones keep their tab layout (no Station). |
| F9 | **Themes.** The maker uses only theme tokens (surfaces, inks, accent, radii, the window dots), so every style and light / dark apply. |
| F10 | **CLI** (rule 8): `krnl window preset <laptop\|calendar-first>`, and `krnl window move` / `show` refuse a third row like the app. |

## Non-Functional Requirements

| # | Requirement |
|---|---|
| NF1 | Pure model in `src/shared/` (shape, minimums, fit, presets, the gate), unit-tested, used by the app and the CLI. |
| NF2 | No React state per pointer move; drop targets are worked out from rectangles measured when the drag starts. |
| NF3 | One save and one undo step for Use this layout. |

## Use Cases

- **UC-L1:** A new user gets Laptop: Timer, Clock, Todos on top; the Calendar across the bottom.
- **UC-L2:** The owner opens My layout → Arrange, picks Calendar first, presses Use this layout: the Station morphs into it.
- **UC-L3:** In the maker they drag Habits from the list next to the Todos: the top row makes room; letting go settles it.
- **UC-L4:** They drag the Calendar next to three windows in a full row: that place does not open; letting go flies it back.
- **UC-L5:** The AI runs `krnl window preset laptop`.

## Gherkin Scenarios (ATDD)

```gherkin
Feature: Two rows at most
  Scenario: A third row is refused
    Given My layout has two rows
    When a window is moved to a new row at the bottom
    Then the layout does not change

Feature: The Calendar's minimum
  Scenario: Wide or large
    Given a 1416 x 837 Station
    Then Laptop fits with the Calendar as a full-width strip
    And Calendar first fits with the Calendar large on the right

Feature: Presets on this screen
  Scenario: A preset that cannot fit is not offered
    Given a 1000 x 577 Station
    Then Calendar first is shown as needing a taller screen
```
