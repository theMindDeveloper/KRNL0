# Changelog

All notable changes to krnl0 will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.22.1] — 2026-12-17

### Added
- All-day events, over one or several days: holidays, an exam period, the end of lectures. A bar on the Calendar, "All day" in the event form, `krnl event add "Exam period" --on 2027-01-25 --to 2027-02-13`, `krnl event dates`.
- Settings › Updates: install or update the KRNL0 skill for Claude Code, Codex and other AI tools with one button, or `krnl update skill`.
- Events can be steps of a plan: an exam after its registration, with the line drawn. A step that waits for another topic stands to the right of it.
- Health › Sleep: go back and forward through your sleeps. The last one shows when none ended today, a long sleep by day counts, and sleep that moves around gets a "Next sleep" instead of "Tonight".

### Changed
- Your assistant knows better what to make of what you say (a task, an event, an all-day event, a habit) and draws how things lead to each other.
- `krnl event add --on` puts the event's card on the canvas, as the app does.
- Long names on cards get a second line; a card without a time shows its deadline.

### Fixed
- The chat bubble (Ask KRNL0) answered that it was blocked and changed nothing: with a current Claude Code it never got KRNL0's instructions.
- An event more than eight weeks away said "Ended, no more dates" on its card.
- A line to an event's card was saved but never drawn.

## [0.22.0] — 2026-12-17

### Added
- Your assistant can look at the canvas: `krnl arrange picture` draws it as an image it opens, `krnl arrange show --positions` gives the place of everything.
- Habits: 383 icons with a search ("teeth", "piano", "dog"), in the first right-click menu. A habit without one gets the icon its name suggests. `krnl habit icons`.
- Time asleep is not time to add: nothing can be drawn or logged on it, on the Calendar and on the Clock, and the recorded line starts where you woke up.
- Calendar: show the days under each other with the hours running left to right (Calendar menu, "Days under each other"; day and week, every device), or `krnl cal direction rows`.
- Cards find their place: topics stand as bars under each other, steps run left to right, steps at the same time stand under each other, habits stand under Habits.
- Tidy up: right-click a frame, or the empty canvas for the whole board. One undo brings everything back.
- Your assistant builds a whole plan on the canvas at once and sees what is already there (`krnl arrange show, plan, put, tidy, check`).
- A frame that grows makes room: what is below it moves down, whole.
- Nights on the Calendar are quiet: the stages show on the night you point at, or on every night if you turn that on (`krnl cal layers week-stages on|off`). Naps look like nights.
- Text on the canvas is plain text in the app's font; right-click formats words (bold, italic, underline, strikethrough, size, colour, highlight, alignment). `krnl text format`.
- Fonts for text (Rounded, Serif, Handwritten, Typewriter, Pixel, Stencil); the text and frame popups are one bar beside the thing, with your own words as the preview.
- A click on a night or a nap opens its card; right-click menus for sleep; every right-click menu says what it is about.
- Health has a Sleep view: the night's chart, which nights reached 7 hours, your focus after full and short nights, and when to be asleep tonight. Its four cards open with more.
- Right-click a sticky note or a shape for what it is and its colour; double-click to write, then right-click for the words.
- Frames take a colour: right-click a frame, or `krnl frame tint`.
- A session can be for anything, as on the Stopwatch: a name you used, a task, or a new name and kind.
- Tasks have the colour of their kind, the same on their cards, the Calendar, the Clock and the Todo list; a task without a kind gets a colour of its own. Change a kind's colour in the kind list or with `krnl todo tags color`.
- Calmer task cards on the canvas: the name first, the kind's colour on the circle and its name.
- Health opens at once after it was hidden.
- The app's dropdowns keep readable rows however long the list is, and a long one has a field to find in it.
- Sleep and naps from the Fitbit on the Calendar and the Clock (Calendar menu › Sleep and naps, `krnl cal layers sleep on|off`), and the sleep stages in colour (`krnl cal layers stages on|off`).

### Changed
- Align to grid keeps one gap between cards, 20 px beside and under each other.
- Calendar: the length of a block stands beside its time, small, on blocks with room for it.
- Texts and sticky notes have no connection dots; a new turn key that shows the degrees.
- iPad header: the date on the left, one row of keys on the right.

### Fixed
- In the browser over a plain http address in your own network, adding anything failed. It works now.
- A one-time event's card no longer says "every day".
- "New kind" is always in sight in the timer's kind list (it was cut off with 15 kinds or more).
- Phone: Settings icons are no longer cut; the Clock card's header sits inside its corner; the date is not cut.
- Clock: a second ring only when plans of that half run at the same time.
- Calendar: no overlapping day names for a moment when it opens.

## [0.21.3] — 2026-12-14

### Fixed
- Google Health own-project setup uses Google Personal mode (no domain, publishing or verification); 2-Step Verification step; click-by-click steps.
- "Let my AI help": a prompt for the person's own AI tool, `krnl health setup --prompt` and `krnl health setup ai <step>`, with a live progress checklist in the setup window.
- Setup screens fit every window size without scrolling.
- New four-colour logo; iPhone and Android home-screen icons.
- Phone: window tops, + above the island, 3.5-day week, touch canvas panning.
- A frame inside a frame: dragging it moves that frame, not the one behind it.
- Sticky notes turn with a handle above the note; `krnl text rotate <id> <degrees>`.

