# Data safety: a crash, a broken file or one bad device never empties your boards

*ADR: [Decision 71](../03-architecture/decisions.md). Server side: krnl0-server Decision S15 and `docs/requirements/data-safety.md`. Issue: see HISTORY entry.*

## Why

On 2026-12-06 the owner's PC lost power (Windows Kernel-Power 41) right after KRNL0 saved the board. Windows had recorded the new file size but never wrote the data: `board.json` became 52 KB of zero bytes. On the next start KRNL0 could not read it, kept a copy aside, **quietly started a brand-new board** and ran the first-day tour. Sync then uploaded that blank board to the owner's server as an ordinary edit ("everything was deleted"), and the phone showed an empty board too. Nothing was really lost (the copy aside, update backups, server backups), but every device looked empty.

Four faults made it possible, and each one is fixed here:

1. **Saves were not durable.** The temp file was renamed over `board.json` without being flushed to disk first.
2. **Damaged was treated like new.** An unreadable board was replaced by the seed board, even though good copies existed.
3. **Damaged was treated like deleted.** If `board.json` or `boards.json` could not be read, sync read the board as "deleted on this device" and could delete it on the server.
4. **The server trusted any upload.** One device could replace a full board with an empty one, the server kept no earlier version, and every other device followed.

## Functional Requirements

