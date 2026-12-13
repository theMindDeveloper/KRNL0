# Orb — ask anything (Claude CLI)

*Decision 41. Issue #224.*

The orb's "ask anything" box answers through Claude Code: the same assistant as the terminal, with the same instructions (`claude/CLAUDE.md`) and the same reach (`krnl`), shown as text in the orb.

## Functional Requirements

| # | Requirement |
|---|---|
| F1 | Typing a question and pressing Enter sends it to `claude -p` in the main process; the answer streams into the orb panel as it is written. |
| F2 | Claude runs in the app's `claude/` folder with `krnl` on its PATH and the RPC credentials, like the terminal; only `Bash(krnl:*)` is allowed. |
| F3 | Each `krnl` command Claude runs shows as a quiet line under its answer (e.g. "krnl todo list"). |
| F4 | Follow-up questions continue the same conversation (`--resume`); the "New chat" button (+, in the panel's header) starts a fresh one. |
| F5 | While Claude is answering, the box shows "Thinking…", a second question waits, and the **Stop** button (a square, where Send was) cancels the answer. A question that takes over 3 minutes stops with a message. |
| F6 | Errors say what to do: timed out; failed (its last line). Before anything is asked, a missing setup shows one line and one action (F9). |
| F7 | A message that names a built-in flow ("focus session") still starts that flow without Claude. |
| F8 | The prompt is passed on stdin, never as a command-line argument. |
| F9 | (Decision 82) **Setup in the panel.** Not installed → "Set up Claude Code": step 1 shows Anthropic's official installer line for this computer (`irm https://claude.ai/install.ps1 \| iex` on Windows, `curl -fsSL https://claude.ai/install.sh \| bash` elsewhere) with **Install** (runs it in the board's Terminal) and **Copy**; step 2 **Sign in** runs `claude` in the Terminal, where Claude Code signs in by itself. Not signed in → "Sign in" goes straight to step 2. Could not check → "Check again". |
| F10 | While setup is open the panel checks every 4 s (one check at a time) and moves to the next step by itself; "Claude Code is ready" → **Start asking**. The ask field is off until Claude Code is ready. |
| F11 | KRNL0 never asks for, sees or stores a password, key or token for Claude Code. An install made while KRNL0 runs is found without a restart (`~/.local/bin` is added to the assistant's PATH; the sign-in line adds it for the open shell). |

## Non-Functional Requirements

| # | Requirement |
|---|---|
| NF1 | Nothing is sent to Claude unless the user asks; no question is logged with secrets. |
| NF2 | The stream parser is pure and unit-tested (text deltas, tool use, result, errors). |
| NF3 | In the browser preview (no Electron bridge) the orb says Claude answers in the desktop app. |

## Use Cases

- **UC-A1:** "What's on my plate today?" → Claude runs `krnl todo list`, answers in two sentences; the panel shows the line "krnl todo list" under the answer.
- **UC-A2:** "Move gym to 18:00" → Claude runs the `krnl` command, the Calendar updates, the orb says what it did.
- **UC-A3:** Claude Code isn't installed → the panel says so in one line; "Set up Claude Code" installs it in the Terminal, then signs in, checking by itself.

## Gherkin Scenarios (ATDD)

```gherkin
Feature: Ask the orb
  Scenario: F1 — an answer streams in
    Given Claude Code is installed and signed in
    When I type "what's on my plate today?" and press Enter
    Then the answer appears in the orb panel as it is written

  Scenario: F3 — what it did is visible
    When Claude runs "krnl todo list"
    Then a line "krnl todo list" shows under the answer

  Scenario: F4 — follow-ups continue
    Given I asked a question
    When I ask "and tomorrow?"
    Then Claude answers in the same conversation

  Scenario: F9 — not installed
    Given the claude command is missing
    When I open the assistant
    Then it says Claude Code isn't on this computer yet and offers "Set up Claude Code"
    And setup shows the official installer line with Install and Copy

  Scenario: F10 — setup notices by itself
    Given setup is open on "Install Claude Code"
    When Claude Code becomes installed but not signed in
    Then within a few seconds the panel shows "Now sign in"
    When Claude Code is signed in
    Then the panel shows "Claude Code is ready" and "Start asking"
```
