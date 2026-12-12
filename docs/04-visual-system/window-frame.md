# The window frame

One standard for the top and the bottom of every window (Timer, Todo, Calendar, Clock, Habits, Analytics, Terminal). The same job is always in the same place, at the same size. A window builds none of these rows itself: it uses the classes in `src/renderer/styles/window-frame.css`.

## Why

Each window used to be built on its own. Switching views sat in four different places (bottom tabs, two loose buttons, an icon switch, an icon row), adding sat in three, header heights and paddings differed from window to window, and the bottom of each window looked different. The owner could not predict where anything was.

## The rows

```
┌──────────────────────────────────────────────────────────────┐
│ ● NAME  context                          [ VIEWS ]  [ ≡ ]    │  header  36px
├──────────────────────────────────────────────────────────────┤
│ ‹  where in time  ›   [Today]                                │  (2026-12-10: no separate time row — see "Two lines at most")
├──────────────────────────────────────────────────────────────┤
│                                                              │
│  the window's own content                                    │
│                                                              │
├──────────────────────────────────────────────────────────────┤
│ add a …                                               ↵      │  footer  44px (only if there is something to do)
└──────────────────────────────────────────────────────────────┘
```

| Row | Class | Size | Holds, left to right |
|---|---|---|---|
| Header | `.kw-head` | 36px, padding 0 12px | status dot (`.kw-dot`), name (`.kw-title`), context (`.kw-ctx`: a count, a week, a page name), spacer (`.kw-sp`), the view switch (`.kw-views`), buttons (`.kw-btn`), the menu or settings button last |
| Time row | `.kw-range` | 32px, padding 0 12px | earlier (`.kw-btn`), the label (`.kw-range__label`), Today (`.kw-btn`), later (`.kw-btn`); anything else that belongs to the time shown |
| Footer | `.kw-foot` | 44px, padding 0 12px | the one thing you do in this window: the add field (`.kw-add` + `.kw-kbd`), or the main button(s) (`.kw-action`, `.kw-action--primary`) |

## Rules

