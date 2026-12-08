# Block colour: colour a plan or an event from its right-click menu

The owner (2026-12-08): "when you right click on a specific task on the calendar, you have the option to change its color … a preset for colors that are like using the colors of the app, the vibrant ones that are distinct … make sure there is no conflict."

## How colours worked before (and still do)

- **Plans** (`todo.task`) get an automatic colour: one of 18 slots (`--task-1..18`), the same on the Clock, Calendar, Todo and pickers (#207, `utils/taskColor.ts`).
- **Events and routines** (habits on the Calendar) have their own stored colour, `habit.color`, one of 12 named colours (`HABIT_COLORS`), set from the Habit window.
- **Linked calendars** colour their events with the link's colour.

## Functional Requirements

| # | Requirement |
|---|---|
| F1 | **One palette for every block.** Ten distinct, vibrant app colours: acid, moss, teal, cyan, lilac, plum, rose, rust, amber, spine (`src/shared/blockColors.ts`). Every one is also an event colour, so an event and a plan given the same colour look the same. They are theme tokens, so they follow the theme. |
| F2 | **A plan's own colour.** Right-click a plan on the Calendar or the Clock › **Colour** (one row; its current colour as a dot at the right). Choosing it shows ten round dots in place of the menu, with a way back, and an **Automatic** line under them. Choosing a dot stores it on the plan (`state.color`); it then wins over the automatic slot everywhere the plan is drawn (Calendar, Clock, Todo, pickers). **Auto** removes it and the plan gets its automatic colour back. The chosen dot (or Auto) is ringed. |
| F3 | **An event's colour.** Right-click an event or routine on the Calendar › Colour: the same dots (no Auto: an event always has a colour). Choosing one sets the event's own colour, exactly as the Habit window does (`habit.setColor`). |
| F4 | **No conflict.** The automatic colours are unchanged for plans without a colour of their own; a plan's own colour does not take a slot from another plan; a value outside the palette is ignored (the plan stays automatic). |
| F5 | **The terminal too.** `krnl task color <ref> <colour|auto>` (also `colour`); `krnl habit color <id|name> <colour>` for events, as before. |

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
