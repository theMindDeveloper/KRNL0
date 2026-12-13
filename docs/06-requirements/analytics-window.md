# Analytics Window (fixed mother)

*ADR: [Decision 32](../03-architecture/decisions.md) · supersedes the free-floating analytics child of #134*

## Functional Requirements

| # | Requirement |
|---|---|
| F1 | Analytics is the seventh fixed mother: `mother-analytics`, kind `analytics`, station slot `bottom-right-pre`. It is never spawned or deleted from the UI. |
| F2 | **Canvas mode:** it sits in the mother row right of the terminal (x 1960), is not draggable, and carries the mother frame (badge, corners, drag-to-swap target). |
| F3 | **Station mode:** its own mother panel in the bottom row, beside the terminal: Canvas · Term · Analytics · Clock. Shown by default; swaps with other mothers like any panel. |
| F4 | The station panel toggles have an **Analytics** toggle, independent of the **Canvas** toggle. |
| F5 | The Dock chart button and the `A` key toggle the panel in Station mode and centre the window in Canvas mode. |
| F6 | Board migration: older boards get `mother-analytics`. The first free-floating analytics node's view state (tab, range, metric, hidden/pinned cards) is adopted, then every child analytics node and its edges are removed. Idempotent. |
| F7 | CLI: `analytics open`, `analytics close`, `analytics toggle`, `analytics summary` (read-only `analytics show` is unchanged). |
| F8 | **Overview summary:** a plain-language summary on top of the Overview tab: headline, four figures with change vs the previous period, a focus-per-day sparkline, and short sentences (best day/hour, streaks, open tasks). |
| F9 | **No scrolling:** cards, the settings list and tables are split into pages of whole items (`ui/PagedView`), flipped with the wheel or the ‹ ● › pager. |