## [0.21.2] — 2026-12-13

### Fixed
- Canvas zoom: GPU-scaled while zooming with a sharp redraw every 180 ms and on settle; windows snap in the zoom step itself (no late 1-2 px shift); Electron 45.
- Box-select drag of frames and their windows commits once per drop, no snap-back.
- Analytics and Habits: scroll boxes only when tall, no composited blur; Analytics cards stay open until X; Health cards close only on X or Esc.
- My layout menu: Laptop, Calendar and Reset quick buttons; Laptop preset with a smaller Clock; Calendar preset with a Clock/Timer/To-dos column.
- New boards: Free-canvas default of Timer, Clock, To-dos, then Calendar beside Analytics over Health.
- Analytics "Your days": day tracks with session blocks and check marks.
- Timer digits size with CSS container units, no resize stutter.
- Health: the window waits for its first data so frame and content appear together.

## [0.21.1] — 2026-12-13

### Fixed
- Web version: draws the 2026 themes and My layout (the web entry loads the same style sheets as the desktop app).
- Live heart rate: a stuck Bluetooth connect is retried in a fresh hidden radio window, no restart needed.
- Clock: the red second hand no longer flashes at 12 when zooming or opening a board.
- Analytics: cards no longer redraw while the canvas pans.
- AI tools: the Google privacy filter no longer hides the person's own sessions, to-dos and tags when a Google event has a similar name; KRNL0's own fields (tags, kinds, ids, dates) never hide a record.
- `krnl analytics`: habit lines count due days done; focus says how many timer sessions finished.

## [0.21.0] — 2026-12-13

### Added
- Health (Decisions 74, 76): Google Health (Fitbit Air and other Fitbits) read into minutes and scored against your own calm; views Now, Today, Patterns and Coach; live heart rate over Bluetooth; guided setup with your own Google project; `krnl health …`.
- Study coach (Decision 75): one offer a day from your own data, every offer checked later.
- Health and the coach's memory sync through your own KRNL0 server, local first (Decision 77); Health on the phone (More) and iPad (rail); the server can sync Google Health itself.
- Analytics in five chapters with solid stat cards that open into a sheet (Decision 78).
- My layout: one or two rows, window minimums, presets and a layout maker (Decision 79).
- One plan, many boards (Decision 80).
- Painted day-moment cards; a loading card before the app opens; a new app icon.
- Settings › AI tools, on by default (Decision 84): Claude Code, Codex and other AI tools on this computer can use KRNL0 through `krnl` from any folder (`~/.krnl0/bin/krnl`); `krnl app ai-tools on|off`.

### Changed
- One floating surface for every popup, menu, picker, dialog and toast; popups follow zoom (Decisions 81).
- The assistant: one home beside the zoom controls, a calm bubble, a quiet chat card (Decision 82).
- No `:has()` in the app's CSS (Decision 83); no animated opacity, transform or filter inside windows, so nothing blurs on zoom.
- The wheel zooms the canvas over Habits, the Terminal, Text and Task windows when nothing under the pointer scrolls.

### Fixed
- Open stat cards in Analytics and Health cover their whole row; chart readouts and stat values are never cut.
- Many Health fixes: time on task, late syncs, travel and daylight saving, unreadable files, narrow windows.

## [0.20.0] — 2026-12-09

