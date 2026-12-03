# Views API — what other services can read (app side)

Decision 69. Server side: krnl0-server Decision S14 and `docs/requirements/views-api.md` (the API itself: routes, keys, limits, the JSON shape). Code (planned): `src/shared/views/`, `vite.views.config.ts`, `src/sys/commands/serviceKeys.ts`, Settings › Connected services.

KRNL0 has no screen code. Other services — an e-ink screen's backend (Terminus, TRMNL's service, a friend's own backend), Home Assistant, a script — read **views** of the board from the KRNL0 server with a read-only **service key**, and draw them their own way. This file covers the app's two parts: the views module (the app's rules, which the server runs) and managing keys from the app.

## Functional Requirements

| # | Requirement |
|---|---|
| F1 | **One views module.** `src/shared/views/` builds the views `today`, `week` and `timer` from a board, a moment and a time zone. It is pure (no Electron, no React, no I/O) and uses the app's own rules: the schedule (`selectSchedule`), routines (`routineSpansOn`), habit counts and streaks (`countOn`, `habitStreak`), the pomodoro state, plan dates (`onDay`, `dueOn`, overdue). A view says what the app says. |
| F2 | **The version-1 shape.** The module returns exactly the shape in the server's `views-api.md` (root keys, ISO moments plus display labels in the given time zone, `nextChangeAt`, lists capped at 100 with their counts). Fields are only ever added. |
| F3 | **Shipped in the web bundle.** `npm run build:web` also builds `engine/views.mjs` (one ES module, no imports, exports `VIEWS_API = 1`, `boardFromDoc` and `buildView`). Nothing else is added for views: no fonts, no drawing code. |
| F4 | **The app can show a view itself.** `krnl view <today|week|timer> [--board <id>] [--json]` prints the view from the local board, with no server, so the owner (and the AI terminal) sees exactly what a service would get. |
| F5 | **Settings › Connected services.** Shown when the app syncs with a KRNL0 server. Says in one line what it is for ("Let other apps and screens read your day"). Shows whether the server's Views API is on; lists the keys (name, what it can read, last used); **New key** asks for a name, the views and the board, then shows the key once with a copy button and the server address beside it; each key can be deleted. When the Views API is off it says how to turn it on (`krnl0 config set viewsApi on` on the server). Design drafts on the Claude Design canvas first; the owner picks before any code. |
| F6 | **Every action has a CLI command** (AGENTS.md rule 8): `krnl service-key list [--json]`, `krnl service-key add <name> [--views today,week,timer] [--board <id>]`, `krnl service-key remove <id>`, through the app's server link (the paired device's token). |
| F7 | **A tour.** A short guided tour from Help walks through creating a key and where to paste it (Decision: every big feature ends with a tour). |

## Non-Functional Requirements

| # | Requirement |
|---|---|
| NF1 | The views module is unit-tested on fixed boards and moments (time zones, midnight, a running/paused/finished timer, routines over midnight, weekly habits, overdue plans) and its output is checked against the server's version-1 schema in the tests, so a change that would break services fails here first. |
| NF2 | `engine/views.mjs` stays small (target under 100 kB) and builds a view of a typical board in under 20 ms. |
| NF3 | The app never shows a key again after creating it, never logs it and never stores it (the server keeps only its hash). |

## Use Cases

- **UC-V1:** The owner opens Settings › Connected services, creates the key "Hall screen" for `today`, copies the key and the address, and pastes both into a Terminus Extension.
- **UC-V2:** The owner asks the AI terminal "what does my hall screen see?"; it runs `krnl view today` and answers from the same view the screen gets.
- **UC-V3:** The owner deletes a key they no longer trust; the screen using it stops getting data at its next fetch.

## User Stories

- As an owner, I want to create a key for my screen's backend from the app, so that I never touch the server's shell.
- As an owner, I want to see what a service will read, so that I know nothing else leaves my board.

## Gherkin Scenarios (ATDD)

```gherkin
Feature: Views module (F1, F2)
  Scenario: Today's plans in the app's order
    Given a board with a plan at 10:00, an overdue plan and a plan due today
    When the module builds "today" at 09:12 in "Europe/Berlin"
    Then "plans" lists the timed plan, then the overdue one, then the one due today
    And the timed plan's "time" is "10:00"
  Scenario: The next change
    Given a focus session that ends at 09:37 and an event at 10:00
    When the module builds "today" at 09:12
    Then "nextChangeAt" is "2026-12-03T09:37:00+01:00"
  Scenario: The shape holds
    When the module builds every view for the test boards
    Then each one passes the server's version-1 schema

Feature: Web bundle (F3)
  Scenario: The bundle carries the views
    When "npm run build:web" runs
    Then "dist-web/engine/views.mjs" exists and exports VIEWS_API 1

Feature: CLI (F4, F6)
  Scenario: Print a view
    When the owner runs "krnl view today --json"
    Then the output is the "today" view of the open board
  Scenario: Create a key
    Given the app syncs with a server whose Views API is on
    When the owner runs "krnl service-key add Hall --views today"
    Then the key is printed once with the server address

Feature: Settings (F5)
  Scenario: Views API off
    Given the server's Views API is off
    When the owner opens Settings › Connected services
    Then it says how to turn it on and offers no "New key"
```