| F10 | (Owner, 2026-11-21 — Decision 57; colour rule superseded by F21) **Readable Analytics.** The window follows the theme in every frame style (Classic too). Card titles are words in the reading font ("Focus per day"), not tracked uppercase labels. One hue (the accent) per chart; no gradients, radar, pies or left accent bars. |
| F11 | (Decision 57; superseded by F16–F17) **Summary page:** the headline sentence large; four figures in one divided band (label over value) with the change in their own unit against the period before ("+7 on the 30 days before"; "new this period" when there was nothing before) — never a percentage off a near-empty period; **Focus per day** as a chart with round-hour gridlines, dates under it, the average as a dashed line and in words, today marked; then the sentences, whose trends also use units ("2h 30m more than the 30 days before"). |
| F12 | (Decision 57; superseded by F16, F18) **Plain charts:** this period and the one before as a list (figure, then "was …"); where your activity came from, your best days, how long you focus at a time, focus on days you finished something, and each habit's check-ins as labelled bar lists; focus by weekday as seven bars with the best day named; counts per day as bars. |
| F13 | (Owner, 2026-11-21 — Decision 58) **Scrolls whole, reads as one.** The pages scroll smoothly and settle on whole pages (no card stops at an edge; the page icons glide to their page); the header stays on one line (the page name gives way first, then the icons scroll); every card is a surface one tone up from the window; every chart uses the accent for its data and the theme's ink for its labels; names in the reading font, figures in tabular digits; hours and weekdays are bars with the best one named; lists and the comparison show whole rows only, compact enough to fit. |
| F14 | (Decision 59) **Whole pages that snap.** A scroll moves one whole page (PagedView, as before Decision 58); every page icon reveals its page. |
| F15 | (Decision 59) **The standard header.** Dot, name, the range switch (7d · 30d · 90d · 365d) at the right, settings last, as every window; the page icons, the page's name and the range's Done / Focus sit in the row below. The range never shortens to letters. |
| F16 | (Owner pick A "Poster", with more colour, 2026-12-09 — Decision 72) **Every page is a poster.** A page opens with its finding as **one big figure** (Summary: focus; Activity: the measure's total; Year: active days; Hours: the best weekday and hour; Planned vs spent: time spent per hour planned; Time by tag: the top tag; Time per task: tasks worked on; Insights: the change in focus; Day to day: a typical day; Habits: the longest streak), its **main chart** takes the rest of the room, and the small charts sit in **soft tiles**. Wide (≥ 760 px): the figure and the tiles in a column at the left, the main chart beside them, full height. Narrower: figure, main chart, tiles in a row. Same ten pages, same card ids, same data; sentences and title rows give way to the figure. A short window (under about 330 px of page) puts the figures on one line; under about 230 px a page shows its answer and its main chart only, and the rest comes back when the window is taller. A page icon pressed while the window opens wins over the saved page. |
| F17 | (Decision 72) **Summary.** Focus as the big figure with its change on the period before; tasks done, habit check-ins and sessions as figures in their own colours; focus per day as columns with round-hour lines, the dashed average and dates; four facts (best day, best hour, active days, longest streak). An empty board says how to start. `analytics summary` (CLI) is unchanged. The Hours page's best weekday and hour, and its grid, use the same weighting as these facts (focus minutes plus 25 for each task finished), so both pages name the same time. |
| F18 | (Decision 72) **Nothing hidden, nothing cut.** Every habit you tick (a habit with no check-ins in the range too; not archived ones, not routines), tag and task is listed. A list that does not fit its box flips in pages of whole rows (wheel or ‹ ● ›) instead of "+N more"; titles of small charts wrap rather than clip; the year is week columns or one small calendar a month, whichever gives bigger squares in the room there is. |
| F19 | (Decision 72) **Hiding a chart keeps the page.** A hidden card is simply not drawn; the figure stays and the other charts take its room. Easy mode drops Planned vs spent, Time by tag and Time per task. |
| F20 | (Decision 72) **The measure switch sits beside the figure** on Activity and Year (Tasks · Habits · Focus · Sessions, each with its colour dot); the figure and the chart take the measure's colour. |
| F21 | (Decision 72) **A colour per measure, from the theme only.** Focus is the accent, tasks cyan, habit check-ins purple, sessions amber, the plan cyan outline, over plan rust, breaks teal; each is a theme colour mixed toward the theme's ink so it reads on light and dark (`--an-*` in `analytics.css`). Tags keep their own colours; habits keep theirs, and a board whose habits all share one colour gets a hue per habit. The Analytics files hold no colour of their own (no hex, no rgb), so a new theme carries over by itself. Supersedes F10's "one hue per chart". |
| F22 | (Owner, 2026-12-09: "no rule, no design … numbers in the middle, sometimes left, sometimes right … text above text"; then "biggest gap at the top taken to show only one number") **One layout standard on every page.** (0) **Sections, not cards:** the page is one grid of sections divided by hairline rules; no floating or tinted cards; every chart section opens with the same title row. Empty charts keep their frame (axes, grid cells, empty rows, a zeroed key). (1) **Three sections:** a **row of stats** across the full width (three to five, all the same size; no lone big number), the **main chart**, and the **small charts** in a column at its right when the page is 760 px or wider, in a row under it when narrower. A main chart with a natural height (the weekday × hour grid) takes only what it needs, and the small charts take the rest. (2) **One left edge:** every text, number and chart starts at its cell's left edge; nothing is centred, empty messages included. (3) **Five text styles:** stat (20–24 px, 600, tabular), fact (18 px, 600, the Summary's side list), title (14 px, 600), label (13 px, ink-2), axis (12 px, ink-3, dates, hours and scales in the reading font, never mono). A label always sits above its number. (4) **Stats as ruled columns**, one cell per stat; five go 3 + 2 under 620 px, four go 2 × 2 under 420 px; never an empty cell. A measure's colour is a dot before its label, never the number. A change against the period before shows when you rest on the stat. (5) **Title rows:** the title at the left, a key or the chart's own switch at the right; when both do not fit, the key or switch moves to the line under the title instead of being cut. (6) **Nothing yet:** a stat keeps its place and shows a quiet dash ("–"); the page says what is missing once. (7) Spacing on a 4 px rhythm; small charts shrink before anything is cut, and no text is clipped or overlaps at 520 or 900 px wide. |
| F23 | (Owner, 2026-12-10, "a complete overhaul … creative … art", budget raised to $20,000 — Decision 78; supersedes F16, F20 and F22's stat cells) **Five chapters.** The ten pages become five chapters, each one question with one picture that fills the window: **Overview** (how did it go), **Rhythm** (when do I work best), **Time** (where does my time go), **Plans** (do I plan well), **Habits** (am I keeping it up). The frame's second row holds the chapters as worded tabs, then the range's Done and Focus (Done steps aside under 540 px, both under 470 px). Old view names open their chapter (`calendar` → Rhythm's year, `estimates` → Plans, `sources` → Habits). Easy mode drops Time and Plans. |
| F24 | (Owner, 2026-12-10: "the whole card colourful … the text on it black or white") **Solid stat cards.** Every chapter opens with four equal cards, each filled with one vibrant theme colour (focus `--acid`, tasks `--cyan`, check-ins `--purple`, sessions `--amber`, over plan and no-focus `--rust`, plan `--teal`; a tag's or habit's own colour where the card is about it), with a small icon, the label, the value, and one line: a change against the period before with an arrow, or a plain note with none. The text on a card is near-black or near-white, whichever reads on its fill in the current theme. Narrow windows put the cards two by two without the line under the value. |
| F25 | **Overview: your days as columns of light.** One column per day (a week per column past 92 days, its shade the share of days focused): each day a slim time track with every focus session a lime block from its start to its end (back-to-back sessions keep a hairline gap), a check mark on the track at the minute a task was ticked (cut into the block when done while focusing), the hour axis fitted to the hours used, the day's focus time and tasks done as text under its name, today marked. The keys bring Focus or Tasks forward (the other steps back to grey). Pointing gives the day's focus, tasks, sessions and habits, and how many days had focus in that hour. Clicking a day opens it over the chart: every session with its time and task, the habits, Day before / Day after, Esc or × to close. Under the chart: Best day, Best hour, Average day and Most in a day (wide), Active days, Best streak. |
| F26 | **Rhythm.** Week: a board of lights, a row per weekday and a light per hour, size and brightness by focus, best day and hour ringed (the same weighting as the Overview's facts), tasks ticked per hour along the top, focus a day per weekday at the right. Year: a dot per day for the last year, then focus each month with the best month named. Spread: days by how much you focused, days by tasks finished, sessions by how long they ran, and focus on days with and without a finished task. Cards: Best day, Best hour, Typical day (the median, with the typical tasks done), No focus. |
| F27 | **Time.** River: each tag flows into its tasks, widths by minutes, tasks grouped under their tag; a strip of each day split by tag under it. Log: the time log, task by day, week by week (unchanged). Cards: Tagged time, Top tag, Tasks worked, Top task. |
| F28 | **Plans.** Tasks: each task a planned ring and a spent dot joined by a line, rust past the plan, sorted by how far over, with the difference written; under it where the time went (on a task, not on a task, breaks). Days: each day's plan as an outline and the time worked filled in, rust past the plan. Cards: Per plan hour, Planned, Spent, Over plan. |
| F29 | **Habits.** Each habit a string of beads, a bead a day; a streak fuses into one bar. At the right: the current streak (the Habits window's own rule, days or weeks) and the best. Under it each habit by weekday. Every habit you tick has its row, one never ticked too, not the archived ones. Cards: Best streak, Check-ins, Habits ticked, Consistency. |
| F30 | **Period and Compare.** ‹ › beside each chapter's title step back and forward by whole ranges (never into the future); a new range starts at now. Compare (in the settings) draws the period before as outlines behind the day columns. Both are CLI too: `analytics set --chapter --chart --offset --compare --emphasis`. |
| F32 | **Settings.** The gear opens a sheet over the window: Compare as its own tile with a small drawing of what it does; then a card per chapter with a solid head in the chapter's colour (its name, what it answers, "2 of 3" shown; black or white text picked from the fill), and under it each chart as a row with a small drawing of the chart and a switch (a hidden chart greys out). Two columns of even height, one when narrow; the sheet scrolls when short and Show all charts and Hold to clear focus history stay at the bottom. |
| F33 | (Owner, 2026-12-11, after the Health window's cards) **A stat card opens.** Every one of the 20 stat cards is a button; a click grows it into the window below the tabs, in the card's own colour with black or white text, and its parts arrive one after another; Close or Esc shrinks it back into the card. Inside, one shape for all: the big figure and one sentence (what changed against the period before, or what it means), a chart that grows to fill the window, a row of figures (a label may take two lines, the values stay level), small charts side by side (by week day, by hour of the day) and any list at full width (the whole name and its value on one line, the bar under them; no name is ever cut). A card too tall for its window scrolls and fades at its foot. Built in `details.tsx` on the parts in `kit.tsx` (CardSheet, XLead, XColumns, XFigures, XPair, XRows). (Owner, 2026-12-11: "it does not have this smooth animation of filling".) The open card is solid from its first frame and only its clip moves, from the card's own box and corner to the whole window, with the Health window's curve and timing (0.46 s); a plain layer behind it fades in for the corners. It closes back into the card where the card is now. A click or tap leaves no focus ring on the card; Esc gives the focus back to it. |
| F34 | (Owner, 2026-12-11: "this pop-up … big … moves too much with the cursor is really ugly and annoying"; the Health window's small tooltip.) **The readout.** No box follows the pointer. While the pointer is on a picture, the chapter's title row says on one line what is under it, in place of the title (the name in ink, then the value; a longer tail is cut with an ellipsis), and the title comes back when the pointer leaves or the view changes. The picture marks the spot itself (the column, the hour line, the cell). Day columns and the week board send their own line; every other mark carries its words as `data-read`. On a touch screen a tap reads out the same, and the readout stays (as a selection) until the next tap on the picture or a change of view. |
| F31 | **Nothing hidden, nothing cut, at every size.** Every label has its own room: one that would collide is dropped, never stacked; lists that do not fit scroll (an opened day, the plans list, a long habit list), never "+N". A short window (under 380 px) keeps the cards without their lines and the picture only. Each picture has a readable least height; a window shorter than that (a small phone, a sideways phone, a short Station cell) scrolls the chapter instead of squeezing it, keeps the head with its view switch, and still opens a day (the chapter scrolls the card into view). Axis labels keep clear of each other and of the hour axis by their own width. Checked with an overlap, touch, clip and past-the-area audit at 355, 540 (Free, canvas zoom 0.43) and 573 × 717 (Station on a 2560 px screen), and in the web app on a phone (320 × 568, 375 × 812), a phone on its side (844 × 390) and an iPad (768 × 1024, 1024 × 768): all chapters, views and ranges, light and dark, plus the settings and an opened day. |
## Use Cases

- **UC-A1** — In Station mode the user sees Analytics in its panel beside the terminal, and hides or shows it with the **Analytics** toggle.
- **UC-A2** — The AI runs `analytics open` from the terminal to show the user their week.
- **UC-A4** — (Decision 78) The user opens Analytics between tasks, reads the four cards, sees from the day columns that mornings were empty this week, and clicks Tuesday to see which tasks took the afternoon.
- **UC-A5** — The user opens Rhythm to find their best hour, then Habits to see whether this week's streak held.
- **UC-A3** — The user opens a page and reads its answer at a glance (the big figure), then the chart under it for the detail; the colour tells which measure it is.

## Gherkin Scenarios (ATDD)

```gherkin
Feature: Analytics is a fixed window

  Scenario: F3/F4 — its own panel beside the terminal
    Given Station mode
    Then the analytics dashboard has its own panel in the bottom row, beside the terminal
    When I click the Analytics toggle
    Then the panel is hidden and the canvas is unchanged

  Scenario: F8 — summary on top of Overview
    Given 12 tasks done and 5h of focus in the last 30 days
    Then the Overview starts with "In the last 30 days you finished 12 tasks and focused 5h."

  Scenario: F9 — pages instead of scrolling
    Given more cards than fit the panel
    Then a pager shows the number of pages and the wheel flips to the next page

  Scenario: F2 — canvas mode
    Given Canvas mode
    Then the analytics window sits in the mother row right of the terminal and cannot be dragged

  Scenario: F6 — migrating an old board
    Given a board with a free-floating analytics node on the "estimates" tab
    When the board loads
    Then there is exactly one analytics node, mother-analytics, on the "estimates" tab

  Scenario: F7 — CLI
    When I run "analytics open"
    Then the analytics window is shown in Station mode

  Scenario: F16 — a poster per page
    Given focus, tasks and habits recorded in the last 30 days
    Then each of the ten pages shows exactly one big figure
    And every chart sits on its page as the main chart or a tile

  Scenario: F17 — Summary
    Given 21 Timer spans of 50 minutes in the last 30 days
    Then the Summary's big figure reads "17h 30m"
    Given an empty board
    Then the Summary says "Start the Timer, finish a task or tick a habit"

  Scenario: F17 — the pages agree
    Then the Hours page's big figure names the Summary's best day and best hour

  Scenario: F18 — every habit listed
    Given seven habits ticked this month, one never ticked, one archived
    Then the Habits page lists eight rows, each in its own colour, and not the archived one

  Scenario: F19 — hiding a chart
    When I hide "Weekday × hour heatmap"
    Then the Hours page still shows its big figure and its two small charts

  Scenario: F20 — the measure switch
    When I pick "Tasks" on the Activity page
    Then the measure is set to tasks done

  Scenario: F22 — one layout standard
    Then every page opens with one row of three to five stats of the same size
    And every stat is its label above its number, in a row with one cell per stat
    And the measure switch sits at the right of its chart's title row
    And with nothing recorded the Hours stats show a quiet dash
    And no empty message is centred

  Scenario: F21 — theme colours only
    Then the Analytics files contain no hex or rgb colour
    And focus, tasks, habits and sessions each have their own theme colour
  Scenario: F23 — five chapters
    Given an Advanced board
    Then the second row shows Overview, Rhythm, Time, Plans and Habits as tabs
    When I click Rhythm
    Then the Rhythm chapter is shown
    Given an Easy board
    Then only Overview, Rhythm and Habits are shown

  Scenario: F24 — solid cards
    Given 21 Timer spans of 50 minutes in the last 30 days
    Then the Focus card reads "17h 30m" on the focus colour
    And a plain note has no arrow

  Scenario: F25 — your days
    Then each day is a column with focus at its hours
    When I click a day
    Then that day opens with its sessions, their tasks and its habits
    When I press "Day before"
    Then the day before opens

  Scenario: F26–F29 — one picture per chapter
    Then Rhythm shows the board of lights, the year or the spread
    And Habits lists every habit I tick, one never ticked too, not the archived one

  Scenario: F30 — period and Compare
    When I press "Earlier 30 days"
    Then the window shows the 30 days before
    When I turn on Compare in the settings
    Then the period before is drawn behind the day columns
    When I run "analytics set --chapter rhythm --chart year"
    Then Rhythm opens on the year

  Scenario: F33 — a card opens from itself
    When I click the Focus card
    Then a sheet in its colour grows from the card's box to the window
    When I click Close
    Then it shrinks back into the card and no ring is left on the card

  Scenario: F34 — the readout
    Given Rhythm shows the week
    When I point at Mondays 13:00
    Then the title row says "Mondays 13:00" and its focus and tasks, and nothing floats over the board
    When the pointer leaves the board
    Then the title row says "Your week" again

  Scenario: F31 — nothing cut
    Then no text overlaps, is cut or runs past the window at 355, 540 or 573 px wide, in any chapter, range or theme
```

Tests: `tests/unit/renderer/analytics.chapters.test.tsx` (F23–F31), `tests/unit/sys/window.commands.test.ts` (F30 CLI). F16–F22 are superseded by Decision 78; their tests went with the poster pages.
