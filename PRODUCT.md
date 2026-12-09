# Product

<!-- impeccable:product-schema 1 -->

Recorded 2026-12-09. The owner dismissed the confirmation question, so every
fact below is inferred from the repository (`docs/01-concept`, `docs/02-prd`,
`AGENTS.md`) and the owner's own words in sessions, and is marked
**(inferred)** until the owner confirms it.

## Platform

web (an Electron desktop app for Windows and macOS; a phone layout exists but the desktop is the main use) **(inferred)**

## Users

Anyone planning their day: students and knowledge workers most, at a desktop
for hours at a time. They come back to it all day to see what is next, start a
focus session, tick todos and habits and move plans in the calendar.
**(inferred; the owner: "marketing for everyone, anyone planning their day")**

## Product Purpose

KRNL0 puts the day's tools (timer, todos, habits, calendar, clock, notes,
terminal, analytics) in one place so a person stops switching apps. Success is
a day planned and worked through without leaving it. **(inferred)**

## Positioning

Every tool is a window on one canvas, wired to the others (a finished focus
session can tick a habit or a task), and the whole app can be driven by a
`sys` CLI and by an AI assistant through voice. Local-first: the board is the
person's own file. **(inferred from docs/01-concept)**

## Operating Context

Long desktop sessions on large, fast screens (the owner uses a 2560 × 1392,
241 Hz display). Two arrangements: Free canvas (windows anywhere on a zoomable
canvas) and My layout (windows tiled). Windows must read well when small.
**(inferred)**

## Capabilities and Constraints

- Main windows (Timer, Todos, Habits, Terminal) are fixed; every feature has a
  `sys` CLI command. **(from AGENTS.md)**
- The person picks their own accent colour and may pick their own font; a theme
  must respect both. **(from the app)**
- Every change works in Free canvas and in every My layout arrangement.
- Nothing clips, nothing hides behind "+N", no native pickers. **(owner)**

## Brand Commitments

Name KRNL0. No emojis anywhere: SVG line icons only. No left accent bars on
selected items. **(owner, recorded in project memory)**

## Evidence on Hand

The real app and the owner's own board. No testimonials, user numbers or
press exist; none may be invented.

## Product Principles

- One place for the day; nothing makes the person switch apps.
- Calm enough to look at all day; the next thing to do is always obvious.
- Fast and smooth on any screen; no effect may cost readability or frame rate.
