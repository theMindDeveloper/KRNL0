<div align="center">

<img src="docs/assets/krnl0-banner.png" alt="KRNL0. Your day. One canvas. Plan your week, focus on a task and see where your time goes." width="100%" />

<br /><br />

**A free desktop planner that puts your calendar, to-dos, focus timer, habits and time analytics on one canvas.**<br />
Your data stays on your computer. No account needed.

[![Latest release](https://img.shields.io/github/v/release/theMindDeveloper/KRNL0?style=flat-square&label=release&color=c9f158&labelColor=0e0d0b)](https://github.com/theMindDeveloper/KRNL0/releases/latest)
[![Platforms](https://img.shields.io/badge/platforms-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux%20%28source%29-c9f158?style=flat-square&labelColor=0e0d0b)](#install)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&labelColor=0e0d0b)](tsconfig.json)
[![License](https://img.shields.io/badge/license-PolyForm%20Shield-c9f158?style=flat-square&labelColor=0e0d0b)](LICENSE.md)

[Website](https://krnl0.com/) · [Download](https://github.com/theMindDeveloper/KRNL0/releases/latest) · [Changelog](CHANGELOG.md) · [Documentation](#documentation)

</div>

<br />

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/app-calendar-light.webp" />
  <img src="docs/assets/app-calendar-dark.webp" alt="The Calendar's week view with tasks, events and a line at the current time" width="100%" />
</picture>

## Why KRNL0

Planning a day usually takes several apps that know nothing about each other: a calendar, a to-do list, a timer, a habit tracker. KRNL0 keeps them in one place, working on the same data:

- Put a task on the calendar and it appears on the clock.
- Start the timer on a task and the time is saved to that task.
- Open Analytics and see where those hours went.

## Features

| Tool | What it does |
|---|---|
| **Calendar** | Day, week, month and year views. Drag to plan, add one-time, repeating and all-day events, and see Google, iCloud and `.ics` calendars beside your plans. |
| **To-dos** | Tasks with a day, a time, a length, a deadline and a kind. Finished tasks move to an archive, grouped by day. |
| **Timer** | Pomodoro sessions or a stopwatch, for a task or anything you name. |
| **Habits** | Week, month and year views, streaks, targets and rest days. |
| **Clock** | Your day drawn on a clock face, so you can see when each plan starts and how long it lasts. |
| **Analytics** | Focus time, rhythm, plans against reality, and habits. |
| **Health** | Optional. Sleep and heart rate from a Fitbit, next to your focus sessions. |
| **Canvas** | Task cards, frames, notes, images, drawings, web pages and videos on an infinite canvas, with as many boards as you need. |
| **Terminal** | A real shell inside the app, with the `krnl` command to control KRNL0. |

Arrange the windows freely on the canvas or tile them in a fixed layout. Choose a theme, light or dark, your own accent colour and any font installed on your computer.

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: light)" srcset="docs/assets/app-clock-light.webp" />
        <img src="docs/assets/app-clock-dark.webp" alt="The Clock with the day's plans drawn as arcs around the dial" />
      </picture>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: light)" srcset="docs/assets/app-pomo-light.webp" />
        <img src="docs/assets/app-pomo-dark.webp" alt="The Timer with the time recorded today" />
      </picture>
    </td>
  </tr>
</table>

<img src="docs/assets/app-canvas.webp" alt="The canvas with task cards in two frames, an event, a habit and a sticky note" width="100%" />

## Install

| System | How |
|---|---|
| **Windows** (x64) | Download `KRNL0-Setup-<version>.exe` from the [latest release](https://github.com/theMindDeveloper/KRNL0/releases/latest). KRNL0 updates itself from then on. |
| **macOS** (Apple silicon) | Download `KRNL0-<version>-arm64.dmg` from the [latest release](https://github.com/theMindDeveloper/KRNL0/releases/latest). KRNL0 tells you when a new version is out. |
| **Linux** | [Run it from source](#build-from-source). |

The installers are not code-signed yet, so Windows and macOS ask you to confirm the first time you open the app. The [install guide](https://krnl0.com/download.html) shows each step.

## Your data

- **Local first.** Your board is a file on your computer, `Documents/krnl0/board.json`, and the time you record is stored next to it. KRNL0 works offline.
- **Backed up.** KRNL0 keeps daily copies of your board, and a damaged file is restored from the newest good one.
- **Synced only if you want.** Run [KRNL0 Server](https://github.com/theMindDeveloper/krnl0-server) on your own hardware to sync several computers and open your plan in a browser or on your phone. With it, [KRNL0 for TRMNL](https://github.com/theMindDeveloper/krnl0-trmnl) shows your day on an e-ink screen.

## Command line

The app comes with `krnl`, so you can script your planning. Run it in KRNL0's Terminal while the app is open:

```bash
krnl todo add "Write the project report"
krnl todo when "Write the project report" tomorrow 14:00
krnl task pomo "Write the project report"          # start the timer on it

krnl event add "Dentist" --on 2027-01-15 --at 15:00
krnl habit done "Read 20 pages"

krnl todo list --json                              # machine-readable output
```

`krnl help` lists every command.

## Architecture

KRNL0 is an Electron app written in strict TypeScript.

```mermaid
flowchart LR
    UI["React UI<br/>canvas and windows"] --> STORE["Board store<br/>Zustand"]
    CLI["krnl CLI"] -->|local socket| MAIN["Electron main process"]
    STORE <-->|IPC| MAIN
    MAIN <--> DISK[("board.json<br/>time log")]
    SERVER["KRNL0 Server"] <-.->|optional sync| MAIN
```

- **One source of truth.** The calendar, clock, to-do list and cards are views of the same board. What they show is worked out from that board, so they always agree.
- **Safe storage.** Saves are flushed to disk before they replace the old file, and older boards are migrated when they open.
- **One code base.** The web app that KRNL0 Server hosts is built from the same interface as the desktop app.

| Area | Technology |
|---|---|
| Desktop | Electron, electron-vite, electron-builder |
| Interface | React 18, React Flow (`@xyflow/react`), Zustand |
| Validation | Zod |
| Terminal | xterm.js, node-pty |
| Tests | Vitest, React Testing Library |

```
src/
  main/       Electron main process: storage, sync, calendars, updates
  renderer/   React interface: canvas, windows, themes, analytics
  shared/     Types, schemas and logic used on both sides
  sys/        The krnl command line
  web/        The web app for KRNL0 Server
tests/        Unit and integration tests
docs/         Requirements, decisions and design
```

## Build from source

You need [Git](https://git-scm.com/) and [Node.js 24](https://nodejs.org/).

```bash
git clone https://github.com/theMindDeveloper/KRNL0.git
cd KRNL0
npm install
npm run dev
```

The development app keeps its own board inside the checkout, separate from an installed KRNL0.

```bash
npm test             # unit and integration tests
npm run typecheck    # strict TypeScript check
npm run build        # production build
```

## Documentation

| | |
|---|---|
| [Requirements](docs/06-requirements/) | What each part of the app has to do, with acceptance scenarios |
| [Decision log](docs/03-architecture/decisions.md) | Why the app is built the way it is |
| [Architecture decision records](docs/03-adr/) | Longer records for scheduling, the clock, layouts and themes |
| [Visual system](docs/04-visual-system/) | Design tokens, windows and menus |
| [Challenges](docs/Challenges.md) | Hard bugs: the symptom, the real cause and the fix |
| [Changelog](CHANGELOG.md) | What changed in each version |

## Contributing

Bug reports and ideas are welcome in [Issues](https://github.com/theMindDeveloper/KRNL0/issues). Before you open a pull request, read [CONTRIBUTING.md](CONTRIBUTING.md). Please report security problems privately, as described in [SECURITY.md](SECURITY.md).

## License

KRNL0 is source-available under the [PolyForm Shield License 1.0.0](LICENSE.md). You may use, change and share it, but not to build a competing product. Versions up to 0.16.0 remain under the [Functional Source License 1.1](LICENSES/FSL-1.1-ALv2.md).

<br />

<div align="center">

<img src="docs/assets/krnl0-logo.png" alt="KRNL0 logo" width="72" />

Built by [theMindDeveloper](https://github.com/theMindDeveloper)

</div>