| # | Requirement |
|---|---|
| F1 | **Durable saves.** Every file KRNL0 writes atomically (boards, the board list, sync state, app state, calendar links, pocket timer, assets from sync) is written to a temp file, **flushed to disk (`fsync`)**, then renamed over the target; the folder is flushed too where the OS allows it. Time log lines are flushed after each append. |
| F2 | **Last good copies.** Before a save replaces a board file that reads well, KRNL0 copies it to `board.json.bak` (at most every 10 minutes per board, by a durable copy — never by a rename, so there is no moment without a `board.json`). Once a day it also keeps `backups/daily/board-YYYY-MM-DD.json`; the last 14 days are kept. Parked boards (`boards/<id>/`) get the same. |
| F3 | **Recovery, not a fresh start.** When a board file exists but cannot be read as a board (zeros, cut off, bad JSON), KRNL0 keeps it aside (`board.json.corrupt-<time>`, as before) and loads the **newest good copy** of that board: `board.json.bak`, the daily copies, the update backups (`backups/board-v*.json`) and, for the open board, the copy sync last agreed with the server. Only when there is no good copy at all does it start from the first layout. The recovered board is written back at once, so the next start is normal. |
| F4 | **A recovered board is not an edit.** The board KRNL0 recovered (or the first layout, when nothing could be recovered) is remembered as *recovered*. On its next sync the device takes the server's copy and keeps only what was changed here *after* the recovery (a three-way merge with the recovered board as the base). A recovered board never overwrites a newer board on the server. |
| F5 | **No tour for a damaged board.** The first-day tour and the empty-board start screens never start because a board was damaged and recovered. |
| F6 | **Unreadable is not deleted.** If a board file or `boards.json` exists but cannot be read, sync leaves that document alone (tries again later) and never deletes it on the server. Only a board the owner deleted (its file moved to `boards/.deleted/`) is deleted elsewhere. |
| F7 | **An intentional reset still syncs.** Settings › Reset board (and `krnl board reset`) is the one way to replace a full board with the first layout on purpose. That upload says so (`X-KRNL0-Intent: reset`) and is accepted by the server. |
| F8 | **The terminal recovers the same way.** `krnl` commands read boards through the same code: a damaged board is recovered exactly as the app would, and a command never writes over a damaged board with an empty one. |
| F9 | **History from the app and the terminal.** `krnl sync history [board]` lists the server's last versions of a board (revision, time, size, windows and plans count); `krnl sync restore <rev> [board]` brings one back as a new version, which every device then receives. |
| F10 | **Saves that Windows blocks.** If a save is refused (for example by Windows ransomware protection, `EPERM`), the board stays in the open window and the save is tried again on the next change; the badge shows *not saved* until a save works. |
| F11 | **Backups you can see** (owner, 2026-12-08). Settings › Backups lists every copy of the open board on this computer (made by you, daily, last good, before an update) with its time and what is in it, and with a server the server's last versions. **Back up now** makes a copy; **hold to load** one: the board as it is now is kept as a copy first (`restore-…`). Loading a server version stores it as the newest version on the server. |
| F12 | **The terminal too.** `krnl backup list [--json]`, `krnl backup now`, `krnl backup restore <id>` (the id from the list; only the board's own copies are accepted). |

## Non-Functional Requirements

| # | Requirement |
|---|---|
| NF1 | A save stays fast: flushing a 100 KB board takes under 30 ms on an SSD; viewport-only saves stay debounced. |
| NF2 | Recovery never deletes a file: damaged files are kept aside, copies are only added. |
| NF3 | Damaged, missing and empty are three different states in every reader (`board.ts`, `boardIo.ts`, the sync host, the CLI). |
| NF4 | The rules are in plain functions with unit tests; no rule depends on Electron. |
| NF5 | No new notices: recovery happens quietly (owner rule: no technical notices); it is written to the app log and `krnl sync status` / `krnl board info` say which copy was used. |

## Use Cases

- **UC-K1 — Power cut during a save.** The PC loses power while KRNL0 saves. On the next start the board opens as it was a moment before; no tour, no blank board.
- **UC-K2 — Damaged file, server connected.** `board.json` is damaged and the only local copy is from last week. KRNL0 opens last week's copy, then sync brings in the server's newer board within seconds. The phone never sees an older or empty board.
- **UC-K3 — Damaged board list.** `boards.json` is zeros. No board is deleted anywhere; the list is rebuilt from the board folders and the server.
- **UC-K4 — Owner resets on purpose.** Reset board on the desktop: every device shows the first layout.
- **UC-K5 — A bad version reached the server anyway.** The owner runs `krnl sync history`, picks the last good revision, `krnl sync restore 838`, and every device gets it back.
- **UC-K6 — Terminal while the board is damaged.** `krnl todo add "x"` while `board.json` is damaged: the board is recovered first, then the plan is added to it.

## User Stories

- As a user, I want my board to survive a power cut, so I never open KRNL0 to an empty board.
- As a user with a phone and a desktop, I want one broken computer never to empty my phone.
- As a user, I want to bring back yesterday's board when something went wrong.

## Gherkin Scenarios (ATDD)

```gherkin
Feature: Durable saves (F1)
  Scenario: A save is flushed before it replaces the board
    When KRNL0 saves board.json
    Then the temp file is flushed to disk before it is renamed over board.json

Feature: Last good copies (F2)
  Scenario: The previous good board is kept
    Given board.json reads well
    When KRNL0 saves a change and no copy was made in the last 10 minutes
    Then board.json.bak holds the board as it was before the save
  Scenario: A daily copy is kept for 14 days
    Given daily copies for the last 20 days
    When KRNL0 saves
    Then only the 14 newest daily copies remain

Feature: Recovery (F3)
  Scenario: A zeroed board is recovered from the newest good copy
    Given board.json is 52 KB of zero bytes
    And board.json.bak is a good board from 5 minutes ago
    When KRNL0 starts
    Then the board from board.json.bak is shown
    And the damaged file is kept as board.json.corrupt-<time>
  Scenario: Nothing to recover from
    Given board.json is damaged and no copy exists
    Then KRNL0 starts from the first layout and marks it recovered

Feature: A recovered board is not an edit (F4)
  Scenario: The server's newer board wins over a recovered one
    Given the server has revision 840 with 12 plans
    And this device recovered a copy with 11 plans
    When sync runs
    Then this device shows the 12 plans and nothing is uploaded that removes one
  Scenario: Edits after the recovery are kept
    Given this device recovered a board and then added plan "Call Ana"
    When sync runs
    Then the server's board gains "Call Ana" and keeps everything else

Feature: No tour for a damaged board (F5)
  Scenario: The tour does not start after recovery
    Given the board was recovered at start
    Then the first-day tour does not start

Feature: Unreadable is not deleted (F6)
  Scenario: A damaged board file is never deleted on the server
    Given board.json exists but is not JSON
    When sync runs
    Then no delete is sent for that board
  Scenario: A damaged board list deletes nothing
    Given boards.json is zeros
    When sync runs
    Then no delete is sent for any document

Feature: Intentional reset (F7)
  Scenario: Reset reaches the server
    Given the board has plans and is synced
    When the owner resets the board
    Then the server accepts the first layout and every device shows it

Feature: Terminal recovers the same way (F8)
  Scenario: A command on a damaged board
    Given board.json is damaged and board.json.bak is good
    When the owner runs krnl todo add "x"
    Then board.json is the recovered board plus plan "x"

Feature: History (F9)
  Scenario: Restore an earlier version
    Given the server holds revisions 836 to 841 of the board
    When the owner runs krnl sync restore 838
    Then the server stores revision 842 with the body of 838
    And every device shows it

Feature: Blocked saves (F10)
  Scenario: Windows refuses the save
    Given saving board.json fails with EPERM
    Then the board stays in the window and the badge says not saved
    And the next change tries the save again
```
