# Arranging My layout (two rows, in place)

*Issue [#343](https://github.com/theMindDeveloper/KRNL0/issues/343). Decision 79. Narrows Decision 70 / [split-layout.md](split-layout.md): My layout keeps its split tree, but at most two rows, and a new default.*

The owner (2026-12-11): "when the user clicks on My layout … a [place] to appear where you drag and drop the nodes and create your own layout … adjustable after it has been created … you can put it on the top, on the bottom. You have maximum 2 rows … the default preset … another default preset that I actually really liked [on my laptop]: the clock in the middle, the to-do on the right, timer on the left, and at the bottom the calendar … the calendar should be big enough … either the length is big or the width … the minimum should be much bigger." And: "really smooth animations of dragging, dropping, leaving it … the backend should be dynamic enough to work on phone, on iPad, on the app, on multiple screen sizes … modular … new themes should also apply."

**Reading** (stated to the owner): "two rows" means the screen holds one or two rows; a row holds windows side by side, and a place in a row may hold a **stack** (windows on top of each other), which is how "Calendar first" keeps Clock, Timer and Todos in one column.

## Functional Requirements

| # | Requirement |
|---|---|
| F1 | **Shape.** My layout is one row, or two rows stacked. A row is one or more places side by side; a place is a window or a stack of windows. Nothing deeper. Every way to change the layout (the maker, dragging in the Station, the keyboard, showing a window, `krnl window`) goes through one check and refuses a third row or a deeper nesting. |
| F2 | **Good minimums.** Each window has the smallest size at which its whole design shows (`shared/windowSizes.ts`). The Calendar has two: **wide** (960 × 260, a full-width strip) or **large** (720 × 520). A layout fits a screen when some choice of these fits. |
| F3 | **No room, no change.** A change that leaves a window under its minimum on this screen is refused (when the screen never fitted, a change that makes it no worse is allowed). Dividers stop at the minimums. |
| F4 | **Presets.** *Laptop* (the default and Reset): Timer, Clock, Todos side by side on top (27 % / 21 % / 52 % of the width, the owner's own arrangement, 2026-12-13), the Calendar across the whole bottom. *Calendar first*: a left column of 20 % with Clock, Timer and Todos stacked (about a third each), the Calendar on the right top to bottom. A window those sizes would put under its minimum gets it (the Clock from about 1640 px wide down; the room comes from the Todos). Always pickable (owner, 2026-12-11); sized for this screen, and on a laptop the stacked windows use their compact forms. |
| F4a | **Quick buttons** (owner, 2026-12-13). The layout menu's My layout row has one row of compact buttons under it: **Reset** (My layout back as it came: Laptop, the Calendar zoomed in) and **Laptop** / **Calendar** (the preset at once, drawn with the Arrange bar's own pictures), so a preset needs no trip through Arrange. CLI: `krnl settings layout reset`, `krnl window preset laptop\|calendar`. |
| F5 | **Arrange in place** (owner, 2026-12-11: "not a whole pop-up … a button that you press and then the whole canvas gets empty, and then you drag and drop them from the top"). My layout → **Arrange**: the Station empties; the bar's window buttons become chips you pick up and drag down into it; a bar at the bottom of the Station holds the presets, Clear, Cancel and Done. While arranging the layout is a draft (nothing saved); Done saves it once; Cancel or Escape restores it. A click on a chip still shows / hides that window. |
| F6 | **Where a window can go.** Beside a window (a third of it on each side), above or below it (a stack; a third at top and bottom), in its centre (swap), or as a new row along the Station's top or bottom (while there is one row). Only places that pass F1 and F3 open; others stay shut. After a drop every part is re-sized so each window has at least its minimum and the Calendar gets the room left (at least 58 % of its row or column when the others can give it; `layoutFit.ts`). |
| F7 | **Motion.** Picking a chip up lifts it (a shadow; it never changes size or shape); while it hovers a place, plain boxes show where every window will be and glide there, the windows behind step back; letting go makes the window appear in its box while the chip fades; letting go anywhere else slides the chip home. Reduced motion turns the glide off. |
| F8 | **Any screen.** The places are worked out for the Station's real size; pointer events (mouse, touch, pen). Phones keep their tab layout (no Station). |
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
- **UC-L6:** The owner opens the layout menu and clicks Calendar under My layout: the Station shows Calendar first at once; Reset puts Laptop back.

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

Feature: Quick buttons in the layout menu
  Scenario: A preset in one click
    Given the layout menu is open
    When the owner clicks Calendar under My layout
    Then My layout is Calendar first, sized for this screen
    And the menu closes
  Scenario: Reset in one click
    When the owner clicks Reset under My layout
    Then My layout is Laptop: Timer 27 %, Clock 21 %, Todos 52 % on top

Feature: Presets on this screen
  Scenario: A preset that cannot fit is not offered
    Given a 1000 x 577 Station
    Then Calendar first is shown as needing a taller screen
```
