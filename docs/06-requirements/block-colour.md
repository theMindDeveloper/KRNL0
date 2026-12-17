# Block colour: colour a plan or an event from its right-click menu

The owner (2026-12-08): "when you right click on a specific task on the calendar, you have the option to change its color … a preset for colors that are like using the colors of the app, the vibrant ones that are distinct … make sure there is no conflict."

## How colours work (Decision 85)

- **Plans** (`todo.task`) have one colour everywhere (card, Calendar, Clock, Todo, pickers, minimap): the one you gave the plan, else its kind's, else an automatic one of twelve (`--task-1..12`; a new task never changes an older one's). `utils/taskColor.ts`. Until 2026-12-17 each had one of 18 automatic colours that said nothing.
- **Events and routines** (habits on the Calendar) have their own stored colour, `habit.color`, one of 12 named colours (`HABIT_COLORS`), set from the Habit window.
- **Linked calendars** colour their events with the link's colour.

## Functional Requirements

| # | Requirement |
|---|---|
| F1 | **One palette for every block.** Ten distinct, vibrant app colours: acid, moss, teal, cyan, lilac, plum, rose, rust, amber, spine (`src/shared/blockColors.ts`). Every one is also an event colour, so an event and a plan given the same colour look the same. They are theme tokens, so they follow the theme. |
| F2 | **A plan's own colour.** Right-click a plan on the Calendar or the Clock › **Colour** (one row; its current colour as a dot at the right). Choosing it shows ten round dots in place of the menu, with a way back, and an **Automatic** line under them. Choosing a dot stores it on the plan (`state.color`); it then wins over its kind's colour everywhere the plan is drawn (Calendar, Clock, Todo, pickers). **Automatic** removes it and the plan has its kind's colour again. Under it, **Every Study task** changes the kind's colour (F6). The chosen dot (or Auto) is ringed. |
| F3 | **An event's colour.** Right-click an event or routine on the Calendar › Colour: the same dots (no Auto: an event always has a colour). Choosing one sets the event's own colour, exactly as the Habit window does (`habit.setColor`). |
| F4 | **No conflict.** Plans of one kind share a colour, so where two stand side by side (at the same time, or within ten minutes) the later one takes another shade: a stronger or softer tint on the Calendar, a lighter or deeper arc on the Clock. A value outside the palette is ignored (the plan stays automatic). |
| F5 | **The terminal too.** `krnl task color <ref> <colour|auto>` (also `colour`); `krnl habit color <id|name> <colour>` for events, as before; `krnl todo tags color <tag> <colour|auto>` for a kind. |
| F6 | **A kind's colour.** In the kind list (a Todo row's dot or its kind) each kind's dot opens the ten colours for it; every task of that kind follows at once. Built-in kinds too (kept as an entry with their id in `tagLibrary`; Automatic gives the first colour back). The built-in colours stand apart from each other and none is grey. |
| F7 | **Cards wear it.** **Quiet** (the owner's pick of four, 2026-12-17, after a wash over the whole card and a solid coloured top were turned down): a plain card, its colour on the circle and the kind's name, with a slight touch of it on the edge (40 %) and the ground (4 %), less once finished. Running and paused show in the border, missed in its time and icon. Habit cards the same. The name is the first thing read; there is no bar and no icon where nothing has happened yet (`TaskNode/CardParts.tsx`, `card.css`). A Todo row has one dot, at its start, instead of two; a ring is a task without a kind, in its automatic colour. |

## Non-Functional Requirements

| # | Requirement |
|---|---|
| NF1 | One row in the shared context menu (`colourMenuItem`), so every surface draws it the same way; the dots appear only once it is chosen (owner: "one single line, not this huge strip"). No native picker. |
| NF2 | A colour change is one board change (undo, sync and history as any other edit). |

## Use Cases

- **UC-K1** — The user right-clicks "Write report" on the Calendar, picks Teal; the block, its Clock arc and its Todo dot turn teal.
- **UC-K2** — The user right-clicks it again and picks Auto; it returns to its automatic colour.
- **UC-K3** — The user right-clicks the Gym routine and picks Rose; every Gym block turns rose, and the Habit window shows rose too.

## User Stories

- As a user, I want to colour a block from where I see it, so my week reads at a glance.

## Gherkin Scenarios (ATDD)

```gherkin
Feature: Block colour

  Scenario: F1 one palette, no conflict with events
    Then the palette has ten distinct colours
    And every one of them is an event colour

  Scenario: F2 a plan's own colour wins, Auto gives the automatic one back
    Given plan "t1" has automatic slot 4
    When the user gives it the colour rose
    Then it is drawn with var(--rose)
    When the user picks Auto
    Then it is drawn with var(--task-4)

  Scenario: F2 the menu row
    When the user right-clicks a plan
    Then the menu has a Colour row of ten dots and Auto, with Auto ringed
    When the user picks Teal
    Then the menu closes and the plan is teal

  Scenario: F3 events have no Auto
    When the user right-clicks an event
    Then the Colour row has no Auto chip

  Scenario: F4 nonsense is ignored
    Given a plan whose stored colour is "chartreuse"
    Then it keeps its automatic colour

  Scenario: F5 the terminal
    When the user runs krnl task color t-report teal
    Then the plan's colour is teal
    And krnl task color t-report ink is refused, naming the colours
    And krnl task colour t-report auto clears it
```