### Added
- Data safety (Decision 71, #328): saves are flushed to disk before they replace the board; a damaged board is recovered from its newest good copy (kept per board, last good + 14 daily) instead of a fresh board; sync never treats an unreadable board or board list as deleted, merges a recovered board with the server instead of overwriting it, and sends an empty board only with an explicit intent. Server side in KRNL0 server 0.4.0 (Decision S15): refuses a silent wipe and keeps 50 versions per board.
- Settings › Backups: every copy of the open board (made by you, daily, last good, before an update) and the server's last versions; Back up now; hold to load (the board as it is now is kept first); a tour.
- `krnl backup list|now|restore`; `krnl sync history|restore`.
- Block colour: right-click a plan (Calendar or Clock) or an event (Calendar) › Colour (one row; the dots open from it), ten app colours (and Automatic for plans); `krnl task color <ref> <colour|auto>`.
- Adding on the Calendar or Clock: pointing near the red now line starts the new plan or event exactly at now.
- The mouse wheel zooms smoothly: each notch glides to its zoom around the pointer, starting in the next frame (canvas-smoothness F13).
- In My layout the canvas has the same grip as every window, so it can change places.
- Settings › Clock › Second hand: Tick (once a second) or Sweep (smooth); `krnl settings clock-seconds tick|sweep`.
- The Clock has new hands: rounded bars, the hour short and broad, the minute long and slim, and a thin red seconds hand.
- Settings › Appearance › Font: use any font installed on your computer for the app's words; `krnl theme font <name|default>`.

### Changed
- Accent colour: a full app-styled colour picker opens on the colour; too-dark colours are lightened just enough.
- Settings › Connected services: plain rows, no preview; the section icon matches the others.
- The day recap, week recap, morning card and milestone card are redesigned in the window frame.
- Canvas smoothness (canvas-smoothness F8–F12): no endless animation inside SVGs (the Clock's second hand ticks once a second), an own minimap that does not redraw while the camera moves, the shared frame loop runs only on demand, a window drag re-renders at most once a frame, and a zoom step redraws less (grid scaled between redraws, resize handles mounted only when needed).

### Fixed
- The minimap shows your windows again, and no longer grows and snaps back while you move.
- The dot grid no longer jumps for a frame while you zoom.
- Windows on the canvas are no longer blurred at some zoom levels (a window resting between screen pixels was smoothed; it now lands on whole pixels).
- The accent colour picker no longer jumps: the too-dark area is shaded, the knob stops at its edge while you drag, and stays where you let go.
- Carrying a window in My layout no longer stutters over other windows (the held window only moves and scales; the drop preview slides on the GPU), and Sweep turns the second hand on the GPU with no per-frame work.
- The Calendar's dashed half-hour line is gone: only the hours are lined.
- Past events leave the board by the Finished cards rule (overnight by default), and the Events list folds them into a closed Past group; nothing is deleted.
- Settings › Font: rows no longer squeeze into each other; names are always readable, with a small sample of each font.
- The Timer's digits are never cut off: the face scales to whatever room it has, and a window in My layout is at least 240 px tall.
- The Calendar's half-hour line is back, fainter; in a small Calendar a plan can always be dropped on the half hour (it steps by 15 or 30 minutes where 5 cannot be aimed at).
- Settings › Sounds: "Hear each sound" opens a tidy list instead of a wall of buttons.
- My layout: the line between windows no longer flashes as the pointer passes; it and the resize cursor show once you rest on the gap, or at once when you press.
- Two new dark themes in Settings › Appearance: Tonal (now the default), soft shapes, and Digital, a sharp pro studio, each in light and dark, each with its own Timer (round figures; a seven-segment display). The colours you give tasks, events, habits and tags stay the same in every theme; new events get different colours; the Calendar's any-time strip shows an icon.
- The Clock dial is bigger in the same window; in a wide window its plan list sits beside it.
- Nothing on the canvas stays soft after a zoom (the Free dock's helm wheel kept the scale it was first drawn at).
- No blur effect anywhere: the command bar, the Orb's panels, the radial chooser and the phone bar are solid, and the board behind a dialog is only dimmed.
- The Timer face fits short windows on the Free canvas (the digits were clipped).
- The saved badge says "not saved" when a save fails.
- The first-day tour no longer starts after a damaged board was recovered.

## [0.19.0] — 2026-12-03

### Added
- Views API (Decision 69): your KRNL0 server gives out read-only views of your day (`today`, `week`, `timer`) for e-ink screens and other apps; the views are built by KRNL0's own rules and shipped in the web bundle as `engine/views.mjs`. Needs KRNL0 server 0.3.0 with `krnl0 config set viewsApi on`.
- Settings › Connected services: make, list and delete read-only service keys (shown when the app syncs with a KRNL0 server), with a tour.
- `krnl view <today|week|timer>` prints what a screen reads; `krnl service-key list|add|remove`.
- Templates for TRMNL e-ink screens (Terminus and TRMNL's service) in the new repository krnl0-trmnl.

### Fixed
- Frames are an outline in every frame style: Pro and the other styles brought the glassy fill and shadow back.
- A break whose time is up no longer shows as a break in the views.

## [0.18.0] — 2026-12-03

### Added
- My layout is a split you arrange any way: drag a window by its grip beside another, onto its middle to swap the two, or to the edge of the screen for the full height or width; a see-through box shows where it lands (Decision 70, split-layout F1–F12, #317).
- Move a window with the keyboard: Tab to its grip, Enter, then Tab picks a window and the arrow keys its side (F13).
- A new default layout: the Calendar from top to bottom, the Clock, Timer and Todos beside it; a new board and Reset open the Calendar zoomed in.
- Drop plans, cards, events and habits on the Clock: they land at the time under the pointer.
- `krnl window move <window> <side> <window|screen>`; `krnl window list` prints the layout.

### Changed
- Connections on the canvas are lines only: they no longer order or schedule tasks.
- Frames are an outline, without the glassy fill.

### Fixed
- Adding a task (Add next task, the Todo) no longer moves the view to it, and Add next task gives it no time.
- Panning with the middle button over the Calendar no longer scrolls the Calendar.
- The AI orb follows the accent colour, not only its highlight.
- The Timer's Away card is no longer cut off at the bottom.
- A hidden window comes back where it was, at its old size.
- A board opened on the website or a new computer starts on the default layout.

## [0.17.2] — 2026-11-25

### Added
- Touch: hold, then drag moves plans, events and habits, draws new boxes and carries to-dos and habits onto the Calendar; while held, nothing behind moves (Decision 68, phone-web F16–F17).
- Touch: a carried task held over the phone's Calendar tab opens the Calendar to drop it (F21).

### Fixed
- A finger on a plan moved the view instead of the plan, in My layout and on the canvas (#307).
- Drawing a box with a finger moved the canvas too (#305); a pinch on the Calendar zoomed the canvas and the page as well (#306).
- Block edges are fingertip-sized; a short plan stretches from its lower half (F18).
- Holding a task to carry it no longer opens its menu; hold and lift in place opens it (F19).
- The Clock's drag round the dial stretches with a finger.
- The on-screen keyboard no longer covers cards; no "AutoFill Contact" on KRNL0's fields (F22).
- A new board, or a device's first copy of a board, opens on My layout as Reset arranges it (F23).
- Release builds run on Node 24 (the Node 20 actions runtime was deprecated).

## [0.17.1] — 2026-11-25

### Added
- The phone website held sideways is a dock: a slim rail and two windows side by side (Todo and the Clock), with a timer pill (Start; or the task, time and Stop) while neither window is the Timer (phone-web F10, F12; Decision 67).
- Tap a window's name to choose which window sits there; a window shown elsewhere swaps places. The iPad's four Today windows change the same way. Kept per device (F11, F14).
- More on the phone is a small popup at its tab, not a page (F13).

### Fixed
- Drag to add works with a finger: hold still on empty time, then drag; a swipe still scrolls (calendar-clock-visuals F93/F94).
- Settings option cards wrap to fit a phone instead of spilling past their edges.
- A time row's label (the Clock's date) is never cut in a narrow window.
- The Calendar's hours keep 20 px and scroll on a phone held sideways.
- The Mac build reads the Google sign-in keys from the Mac's Keychain (`npm run release -- mac-keys` once per Mac).

## [0.17.0] — 2026-11-25

### Added
- Drag to add on the Calendar and the Clock: past time asks what it was and logs it; time ahead becomes a task (to Todo), an event or a repeating event (Task · Event · Repeats, remembered). Blocks land on the edge of their neighbour (Alt: free) and can run past midnight in the week (calendar-clock-visuals F93/F94, Decision 62).
- Name any time: past time and the running timer take any name, not only a task; names you used come back (initials too); the kind pill files time under a kind, and can make a new one; merge names in Analytics; `krnl pomo add --text`, `krnl time rename` (time-log F22).
- Accent colour in Settings › Appearance, eight colours or your own, kept readable; `krnl theme accent`.
- New steps in the Calendar, Clock and Timer tours.

### Changed
- Easy mode is retired: boards in Easy open in Advanced and keep their stopwatch; new boards start in Advanced on the stopwatch; `krnl settings mode easy` is refused (Decision 66).
- New cards the app places itself land off every window and card (Decision 66).
- Drags move in 5-minute steps and snap to the time now; a drag from the past stops at the now line. The Clock turns to the other half of the day or the next day instead of a second ring.
- A smoother canvas: one steady layer, a sliding grid, sharp text while zooming (Decision 65). Calmer Calendar hours, less room on top, a hideable Google note.

### Fixed
- The "What was it?" list is as tall as its names (no empty gap) and fits its card.

## [0.16.2] — 2026-11-23

### Added
- KRNL0 for Mac (Apple silicon, M1 and newer): a disk image, `KRNL0-0.16.2-arm64.dmg`, on the release. The Mac button on krnl0.com finds it there.

### Fixed
- `krnl pomo …` commands (start, stop, config and the rest) failed in the installed app with "Cannot find module '../../main/boardIo'". (#291)
- The terminal's welcome banner showed v0.0.0 in the installed app; it shows the app's version again. (#291)

## [0.16.1] — 2026-11-23

### Added
- Plan from now: drag a plan to today and its start snaps to the time now (within a few minutes), so it starts from the point you are in. The add card has a small **Now** button (today, this minute).
- KRNL0 can now be installed from the Microsoft Store. Store copies are updated by the Store.

### Fixed
- The "saved · synced" badge in the top bar no longer flickers to a blue "syncing" and back. It stays "saved · synced"; the details window still says when it is syncing.

### Changed
- License: from this version on KRNL0 is under the PolyForm Shield License 1.0.0 (use and change it freely, but not to build a competing product; it never changes to another license). Versions up to 0.16.0 stay under the Functional Source License.

## [0.16.0] — 2026-11-23

### Added
- Your other calendars: sign in with Google or Apple (iCloud), or add a calendar link (.ics); their events sit on the Calendar beside your plans, outlined, and are never changed (Decision 64).
- Your plans on your phone: "Put KRNL0 on your Google / iPhone too" keeps a calendar called KRNL0 there in step both ways; moves and deletes on the phone come back to KRNL0.
- .ics files in and out; the calendars in the Calendar's menu and in Settings; `krnl cal link | links | sync | import | export | accounts | signout`.
- A new "Your other calendars" tour in Help › Tutorials.
- Phone: Today on one screen (date, the day on the clock, one timer); Todos has its own tab; Insights and Canvas under More.
- A KRNL0 page in the browser after Google sign-in; a privacy page at krnl0.com/privacy.html.

### Changed
- Google is asked only for what KRNL0 needs: read your calendars and events, and write only the KRNL0 calendar it made.
- The top bar stays still when the save status changes and folds by its measured width in a narrow window; its menus and dialogs always open whole.
- The window has a minimum size.

### Fixed
- What's new fits a phone screen, with its buttons always in reach.

## [0.15.0] — 2026-11-22

### Added
- A Calendar you can read: calm cards with the whole name, time and room; the day fits the window; zoom by pinch, Ctrl + wheel or the hour numbers; click for a card, right-click to change it; kind marks on blocks and cards; the menu button in every view (Decisions 58-61).
- Events that happen once: the Calendar's field adds events ("Dentist fri 15:00"), Once or Repeats; plans come from the Todo; `krnl event add --on YYYY-MM-DD --at HH:MM` (Decision 62).
- One way to move everything onto the Calendar: Todo rows, plan, habit and event cards, Habit rows and Month chips, with a time line; edge pulls show their new times; the Clock follows (Decision 63).
- Your day on your phone: Today lists the day in order with Focus on what's next; full-screen Calendar, Habits, Insights and board; long-press menus.
- The layout menu: My layout (with Reset) and the Free canvas; a resizable Calendar on the Free canvas; window places and sizes per device; `krnl settings layout`, `krnl window size`.
- The Calendar and Events tutorials rewritten; a new Your layout tutorial.

### Changed
- Lines between cards only show an order; they no longer move, push or unschedule plans. Boards that open keep every time as it was (Decision 63).
- The Clock's dial fills its window; Analytics in plain words with lists and bars; the ambient radio in the app's window style.
- One card or menu at a time, everywhere.

### Fixed
- Drags and drops: no page-wide restyle, no layout reads while moving, drops on screen at once, no canvas pan under a card over the Calendar.
- An event card's Show lands on the event; an ended event goes to its last date.
- Events over 8 hours keep their length; impossible dates are refused by `krnl event add`; quick add reads "22:00-02:00" and leaves "at 9:60" alone.
- The Calendar opens at the right hour when zoomed in; the phone's Canvas tab opens on your plan cards.

## [0.14.2] — 2026-11-21

### Fixed
- The board menu shows in Easy mode too, on the computer and the phone, so every board is always reachable. Before, Easy hid it while there was one board, and a board that came from your server (one made on the website, say) could not be opened.
- The board menu follows changes by itself: a board created, renamed or deleted on another device appears without a reload.

## [0.14.1] — 2026-11-21

### Changed
- Sync: when two devices changed the very same thing while apart, the change made last now wins, whichever device comes back online first (it was the first one back). Times are corrected for a device whose clock is off; when the app cannot tell, the version already on the server stays (Decision 53, server-sync.md F21).
- Sync: an edit beats a delete. A plan, window or habit deleted on one device and changed on another stays, with the change (F22). The `krnl` CLI keeps its own rule.

### Fixed
- A phone that polls the server (no live connection) measured its clock as if it were exactly right; it now reads the server's time (F10).

## [0.14.0] — 2026-11-21

### Added
- Server updates from the app: a dot on the saved badge and a row in its menu, one sheet with the password, the steps and the result (or the command to run), and the server in Settings › Updates with "Update by itself at night" (Decision 52, server-updates.md).
- `krnl sync server`.
- The Saved and synced tutorial shows where server updates appear (with voice).
- `npm run release`: the release train for the app, the server release that ships its website, and the site.

### Fixed
- A window kind a newer KRNL0 made shows as a "Made in a newer KRNL0" card on the canvas instead of a blank box; its data is kept.

## [0.13.0] — 2026-11-20

### Added
- **Sync through your own KRNL0 server** (Decision 51): boards, the board list, the time log, pictures and files, near real time, offline-safe, with the app's own three-way merge. Pairing checks the server's fingerprint and pins its certificate; the device key is kept in the OS keychain. `krnl sync status | connect | pair | disconnect | retry`.
- **The KRNL0 website** (served by the server after login): phone layout (Today, Calendar with Clock, Habits, Insights, Canvas, Focus), iPad layout with a side rail, the Station and Canvas in a computer's browser; long-press menus on touch screens. Built with `npm run build:web`; the release attaches `krnl0-web-<version>.tar.gz` for servers.
- A **Saved and synced** tutorial (`krnl tour start sync`).

### Changed
- The top bar's **saved** badge also tells how sync is doing; a click shows the details or offers to connect a server.

## [0.12.0] — 2026-11-20

### Added
- **Separate boards:** each board has its own todos, habits, calendar, timer history, analytics, notes and drawings. Existing canvases become boards by themselves, with a copy of the board from before. One timer at a time across boards; reminders from every board. `krnl board list | new | switch | rename | delete`.
- **The window standard:** one header, one time row, one footer and one view switch for every window; the Timer with one face and its own clock font; the cards for a plan, a habit, an event and logged time as one design.
- **Two styles** (Paper, Pro) in Settings; **two volumes** (app sounds, AI voice) in Settings › Sounds, and `krnl sound voice <0-100>`.
- A voiced **Separate boards** tutorial (`krnl tour start boards`).

### Changed
- Connectors are drawn on task cards only.
- Narrow windows keep their full name; the views get tighter.
- The Calendar week wraps long names; the Year view fills its window.
- A plan card keeps the change when you click elsewhere.
- Switching boards shows no start-up screen and plays no greeting.

### Fixed
- A failed board switch is undone completely and waits out a short file lock; every board gets a safety copy before an update; a lost list of boards is rebuilt from disk.
- "One timer at a time" holds for every way to start a timer.
- The first tutorial's "plan it" step in a narrow Calendar; tutorial wording matches the new buttons.

## [0.11.3] — 2026-11-09

### Fixed (full audit, 2026-11-09)
- **Your board is safer:** if board.json gets damaged, KRNL0 writes the open window's board back instead of merging it with an empty board (which looked like everything deleted); terminal commands refuse to write over it; it is copied aside once, not every 30 seconds.
- `krnl event delete` deletes only repeating events, never a habit with the same name. Main windows can't be removed from the terminal. "Clear focus history" stays cleared after a restart.
- Won't do: one Ctrl+Z undoes it fully; UNDO puts a chained plan back with its time and link; a dropped plan leaves the Calendar, Clock, Welcome back, Analytics and the timer's task list, and stops a timer running on it.
- Quick add is one Ctrl+Z; "Gym fri 18:00" typed on a Friday evening is next Friday; in Easy, "by fri" becomes the plan's day.
- Restarting an ended repeating event keeps the weeks it was ended empty; a late event with no length runs its full hour past midnight.
- Log time can't overlap a paused session (it was counted twice); the same start and end is no longer a 24-hour session.
- Streaks: "best" is never below the current streak; the Clock draws no timed habit on rest days or before it existed; Welcome back doesn't call a still-running block missed; a plan with no length plans no minutes; hour charts spread a session over the hours it covered; daylight-saving days count 23 or 25 hours.
- Reminders: a plan made inside its reminder time still gets one; after sleep, past plans are not announced late.
- Escape in a time or reminder list closes only the list; picking a time keeps the focus in the field (typing no longer fires canvas shortcuts); Ctrl+Z and Delete wait while a card is open; the mouse wheel scrolls inside windows; the tour's Next works while a card is open; the hour list follows its field; the Move card and the habit menu close when you click away; Time per task scrolls instead of "+N more".
- Easy: no timer action on Calendar plan cards, no "claude code" orb button, tour descriptions without reminders or deadlines, and an error line that doesn't mention the terminal.
- Terminal commands: `todo when` shows at once; `todo drop` keeps a chain's times; `task duration` works while the timer runs; `--for 2h` / `1h30` work (and a bad length is refused); rescheduling an event keeps its length; `habit done` is honest for events and amount habits; a subtask can't be scheduled; `cal show` lists repeating events; `pomo stop --at 23:50` after midnight is last night; impossible dates and single-digit hours are handled; `krnl help` and the assistant's instructions match the app.
- Updates: a restart into an update that doesn't happen shows an error and can be retried. Cancelling an orb question stops Claude on Windows.
- Calendar › Repeating events: "End after today" now shows "ends after today" with a Keep button (the row looked unchanged, as if nothing happened).

### Added
- New `krnl` commands for what only the window could do: `window list|show|hide|swap`, `pomo label`, `analytics set`, `media title`, `image alt`.

## [0.11.2] — 2026-11-09

### Fixed
- Adding a plan: picking an hour or minute in the time picker no longer closes the plan card (the picker list sits outside the card, and counted as a click elsewhere).

### Changed
- Calendar header: one **+** adds a plan or a repeating event (its card's Once / Repeats switch); the separate Repeating button is gone.
- Calendar time column: each hour is written once; the marks under it show only the minutes, small (`:30`, not `09:30`).
- Clock: no more "KRNL0 opened / closed" ticks on the rim (the cyan mark).

## [0.11.1] — 2026-11-09

### Fixed
- Updates: the check failed on every Windows install with "Cannot set properties of undefined (setting 'autoDownload')" — electron-updater's `autoUpdater` is on the module's `default` when loaded through `import()`. Installs on 0.10.1 and 0.11.0 can't fetch this fix themselves: install 0.11.1 by hand once.

## [0.11.0] — 2026-11-09

### Added
- **Easy / Advanced modes** — Easy shows only what a first week needs (no tags, deadlines, chains, Calendar layers, terminal, frames, wires or extra canvases); Settings › Mode, `krnl settings mode`.
- **Guided tours, voiced** — a first-day tour that starts on first launch, and a tour for every window (Welcome, Pomo, Todo, Calendar, Clock, Habits, Repeating events, Staying on track, Analytics, Easy and Advanced, The board, Terminal & AI), written for Easy, Advanced with Pomo and Advanced with Observe (the timer is named as its window shows it: Record, Pomo, Observe), recorded with ElevenLabs Eleven v4 in a plain, natural voice; on an empty board a tour brings examples ("Example: …") and always removes them; practice data can be removed or kept; `krnl tour list|start`.
- **Plans: one When and an optional Deadline** (Decision 40): ANY TIME strip, deadline flags in Week/Day/Month, reminders, Won't do with Undo, one plan card for adding, editing and the Calendar; quick add reads days, times, ranges, "in 2 hours", "noon", "every …".
- **Repeating events** on the Calendar (Decision 39): skip, move, end after a day, night shifts, reminders; the Repeating button; double-click empty hours to add.
- **Habits**: any-time habits, times a week, daily amounts, rest days, Week/Month/Year views in the header, archive/restore.
- **Board cards for habits and repeating events** (Decision 42): today's square is the button; the event's date page with Skip this one and Show; no wire dots.
- **Show** (`krnl show`): one highlight for a plan's card and its Calendar block; state colours on card icons.
- **The orb answers through Claude Code** (Decision 41): streamed answers, krnl-only tools, sign-in help; the orb's lines re-recorded in the guide's voice.
- **Floating timer** (Dial, Capsule, Box), taskbar progress (Windows) and menu-bar time (macOS).
- **Launch experience**: splash, What's new, Welcome back, milestones and sharing, feedback form, board backups before updates.
- **Close the day** recap; UI sound packs; Pomo Minimal and compact faces.
- **Align to grid** (`alignGrid: 'cards' | 'all'`, `krnl settings grid`) and **Station soft snap**.
- A dev-only overflow guard and an app-wide rule that keeps every control's label inside it.

### Changed
- Repeating plans are removed: something that repeats is a habit with a time or a repeating event (old boards still load).
- Adding tasks never chains them automatically; Unschedule replaces Remove.
- The old intro and Pomo/Todo walkthrough flows are replaced by the tours.
- Labels say "window", not "mother" or "node".

### Fixed
- Wires snapped onto hidden (finished / layer-off) cards, and wires between hidden cards were drawn.
- A tour's highlight jumped to another task when the board moved.
- Easy has no reminders (the plan card's Reminder row and an event's Remind me… are Advanced; a reminder set earlier still shows and fires); the Easy tours no longer mention them.
- Tours: a habit or event card off screen is brought into view; removing practice also removes a practice habit's card.
- Easy: the Time per task page is hidden (Easy never links recorded time to a task, so it showed one "untagged" row and tags).
- Calendar: the + button is as tall as Repeating; recorded time opens only from a click on its thin line, not from anywhere in the day at that time.
- Sounds: Crisp is the default pack for a new install (a saved choice is kept).
- Cursor stutter between pointer and grab on cards (#226).
- Clock kept the previous day; Clock hover flicker; terminal prompt two characters wide; recorded segments unclickable; tagged time looked untagged (#200–#204).
- Calendar items that could not be deleted; deadlines of timed plans drawn nowhere (#220, #221).
- Many readability, contrast and small-window fixes (11 px floor for functional text, nothing cut off in small windows).

## [0.10.1] — 2026-11-05

### Added
- **App updates** (#211, Decision 36): Windows downloads new versions in the background and installs them on restart (or when you quit); macOS shows a download link. Status bar version item, Settings → Updates, `krnl update status|check|install|open`.
- Release workflow uploads `latest.yml` with the installer, builds Windows on `windows-2022`, checks the tag against `package.json`, and uses `docs/releases/<tag>.md` as the release notes.

### Changed
- Frame style "KRNL Dock" is now shown as **Nuclear** (id `krnl-dock` unchanged); `krnl theme frame` accepts a style's shown name.

### Fixed
- Nodes added from the CLI are placed at the centre of the visible canvas again (`SysFacade` dropped `viewSize`).
- A time-log CLI test could miscount on fast machines (same-millisecond window).

## [0.10.0] — 2026-11-02

### Added
- **Analytics window** — Analytics is a fixed mother window: its own panel beside the terminal in Station mode, a fixed window in Canvas mode. Eight full-window pages switched by toolbar icons (Summary · Activity · Year · Hours · Plan vs actual · Time by tag · Insights · Habits), a plain-language summary, a full-window settings view, and no scrolling anywhere.
- **Pen tool** — pen, marker, highlighter, arrow and eraser with colours and sizes (perfect-freehand), a two-ring tool wheel on right-click, a pen-tip cursor, and middle-drag pan.
- **Canvas wheel** — right-click empty canvas for a radial menu with nested panels: Task · Habit · Note · Sticky · Shapes · Media · Frame · Pen.
- **Brainstorming** — paper sticky notes (handwritten, ruled lines, red margin) and shapes (rectangle, ellipse, diamond) with a style bar.
- **Drop or paste anything** — video, audio, PDF, YouTube/Vimeo/SoundCloud links, websites and any other file become cards (react-player, pdf.js); links can switch to plain text. Files import instantly by path and stream with seeking.
- **Calendar** — year view, readable parallel tasks ("+N" chips), pomo sessions as background highlights, right-click menus shared with the Clock, optional task times (open-ended tasks fade out).
- **Clock** — Big Clock (dial-only) mode, bigger dial, easy-to-hit task arcs.
- **Task tags** — every task is auto-tagged (Code, Study, Writing, Reading, Meetings, Admin, Planning, Health, Chores, Social, Creative); click a tag to change it or create your own. Finished tasks move to a Done list, then an Archive by day.
- **Habits & Routines** — habits double as recurring events: set a repeat (every day, weekdays or picked days, time, length) when adding one or when dropping it on the Calendar.
- **Drawings are objects** — select, box-select, move and delete strokes like any node; they draw above everything.
- **Pomo** — icon controls (Stop · Break · Pause/Resume/End break) and a "Count stopped sessions" setting instead of a separate Reset.
- **Show on calendar** — right-click a scheduled task to jump to it on the Calendar.
- **Movable dock** — drag it to the top, middle or bottom of the left edge, or bottom centre, with shortcut hints on every button.
- CLI: `analytics open|close|toggle|summary`, `pomo segments|delete-segment`, `clock dial`, `cal view`, `draw list|delete|clear`, `media add|list`, `text add --sticky|--shape`, `todo tag`, `todo tags list|add|remove`, `todo archive`, `analytics show --view tags`, `pomo config --count-stopped on|off`.

### Fixed
- Light/dark is always available (and in Settings); the gear no longer looks like the theme button.
- Mother windows no longer flash a selection ring when clicked; easier node connections (drop anywhere on a node).
- Media sits behind other nodes and notes sit on top; Month-view cells stay readable.
- Canvas mode: nodes never hide behind the window row, and switching Station ↔ Canvas keeps the view on the same spot.
- Drags no longer get stuck over YouTube or website cards; YouTube Mix links play; cards no longer blur on hover.
- Dropping a task on another calendar task puts them side by side; dropdown lists are readable in dark mode.

## [Unreleased]

### Added

- Terminal node: `krnl` CLI bridge — full UI parity from inside the PTY's shell, named-pipe/UDS transport with per-launch token auth (#108)
- Terminal MOTD banner with ASCII KRNL0 logo, dynamic version, compact-form fallback for narrow terminals (#108)
- Generated `krnl help` command from a single command registry (`src/shared/cli/commandRegistry.ts`) — new commands auto-document (#108)
- `term.*` FSM commands (`setShell`, `setFontSize`, `setTitle`, `clear`) wired through `commandDispatch` (#108)
- `krnl version`, `krnl whoami` subcommands (#108)
- Phase 2 UI-parity surface: `node.move/resize`, `viewport pan/zoom/reset`, `undo/redo`, `select/marquee`, `edge add/remove/list`, `board show/save/load/reset`, `theme set` (#108)
- Infinite canvas with pan (middle-mouse + space+drag) and zoom (focal-point wheel) — Issue #3
- NODE_REGISTRY dispatch pattern routing node.kind to typed React components — Issue #4
- PomoNode: 25-min FSM timer (idle/running/break), session persistence via startedAt, history log — Issue #5
- TodoNode: flat item list with add/toggle/delete, render-time sort (undone first), completedAt tracking — Issue #6
- HabitNode: sparse YYYY-MM-DD log, Mon-Sun grid, streak calculation (safe from yesterday), archiving — Issue #7
- TerminalNode: xterm.js + node-pty wired via sessionId-keyed IPC channels — Issue #8
- electron.vite.config.ts + contextBridge preload — npm run dev now functional

### Infrastructure

- vitest.config.ts, PR template, GitHub labels, milestones (week-2-canvas-nodes, week-3-edges-children)
- 116 unit tests covering all Phase 2 node logic

### Fixed
- perf: replace `onMove` → `onMoveEnd` to stop 60fps Zustand viewport writes (#perf)
- perf: StatusBar zoom now reads from RF internal store (`useStore`) not `boardStore` — eliminates 60fps re-render (#perf)
- fix(terminal): add `nokey` class + `onKeyDown` `stopPropagation` so xterm receives keyboard input (#terminal)

### Changed
- Cascade logic (`task.delete`, todo↔task mirror) lifted from renderer into `src/shared/dispatch/` — single source of truth for both UI and CLI mutations; fixes latent pomo-cancel desync bug (#108)
- `sys` binary is now a deprecation alias for `krnl`; prints one-line stderr note then delegates (#108)
- MOTD banner moved from renderer (`BOOT_LINE_ASCII` in `session.ts`) to main process — version is now read dynamically from `package.json` at startup (#108)
- feat(dock): redesign dock to spawn child nodes (text, image) instead of parent (mother) nodes
- feat(nodes): add TextNode and ImageNode placeholder components
- feat(canvas): implement actual node creation in `handleAddNode` (wired to `boardStore`)
- feat(mother): add `‹`/`›` slot reorder arrows on fixed nodes (hover-revealed)

## [0.1.0] - 2026-05-09

Initial scaffold. Week 1 of the 10-week build to live demo on 2026-07-20.

### Added

- Electron + Vite + React + TypeScript (strict) scaffold via `electron-vite`.
- Project structure: `src/main`, `src/renderer`, `src/sys` with separate `tsconfig.main.json` and `tsconfig.renderer.json`.
- Zustand store with `Node` and `Edge` type definitions.
- Zod schemas for runtime validation of `board.json`.
- `Persistence.save` / `Persistence.load` with round-trip test against `~/Documents/krnl0/board.json`.
- One placeholder node renders on the canvas.
- Token system, fonts, and cyber theme (light + dark variants).
- `sys` CLI binary entry stub at `dist/sys/index.js`.
- xterm.js dependencies wired (`@xterm/xterm`, `@xterm/addon-fit`) for the upcoming Terminal node.
- Vitest + React Testing Library set up; `npm test` and `npm run typecheck` scripts.
- Documentation: PRD v0.6.0, architecture docs, 10-week build roadmap, functional requirements (R1–R10).
- README with project description, quickstart, architecture overview, and license framing.
- Functional Source License v1.1 (Apache 2.0 future grant).

[Unreleased]: https://github.com/theMindDeveloper/krnl0/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/theMindDeveloper/krnl0/releases/tag/v0.1.0