1. **Views go in the header, top right, as one `.kw-views` switch** (two or three views: Clock, Habits, Timer, Analytics' range). **The Calendar's four views are one menu button** ("Week ▾"). Never tabs at the bottom, never loose buttons, never an unlabelled icon row for the main views.
2. **Adding goes in the footer** for Todo and Habits: `add a …` as the last row, with the `↵` hint. **The Calendar adds from its header field, which also searches** (2026-12-10). No `+` button in a header or a time row.
3. **The main button goes in the footer** (the Timer's START / STOP). Secondary actions sit beside it in the same row at the same height, never as a text link under it.
4. **One size per kind of control.** Header and time-row buttons are 22px high (`.kw-btn`); footer actions are 30px high (`.kw-action`); the view switch is 22px high.
5. **A window with nothing to add or do has no footer.** A window that does not move in time has no time row.
6. **Colour is the window's own; size and place are not.** Analytics and the Terminal keep their own header colours on top of `.kw-head`.
7. **A new control gets a slot, not a new spot.** If it does not fit a slot above, it goes in the window's menu or its content, not in the frame.

## Where each window stands

| Window | Header | Time row | Footer |
|---|---|---|---|
| Timer | name ("Timer" in every mode; "· break" while on a break); recorded spans; SESSIONS / STOPWATCH switch (Advanced); settings | — | START / BREAK / STOP, and "log past time" when idle |

**The Timer is a clock first** (owner pick A, 2026-11-19). The stopwatch face is the time, large and centred; its state in words under it (Not running, Recording, On break); then today as one line over the day strip ("2h 35m recorded · 15m break"). There are no total tiles. The face sits in the middle of the room the window has, in both modes. When a plan is due now and the Timer is not running, its card (the plan's name and **Start on it**) is the one choice shown; "pick something else" hides it and the picker line comes back.
| Todo | name with the open count, overdue count | — | add a plan |
| Calendar | name; **one field that searches and adds**; Day / Month / Year: ‹ the day, month or year › in the header; **Today** only when away; the view as one **Week ▾** menu; one menu | none (week: ‹ › sit in the corner of the day-names row, the month on the first day) | none: the header field adds (day and week views) |
| Clock | name; ‹ day › Today (only when away from now), AM / PM; DAY / WEEK; big clock | none | — (the plans are written beside the dial, each joined to its arc) |
| Habits | name with the week; WEEK / MONTH / YEAR; settings | — | add a habit |
| Analytics | name; totals as plain words; settings | the page icons (one each, the current page named beside them), then the range switch; the range moves to a second line in a narrow window | — |
| Terminal | traffic lights, label, live badge | — | — |

## Rows inside a window

- **A list row is one line** in a narrow window: the name, when, how long. The tag shrinks to its dot and the tracked time steps aside (tooltip, plan card). The full row shows in a wide window.
- **No unlabelled switches.** A group of icon-only toggles goes into the window's menu as named rows (the Calendar's layers).
- **No repeated rows.** A row that says what another row already says is not drawn (the Calendar's day view has no day-name row: the time row names the day; the Clock has no week rings or "now" box under the dial: the WEEK view and the list say it; the Timer has one progress row, the session dots).
- **One name per window.** The header says what the top-bar toggle says: Timer, Todo, Habits, Calendar, Analytics, Clock. A window is not renamed by its mode.
- **In a narrow window the name gives way first**; the view switch and buttons stay whole.

## The top bar

Brand, the canvas switcher (Advanced), "saved", the window toggles, the layout switch, Help, Settings. A toggle carries the name its window shows: Timer, Todos, Habits, Calendar, Terminal, Analytics, Clock (no abbreviations). FIT shows only in the Free layout (Station's canvas has its own fit control). Light / dark is in Settings → General. No breadcrumb.

## Cards (the plan card, the Calendar card, the habit card, Log time)

**One design for every card that adds or edits one thing** (`ui/addCard.tsx`; owner pick A of three drafts, 2026-11-19): the plan card (Todo's add card and "When…"), the Calendar's "New here" card, the habit card and "Log time you didn't record".

**A card is a list you read.** The name with an X, then one filled block with a line per setting (its name on the left, what it is set to on the right), then one main button across the card.

| Part | Rule |
|---|---|
| Box | 330 px wide, 16 px padding, 14 px between parts, 14 px corner |
| Top line | the name (17 px, semibold, reading font), then the X in a 28 px filled square |
| The block | one filled block (`--paper-2`, 12 px corner), a hairline between lines. **No outlined boxes anywhere on a card** |
| A line | 42 px: the setting's name in sentence case on the left (Time, Length, Deadline; never small capitals), its value or control at the right |
| The day line (plan card) | the first line of the block: at most three days and **Date**, equal widths, always visible, one press. The chosen day is solid lime. Days are named in full (Tomorrow, not Tmrw). A date that is none of the three shows on Date. Pressing the chosen day again clears it |
| Controls in a line | 30 px tall, filled one shade lighter (`--paper-3`), 8 px corner: the option pill, the two stepper buttons around a value, the time field, the select |
| Chosen | a day you pick is solid lime; an option you switch on (Any time, Tick) is tinted lime; a two-way switch (Once / Repeats) lifts the chosen side |
| Type | words in the reading font (`--font-read`); times and numbers in the code font |
| Things you can do | one row of filled buttons, 36 px; the long "Done on Mon 16" label keeps its room (Won't do then shows as its icon) |
| Footer | the main button across the card, 40 px. A quiet second action (No day) sits to its left, only when there is a day to clear |

A card does not set its own width, padding, gap, control height or button size.

- **Short by default.** Day chips (Today, Tmrw, one more) and **Date**; the month opens only when Date is pressed. Then time, length; a reminder once it has a time; the deadline as one row ("Add a deadline"), which opens the same day picker.
- **One action row, in the menus' order:** what happened (Mark done / Done on … / Not done yet), Won't do, Delete (the one icon-only button), and More for the rest (the timer, Show).
- **The main button says Save** (Add when adding). "Done" only ever means the plan is done.
- **The close button is an X.** No icon is used for two meanings.
- **Feedback at once.** Every button answers the press (a 3% squeeze); the card arrives from where it was opened in 140 ms; neither moves with reduced motion.
- The same card opens from the Todo row, the Calendar block and the board card's "When…".

## The status bar

Advanced: workspace, Claude, the Timer (rounds and state), the day; nodes, edges, zoom, version. Easy: the Timer's state in a word (idle, recording, break), the day, the version. The board's plumbing is not shown in Easy.

## Floating widgets

A widget tucked at a screen edge (the ambient radio) shows only its 14px tab. No part of its body may sit on top of a window.

## Alignment (2026-11-20)

- Every control in a header or time row is 22 px tall and centred on one line, the label included. No rule may make one segment of a switch taller than the switch.
- A window's body fills the window in both layouts: the footer is always at the bottom edge, never with empty space under it.
- **Today** is the same button in every window (the Clock's is no longer wider, bolder or filled).
- A range on a card is written "15:30 – 17:30": the field, then the other end at the same size.
- Popups that open from a plan (the Clock's plan popup, the "what are you doing" list) follow the card rules: reading font, sentence case, filled buttons, no outlined boxes.
- **Calendar, Year:** the months always fit with 12 px clear at each side; an empty day is one clear shade above the window; the time row is ‹ year Today ›; one line under the months names the two colours.

## The window standard (owner pick, 2026-11-20; Decision 48)

Every window's top and bottom are built from the same parts in the same order. The sizes and the look are set once, in the last block of `styles/window-frame.css`.

**Header (40 px):**
1. The window's dot, then **the name** in normal letters (Timer, not TIMER), 13.5 px semibold, reading font.
2. **One short fact** after it when there is one, as plain words: `18` and `3 overdue` (Todos), `Week 47` (Habits), `Recording` / `Break` / `Paused` (Timer). No pills.
3. **The view switch**, the same control everywhere: a quiet filled bar (28 px), 24 px segments, the chosen view lifted one shade. Not outlined, not lime. Words in normal letters; AM / PM stay capitals.
4. **At most two icon buttons** at the far right, 28 px, no outline. Settings is the last one.

**Where in time (2026-12-10: in the header, no row of its own):** ‹ label › sit in the header line after the name or the field; **Today** is a small filled chip shown only when you are elsewhere; a second switch (AM / PM) sits after them. The Calendar week puts its ‹ › in the corner of the day-names row. (Analytics keeps its page icons and range on a second line.)

**Footer (48 px):** a bar at the bottom edge with a line above it. It holds the add field (Todos, Habits; reading font, 13.5 px, with a filled ↵ key) or the main button (Timer). Other actions sit in the same row as quiet filled buttons, 34 px. No second row. **No underlined text links, anywhere.**

**Edges:** 16 px at the left, 12 px at the right, 8 px between parts.

The "01 · spine · 05" badge that sat over a window's header in the Free layout is no longer drawn.

## Timer A: one face (owner pick and corrections, 2026-11-20)

- **Both modes are the same screen.** The time (64 px, code font, always at full brightness), one row under it with what you are on, then today.
- **Two layers, not three.** There is no line of words under the time. The state is said in the header beside the name: Recording (lime, with a lime dot), Break, Paused. The time never dims.
- **The row under the time:** one rounded button with what you are on ("What are you doing?", "No task", or the name). In Sessions the four session dots sit to its left. A plan that is due now is the same rounded button with the plan's name and "planned now"; × brings the normal button back. There is no Planned now card.
- **Today:** "Today" and "2h 35m recorded" on one line (the breaks and span count are in its tooltip), over a 10 px day strip.
- **The clock face setting:** Standard is this face. The other faces (Blocks, LCD, Vapor, …) are still a choice in settings, and a frame style may still name its own.
- **Footer:** the standard bar. Buttons in normal letters: Start, Start session, Continue …, Pause, Break, Stop, New, Log past time.
- **Settings:** one filled block, a line per setting with "− 25 min +"; the faces as a grid of filled buttons; Cancel and Save in the standard footer.

## Two styles, chosen in Settings (owner, 2026-11-20)

- The app offers two styles: **Paper** and **Pro**, each in light and dark. They are chosen in **Settings → General → Appearance**. The frame-style button on the canvas tool panel is gone.
- The other six styles (Synthesizer, Telemetry, Nuclear, Blueprint, Macintosh, Submarine) stay in the code but are not offered; a board that had one opens as Pro.
- **The Timer has one clock.** There is no choice of faces in its settings; a face saved earlier is ignored. (`krnl pomo face …` still stores the value; nothing draws it.)

## Cards: nothing opens as a second pane, and no small extras (owner, 2026-11-20)

- **Deadline** opens in place under its line, the way Date does: Today, Tomorrow, In a week, None, then the month. Only one month is open at a time. There is no "back to When".
- **Habit card:** no helper sentence under Goal (it is the Tick button's tooltip) and no link under the main button. A repeating event is made from the Calendar's + (Repeats).
- **Log time:** no "Fill a gap" chips. When the time overlaps something recorded, one tinted line says so, with a filled button: "Use 00:15–00:55".

## Nothing is cut at an edge (owner, 2026-12-11)

"Once and for all fix the clipping." Windows scroll and round their corners, so anything drawn outside an element is cut by the nearest box that clips it (overflow other than visible). Three rules keep that from happening:

1. **Focus rings are drawn inside their element.** `window-frame.css` sets `outline-offset: -2px` for every `:focus-visible` inside a window (`.mother-frame`), a card (`.kw-card`) and the phone and iPad shell (`.m-shell`). A component never sets a positive offset there.
2. **Highlights inside a picture sit a stroke's width inside their cell** (a ring, a hover box, the open day), so the picture's edge never halves the stroke.
3. **A card that opens gives the focus back only to the keyboard.** After a click or a tap nothing keeps a ring; after Esc the focus returns to the card that opened it.

The dev builds check it. `src/renderer/dev/overflowGuard.ts` (`findCuts`) looks every few seconds at every window and warns once in the console for a part that reaches past the box that clips it, and for chart labels that touch:

    [ui-rule] "Focus" (analytics-card-focus) is cut by an edge

A box that scrolls on that axis is not a cut (a row half out of sight in a list is scrolling), and neither is a window panned off the canvas. In the page, `window.__krnlCuts()` lists the cuts at once; walk it at the owner's sizes (phone 390×844, 375×667 and 320×568; iPad 820×1180, 768×1024 and 1024×768; desktop 573×717 and 355×474) after any layout change. A part that is meant to reach past its box carries `data-cut-ok`.


## Two lines at most (owner, 2026-12-10)

The header chrome was taking most of a small Calendar: header, a "Week of …" row, day names, the any-time strip and an add bar. The rule now:

- **Line 1 is the header and holds where you are in time.** ‹ › and the day, month or year sit in it (Clock, Calendar Day / Month / Year). **Today** is shown only when you are somewhere else.
- **Line 2 is only for a row the content itself needs**: the Calendar week's day names (its ‹ › sit in that row's corner, so the columns stay over their hours). No separate time row.
- **The Calendar's field** is in line 1: type a word to find plans and events (results under the field; Enter or a click shows that day); type a time ("Dentist fri 15:00") and its card opens under the field; Enter adds it. `sys cal search <words>` does the same search. There is no add bar at the bottom.
- **The Calendar's four views are one menu button** ("Week ▾"); switches of two or three (Day / Week, AM / PM, Habits' Week / Month / Year) stay switches.
- **A narrow header gives way in this order:** the window's name, then long words (the date gets short, the field's example goes), then two-way switches become one chip (AM / PM → "PM"), then the big-clock icon. Nothing wraps to a third line.
- **The Clock's plans** stand in columns beside the dial, each joined to the middle of its arc by a thin line; the dial keeps the full height. A side with more plans than fit shows names only. In a narrow, tall window the names sit in a grid under the dial instead.
- **The any-time strip** under the day names stays (it is where a plan with no hour is dropped), slim when the week has nothing in it.

## Sizes per style (owner, 2026-12-10)

Every control in a header is **one height**: keys, switches, the Calendar's field, the date control (‹ label ›), the view button. A switch's segments are one step smaller. The values live in CSS variables (`--k-ctl-h`, `--k-seg-h`, `--k-foot-inset`; `styles/window-frame.css` and `styles/themes-2026.css`), never in a component.

| Style | Header | Control (`--k-ctl-h`) | Switch segment (`--k-seg-h`) | Footer: field / Timer buttons | Footer inset from the window's edge |
|---|---|---|---|---|---|
| Pro, Paper (base) | 40 px | 28 px | 24 px | 48 px bar | 0 |
| Tonal | 52 px | 34 px | 28 px | 48 px pill / 34 px pills | 12 px (`--k-foot-inset`) |
| Digital | 32 px | 24 px | 20 px | 30 px keys | 0 |

- **One centre line.** Every control in a header shares its vertical centre; footers of windows side by side share theirs (the Timer's buttons and the Todo / Habits add fields sit at the same height above the edge).
- **Where in time is one control:** `ui/DateNav.tsx`, a single pill ‹ label › at control height, in the Clock and every Calendar view. Today is its own chip, shown only when you are elsewhere; in a very narrow header it folds into the date (press the date to go back).
- **The Calendar's gutter is one column:** the week number over it, the any-time icon and the hour numbers share its right edge (8 px in).
- **The main action carries your accent** in every style (Tonal: the accent pill; Digital: a key tinted with it, its icon lit); quiet actions stay neutral.
- **The Clock's dial comes first:** names beside it only where it keeps at least 90% of its full size; their lines start at the dial's edge and never cross a ring. The big-clock button is always there.
- **Checked by measurement**, not by eye: a script measures each header's control heights and centres, each footer row's centre line, and any text cut by its box, in every style at 1440×900 Station, the Free canvas, 480 and 351 px windows and the web app's iPad and phone shells (see #335).

## Nothing moves when you switch (owner, 2026-12-10)

- A control one mode has and another hasn't keeps its place, empty: the Timer's settings key in Stopwatch, the Clock's day controls and big-clock key in Week. Today keeps its room while you are on today (in a tight header it folds into the date: press the date).
- A switch's chosen segment is lifted by its fill, not a bolder font (bold made it wider).
- Date labels have a least width, so the keys after them never shift as dates change.
- **The Calendar's arrows:** Week and Month put ‹ › at the two ends of the day-names row, the period's name stays in the header; Day, Year and narrow weeks / months keep the header date control.
- **The any-time band** is part of the day-names band (no line between them, no column lines); its icon shows only when the week has something with no hour.
- **Tonal corners:** continuous (Apple) corners on the windows: a 26 px arc eased into the edges; inner corners nest (window radius minus the 12 px gap: 14 px for the footer field and Timer buttons, both 44 px tall).
- **Grips** to move a window appear when you move over it; **the divider** between Station windows is a short rounded grip, not a full-height line.

## Corners, the small Timer and the Terminal (owner, 2026-12-10)

- **Tonal corners are a hybrid:** the old corner's size (a 30 px arc, so it reads as large as the old 26 px round corner) with Apple's eased ends. Everything at a window's bottom uses one nested radius, the window's minus the gap: `--k-inner-radius` 18 px (add fields, every Timer key, Log past time).
- **The Timer's time stands on the window** (Tonal drew a pill behind it).
- **A small Timer shows the time first:** below ~295 px of height the row under the time goes and the actions become small round keys with their icons; words and text-only keys step aside.
- **The Terminal** (approved draft, 2026-12-10): the window *is* the terminal, one dark surface in every style (`--term-bg`, edge `--k-term-border`), with light inks scoped to it. The standard header on it: the dot (amber while a command runs), Terminal, the folder the shell reports, "Claude is working" / "Running" while busy, one menu (Copy, Paste, Select all, Clear, New shell, What krnl can do, Larger / Smaller text). No traffic lights, LIVE badge or banner. The shell's colours are the app's dot colours; bright green is the accent. PowerShell's default prompt becomes `›` and reports its folder with OSC 7 (`bin/krnl-init.ps1`; a profile's own prompt stays; `KRNL0_KEEP_PROMPT=1` opts out). Scrolled up, a "Latest" key; an ended shell shows "Start again".

## Menus at their key, cards off the windows, a quieter Clock (owner, 2026-12-11)

- **A menu opens at the key that opened it:** `ContextMenu` takes `anchor` (the key's box, `anchorOf(el)`) and `align` ('end' for keys at a window's right). It opens 6 px under the key, lined up with its edge, above it when there is no room. Never place a menu by a guessed width (`r.right - 200`).
- **No card is drawn under a window:** on load, after an AI / CLI change and when a window is resized, any card that touches a drawn window moves to the nearest free spot (`clearCardsOffWindows`, spawnPlace.ts). Cards inside a frame stay with it.
- **Header keys keep the corner:** a key's kept-empty place (Timer's settings in Stopwatch) sits before the last key, so the last key stays in the window's corner.
- **Clock header:** the date (press it to come back to now when away), Day / Week, the full-dial key. Morning or afternoon is chosen on the dial (AM / PM under the hub).
- **Calendar day row (2026-12-11):** each day is one line, weekday and date in the reading font (no mono, no wide tracking); the tracked time sits small and quiet under it, and every day keeps that line so the dates stay level. The week number in the corner is quiet. The any-time band has no icon (it shows only when it holds something). A Calendar header under 330 px hides its dot and the view key's caret, so all keys fit (iPad landscape).
- **The Timer's time fills its room (2026-12-11):** the figures take the smaller of a share of the window's width and the height left after the Timer's other rows (`--pomo-time-room`, measured from those rows only, so it never feeds back). A tall Timer no longer keeps a small number.

## Minimum sizes in My layout (owner, 2026-12-11)

Each window has a good minimum: the smallest size at which its whole design still shows (not the size where it starts to break). Checked one by one in the preview: Calendar 560 × 440 (full day names, search field, its name), Timer 360 × 380 (time, task, Today strip, Start), Todos 320 × 340, Habits 360 × 320, Clock 340 × 360, Analytics 400 × 420, Terminal 340 × 260, canvas 360 × 260 (`Station/minSize.ts`). A part made of several windows needs their sum along its direction and the largest across it. Only when the screen cannot hold every minimum in a row do all of them shrink by the same factor. A window's name is never cut to "Cale…": the header gives it up instead.

## Windows with sections: one standard (owner, 2026-12-12: "unify")

Analytics and Health follow the same rules, drawn by one rule set in `styles/window-frame.css` (no second copy in a window's own stylesheet, so they cannot drift apart):

- **Header:** dot, name, the window's global time (Analytics' range), sync, the gear last; the same in every section. **Row under it** (`.kw-toolbar`, 36px): the sections as tabs (`.kw-tabs`, one weight, a pill slides under the picked one) at the left; at the right the section's own time (Health's ‹ day › in Today, its range in Patterns, as small as the tabs) or one fact.
- **Body** (`.kw-pad`): 12px top and bottom, 14px at the sides. Every section starts with its card row at the same place; the pictures under it sit in grey panels (`.kw-panel`, corner 16px: the window's 30px inside the 14px inset) with a 40px head: the title at the left (13px semibold), switches (one segmented style) and keys at the right.
- **Stat cards** (`.kw-stats`, `.kw-stat`): corner 16px, 14px/16px padding; the label at the top; the value at the bottom (24px at most, scaled to the card so it is never cut); the icon set into the card as a large glyph in the bottom right corner, cut by the edge, in the card's ink at 16%. A note shows only when there is one; in a row where some card has one, the others keep its room so every value sits on one line. Four across; two by two below 470px wide. Each slot keeps one colour in every section (lime, cyan, coral, violet; `cardPalette.ts`), dark text. A picked card has one ring outside it.
- **Switching sections:** the cards stay; their words settle in (0.22 s, a beat apart); the panels slide in from the side the tab moved to (0.24 s); the pill slides (0.2 s). Registered properties only (no GPU layer in a window); nothing moves with reduced motion.
- **Settings** (`.kw-sheet`): comes over the tabs and the body (`.kw-under`), so nothing under it moves; the header's time and sync fade out in their places (`.kw-away`) and the gear shows ✓. Head (title, one line, Done), the settings, a foot pinned to the bottom with the actions. Health's watch takes the height the rows leave, or stands beside them in a wide, short window; a window too small for both scrolls.
- Check both side by side at the same sizes: the dev preview's `?solo=compare&kinds=health,analytics&sizes=380x420,520x520`.
