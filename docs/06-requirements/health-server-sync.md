# Health and coach data through your own KRNL0 server

*ADR: [Decision 77](../03-architecture/decisions.md). Builds on [server-sync.md](server-sync.md) (Decision 51) and [health-biometrics.md](health-biometrics.md) (Decision 76). Server side: krnl0-server Decision S16.*

The owner's health data (heart rate per minute, nights, the watch's status) and the study coach's memory now travel through the owner's own KRNL0 server, like boards and the time log already do. Every computer and the website see the same days, and a computer that was off catches up by itself.

**Local first, always.** Each device keeps its own full copy and works from it. The server is a meeting point, never a dependency: with no server, no internet, or a server that is down, the app behaves exactly as before, and nothing tells the user about it. When the server is reachable again, everything catches up in the background.

## Phases

| Phase | What | State |
|---|---|---|
| A | Health days, nights, watch status and the coach's log are mirrored through the server between desktops (this doc, F1–F14) | built |
| B | The website shows Health (Now, Today, Patterns, Coach) from the mirrored data (F15–F19) | built |
| C | The server syncs Google Health by itself while every computer is off; computers send session hints so it syncs faster during a session (F20–F27, krnl0-server S17) | built (tested with a fake Google; never yet against the real one) |

## Functional Requirements

