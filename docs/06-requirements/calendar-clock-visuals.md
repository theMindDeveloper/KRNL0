# Calendar & Clock — Plan and Reality Visuals

*Builds on [time-model.md](time-model.md) · fixes the overlap / parallel-task rendering bugs*

## Functional Requirements

| # | Requirement |
|---|---|
| F1 | Calendar and Clock use one lane packer (`store/laneLayout.ts`). Overlapping blocks form a cluster, every block in a cluster reports the same lane count, and a block widens over lanes that stay free for its whole interval. |
| F2 | *(Superseded by F16.)* Calendar reality used to be a thin rail on the left edge of each day column. Planned task and habit blocks still keep a small left gutter, where the highlight's edge shows. |
| F3 | Reality colours: focus = a faint wash in the colour of the task it is tagged with (acid when untagged) with a solid edge. Break = a faint neutral hatch with a dashed edge. A pause is a gap. The live span is a little stronger. |
| F4 | Right-clicking a reality span (Calendar highlight or Clock wedge) opens its menu (F17). **Left-clicking** a Clock wedge or a Calendar highlight (#203 — the day column hit-tests, since the bands take no pointer events; several overlapping spans open the picker, whose rows then open their details), or **Details…** in the menu, opens the popup with start, end and duration, a **Time spent on** (was "Counts toward"; any name, kind or task since time-log F21) selector (retag), and Delete. A left click on a task block still opens the task popup. |
| F5 | Planned blocks show their real time range even when they cross midnight, and are at least 14 px tall. How much text they show is set by F13. |
| F6 | Block states: done = faded (✓ when there is room). Missed = planned time passed while still open (lighter tint, "missed" in the agenda). Overrun = tracked > planned: a rust strip on the right edge at any size, plus "+Xm over" in the time line when it fits. |
| F7 | Habit blocks are tinted with a coloured edge, like tasks, not a solid bright bar. |
| F8 | Reality spans that cross midnight are split onto both days. |
| F9 | When a dropped task lands later than the drop slot (chain push, Decision 30), a notice says where it went and why. |
| F10 | Clock (maintainer decision): the analog face with tasks as round-capped **arcs ("worms") on lanes around the dial**. Overlapping tasks take the next lane outward (shared lane packer), and lanes get thinner when there are many. **Pomo is colour inside the face**: each recorded span fills its wedge in the tagged task's colour (acid when untagged), breaks are a hatched wedge, and a pause is empty face. Click a wedge to retag or delete it. |
| F11 | The "now" pointer and the active task only appear in the 12-hour half that contains now. Ended tasks are dimmed. |
| F12 | Calendar day view narrower than 360 px switches to an **agenda**: a day strip (plan line + reality line) and one full-width row per task or habit (start/end, title, planned/tracked, +over, missed, "overlaps N"). It has a NOW divider, opens at now, and accepts drops (placed after the row dropped on). "▦ time grid" / "≡ list" toggle the layout. |
| F13 | Calendar time grid: blocks show only what fits their measured size (bar / title / title + time). Lanes are packed by drawn height. Lane capping follows F15. The default scale is 56 px per hour, and the grid opens scrolled to now. |
| F14 | Clock list: only done tasks are struck through. Past open tasks are dimmed. |
| F15 | **Readable parallel tasks.** A day column draws parallel tasks side by side with their names only while each lane stays readable: at least 96 px (`READABLE_LANE_PX`), capped at **2 lanes in the week** and **4 in the day** (`CalendarNode/dayBlockLayout.ts`, `LANE_CAP`). A clash narrower than that becomes **letter bars** (F28); nothing collapses into a "+N" count. **Text is never rotated.** Blocks that touch in time keep a 3 px gap. The grid opens (and pages) on whole hours and never on a block cut in half; the hour pager is two chevrons in the corner above the time gutter (up: earlier hours, down: later), never over a plan; a habit pill cut by the edge of the shown hours waits for its page. A missed task says so once ("Missed · 10:00–11:00", lighter fill); its replan button shows on hover. Done tasks stay readable, with a check. |
| F16 | **Plan, recorded and habits are separate layers.** Only the plan draws blocks. Recorded focus fills a track at each day's left (F29; breaks are its gaps); habits are small pills at their time, clickable to tick (`habit.toggleDay`). The track takes no pointer events. **Recorded** and **Habits** switch on and off in the header; the choice is calendar state (`calendar.setLayers`, `layers: {recorded, habits}`, missing = both on), so `krnl cal layers [recorded\|habits on\|off]` does the same. |
| F17 | **Right-click menus.** Right-clicking a day column hit-tests every layer at that minute. One hit opens its menu; several open the picker, and picking a row opens that row's menu. Segment menu: header (kind · times · minutes), **Tag → <task>** for up to 6 root tasks, **Untag** (when tagged), **Details…**, **Delete segment** (disabled for the live span). Task menu: header (title · times), **Details…**, **Start focus**, **Mark done / Mark not done**, **Show on canvas**, **Unschedule**. Menus stay on screen. |
| F18 | **Clock parity.** The Clock day view offers the same menus from the same builder (`ContextMenu/scheduleMenus.ts`): right-click a task arc or a task-list row for the task menu, and a pomo wedge for the segment menu. The Clock has no task details popup, so its task menu has no **Details…**. |
| F19 | **CLI twins.** Tag / Untag → `pomo retag <seg> <task|none>`. Delete segment → `pomo delete-segment <seg>`. Start focus → `task pomo <ref>`. Mark done → `task toggle <ref>`. Unschedule → `task unschedule <ref>`. `pomo segments [--date] [--json]` lists segment ids. |
| F20 | **No scrolling.** The Calendar hour grid shows a window of whole hours that fits the panel. The wheel, the ‹ HH–HH › pager, or a drag held at the top/bottom edge flips to the next window. The agenda list and the Clock task list page by whole rows (`ui/PagedView`). The Clock dial flexes to the free space, so the whole Clock always fits. |
| F21 | **A tagged span names its task** (#204). The Calendar band shows the task name (faint, top-right), the details popup title is the task name, the right-click menu has a **Tagged: <task>** line, and the layer picker row names it. The name is the task's current text, else the span's own label (the task text at tagging time) when the task node is gone. The **Time spent on** selector lists open tasks, then done tasks (✓, newest first); a span whose task was deleted keeps an extra "<name> (deleted)" option instead of reading blank. CLI: `krnl pomo segments [--json]` prints `→ <task>` / a `taskName` field. |
| F22 | **The Clock follows now** (#201). At app start a past day, or today in the other half, snaps to today and the current 12-hour half; a future day is kept. When the local day changes, a clock showing the day that ended moves to the new day; at noon or midnight a clock showing today's ending half flips to the new half. A clock browsing another day is never moved. Applied through `clock.goNow` / `clock.setViewWindow` (`ClockNode/follow.ts`); CLI `krnl clock now`. `selectedDate` stays persisted (ADR 0004 §3). |
| F23 | **Clock overlay never takes the pointer** (#202). Ticks, numerals, the readout, hands, second hand and hub are one `pointer-events: none` group, so hovering or clicking a wedge under a numeral works. |
| F24 | **Clock names tagged spans too** (#204). The Clock span menu shows **Tagged: <task>** and lists open, then done ✓ tasks (same builder as F21); its **Time spent on** select lists a span's deleted task under the span label. |
| F25 | **One popup for recorded time** (#207, time-log F15): left- and right-click open the same popup on Calendar and Clock; times are edited by double-clicking them; Counts toward uses the compact picker (time-log F16). Right-click on empty time offers **Log time here…** (Calendar) / **Log time at HH:MM…** (Clock). |
| F26 | **Plan vs reality on the block** (#207, storyboard B): a planned block with tagged work on its day reads "started 20m late / 10m early / on time" next to "+X over" / "X tracked". |
| F27 | **App open/close markers** (time-log F14) and **month hours** (Calendar month cells show the day's recorded work, top-left). |
| F28 | **Clashing plans are letter bars.** When a clash does not fit side by side with names (F15), every plan stays its own slim bar at its own time and is named by its first character (`clashLabels.ts`): when two bars of one clash would share a letter they add the first letter of their last word ("Read chapter A/B/C" → RA, RB, RC), then more letters, then a number — never two equal names in one clash. The letter shows when it fits the bar (one line tall, wide enough); a name too wide for a narrow bar stands its letters one above the other (never rotated) when the bar is tall enough, so a bar is never left unnamed. A title with no letter or digit is numbered (#1, #2). It sits centred in a short bar, at the top of a tall one with a tick under it when done; missed bars keep the rust outline. The full name is the bar's tooltip and in its popup. Every bar is clickable and **draggable** like any block. **While any plan from the calendar is dragged, a strip appears at the bottom: "Drop here to unschedule"** — dropping there sends it back to Todo (`unscheduleTask`, CLI `task unschedule`); any other drop or drag end clears the strip. A clash with two or more chains still ahead gets a **Line up** tab just above it (or below), drawn only where it covers no plan or habit pill: the chains go one after another in start order from the first start, never before now; a chain moves as one. CLI: `krnl cal lineup <task> <task> [...]`. |
| F29 | **Tracked time is the Clock rail** ("Clock rail · refined", version A4). Each day has a track at its left, 4 px inside its own day line (3 px in a Station-width day), drawn like the Clock's ring track: one shade lighter than the day (`--paper-3`; halved on light paper), rounded at both ends, 5 px wide (6 px day view, 4 px Station). The track only covers time that has passed: the whole day before today, up to now today, nothing on days still ahead, and nothing on a past day with no recorded time (a week of bare tracks read as scrollbars) — it fills up as the day goes, and the grey left is time you did not record. Each focus span fills the track at its full width with round caps, in its tag or task colour (untagged lime uses a deeper mix on light paper); a span still running has crawling stripes (still under reduced motion); a break is the empty track. Today's "now" is a knob on the track in the now line's red; the now line then draws no dot of its own. Plans start 5 px after the track (3 px Station) and never sit on it. The day header shows the day's tracked total when the column has room (>= 110 px). The other versions stay one constant away (`RAIL_STYLE` in WeekView: A1 full ring track, A2 with hour marks, A3 thin 4 px). In a day too narrow for a one-line name (under 64 px), a block alone in its column wraps its name (F31); plans that clash stay letter bars (F28). |
| F30 | ~~(UX review pick 5A, 2026-11-18) **Chains are named on the calendar.**~~ **Superseded by Decision 63:** a connection says nothing about time; no "after" line. Was: A planned block that follows another task in its chain shows a small "after <task>" line under its name when the block has room (always in its tooltip), and the plan popup of a chained plan says "after <task>" too. In both modes (Easy keeps chains, easy-mode D14). Drawn connectors between blocks are out of scope. |
| F31 | (Owner pick A, 2026-11-19) **A narrow block alone in its column wraps its name.** In a day column too narrow for a one-line name (under 64 px, `MIN_LANE_PX`: the week in a Station-width Calendar), a block that is not part of a clash shows its name in 10 px mono (`.cal-wrap`), wrapped down the block: words first, a long word breaks where it must, and only whole 11 px lines are drawn, so a short block shows its first line and a tall one the whole name. A done block keeps its tick under the name when there is room. It falls back to the first character only when fewer than three letters fit across. Plans that clash keep their letters (F28): a slim bar holds no word. The full name stays in the tooltip and the plan card. It was the first character alone ("S", "P"), which showed that a day had plans but not which. |
| F32 | (Owner, 2026-11-21 — Decision 55) **Readable events.** A repeating event is a calm tinted card (its colour at about 15 % over the paper, a thin border in its colour, rounded) — no hatching. Its whole name wraps over as many lines as the block has, in the reading font at 12 px; then its time ("16:00–17:30"), then its place when it has one ("WH C 442": the part after a long dash with a digit in it, or the first short line of its note). The name gets the first lines (up to two), then the time, then the rest of the name, then the place; nothing is cut in half (`eventText.ts`). A lane too thin for words writes the name sideways. Plans name themselves in the same reading font and use every line a tall block has. |
| F33 | (Decision 55) **A calm grid.** The gutter labels the hours only (no ":30"); a half hour is a faint dashed line (4 % ink) once the hours are tall enough (owner, 2026-12-09: removed it, then "the lines were a good idea, just less opacity"). Hour and day lines are drawn at ink 11 % (frame styles may set `--k-cal-grid`; Pro dark is #2c2c2c). |
| F34 | (Decision 55) **Today is clear.** The day header shows the weekday small and the date large; today's date sits in an accent circle, days gone by step back to grey, weekend names are quieter. Today's column is a neutral lift (no olive wash; none in the day view). The now line is solid and 2 px across today only, a faint trace across the other days, with no glow; the time now ("04:53") sits in the gutter on the line and the hour label under it gives way. |
| F35 | (Decision 55, replaced by Decision 82) **The Orb keeps one home.** It sits just right of the canvas zoom controls, level with the minus button, the same spot in Free and every Station layout; it no longer docks in the top bar. Only a drag by the user moves it. |

| F36 | (Owner, 2026-11-21 — Decision 58) **Smooth hours.** The hour grid scrolls smoothly with the wheel, a trackpad or a finger; the arrows glide by most of a screen; dragging near the top or bottom edge keeps it moving. (Replaces whole-hour windows.) |
| F37 | (Decision 58) **Zoom by gesture.** Pinch on a trackpad, Ctrl/⌘ + wheel, two fingers on a touch screen, or dragging the hour gutter up and down zooms the hours; the hour under the pointer stays under it; the zoom is saved once the gesture rests (`calendar.setZoom`, `krnl cal zoom`). No zoom buttons. |
| F38 | (Decision 58) **Depth.** Every other hour is a shade deeper; plans float with a soft shadow and a tick box before the name; repeating events lie flat (tint and border, no box). The hour labels sit on their lines in a 48 px gutter with room above 00:00. |
| F39 | ~~(Decision 58) No recorded rail.~~ Replaced by F43 (Decision 59): the line is back, restyled. |
| F40 | (Decision 58) **Habits are tick boxes.** A habit set for a time is a small box centred on its time line at the right of the day, in its colour, filled with a check when done; its name beside it when there is room; a click ticks it. |
| F41 | (Decision 58) **Add by typing at the bottom.** The Calendar's "add a plan" opens a field in the footer, as in Todo. "Gym fri 18:00 1h" adds the plan at once (the parsed day and time show beside the field); a name without a time opens the plan card with the name filled in. Escape closes the field. |
| F42 | (Decision 58) **A bigger Clock.** The dial takes the room the list does not need; the day's list sits at the bottom, about four rows tall, and scrolls beyond that (the row going on now stays in view). The big clock is a quiet icon at the end of the header. |
| F43 | (Decision 59) **The recorded line, calm.** Recorded time is a thin line at each day's left (4 px, 5 in a day view, 3 px from the day line; plans start 3 px after it); spans that follow each other touch; a running span is a solid fill (no stripes); the now line's dot sits centred on it; only the line itself (3 px either side) takes a click, never a plan beside it. "Recorded time" is back in the Calendar's menu. |
| F44 | (Decision 59) **Drag a repeating event.** Drag an event to another time (a weekly one also to another weekday), or pull its top or bottom edge: the event changes for every week (`habit.setSchedule`). While dragging, a ghost shows the new time; the menu has no "Move this one…". |
| F45 | (Decision 59) **Click to see, Details to change.** A left click on a plan or an event opens its info card (time, length, recorded; Start, Done, Details); Details there, or Details in the right-click menu, opens the card that changes it. |
| F46 | (Decision 59) **Lines meet.** The day-name row and the ANY TIME row leave the same room at their right as the hours' scrollbar, so every day line runs straight down. |
| F47 | (Decision 59) **Zoom you can find.** The Calendar's menu has "Bigger hours" and "Smaller hours" (it stays open between presses), with the gestures named beside them. |
| F48 | (Decision 59) **A task's mark.** A task shows a small list mark at its top right (a done one the check, a repeating event ⟳); there is no tick box before its name. Day chips say "Tmrw". |
| F49 | (Decision 59) **Habits you can tell apart.** A narrow day's habit box carries the habit's icon (or its first letter) in its colour; a habit on a day still ahead is faded with a dashed box and says "not yet"; a double-click on a habit never opens the new-plan card. |
| F50 | (Decision 59) **Edges where they are drawn.** A task's top and bottom edges are found in screen pixels on the block, so a resize starts at its drawn edge at any canvas zoom; a press on an edge that does not move changes nothing. |
| F51 | (Decision 59) **The same Clock in Free.** The dial grows with the window in Free as in the Station. A habit on the dial is a small tick box on its lane at its time, filled with a check when done; a click ticks it (not on a day still ahead). |
| F52 | (Decision 59) **One rule for adding.** While you type in the Calendar's field the plan card shows above it, filled from the words (day, time, length, deadline), as in Todo and Habits; Enter adds what it shows; "every…" opens the repeating-event card. |
| F53 | (Decision 60) **No habits on the Clock.** Habits are not drawn on the Clock's dial or in its list; repeating events are. The outer ring (the day's planned blocks ticked) shows its fill only once something is done. |
| F54 | (Decision 60) **Steady blocks.** Pointing at a block tints it; nothing else on the Calendar moves or re-renders its text. |
| F55 | (Decision 60) **One block style.** A block's mark sits at its top right whenever the block is at least ~22 px tall; names are 13 px in a full block, 12.5 px in a narrow one; events 13 px. |
| F56 | (Decision 60) **Overlaps stay as placed.** No "Fix overlap" tab over overlapping plans. |
| F57 | (Decision 60) **One look at every size.** A block 40 px or taller shows its name (up to three lines), then its time small (mono 10 px) — for an event with how often ("every week") — wrapping when narrow, then the rest of the name and the place. |
| F58 | (Decision 60) **Cards behave alike.** The Calendar's add card hides on a click away; a plan's Details card renames it on a double-click of its name; only one card or menu shows at a time; the info card shows name, when, category, planned, recorded and its buttons, nothing more. |
| F59 | (Decision 60) **Steady edits.** A resized plan or a dragged event never flashes back to its old place before it lands; letting go is not a click; the plan being resized keeps its tint; events light up under the pointer. |
| F60 | (Decision 60) **A resizable Calendar on the Free canvas.** Its right edge, bottom edge and corner resize it (420 × 360 to 1800 × 1400); the windows beside it move along and notes under it move down, so nothing overlaps, also after a swap; `krnl window size calendar <width> <height>`. |
| F61 | (Decision 61) **One lane plan.** A plan and a repeating event at the same time sit side by side, never on top of each other. |
| F62 | (Decision 61) **One drag look.** Anything carried onto the Calendar (Todo row, task card, Calendar block, canvas card, event, habit, an edge being pulled) shows as the same solid ghost at its landing slot with its name and times, gliding smoothly; what is moved or resized steps back; no browser drag picture anywhere; habits can be carried to another time. |
| F63 | (Decision 61) **A canvas card onto the Calendar** is planned (or moved) where it is let go; the card glides back to its place. |
| F64 | (Decision 61) **The day fits.** By default the whole day fits the Calendar (no scroll, no empty band); zoom only makes it taller; "Fit the day" goes back; small hours drop the half-hour marks. |
| F65 | (Decision 61) **The canvas Calendar** starts at 1400 × 1400, keeps its shape, 540 to 1400 with snaps at both ends, resizes smoothly (written once on release); the row never jumps when notes are placed. |
| F66 | (Decision 61) **Per device:** window places, visibility and canvas size never sync. No fade masks anywhere; the Year view fills its window. |
| F67 | (Decision 61) **Carried from outside:** a small box in the plan's colour follows just below-right of the pointer; a canvas card shrinks into it while over the Calendar, so the hours stay in view. |
| F68 | (Decision 61) **Pulling an edge** (plan or event) shows the new length as the ghost; the block steps back, with no tint or highlight on it. |
| F69 | (Decision 61) **A moved plan keeps the spot it was grabbed by** under the pointer (like an event); off the hours the ghost hides and the box shows. |
| F70 | (Decision 61) **Resizing the canvas Calendar keeps up:** the inside follows the edge in the same frame (scaled while moving, laid out on a pause and on release); the windows to its right never jump on release. |
| F71 | (Decision 61) **The wheel on the Free canvas:** over a Calendar whose day fits, the wheel zooms or moves the canvas; zoomed into the hours, it scrolls them; Ctrl + wheel and a pinch always zoom the hours. |
| F72 | (Owner pick "B · Rounded", 2026-12-08, Claude Design board "KRNL0 Clock redesign drafts") **Clock hands.** The dial is unchanged; the hands in most styles are rounded bars on a thin neck near the centre: the hour short and broad (to just inside the numerals), the minute long and slim (to the minute ticks), both in the style's hand colour over a small hub of the same colour; the seconds hand is a thin red line with round ends and a short tail, over a small red hub (no dot near its tip). Pixel and Brass keep their block and sword hands. Settings › Clock › Second hand: Tick or Sweep. |
| F73 | (Owner, 2026-12-09: "when the calendar is small … I'm trying to start it at 8:30, but it's not snapping to 8:30") **A half hour can always be hit.** A drag (move, resize, draw, the add card) steps by 5 minutes wherever 5 minutes is at least 4 px on screen, and by 15, then 30 minutes in a smaller Calendar (`dragStepFor`); another block's edge never pulls further than half a step. Holding **Alt** while drawing a block is precise: 5-minute steps at any size, and no landing on edges. Every Calendar, Free canvas or My layout, is the same code: what differs is only how tall an hour is drawn. |
| F72 | (Decision 61) **Readable hour numbers** in My layout and on the canvas: at least 22 px apart, each on its line; the time now hides only the number under it. |
| F73 | (Decision 61) **The hours follow the window by CSS:** resizing (or a short Station cell) never leaves a band under 23:00 and never freezes the inside; the wheel scrolls the hours exactly when they scroll. |
| F74 | (Decision 61) **A time line on what is carried:** a line to its top (or pulled bottom) edge with the exact time in the hour column; the carried block keeps its text layout. |
| F75 | (Decision 61) **The package:** carried from outside, a 3D parcel in the plan's colour packs over the Calendar and unpacks on the drop. |
| F76 | (Decision 61) **Out of the Calendar:** a plan carried out and let go elsewhere in the app comes off the Calendar. |
| F77 | (Decision 61) **A habit moves as itself:** all its boxes glide, the time line shows the time, no jump when let go. |
| F78 | (Decision 61) **The Clock follows:** while something is carried on the Calendar, the Clock (same day and half) shows it at the ghost's time. |
| F79 | (Decision 61) **A small Calendar still reads:** short events and plans keep a small one-line name. |
| F80 | (Decision 63) **One drag engine:** a task, an event and a habit are carried the same way from every place (Todo rows, card corners, canvas cards, list and layer rows, Month chips, on the Calendar): the ghost follows the pointer every frame, with no system drag box. |
| F81 | (Decision 63) **The same rules for every kind:** the step, the day (a habit and a daily event keep their days), the edges, the grab spot; Esc cancels; letting a task go elsewhere in the app takes it off the Calendar. |
| F82 | (Decision 63) **Canvas cards onto the Calendar:** a task card is planned there; a habit card gets that time; a weekly event card gets that time on its days; a one-time event card moves to that date and time. The card glides back to its place. |
| F83 | (Decision 63) **The ghost keeps its mark** (task, event, repeating event) while carried; a habit shows only its time line, across the whole week and under the habit boxes; the cursor stays "grabbing" the whole time. |
| F84 | (Decision 63) **One sound for every move:** moving a task, an event or a habit plays the move sound. |
| F85 | (Decision 63) **One overlay at a time:** opening a right-click menu closes an open info card and the other way round, anywhere in the app; one right-click with a card open opens the menu. |
| F86 | (Decision 63) **The menu button in every view:** Day, Week, Month and Year have it in the same place; Month has Habits and the events list, Year the events list. |
| F87 | (Decision 63) **Kind marks:** each Calendar block and canvas card shows its kind in its top-right corner (task, event, repeating event, habit); a missed task shows the red replan instead. |
| F88 | (Decision 63) **On the line:** a block, an event and the ghost start exactly on their time line. |
| F89 | (Decision 63) **Connections are only drawn:** a connection never moves, unschedules, groups or finishes another task. |
| F90 | (Decision 63) **Nothing moves when connections stop placing tasks:** a task placed by a chain keeps that time as its own. |
| F91 | (Decision 63) **"Add next" gives a time:** a task made after another starts where that one ends (the card and the CLI). |
| F92 | (Decision 63) **Small connection dots:** smaller, shown on hover, as easy to drag from as before; no line from a hidden card. |
| F93 | **Drag to add on the Calendar** (owner pick B, canvas "KRNL0 Drag to add time", 2026-11-24: "click and expand the box… then you name it… without right-clicking"). Press on empty time in Week or Day and drag: a box grows with the pointer (5-minute steps, 5 min to 12 h; amended 2026-11-24) and shows its times. A start within a few minutes of the time now, today, lands exactly on it. A box that starts in the past stops at the now line however far it is pulled, so it is always logged time (amended 2026-11-25); a box that starts in the future is a task or an event (below). Carried into the next day's column (Week), the box runs on past midnight there (up to 12 h; amended 2026-11-25). Every move and resize of a plan also steps by 5 minutes at any zoom, and the ghost follows the pointer with no glide, so the steps feel like no snap at all. Near another block (a plan, an event, another calendar's event) an edge lands on its edge (amended 2026-11-25, owner: "snap into the next task when I'm near it"): within about 6 px a start lands on its end or its start, an end on its start or its end, so blocks sit back to back or side by side; further away it is free and may overlap. This holds for a drawn box, a moved or resized plan or event, and a plan carried in from Todo; Alt held turns it off. On release a small card opens beside it: in the future, the day and times ("Sat 9 → Sun 10" past midnight), a name field, one row **Task · Event · Repeats** (amended 2026-11-25, owner pick "Task or event B"; it remembers the last pick) and **Add task · to Todo** or **Add event** (Enter). Task makes a plan in Todo at that time (ticked, Pomo can focus on it); Event happens once on that day; Repeats shows the days, the box's day picked; all in the past, the "what was it" field of Log past time (time-log F21/F22: names you used, plans, a kind pill), and picking a name logs the time. Esc or a click away cancels. A press without a drag does nothing; double-click and right-click keep their exact-time cards. **On a touch screen** (amended 2026-11-25, owner: "why doesn't it work on mobile with touch?"): a finger that moves scrolls the hours as before; a finger **held still on empty time for about half a second** starts the box there (a short buzz where the phone has one), then it grows with the finger like a mouse drag, and the page does not scroll under it. A hold let go without a drag opens the card for half an hour (to the now line from the past). The long-press menu and text selection stay shut while the finger is down (`CalendarNode/holdToDraw.ts`). |
| F94 | **Drag round the Clock** (same pick). Press on an empty part of the dial and drag round: the time is drawn as a wedge in the 12 hours shown, in 5-minute steps; a start within a few minutes of the time now lands on it, and a drag that starts in the past stops at now (as F93). Carried past the 12 (amended 2026-11-24, owner: "without creating another layer") the dial itself turns to the other half, AM to PM, or past midnight to the next day, and the wedge goes on there with a "+1 day" mark when the day changed; there is no outer ring. The card keeps the whole stretch (at most 12 h). On release the F93 card opens at the pointer: past time is logged, future time becomes an event. Arcs, wedges and dues keep their own click. On a touch screen it starts with the same hold as F93 (amended 2026-11-25). |

## Non-Functional Requirements

| ID | Requirement |
|---|---|
| NF1 | (Decision 63) **No layout read while the pointer moves** in a drag: the Calendar is measured when the drag starts (and after a scroll, a wheel or a resize). |
| NF2 | (Decision 63) **No page-wide restyle** at the start or end of a drag: no style rule reads the drag marker. |
| NF3 | (Decision 63) **A drop is drawn where it lands** in the first frame after letting go; the board changes after it. |
| NF4 | (Decision 63) **A move does not redraw the moved card** or the canvas's own layers. |
| NF5 | (Decision 63) **Pulling an edge shows the block as it will be:** the Calendar draws it at its new times while pulled (same text, same style); nothing changes when it is let go. |
| NF6 | (Decision 63) **Nothing pops when it lands:** no landing or press-in animation on a plan, like a repeating event. |
| NF8 | (Decision 63) **The Clock follows a carried item smoothly:** one arc of its own glides with the ghost; the Clock window is not drawn again on every step; the original steps back while carried. |
| NF7 | (Decision 63) **The canvas holds still under a carried card:** no auto-pan over a Calendar or outside the canvas; the hidden card is not redrawn on every move; a carried card lands in the same moment as a move on the Calendar and goes home unseen, then fades in; the package fades (no bounce or spin). |

## Gherkin Scenarios (ATDD)

```gherkin
Feature: Carrying a canvas card onto the Calendar is as calm as moving a repeating event (NF6, NF7)
  Scenario: The canvas holds still while a card is held over the Calendar
    Given a task card on the canvas and the Calendar docked beside it (or reaching past the window edge)
    When I carry the card over the hours and hold it there
    Then the canvas does not pan and the card is not redrawn
    And the ghost follows the hours under the pointer

  Scenario: Letting go lands it like a move on the Calendar
    When I let go over a slot
    Then the ghost stands where it lands and the block appears there with no pop
    And the card is back in its own place on the canvas, fading in (it never grows over the hours)
    And the package fades into the slot

  Scenario: Pulling an edge shows the block as it will be (NF5)
    Given a repeating event from 14:00 to 15:30
    When I pull its bottom edge down three steps
    Then the block is drawn longer and its times read "14:00–15:50" in the same style
    And when I let go nothing changes
```

```gherkin
Feature: Plan and reality stay readable when tasks overlap

  Scenario: F1 — parallel fork
    Given a task forks into three parallel tasks starting at 10:00
    Then the calendar shows three equal-width lanes for them
    And the clock shows them on three concentric lanes

  Scenario: F2/F3 — reality next to the plan
    Given 45 minutes of work tagged "Study math", a pause, and a break
    Then the rail shows a solid block in Study math's colour, a gap, and a hatched block

  Scenario: F9 — chain push notice
    Given "Task b" follows "Task a" (09:00–10:00) in a chain
    When "Task b" is dropped at 09:00
    Then a notice says it was placed at 10:00
```

Tests: `tests/unit/renderer/laneLayout.test.ts`, `src/renderer/components/nodes/CalendarNode/__tests__/WeekView.pushNotice.test.tsx`, the ClockNode arc tests. Visual check: `npx vite --config vite.preview.config.ts`, then open `/?solo=calendar` or `/?solo=clock` (dev fixture board).

```gherkin
Feature: Readable parallel tasks and pomo highlights

  Scenario: F28 — clashing plans in a narrow week column
    Given Read chapter A, Read chapter B, Read chapter C and Call with Sam overlap in a 136 px week column
    Then each is its own bar at its own time
    And the bars read RA, RB, RC and C
    And there is no "+N" chip and no plan is hidden

  Scenario: F31 — a plan alone in a narrow week column
    Given the Calendar is 360 px wide in the Station layout and "Study math" is the only plan at 09:00 on Thursday
    Then its block reads "Study" and "math" on two lines
    And a block one line tall shows the first line of its name
    And plans that clash in that column are still letter bars

  Scenario: F28 — drag a bar to unschedule it
    Given the bar "C" for "Call with Sam"
    When I start dragging it
    Then "Drop here to unschedule" appears at the bottom of the calendar
    When I drop it there
    Then "Call with Sam" has no time and is back in Todo
    And the drop zone is gone

  Scenario: F28 — line up plans that clash
    Given Email, Pay rent and Plan week all start tomorrow at 14:00 (20, 20 and 30 minutes)
    When I click the "Line up" tab above them
    Then Email is at 14:00, Pay rent at 14:20 and Plan week at 14:40
    And `krnl cal lineup Email "Pay rent" "Plan week"` does the same

  Scenario: F29 — tracked time fills a track
    Given 2h35 of focus recorded on Saturday
    Then Saturday's track at its left is filled where I worked, next to Saturday's plans
    And the header reads "SAT 7 2h35"

  Scenario: F15 — no block narrower than a readable lane
    Given any column width
    Then every block with a name is at least 96 px wide, or it is a letter bar (F28)

  Scenario: F16 — pomo spans sit behind the plan
    Given a 25 minute focus span and a 5 minute break
    Then both are drawn as bands behind the task blocks
    And the focus band is a tinted wash and the break band is a hatch
    And dropping a task onto that time still schedules it

  Scenario: F4 — left-click a recorded span on the calendar (#203)
    Given a 25 minute focus span at 09:00
    When I left-click it on the calendar
    Then its details popup opens with 09:00, 09:25 and "Counts toward"
    When two recorded spans overlap where I left-click
    Then the picker lists both, and picking one opens its details

  Scenario: F21 — a tagged span names its task (#204)
    Given a focus span tagged "build cluster" and "build cluster" is done
    Then the calendar band is labelled "build cluster"
    And its right-click menu shows "Tagged: build cluster"
    And its details popup is titled "build cluster"
    When "build cluster" is deleted
    Then "Counts toward" reads "build cluster (deleted)"

  Scenario: F17 — retag a focus span from the calendar
    Given a focus span tagged "Math"
    When I right-click it on the calendar and choose "Tag → Physics"
    Then the span counts toward Physics

  Scenario: F18 — same menu on the clock
    Given the same task and focus span
    When I right-click the task arc and the wedge on the clock
    Then I see the same actions as on the calendar (the task menu has no "Details…")

  Scenario: F19 — delete a segment from the CLI
    When I run "pomo segments --date 2026-11-01"
    And I run "pomo delete-segment <id>"
    Then that span is gone from the calendar, clock and analytics
```

```gherkin
Feature: No scrolling in Calendar and Clock

  Scenario: F20 — hour windows
    Given a Calendar panel that fits 6 hours
    When I scroll down once over the grid
    Then the grid shows the next 6 whole hours and the pager reads the new range
```

```gherkin
Feature: Readable events (F32)
  Given a class "B112 Front-End Development (PÜ) – WH C 442" on Thursday 14:00–15:30
  When I look at the week at the default zoom
  Then its block reads "B112 Front-End Development (PÜ)", "14:00–15:30" and "WH C 442"
  And the block is a flat tint with no hatching

Feature: Calm grid and clear today (F33, F34)
  Then the gutter shows "13", "14" and no ":30"
  And today's date is in the accent circle
  And the time now is in the gutter on the now line

Feature: The recorded line (F43)
  Given I recorded 09:00–09:25 and 09:25–09:50 today
  Then today's column shows one unbroken line from 09:00 to 09:50 at its left
  And the now dot sits on that line
  When I click a plan right beside the line
  Then the plan's card opens, not the recorded span's

Feature: Drag a repeating event (F44)
  Given "Lab" repeats on Tuesdays 14:00–16:00
  When I drag it down an hour and over to Wednesday
  Then "Lab" repeats on Wednesdays 15:00–17:00, every week
  When I pull its bottom edge down 30 minutes
  Then it lasts 2h 30m every week

Feature: Click to see (F45)
  When I click a plan
  Then its info card shows its time and length with Start, Done and Details
  When I press Details
  Then the card that changes it opens

Feature: Habits (F49)
  Given tomorrow has "Gym" at 11:00
  Then its box is faded and dashed and says "not yet"
  When I double-click today's "Gym" box
  Then it is ticked and unticked, and no new-plan card opens

Feature: One rule for adding (F52)
  When I type "Gym fri 18:00" in the Calendar's field
  Then the plan card shows Fri 18:00 above the field before I press Enter
  When I press Enter
  Then "Gym" is on Friday at 18:00

Feature: One drag for everything (F80-F84)
  Given "Write report" is a row in Todo
  When I drag the row onto Wednesday at 10:00
  Then a ghost with the task mark follows the pointer to 10:00, and no grey box shows
  When I let go
  Then "Write report" is on Wednesday at 10:00 and the move sound plays
  When I drag the "Run" habit card from the canvas onto 18:00
  Then "Run" is at 18:00 on its days, and the card glides back to its place

Feature: One overlay at a time (F85)
  Given a plan's info card is open
  When I right-click another plan
  Then the info card closes and that plan's menu opens

Feature: Connections are only drawn (F89-F91)
  Given "Draft" (09:00-10:00) is connected to "Review", which has no time of its own
  When KRNL0 opens this board
  Then "Review" is at 10:00 as its own time
  When I move "Draft" to 14:00
  Then "Review" stays at 10:00
```

Feature: Drag to add (F93, F94)

  Scenario: F93 a box in the past logs time
    Given it is 23:00
    When the user drags on empty hours today and types "Chess" in the card
    Then a recorded span named "Chess" covers the box

  Scenario: F93 a box in the future adds an event
    When the user drags on empty hours later today, names it "Design review" and presses Enter
    Then a one-time event "Design review" is on that day at the box's time

  Scenario: F94 the Clock carries on past 12
    When the user drags round the AM dial from 9 past the top to 3
    Then the dial turns to PM, no outer ring is drawn, and the card says 09:00 → 15:00

  Scenario: F93/F94 a start near now lands on now
    Given it is 15:02
    When the user drags round the PM dial from 3 to 6
    Then the card says 15:02 → 18:00
    And on the Calendar a drag that starts just after 12:00 at 12:02 starts at 12:02

  Scenario: F93/F94 a drag from the past stops at now
    Given it is 15:02
    When the user drags round the PM dial from 12 past 3 to 6
    Then the wedge stops at 15:02 and the card logs 12:00 → 15:02
    And on the Calendar at 12:02 a box pulled from 10:00 to 14:00 stops at 12:02 and logs
    But a drag that starts after now is still an event

  Scenario: F93/F94 on a touch screen, hold then drag
    Given the Calendar on a phone
    When a finger moves at once on empty hours
    Then the hours scroll and no box is drawn
    When a finger is held still on empty time for half a second
    Then a box starts there and grows as the finger drags, and the card opens on lifting
    And a hold lifted without a drag opens the card for half an hour
    And on the Clock a held finger dragged round the dial adds the time the same way

  Scenario: F93 the card asks: task or event
    When the user drags a box later today, picks Task, types "Study" and presses Enter
    Then a plan "Study" is in Todo at the box's time and length
    And the next box's card opens on Task

  Scenario: F93 a box runs past midnight
    When the user presses on Saturday at 22:00, drags to the bottom and on into Sunday's column at 01:00
    Then the box goes on at the top of Sunday and the card says Sat 9 → Sun 10, 22:00 → 01:00

  Scenario: F93 near another block it lands on its edge
    Given an event from 10:00 to 11:00
    When the user presses at 11:08 and drags down to 12:20
    Then the box is 11:00 → 12:20, right after the event
    And with Alt held it is 11:05 → 12:20
    And a plan moved so its end comes near 12:00 under a block at 12:00 ends at 12:00

## The Clock's plan rings (2026-12-17)

The half you look at draws as many rings as its own plans need: one, and more only where plans run at the same time. The dial keeps room for the busier half, so it is the same size in both; fewer rings stand in the middle of that room. (The morning used to show a second, empty ring because the afternoon had parallel plans.)

## Days under each other (owner, 2026-12-17)

The day and week views lie one of two ways, per board: **days side by side** (hours down, the default and exactly as before) or **days under each other** (each day a row, the hours to the right, their scale at the top). It is one view, not two: `calendarAxis.ts` is the only place that knows which way time and days lie, and every drawing, hit test, drag, scroll and zoom of `WeekView.tsx` speaks of time and lane through it. Month and Year are not affected.

| # | Requirement |
|---|---|
| F95 | **The setting.** The Calendar's menu has one switch, "Days under each other", ticked while it is on (amended 2026-12-17, owner: "click to change, not 2 options"), in Easy too. Kept in the Calendar's state (`direction: 'columns' \| 'rows'`, missing = columns, no migration), one undo step. Like the zoom it belongs to the board, so it syncs: switching on one device switches the others. `krnl cal direction [columns\|rows] [--json]` does the same; alone it says which. |
| F96 | **One engine.** Moving, pulling an edge (`ew-resize` in rows), drag to add (into the next day's row too), double-click, right-click, clicks on cards, drops from Todo and the canvas, the any-time strip, snapping, the now line's reach and touch holds work the same both ways (`WeekView.direction.test.tsx` runs them in both). In rows the line of what is carried comes down from the scale of hours with its time on it. |
| F97 | **Rows share the window.** The seven days share the height equally; a day with more plans beside each other than fit is thicker, and only then the days scroll (opening at today). A day is filled as a column is (amended 2026-12-17, owner: "wtf are these gaps under the nodes … make it look as natural as the side"): nights and plans reach from the recorded line to the day's bottom line, in a week and in a single day, and habits lie over them on that line. Only a stack of thin lanes keeps its foot free where a habit is, so no name is covered (`stacksOf`). What is carried or drawn is one lane thick too. The scale of hours stays at the top, the day's name (and what was recorded) at the left, then a column for any-time plans, deadlines and all-day events (a slim drop strip when empty). The week's arrows are in the header. |
| F98 | **The hours scroll.** An hour is at least 52 px wide (a short name fits, the 5-minute step works); a window with room for 24 of them shows the whole day, a smaller one scrolls sideways and opens near now. A plain mouse wheel moves the hours (the days, when they do not fit; Shift always the hours); Ctrl + wheel, a pinch and dragging the scale zoom around the pointer; the pager sits over the names. Something carried that rests at the edge of the hours moves them on. Zoom is one value for both directions. |
| F99 | **Names stay readable.** Plans at the same time lie in lanes under each other. A name is never turned, never cut to a letter and no word of it is broken: it wraps inside its block where it fits (up to four lines in a tall day, `insideLines`), and stands as plain text beside a block that is too short: a block is always exactly as long as its time, never as long as its name (amended 2026-12-17, owner) (two lines at most in a usual row, with the time under it where there is room; only a longer name ends in dots, the rest is in its tooltip and card). The lane plan keeps that room free, so nothing covers a name, and the name is pressed and dragged like its block. At the very end of the day it stands before the block (`rowsLayout.ts`). |
| F100 | **Habits** stand on the day's bottom line, over the plans, each on its time: ticks only, in a week in both directions and in a single day in rows (amended 2026-12-17, owner: "keep habits icons only"; the name is in the tooltip). Two at the same time stand above each other. Moved, all its ticks step with the time line together. |
| F107 | **Moving a plan or an event** (amended 2026-12-17, both directions) shows two things only: the original, faded, where it was, and a dashed outline with its name and times where it would land, with the time line. No card follows the pointer. |
| F108 | **The recorded line and sleep** (owner, 2026-12-17, both directions). The line of recorded time starts where you woke up, goes around naps and ends at the time now; nothing recorded is drawn after now; days ahead have none. A box cannot be drawn on sleep, one beside it stops at it, and "Log time here" is off on it. |
| F109 | **How long** (owner, 2026-12-17). A big block (110 x 48 px or more) says its length after its time, in the time's grey with a slight green; smaller ones do not. The card a left click opens says it for every plan and event. The time itself is only in a block big enough to hold it whole; a name beside a short block stands alone (rows). |
| F110 | **Rows: the days' column is narrow** (44 px, 36 on a phone): the weekday, the date and what was recorded under each other, so the hours get the room. |
| F111 | **One rule, two pictures** (owner, 2026-12-17: "this logic should apply on both cause they are visualisations of the same concept"). What can be added where is decided in one place for the Calendar and the Clock (`addableAround` in `shared/health/sleepSpans.ts`), and recorded time ends now in both (`untilNow`). A change to one view's logic is made there, never in one view alone. |
| F112 | **The Clock's middle is tidy.** The night is one small line on the dial's middle axis (a moon, how long, when you got up), above or below the hub, wherever the hands are not. While a span is drawn, that line and AM/PM step aside for its times. A click on the night still opens its card. |
| F113 | **The add card stands beside what you add** (owner, 2026-12-17: on top of it "is annoying"), on the Calendar and the Clock: beside the box or the whole dial, where there is no room beside the drawn wedge (`addCardSpot`). |
| F114 | **Defaults** (owner, 2026-12-17). Days side by side; nights shown with the hours slept; the sleep stages hidden until asked for (Calendar menu, or the right-click menu of a night), in the Calendar and the Clock alike. |
| F101 | **Recorded time** is the thin line along the top of a day, the now line's dot on it. Each day draws its own part of the now line (the days are not all as thick). |
| F102 | **Sleep**: the night fills its day from top to bottom; the stages lie along its bottom, the wave up (F89's rule for when they show is the same), the words over them, and they stay in view while a night is scrolled halfway out. |
| F103 | **Phone**: all seven days at once, the hours under a sideways finger, instead of three and a half days (the columns' strip). Names are short ("T 17"). A single day needs no name column. No hour pager on a phone. |
| F104 | **A narrow single day** stays on its hours in rows; the list (under 360 px) is only for columns, where parallel plans do not fit. |
| F105 | **Tours** say where things are either way: steps with `days: 'columns' \| 'rows'` differ in their words (the right edge, the line along the top, the strip beside the day's name). The rows lines are shown and stay silent until they are recorded (`gen-tour-voice.ts` makes them). |
| F106 | **iPad upright**: the Calendar over the Clock takes about two thirds of the height; under 860 px of height the Clock steps aside (it is on Today). |

```gherkin
Feature: Days under each other
  Scenario: F95 — switched and remembered
    Given the Calendar shows the week
    When I choose "Days under each other" in its menu
    Then each day is a row and the hours run to the right
    And it is still so after a restart, and Undo takes it back

  Scenario: F96 — a plan moves in time and day
    Given days under each other
    When I drag a plan down one row and to the right by an hour
    Then it is on the next day, an hour later

  Scenario: F99 — a short plan says its name
    Given a 15-minute plan "Groceries" beside another at the same time
    Then both names are whole and upright, and neither covers the other

  Scenario: F103 — on a phone
    Given a phone with days under each other
    Then all seven days are in view and a finger moves the hours sideways
```