| # | Requirement |
|---|---|
| F1 | **What travels.** Health belongs to the person, not to a board (health-biometrics F5): every minute file (`health/minutes/YYYY-MM-DD.json` → document `health:day:YYYY-MM-DD`), the nights and daily values (`health/daily.json` → `health:daily`), the watch's status (`health:status`: devices, battery, last sync time, days read through; no email, no Google user id, no error text, no consent) and, per board, the coach's log (`coach/log.jsonl` → one document per month, `coach:<boardId>:log:YYYY-MM`). **Never:** sign-in files (`health-auth.json`), Bluetooth settings, demo data, files moved aside, the assistant consent, `summaries.json` (each device works it out). |
| F2 | **Merged, never overwritten.** Two devices' copies of the same document always merge; the order they arrive in never changes the result (the merge is commutative and idempotent). Minutes: per minute, a reading from Google beats a Bluetooth reading; between two of the same kind, the one folded from more samples wins; steps keep the larger count; a value beats an empty minute. Nights: per date, every field either side has; where both have one, the night with more fields (then the longer time in bed) wins. Status: the side with the later last sync. Coach log: every event by its id, in time order; for the same id, the redacted copy wins (F9). |
| F3 | **Offline first.** Every write lands in the local files first, exactly as today. Sync then sends it when it can: changed documents are remembered on disk (`sync/health.json`: per document the server revision and the file's size and time last agreed), so a restart, a crash or days offline lose nothing. |
| F4 | **Switching by itself.** Going offline, coming back, the server restarting, the laptop sleeping, Wi-Fi changing mid-session: sync stops and resumes without a message. A live session (timer, Bluetooth heart rate) never waits on the network; minutes keep being written locally. |
| F5 | **Catch-up.** On connect and after every reconnect the device compares the server's list with its own: documents only here are sent, documents only there are fetched, documents changed on either side are merged both ways. First connect of a device with a year of data sends it in the background, oldest last (today first). |
| F6 | **Near real time.** A minute file written by a sync or a Bluetooth minute is sent 3 seconds after the last write to it (a running session writes once a minute). Other devices are told over the live channel and fetch it at once. |
| F7 | **Other devices update their windows.** A Health window on another computer shows new minutes, nights or coach events within seconds of them arriving, as if its own sync had written them (the window's cache key changes). |
| F8 | **Two computers, one watch.** Both may sync Google: they read the same values, and the merge (F2) keeps one copy. Bluetooth minutes from the computer running the session reach the others; Google's minute replaces them on every device once Google has it. |
| F9 | **Forget reaches every copy.** `krnl health forget` (and the window's button) removes every `health:` document from the server too, and asks the server to remove them from its backups. Every other device removes its local copy when told. The server keeps a marker (`health:forgotten`, the time of the forget): a device that was offline during the forget removes, at its next catch-up and before sending anything, every minute from before that moment (by the minute's own time, so a day file written after the forget keeps only what came after it), the nights up to that day, and the coach log's health words. A delete alone (no marker) never removes anything on a device: the device sends its copy back. Forgetting demo data stays on the device; signing in to another Google account forgets the first one's data everywhere (F80). The coach log's redaction (F82 of health-biometrics) travels with the log: after a merge, every health-based event older than the newest `healthForgotten` is redacted on every device. |
| F10 | **Disconnect stays local.** `krnl health disconnect` removes this device's Google sign-in only. The data already on the server stays (other devices may still sync it). |
| F11 | **Boards.** Health documents are the person's and do not change with the open board. The coach's documents follow their board id: switching boards changes nothing on the server; a board deleted elsewhere keeps its coach folder aside with the board (F7 of server-sync). |
| F12 | **Older servers and apps.** An app before this feature never hears of health documents (the server announces them only to apps whose hello asks for `data`) and cannot delete them (a delete without purge is refused, krnl0-server S16); its catch-up syncs only `boards` and `board:` names. A server before S16 does not say `features: ["data"]` in its hello or `/api/v1/health`: the app then keeps health on the computer only, syncs boards as before, and `krnl sync status` says "health: stays on this computer (… update the server …)". |
| F13 | **CLI.** `krnl sync status` adds a line: "health: N days, nights and coach months on the server" or "health: N changes waiting to be sent". `krnl sync retry` sends and fetches everything now, health included; every minute the app also compares its health files with what was sent, so writes from the `krnl` CLI in another process go up by themselves. |
| F15 | **Health on the website.** The website keeps the synced health and coach documents in the browser's own copy (IndexedDB, wiped at log out) and draws the Health window from them with the desktop's own builders (`shared/health/windowData.ts`, `shared/coach/input.ts`), so both show the same numbers for the same data. Now, Today, Patterns and Coach work in the Station and Canvas layouts (1200 px and up; "Show Health" in the top bar), on a phone under More (Insights, Health, Canvas) and in the iPad's rail; the watch shows as a plain mark. |
| F16 | **Read only on the website.** No Google sign-in, no sync button, no device card and no live heart rate there: a computer does those. The coach's answer is shown but nothing is done or logged from the website (its due work and "shown" events belong to a computer): its answer buttons are not there, the Coach view says "Answer in the KRNL0 app on your computer." |
| F17 | **Nothing synced yet.** With no health data on the server the website says: "Your heart rate, nights and sessions show here once KRNL0 on your computer is connected to Google Health and syncs with this server." No setup buttons. |
| F18 | **Recent days only in the browser.** The website keeps the last 150 days of minutes (Patterns' 90 days and their baseline); older days are not fetched and are dropped from the browser's copy as they age. Nights, the status and the coach log are kept whole. |
| F19 | **Phones too.** A phone whose live channel is blocked follows health changes by polling, like boards (server-sync F20). |
| F20 | **One sync core.** The Google sync (`shared/health/syncCore.ts`) is pure: a store, a fetch, a token source, a clock and the owner's time zone are handed in. The desktop runs it over its files; the server runs the same code from the web bundle (`engine/health.mjs`) over its documents. |
| F21 | **Hand the sign-in to the server, on purpose.** When the connected server can sync health (`features` has `healthSync`), the device card has one row: "Sync on my KRNL0 server", with a switch. Turning it on sends this computer's Google sign-in to the server (never automatic); off takes it back. CLI: `krnl health server [status|on|off]`. |
| F22 | **The computer steps back, not out.** While the server holds the sign-in and its last sync is under 30 minutes old, this computer skips its own timed Google sync (it still syncs on Sync now and when the server is unreachable or stale). Both syncing at once is harmless (F2). |
| F23 | **Sessions.** A session's start tells the server (`hint`), so it syncs every 5 minutes; its end tells it to stop. A hint lapses by itself after 3 hours. |
| F24 | **Disconnect and expiry.** `krnl health disconnect` also takes the sign-in back from the server. A sign-in Google ends (`invalid_grant`, a "Testing" project after 7 days) is dropped by the server, whose status says it needs a new sign-in; the app shows the same words. |
| F25 | **Forget reads nothing older.** After the owner's forget, no syncer (computer or server) reads from Google what came before it: earlier days are not read, the forget's day only from its moment on, nights up to that day not at all. |
| F26 | **Older parts.** An older server, a server with the switch off, or a web bundle without `engine/health.mjs`: the row is not shown and the computer syncs as before. |
| F27 | **Status.** `krnl health server status` and the device card's row say whether the server syncs health, when it last did and whether it needs a sign-in. An assistant may read the status; turning it on or off from an assistant only asks (the confirm card, F82). |
| F14 | **Privacy.** Health documents go only to the owner's own server, over its pinned TLS connection, with this device's token; the assistant never reads them through sync. A Views API service key is refused on them (server rule). |

## Non-Functional Requirements

| # | Requirement |
|---|---|
| NF1 | A year of minute files (about 13 MB) uploads in the background without slowing the board's own sync: health uses its own queue, after the board list. |
| NF2 | Catch-up compares file size and time, never reads every minute file when nothing changed. |
| NF3 | The merge is a pure function in `src/shared/health/mirror.ts`, tested for commutativity and idempotence on random days. |
| NF4 | No new dependency. TypeScript strict, no `any`. |

## Use Cases

- **UC-HS1 Two laptops.** The owner studies at home on the desktop (Bluetooth on), then opens the laptop in the library: Today shows the morning's session with its heart rate.
- **UC-HS2 Offline afternoon.** No Wi-Fi in a lecture hall: the laptop's timer, Bluetooth heart rate and Health work as always; at home it sends the afternoon by itself.
- **UC-HS3 Server down.** The home server restarts for an update during a session: nothing shows; the minutes arrive on the server a moment later.
- **UC-HS4 Forget.** The owner runs forget on one laptop: the server and the other laptop lose the health data; the coach keeps its own decisions without health numbers.

## User Stories

- As a student with two computers, I want each to show the same health days, without doing anything.
- As someone who studies away from home, I want everything to work offline and catch up later, without messages.
- As the owner of my data, I want forget to remove it everywhere, my own server included.

## Gherkin Scenarios (ATDD)

```gherkin
Feature: Health through the server

  Scenario: F2 merge is order-free
    Given two copies of the same day with different minutes
    When they are merged in either order, or merged twice
    Then the result is the same

  Scenario: F2 Google beats Bluetooth
    Given minute 600 is a Bluetooth reading on one laptop and a Google reading on the other
    When both sync
    Then both laptops store the Google reading for minute 600

  Scenario: F3 F4 offline then back
    Given the laptop is offline
    When a session writes 40 minutes of Bluetooth heart rate
    And the connection comes back
    Then the 40 minutes reach the server without a message

  Scenario: F4 connection lost mid-upload
    Given an upload of a day fails half way
    When the connection comes back
    Then the day is sent again and the server holds it once

  Scenario: F5 a device catches up
    Given the desktop holds 30 days and the laptop none
    When the laptop connects
    Then the laptop holds the same 30 days

  Scenario: F9 forget everywhere
    Given two laptops share health days through the server
    When one forgets
    Then the server has none of the board's health documents
    And the other laptop removes its copy
    And the coach log's health-based events are redacted on both

  Scenario: F9 forget while the other laptop is offline
    Given the other laptop is offline with its own copy
    When it connects after the forget
    Then it removes its copy and sends nothing back

  Scenario: F12 an old app
    Given a server holding health documents
    When an app without this feature syncs
    Then it ignores them
```
