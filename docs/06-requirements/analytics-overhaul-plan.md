# Analytics overhaul — working plan

> **Built (2026-12-10):** the design below shipped as Decision 78, analytics-window F23–F31, with solid vibrant stat cards (owner's second round).
>
> **Design v1 (2026-12-10), supersedes the drafts below where they differ.** One design, built as a working HTML page at the real window sizes (540 × 540 Free, about 700 × 700 Station, 540 × 300 short): [`docs/design/analytics/index.html`](../design/analytics/index.html), published at https://claude.ai/artifact/Mwiao2DLyf9dz7NFTnEggm. Budget raised to **$20,000** (owner, 2026-12-10).
> - **Overview:** every day as a column of light (focus drawn at the hour it happened, task dots, the hour axis fitted to the hours used), a daily-totals band on top, the fact row under it. The ribbons idea, turned upright so 30 days fit a 540 px window. A radial "growth ring" clock was tried and rejected as unreadable.
> - **Rhythm:** Week (a weekday × hour board of lights, tasks done per hour on top, focus a day per weekday at the right), Year (a dot a day, focus per month), Spread (two histograms and the with/without-task sentence).
> - **Time:** River (tags flowing into their tasks, grouped by tag), each day by tag, Log (week by week).
> - **Plans:** Tasks (planned ring to spent dot per task, rust past the plan; where the time went) and Days (planned outline, worked fill).
> - **Habits:** beads per day, a streak fused into a bar, current and best streak, by weekday.
> - **Rules that came out of building it:** one picture per chapter fills the window, with no side column at 540 px. Text never below 11 px. Labels are dropped, never stacked, when they would collide. Compare and period stepping sit in the content or the settings, not the frame's second row. Every view was checked with an overlap and clipping audit in both themes, all four ranges and three sizes (0 faults).
> - Settled without asking, per the owner's "do your job": habits keep their own colours (F21), and focus stays the theme accent (lime) in dark mode.

Status: **draft v0.5** (2026-12-10). **Owner decisions so far (2026-12-10): five chapters; day ribbons lead the Overview; the frame is fixed.** Each frontend skill read from here on adds to this plan, changes it or cuts from it. See the **Skill log** at the end.
Budget: about **€13,000** for this one window, split by phase under "Process and budget".
Starting point: the code on `main` after Decision 72 and F22 (`src/renderer/components/nodes/AnalyticsNode/*`, `src/renderer/analytics/*`). Product context: `PRODUCT.md`.

> The diagnosis comes from reading the code, not from a screenshot. One screenshot of each page at the owner's real window size (about 520 px and 900 px wide) would ground it before drafts start.

---

## 0. Design direction

### Surface mode: Operate

*Added by impeccable.*

Analytics is a working window in an app, not a landing page. The person comes to get an answer between tasks, so:
- Familiarity is a feature. Controls are the standard ones they know: tabs, a segmented switch, a toggle, buttons.
- The world (KRNL0's theme) lends four things only: **type, palette, density and one signature move.** It never supplies the layout, the navigation or the controls.
- **Colour:** restrained for the chrome, committed for the data. The measure hues carry the report.
- **No page-load choreography** (see section 8).

### Subject, audience, job (a proposal to confirm with the owner)

- **Subject:** a mirror of your own days. KRNL0 records them as Timer spans, finished tasks, ticked habits and planned blocks on a calendar. The material is **time of day**, and the unit people think in is **a day**.
- **Audience:** anyone who plans their day (`PRODUCT.md`). They glance at it in a small Station cell or a zoomed canvas node, between work.
- **Primary job:** "Show me how my days actually went, and the one pattern worth changing." Not "every metric".
- **What only KRNL0 can claim:** it knows *when* each minute of focus happened and what it was for, because the Timer, Todos, Habits and Calendar share one board. A generic tracker only has totals.

### The signature move: your month as a timetable of days

KRNL0's characteristic object is a day with its focus spans laid across the hours. The Calendar's recorded-time lane and the Clock dial already speak this language. So the Overview's main visual is **day ribbons**: the month drawn as a stack of day timelines, read like a timetable.

- One thin row per day of the range, on a 00–24 h axis.
- **Focus spans** are blocks, **finished tasks** are ticks, and **habit check-ins** are dots at the end of the row. Each measure has a different *shape* as well as a hue, so colour is never the only code.
- The day's total sits at the right, as a number and a short bar.
- At 30 days it reads like a texture: late Mondays and empty Thursdays show at once.
- Hovering a row highlights it. **Clicking it opens that row in place** into the full day (section 7).

The Rhythm chapter's weekday × hour grid is **the same ribbons folded into one week**.

This is the one bold element. The stat row, the finding sentence and the secondary charts stay quiet and standard.

### Tokens (theme roles, never literals)

The Analytics files hold no colour of their own (F21). The palette is roles mapped to theme tokens. Hex values are the default light theme, for reference.

| Role | Token | Ref. hex (light) | Job |
|---|---|---|---|
| Ground | `--node-bg` | `#f6efd0` | the window |
| Ink | `--ink` | `#1a1612` | numbers, titles, the finding |
| Quiet ink | `--ink-3` | `#554b38` | axes, secondary words |
| Focus | `--acid-ink` (light) / `--acid` (dark) | `#3f5c0a` | focus spans and figures |
| Tasks | `--cyan` | `#22d3ee` | task ticks and figures |
| Habits | `--purple` | `#a78bfa` | check-in dots, habit rows |

Supporting roles: sessions `--amber`, plan `--cyan` (as an outline), over plan `--rust`, breaks `--teal`.
The **accent** stays for state only: the selected chapter, focus rings and the open day. It is never used for decoration.

**Type.** One family: the app's reading font (`--font-read`, Geist). Proportional figures for stat values; tabular only in aligned columns and axes (dataviz). No display face (the owner rejected font swaps). The scale is **fixed, not fluid** (no `clamp()`), with steps of about 1.15–1.2:

| Style | Size / weight | Use |
|---|---|---|
| Stat | 22 px / 600, tracking −0.02em | numbers in the stat row |
| Fact | 18 px / 600 | numbers in side lists |
| Finding | 15 px / 500, ink | one sentence per chapter |
| Title | 14 px / 600 | a chart's name |
| Label | 13 px / 400, ink-2 | what a number is; keys |
| Axis | 12 px / 400, ink-3 | hours, dates, scales |

Small windows adapt by **structure** (the stat row goes 2 × 2, secondary charts drop under the main one), never by shrinking type.

**Alignment.** Left-aligned to one edge per cell (F22 (2)). Columns of figures align right on their digits. Nothing is centred.

**Spacing.** A 4 px base, with deliberate rhythm:
- 4–8 px inside a group (a label and its number).
- 16 px between siblings (stats in the row).
- 24–32 px between regions (stat row → chart).
- More space above a title than below it.

### Layout: Overview, wide (about 900 px)

```
┌ ● Analytics ───────────────────────────── 7d [30d] 90d 365d   ⚙ ┐
│ Overview Rhythm Time Plans Habits  ‹ 3–30 Mar › Compare ○  Done 37  Focus 41h │
├─────────────────────────────────────────────────────────────────┤
│ ● Focus          ● Tasks done     ● Check-ins      Active days  │
│ 41h 20m          37               52               24 of 30     │
│ 6h more than     4 fewer than     the same as      3 more than  │
│ the 30 before    the 30 before    before           before       │
│                                                                 │
│ You focus most on Tuesday mornings. Thursdays are mostly empty. │
│─────────────────────────────────────────────────────────────────│
│ Your days                 [Focus Tasks Habits]                  │
│         00     06     12     18     24                          │
│ Mon 3   ·········▆▆▆·▆▆▆▆··▆▆········   ●●○       2h 10m ▃▃▃    │
│ Tue 4   ·······▆▆▆▆▆▆▆·▆▆▆▆▆▆······|·   ●●●       4h 05m ▃▃▃▃▃  │
│ Wed 5   ··········▆▆▆▆···▆▆··········   ●○○       1h 30m ▃▃     │
│ …  (one row per day, Today marked)                              │
└─────────────────────────────────────────────────────────────────┘
```

### Layout: Overview, narrow (about 520 px)

```
┌ ● Analytics ──────── 7d [30d] 90d 365d  ⚙ ┐
│ Overview Rhythm Time Plans Habits         │
│ ‹ 3–30 Mar ›  Compare ○   Done 37  Focus 41h │
├───────────────────────────────────────────┤
│ ● Focus             ● Tasks done          │
│ 41h 20m             37                    │
│ 6h more             4 fewer               │
│ ● Check-ins           Active days         │
│ 52                    24 of 30            │
│ You focus most on Tuesday mornings.       │
│───────────────────────────────────────────│
│ Your days                                 │
│        00    12    24                     │
│ Mon 3  ····▆▆·▆▆▆·▆····   2h 10m          │
│ Tue 4  ···▆▆▆▆▆·▆▆▆▆···   4h 05m          │
│ …                                         │
└───────────────────────────────────────────┘
```

At 90 days a row becomes a week. At 365 days the ribbons hand over to the year calendar, and the title row says so.

### Principles specific to this window

1. **Time of day is the material.** Show *when*, not just *how much*, wherever that is honest.
2. **The day is the unit.** Every mark leads back to a day you can open.
3. **One signature move, the ribbons.** Everything else is a clean, standard product screen.
4. **Words do one job each.**

### Review against the generic default

The question here is whether the brief "redesign a productivity analytics dashboard" would land on the same plan anyway. Each default checked, and what changed:

| Default trap | Where an earlier draft fell in | Revision |
|---|---|---|
| Big number, small label, supporting stats | The stat row is this treatment | Kept, because the owner requires it (F22), but quiet. The ribbons are the memorable thing. |
| Near-black ground with one acid accent | KRNL0's dark themes; the page nav's active state is an acid fill | Acid is one of four measure hues. The active tab is ink on `--paper-3`. |
| Cream ground, serif, terracotta | the default light theme is cream | No serif added; rust only for "over plan". |
| Broadsheet hairlines everywhere | F22 rules every section | One rule, plus space. |
| SaaS card kit | "Worth knowing" finding cards | Removed: one finding sentence instead. |
| "A · B · C" meta strings | tooltips, rows, settings | Sentences, or a label over a value. |
| Mono data labels | the frame's `--font-sans` is mono | `--font-read` inside the window. |
| Section fades and page-load choreography | per-chapter stagger, then a ribbon sweep on open | **Both removed** (impeccable, Operate). Motion only shows state. |
| Sparklines standing in for content | sparklines in the stat row | Removed: the main chart *is* the history. |
| Fluid type | `clamp(20px, 4.2cqw, 24px)` today | A fixed scale; adapt by structure. |
| Modal as first thought | a day panel sliding over the window | The row opens **in place**, or a small anchored popover (section 7). |

---

## 1. Diagnosis: why it reads as cluttered, smudged and basic

| # | Problem | Where in the code | What the user feels |
|---|---|---|---|
| D1 | **Ten pages behind 15 px icons.** Only the current page is named. | `PageNav.tsx`, `guide.ts` | A maze. "Where was that chart?" |
| D2 | **Every page is the same template:** stat row, main chart, tiles. | `PosterPage` in `Pages.tsx` | Nothing stands out. |
| D3 | **The same data appears in several places** (focus per day, weekday totals, now against before, Day to day repeating Activity). | `Pages.tsx` | Long and repetitive. |
| D4 | **Muddy colour, now measured.** Hues are mixed 66–78 % toward `--ink-2`, and non-strong bars drop to 58 % alpha. The dataviz validator (OKLab, Machado CVD simulation) on today's actual colours:<br>• **Default light:** tasks `#299cab` and sessions `#b68b4f` are **below the chroma floor (they read as grey)** and below 3:1 contrast. Tasks against habits is ΔE 6.2 for deuteranopes, in the warn band.<br>• **Default dark:** all four are too light for the band (focus L 0.90), sessions reads grey, and the CVD warn is 7.2.<br>• **The "Mac" light theme:** focus `#1d1d1f` and tasks `#121213` are both near-black. ΔE 4.9 is a **hard fail**: nobody can tell them apart.<br>*(Measured by dataviz.)* | `analytics.css`, `soft()`, `themes/manifests.ts` | "Smudged." Washed out, and in some themes two measures are literally the same colour. |
| D5 | **Almost no interaction.** Range and measure only; details are in native `title=` hovers. | everywhere | "Basic." You can't explore. |
| D6 | **The meaning is hidden.** Changes show only on hover; the sentences were removed. | `Figure title=…`, `summary.ts` | Numbers with no story. |
| D7 | **Small, faint, fluid type** (11–13 px in ink-3 and ink-4; stats sized with `clamp`). | `analytics.css` | Hard to read when small or zoomed. |
| D8 | **No motion at all,** not even for state changes. | — | Range changes jump; nothing explains what changed. |
| D9 | **Every chart is `div` bars.** It can't show spans in time, ghosts or annotations. | `PosterCharts.tsx` | Everything looks the same. |
| D10 | **Settings is an admin list** of 29 switches. | `AnalyticsSettings.tsx` | Configuring a database. |
| D11 | **Rolling ranges only.** | `lastNDays` | "How was last week?" can't be answered. |
| D12 | **Template chrome in the copy** ("·" strings, "+9 on the period before"). | `Pages.tsx`, `PosterCharts.tsx` | Machine output, not sentences. |
| D13 | **Too many choices for the task.** Ten pages, each with up to five stats and three charts, is about 30 charts to scan for one answer. *(impeccable: cognitive load, "wall of options", "hidden navigation")* | `guide.ts` | The answer is somewhere, but finding it is work. |
| D14 | **Half-finished states.** No skeleton while the time log loads. One empty message for every kind of emptiness (first use, a quiet week, history just cleared). No visible focus styles on the chart controls. *(impeccable: component states)* | `TimeLogHeatmap.tsx`, `Pages.tsx` | Unclear whether it is empty, loading or broken. |

| D15 | **Touch gets nothing.** The phone layout shows this same window as "Insights" (`Mobile/MobileShell.tsx`), but every detail is a mouse hover, and bars a few pixels wide are the only targets. *(ui-ux-pro-max: hover vs tap, target size)* | `MobileShell.tsx`, `PosterCharts.tsx` | On the phone, the charts are pictures you can't ask anything. |
| D16 | **Three copies of the same formatter.** `hm()` (`PosterCharts.tsx`), `fmtMinutes()` (`summary.ts`) and `fmt()` (`TimeLogHeatmap.tsx`) each format minutes slightly differently ("2h 05m", "2h 5m", "2h05"). Month names are hard-coded in English, with no thousands separator. *(ui-ux-pro-max: number formatting)* | those three files | The same time reads three ways on three pages. |

What already works and should be kept:
- The pure, pluggable engine.
- The theme-token colour discipline.
- No "+N".
- The standard frame and the CLI.
- The equal stat row (approved on 2026-12-09).

---

## 2. Non-negotiables (every skill's ideas pass through this)

1. **No lone hero number.** A page opens with 3–5 equal stats (F22).
2. **No left accent bars**, nor any bar down one side of a box.
3. **No emojis**, and no Unicode glyphs standing in for icons. SVG line icons in one stroke only.
4. **No native pickers or selects.**
5. **No "+N more" and no sideways scrolling tab strips.**
6. **No colour literals**. Light and all five dark themes must each be composed, not inverted.
7. **No mono font inside the window.**
8. **No clipped or overlapping text** at 520 and 900 px; it still works at 240 px tall.
9. **Works in Free** (any zoom; pointer maths divides by `screenScale`) **and every Station layout.**
10. **No decorative gradients, glow, gradient text, ALL-CAPS labels, eyebrow labels, pulsing, "→" on buttons, "A · B · C" strings, sparklines standing in for content, or page-load choreography.**
11. **Easy mode** still drops the link-based chapters.
12. **Read-only**, with no edges.
13. **Every new interaction gets a `sys` CLI command.**
14. **Drafts first**, and the owner picks before code.

---

## 3. Principles

- **P1 — One question per chapter.**
- **P2 — The answer in words, then the picture.**
- **P3 — Explore, don't just look:** point, compare, open.
- **P4 — Colour means a measure**, and shape backs it up.
- **P5 — Fewer, deeper chapters.**
- **P6 — Motion only explains state.** *(Revised by impeccable.)*
- **P7 — Time of day is the material; the day is the unit.**
- **P8 — Every state is designed:** first use, a quiet period, loading, cleared history, dense data. *(Added by impeccable.)*

---

## 4. Chapter map (a proposal; the owner decides)

From **10 flat pages to 5 chapters**. Every existing chart is accounted for, so `hiddenCards` can be migrated.

| Chapter | Question | Stat row (equal) | Main visual | Secondary | Absorbs today's |
|---|---|---|---|---|---|
| **Overview** | How did it go? | Focus, Tasks done, Check-ins, Active days, each with its change written underneath | **Day ribbons**, with the measure switch and the compare ghost | One finding sentence | Summary, Activity, Insights (compare), Day to day |
| **Rhythm** | When do I work best? | Best day, Best hour, Typical day, Days without focus | **Weekday × hour grid** (the ribbons folded into a week), with hour totals along the top and weekday totals at the right | View switch: Week / Year | Hours, Year |
| **Time** | Where does my time go? | Tagged time, Top tag, Tasks worked on, Most on one task | **Ranked tag bars** under a thin segmented bar (dataviz: more than 6 parts → ranked bars). Click a tag to open its tasks as ranked bars. | Each day stacked by tag; the time log as the second view | Time by tag, Time per task, Insights (sources) |
| **Plans** | Do I plan well? | Spent per hour planned, Planned, Spent, Over plan | **Dumbbell rows**: planned and spent per task, rust when over, sorted by gap | Each day planned against worked; where the time went | Planned vs spent |
| **Habits** | Am I keeping it up? | Longest streak, Check-ins, Habits ticked, Consistency | **Habit matrix**: a row per habit, a square per day, then current streak, best streak and % | Streak ranking | Habits |

**Cut by impeccable (distill):** the Rhythm "Spread" view and its two histograms (`insights.histogramFocus`, `insights.histogramTasks`). "Typical day" and "Days without focus" in the stat row answer the same question in two numbers, and a third view on one chapter was a wall of options. Their ids are dropped in the migration map.

Easy mode drops **Time** and **Plans**.
The navigation becomes **five labelled tabs** (standard tabs, a word each, with an icon only when wide) in the frame's second row. They fit without scrolling, and pages still snap whole.

*Fallback if the owner keeps ten pages:* each page gets its own composition, with a labelled two-row tab grid.

---

## 5. Visual language

- **Colour by job** *(rewritten by dataviz; colour is chosen last, after form)*:

  | Job | Where | Rule |
  |---|---|---|
  | **Categorical** (identity) | Focus, Tasks, Habits in the ribbons and stat dots; Sessions only when picked | At most 3 at once (an all-pairs form); fixed order Focus → Tasks → Habits → Sessions, never cycled; colour follows the measure, never its rank |
  | **Sequential** (magnitude) | Heat grid, year calendar, ribbon day totals | One hue (the measure's), light → dark, flipping in dark mode; discrete levels checked as an **ordinal** ramp |
  | **Status** (reserved) | Over plan only | Rust as "serious", always with a written "+40m over" and an icon; never used for a series |
  | **Emphasis** | The measure picked in the ribbons' legend | That measure in its hue; the others step back to the de-emphasis grey (`--ink-4` mix) |
  | **No colour** | Change against before | Ink text with an SVG up or down mark. KRNL0 doesn't judge whether "more" is good. |
  | **Entity colours** | Tags (and habits, F21) | The person's own colours. Identity is carried by the name beside every mark, so colour is never the only code. |

- **Snap to passing, per theme and mode** *(dataviz)*. Measure colours are no longer fixed `color-mix(… 66 %, ink-2)` values.
  - Each keeps **its theme's hue** and is snapped in OKLCH to a lightness inside the mode's band (light 0.43–0.78, dark 0.48–0.70) and a chroma of at least 0.10. Then the six checks run.
  - A proof run on the default theme, with the theme's own hues kept (all checks **PASS**, all-pairs):
    - **Light** (surface `#f6efd0`): focus `#456313`, tasks `#1694b5`, habits `#6a3c9b`. Worst CVD ΔE 16.9; normal-vision floor 22.6; all at least 3:1.
    - **Dark** (surface `#1c1a13`): focus `#6d861d`, tasks `#31b0c6`, habits `#8b65b9`. Worst CVD ΔE 12.6; normal-vision floor 20.7.
  - **Where it lives:** an `analyticsPalette(theme, mode)` function, computed from the theme's tokens (so still no hand-written literals, F21). **A vitest runs every theme manifest in both modes through the six checks**, so a new theme that breaks the charts fails CI.
  - **Monochrome themes** (Mac, whose cyan and accent are near-black) have no hue to keep, so they fall back to the default theme's hues.
- **Ramps** for sequential use are mixed in OKLCH toward `--node-bg` (impeccable). They are explicit, not alpha overlays, and each dark theme is composed, not inverted.
- **Shape as a second code.** Focus is a block, tasks a tick, habits a dot, the plan an outline, over plan a hatched end in rust **and** a written "+40m".
- **Stat row (quiet).** Label with its dot, the number, then the change in words on a third line, always visible. No sparklines.
- **The finding.** One 15 px sentence, plain ink, with no coloured or bold word.
- **Rules and space.** One hairline under the finding; everything else is spacing (section 0).
- **Marks** *(the dataviz mark specs)*:
  - **Bars and columns:** at most 24 px thick, never filling the slot. A **4 px rounded data end, square at the baseline.**
  - **Ribbon spans:** thin segments with fully rounded ends.
  - **Lines** 2 px; **dots** at least 8 px with a 2 px surface ring.
  - **A 2 px surface gap** separates every pair of touching marks (adjacent spans, stacked tag segments, adjacent columns). Never a drawn border.
  - **Gridlines and axes:** solid 1 px hairlines one step off the surface. **Never dotted or dashed.** Today's dashed gridlines and dashed average line both go. The average becomes a solid hairline with its value as a direct label.
  - **Direct labels are selective:** the extreme, today, the one that matters; never a number on every mark. A label that doesn't fit inside a mark moves outside it, or to the tooltip.
  - **A legend for 2 or more series** (the ribbons have three). One series has no legend; its title names it.
  - Today is always an ink hairline plus the word "Today".
- **Text never wears a data colour.** Values, labels and keys use text tokens; the coloured dot or swatch beside them carries identity. *(This fixes today's over-plan figure, which is coloured rust, `.an-bullets__value[data-over]`.)*
- **Figures.** Stat values use **proportional** figures. Tabular figures only where numbers align in columns (lists, axes, tables). Stat values compact automatically: "1,284" / "12.9K".
- **Titles say what is shown; the finding says what it means.** "Focus by hour, each day" is a title. "You focus most on Tuesday mornings" is the finding, which sits above the chart, not in its title.
- **Containers** include their axis band, so no chart ever gets a nested scrollbar.
- **Chapter tabs.** Standard tabs: 13 px words, the active one in ink on `--paper-3`.
- **Browser surfaces.** Text selection, focus rings and tabular numerals come from theme tokens, not browser defaults.
- **Keys and scales** *(ui-ux-pro-max)*:
  - Every intensity chart (the heat grid, the year calendar, the habit matrix) shows its scale **with values** ("0", "1h", "2h+"), not just "Less … More".
  - Small sets are labelled directly on the chart.
  - Every time chart names its unit ("Each row is a day", or "Each row is a week" once ribbons fold).
- **No red/green pairs.** Over and under plan are rust against the focus hue, and both are written out.

---

## 6. Chart kit

HTML for grids and bands, plus a small SVG layer for spans in time, ghosts and overlays. Each chart is sized once by `useElementSize`, with no sizing loops. This needs Decision 78.

| Component | Kind | Used on | Data |
|---|---|---|---|
| `StatRow` + `Stat` | HTML | every chapter | `totals` for range and prevRange |
| `Finding` | HTML | every chapter | **new pure `findings()`** |
| **`DayRibbons`** (spans, ticks, dots, total, Today, ghost, open-in-place) | SVG per row in an HTML list | Overview | `events` (pomo.work `isoTimestamp` + `durationMin`; task `isoTimestamp`; habit dates), `byDay`, `prevByDay` |
| `DayDetail` (the opened row: a full-size ribbon with labelled spans, then tasks and habits) | HTML + SVG | Overview, and the day popover | **new `dayDetail(date)`** |
| `HeatGrid` with marginal bars | HTML grid | Rhythm | `dayHourScores(events)`, `byHourOfDay`, `byDayOfWeek` |
| `YearCalendar` (restyled `YearDays`) | HTML | Rhythm | `byDay(365)` |
| `TagBand` with drill-down | HTML | Time | `computeTagBreakdown` |
| `StackColumns` (restyled) | HTML | Time | `tags.days` |
| `TimeLog` (restyled, **with a skeleton while it loads**) | HTML | Time | time log |
| `Dumbbell` rows | SVG | Plans | `computeEstimates().tasks` |
| `PlanColumns` (restyled) | HTML | Plans | `est.days` |
| `HabitMatrix` | HTML | Habits | habit events, `streaks()` |
| `Tooltip` (shared; a portal that escapes `overflow: hidden` and is placed correctly at any canvas zoom) | HTML | everywhere | — |

No chart library is added.

**Added by ui-ux-pro-max:**
- **`ChartList`**: every main chart can switch to a **list of its numbers** ("Show as list" in its title row). It is a real table with sortable column headers (`aria-sort`) and the same data. It is the accessible fallback, and it serves anyone who wants exact values. It uses the same paging of whole rows (F18).
- ~~A waffle option for "Where the time went"~~ *(replaced by dataviz)*: one whole in three parts, read at a glance, standing alone → a **tall segmented bar** (28 px). Each part is its own block with its share printed inside where it fits, plus a legend of names. The form comes from the method, so no draft-off is needed.
- **Part to whole with more than 6 parts** (tags): **ranked horizontal bars**, largest first, which compare exactly. A **thin segmented bar** (8 px, no text) sits above them for the at-a-glance split, and each row's swatch replaces a legend.
- **Dumbbell** (planned → spent per task): one hue in two shades (plan light, spent strong). Rust (status) marks only the part over plan, with the "+40m" written.
- **Habit consistency** (Habits): a **meter list**, with a name, a bar on a lighter step of the same hue, and a figure per row, the bars aligned.
- **Anti-pattern check of the kit:** no dual axis anywhere (the ribbons' day totals and the heat grid's marginal bars are separate small charts beside the main one, not a second y-scale); no pie or donut; no value-ramp on nominal rows; no rainbow; no dashed grids; no number on every mark; a table view for every chart (`ChartList`).
- **Chart-type check.** Each main chart was checked against the chart database:
  - Activity by hour × day → heat map ✓
  - Part to whole with more than 5 tags → a 100 % band, not a pie ✓
  - Planned against actual → dumbbell rows; radar was rejected (also F10) ✓
  - Trend over time → the ribbons' day totals, with columns kept for 7-day ranges (fewer than 4 points means show figures, not a line) ✓
- **One formatter module** (`analytics/format.ts`) replaces the three minute formatters (D16). It uses `Intl.NumberFormat` and `Intl.DateTimeFormat` for separators, month and weekday names.

---

## 7. Interaction model

| Interaction | What it does | CLI (rule 8) |
|---|---|---|
| **Point** | A tooltip on every mark: the value, the date or hour in words, and the change against the same point before. It waits for the pointer to settle (about 60 ms) and never covers the mark it describes. *(dataviz)*:<br>• **The value leads** (strong ink) and the name follows (quiet ink).<br>• Series rows are keyed with a short **line** of the series colour, not a filled box.<br>• **One readout lists every measure** at that point.<br>• Tooltips **enhance, never gate**: every value is also in the list view.<br>• Task, tag and habit names are user content, rendered as text (React's escaping; never `dangerouslySetInnerHTML`). | — |
| **Linked highlight** | Hovering a day highlights it in every chart of the chapter. | — |
| **Open a day** | On Overview, clicking a ribbon **expands that row in place** into the full day (labelled spans, tasks, habits), and the rows below move down. Click it again or press Esc to close. Elsewhere (the heat grid cell, a habit square, a plan day), a click opens a small **anchored popover** with the day's summary and a "Show in Your days" button. No modal, no full-window panel. *(Changed by impeccable.)* | `analytics day <YYYY-MM-DD>` |
| **Compare** | A switch named "Compare with the 30 days before" shows ghosts of the period before. | `analytics compare on\|off` |
| **Step through time** | ‹ › with the period's dates between them ("3–30 Mar"), in the frame's second row, move by whole periods; "Back to now" returns. | `analytics range <days> [--offset n]` |
| **Measure** | On the Overview, **the ribbons' legend is the switch** (dataviz: legend toggle to isolate). Click Focus, Tasks or Habits to bring that measure forward while the others step back to grey; click again to show all. One control instead of a legend plus a switch. Other chapters keep a segmented switch only where the chart truly changes measure. |
| **Hour crosshair** *(dataviz)* | On the ribbons, a vertical hairline follows the pointer and snaps to the nearest hour. A readout at the top of the axis says "10:00 to 11:00: focus on 18 of 30 days", the time-of-day pattern read straight off the chart. The hovered row is highlighted too, and its tooltip gives that day at that hour. | `analytics show --metric` (exists) |
| **Chapter** | Standard tabs, the ← → keys and the wheel. | `analytics show --view` (old names mapped) |
| **Drill** | On Time, click a tag to open its tasks; "All tags" leads back. | `analytics tag <name>` |
| **Curate** | "Edit charts" mode shows a Hide button in each section's title row; "Done" ends it. | `analytics hide/show <card>` (toggle exists) |
| **Keyboard** | Tab into a chart; the arrows move point to point; Enter opens the day. Focus order matches visual order. | — |

**Every control** (tabs, the segmented switch, the toggle, ‹ ›, row, popover button) gets designed **default, hover, focus, active and disabled** states. ‹ is disabled at the oldest period with data, and › at now. *(Added by impeccable.)*

**Pointer, touch and targets** *(ui-ux-pro-max)*:
- **Tap works like hover.** On touch, a tap on a mark pins its tooltip, a second tap opens the day, and tapping elsewhere unpins it. Nothing is reachable only by hover. Tooltip content is also reachable by keyboard focus.
- **Target size.** Ribbon rows can be about 10 px tall at 30 days, so:
  - The pointer snaps to the **nearest row** (no precision needed), and the hit band covers the row and its gap.
  - Every other pointer target is at least 24 × 24 px (WCAG 2.2).
  - Inside an opened day, "Previous day" and "Next day" buttons give an equivalent full-size control.
  - On the phone layout, rows grow to at least 44 px of tap height and the list pages in whole rows.
- **Interruptible.** A second click on the range or measure cancels the running morph and jumps to the new final state. State never waits for an animation to end, and input is never blocked during one.
- **Announced changes.** One polite live region says the new answer when the range, measure or period changes ("Last 7 days: 12h of focus, 9 tasks done"), without moving focus.
- **Export** *(optional, open question 11)*: "Copy as CSV" in the window menu, and `analytics export --csv` in the CLI. KRNL0 is local-first; the numbers are the person's own.

---

## 8. Motion

*Revised by impeccable. Operate surfaces load straight into the task, with no page-load choreography, so the ribbon sweep from v0.2 is removed.*

**Motion thesis**
- **Focal moment:** opening a day. The clicked row grows in place into the full day (FLIP: the row's spans scale up to their labelled size while the rows below slide down), in about 320 ms with `cubic-bezier(0.16, 1, 0.3, 1)`. Closing it takes about 200 ms (exits run faster than entrances). This is the one authored motion, and it explains a state change: this row *became* the detail.
- **Continuity:**
  - A range or measure change morphs spans and bars (`transform` and `opacity` only), 200–250 ms.
  - Numbers roll to their new value, 200 ms.
  - A chapter change uses the existing snap.
- **Feedback:**
  - Compare: the ghosts fade in behind, 180 ms.
  - Hover highlight: 100–150 ms.
  - Hover never moves the hovered mark or its neighbours.
- **Budget:**
  - No animation runs while nothing changes.
  - No `will-change` at rest.
  - Ribbons are memoised, so a hover does not re-render the chart.
- **`prefers-reduced-motion`:** spatial movement is removed (the row opens at once, and bars swap instead of morphing). Opacity and colour changes that confirm an action remain.
- **Removed:** the ribbon sweep on open, the staggered entrances, the count-up numbers, and hover transitions on everything.

---

## 9. Words

- Sentence case, plain verbs, from the user's side ("Your days", "Habits"; never "events", "sources", "pomo.work").
- **Change lines:** "6h more than the 30 days before", "the same as before", "new this period". Never a bare percentage.
- **Tooltips:** "Tuesday 4 March: 4h 05m of focus, 3 tasks done".
- **Findings,** one per chapter: "You focus most on Tuesday mornings." "Reading is your longest streak: 12 days."
- **Actions keep one name:** "Compare with the 30 days before" becomes "Comparing with the 30 days before" while on. "Edit charts" ends with "Done".
- No eyebrows, no "→", no ALL-CAPS.

---

## 10. States

*Expanded by impeccable (onboard, harden).*

| State | What the person sees |
|---|---|
| **First use** (nothing ever recorded) | The five parts of a first-use state: **what will be here** ("Your days will show up here, hour by hour"); **why it matters** ("so you can see when you focus best"); **how to start** (a real button, "Open the Timer"); **visual interest** (the empty ribbon frame itself, hours and day rows drawn faintly, no illustration); **help** ("Take the Analytics tour"). Shown once per chapter, in the main chart's place. |
| **A quiet period** (no data in this range, but some before) | "Nothing in the last 7 days." with the way out as a button: "Show the last 30 days" or "Go back to 3–9 March". |
| **History just cleared** | A light touch: "Focus history cleared. New sessions show up here." No tutorial. |
| **Sparse** (fewer than 5 active days) | Findings use "early days" wording; nothing is extrapolated. |
| **Loading** (the time log is async) | A **static** skeleton in the chart's own shape: rows and cells, no spinner and no shimmer loop. It is the same size as the loaded chart, so nothing jumps. |
| **Refetch** *(dataviz)* | When the range or period changes, the chart **keeps its previous render at reduced opacity** until the new data is in. No skeleton, no flash, no jump. The skeleton is for the very first load only. |
| **Failed to load** *(ui-ux-pro-max)* | "Couldn't read the time log." with a "Try again" button, in the chart's place. Never a blank or broken chart. |
| **No layout jumps** *(ui-ux-pro-max)* | The stat row's change line and the finding sentence keep their height when the range changes, so the chart below never shifts. |
| **Dense** | 90 days fold ribbons to weeks; 365 days hand over to the year calendar. Lists page in whole rows (F18). With 40+ tags, every tag keeps its own slice of the band (thin ones stay pointable), and the list under it shows every tag in pages of whole rows. No "+N" grouping (non-negotiable 5). |
| **Long names** | Task, tag and habit names wrap to two lines, then end in an ellipsis with the full name in the tooltip *and* in the opened view. Never cut without a way to read it. |
| **Edge times** | A focus span that crosses midnight is split across both days' rows. Days follow local time, so daylight-saving days have 23 or 25 hours on the axis. Very large totals format as "1,024h". |
| **Small window** (240–330 px tall) | The stat row and the main visual only; the opened day replaces the list instead of pushing it. |

---

## 11. Accessibility

- Every chart has `role="img"` and its finding as the summary. Ribbons and the matrix are also navigable as a list of days by keyboard and screen reader.
- Contrast: text at least 4.5:1; marks, controls, icons and focus rings at least 3:1, in every theme. Checked by computation, plus a simulated colour-vision deficiency pass.
- Colour is never the only code (shape, text, position).
- Keyboard, focus and DOM order all match the visual order.
- Reduced motion is designed, not just disabled (section 8).
- *(ui-ux-pro-max)*:
  - **Headings in order:** the chapter name is the page's heading and chart titles sit under it.
  - **Focus never hidden:** a tooltip or popover never covers the focused control.
  - **Targets:** at least 24 × 24 px for pointers and 44 px on the phone (section 7).
  - **App zoom:** the layout holds at the app's zoom levels (Ctrl + / −), adapting by structure, not by clipping.
  - **Data lines and marks** reach at least 3:1 against the window; data labels reach 4.5:1.
  - **Every main chart has a list view** (section 6).

---

## 12. Engineering impact

- **Card ids:** a migration map (old → new, or dropped, including the two histograms) in `boardMigrate.ts`, with a test.
- **View names** map to chapters.
- **New pure engine code** (each with unit tests):
  - `findings(range, prevRange)`
  - `dayDetail(date)`
  - `dayRibbons(range)`: spans per day from `events`, kept to the minute, split at midnight
  - a period offset in `dateRange.ts`
- **New commands:** `analytics.setCompare`, `analytics.setOffset`, `analytics.openDay`, `analytics.drillTag`, each with a `sys` CLI counterpart and a `commandRegistry.ts` entry.
- **New state** (all optional): `compare`, `offset`, `openDay`, `chapter`, `listView` (per chart).
- *(ui-ux-pro-max)*:
  - `analytics/format.ts` replaces `hm`, `fmtMinutes` and the time log's `fmt`, with tests.
  - One live-region component.
  - `ChartList`.
  - Optional `analytics.export` with `analytics export --csv`.
- **Tests to rewrite:** `analytics.poster.test.tsx`, `analytics.dailyEmpty.test.tsx`, `estimateBars.test.tsx`, `no-scroll-and-summary.test.ts`, and parts of `station-analytics-window.test.tsx` and `windowFrame.test.ts`. The migration test stays green.
- **Performance:** hover state stays local to the chapter. Ribbons are one memoised SVG per row. Only `transform` and `opacity` are animated.
- **Portals in Free mode:** the tooltip and the popover are placed in screen space from the mark's `getBoundingClientRect()`, which already includes the canvas zoom. Any pointer maths for scrubbing divides by `screenScale`.

---

## 13. Process and budget

Workflow A: a GitHub issue, then F23+ in `analytics-window.md`, then **Decision 78** (supersedes Decision 72's composition; Decision 59's frame stands), then drafts, then the owner's pick, then the build, then tests once at the end, then the tour, HISTORY and release notes.

| Phase | Work | ≈ € |
|---|---|---|
| P0 Audit | Screenshots of every page at 520 and 900 px, light and dark. **`impeccable document`** turns the code's existing world into a `DESIGN.md` (tokens, frame, type), so drafts anchor on it. A **baseline critique**: Nielsen heuristics, cognitive load, and the five rubric personas mapped to KRNL0 (power user on the CLI; first-timer on an empty board; keyboard and screen-reader user; stress tester with 365 days and 40 tags; a glance in a small Station cell). The scores are recorded so the result can be measured against them. | 1,000 |
| P1 Concept and comps | **Three comps**, anchored on a screenshot of the real app (it carries palette, type and frame), each recognisably different at thumbnail size. They vary organisation, not the world: **A, ribbons lead** (tabs on top, ribbons fill the chapter); **B, answer lead** (stat row and finding large, ribbons beside a secondary chart); **C, day lead** (today or the selected day at full size, recent days compact under it). The ribbons are in all three. One approval point; the owner picks or combines. | 2,400 |
| P2 Visual system | OKLCH ramps per theme, the fixed type scale, spacing roles, chart specs, the motion thesis, the copy deck, the state sheet (section 10) | 1,600 |
| P3 Chart kit | Tooltip and popover portals, the SVG layer, `DayRibbons` and `DayDetail`, restyled charts, `findings()`, skeletons | 2,800 |
| P4 Chapters and interactions | Five chapters, open-in-place, compare, step through time, drill, inline curation, the CLI | 3,000 |
| P5 Polish and verification | Every state from section 10, every theme, Free at zoom, Station, 240 px, the clipping audit. **`impeccable detect --json --changed`** on the changed UI files; motion captured normally and with reduced motion. **Critique again against the P0 baseline.** Visual checks follow the owner's rule: no driving their screen; screenshots come from the owner or a dev preview they approve. | 1,400 |
| P6 Close | Tests, docs, the guided tour, release-note slides | 800 |
| **Total** | | **13,000** |

---

## 14. Open questions for the owner

1. ~~Ten pages or five chapters?~~ **Decided: five chapters.**
2. ~~The frame?~~ **Decided: fixed.** Only the second row's contents change: the tabs, then ‹ period › and Compare, then the existing Done and Focus. At narrow widths the row wraps to two lines (never a sideways scroll); the drafts must prove this fits at 520 px.
3. **The stat row** stays as the one shared element?
4. **Pie, donut and radar** stay banned (F10)?
5. ~~The day panel~~: replaced by open-in-place plus a small popover. Is that fine?
6. **Step back through periods** (‹ ›): wanted?
7. **Subject, audience and job** as written in section 0: right?
8. ~~Day ribbons?~~ **Decided: the ribbons lead the Overview.**
9. **One rule plus space** instead of a rule between every section?
10. *(impeccable)* **Dropping the "Spread" view** and its two histograms: OK?
11. *(ui-ux-pro-max)* **"Copy as CSV"** and `analytics export --csv`: wanted, or out of scope?
12. ~~Waffle or band?~~ **Decided by the dataviz method:** a tall segmented bar.
13. *(dataviz)* **Habit colours.** Every habit row already carries its name, so the method would draw all habits in the one habits hue (cleaner, and validated). F21 says habits keep their own colours. Keep F21, or switch to one hue?
14. *(dataviz)* **Focus in dark mode.** The bright lime accent (L 0.90) is too light to sit beside the other measures as an equal. The passing step is an olive (`#6d861d`). The accent stays lime for the UI (tabs, focus rings); only the *chart* focus colour steps down. OK?

---

## Skill log

| # | Skill | Added | Changed | Removed | Why |
|---|---|---|---|---|---|
| 1 | **frontend-design** | §0 Design direction: subject, audience and job; **day ribbons** as the one bold visual; token roles; one type family; ASCII wireframes; a review against the generic default. §9 Words. D12. P7. Questions 7–9. | Stat row kept but quiet. Overview main: columns → ribbons. Rhythm grid becomes ribbons folded into a week. Active tab: acid → ink on `--paper-3`. One rule plus space. Motion: one orchestrated moment. Copy: sentences, not "·" strings. | Stat-row sparklines. "Worth knowing" cards. Per-chapter stagger and count-up numbers. Numbered markers. | It asks for one point of view grounded in the subject (time of day), and names the commonest generated-UI tells, several of which v0.1 had. No new fonts or literal colours: the owner's earlier decisions win. |
| 2 | **impeccable** | Surface mode **Operate** (§0): the world lends type, palette, density and one signature move; controls stay standard. The "what only KRNL0 can claim" line. Shape as a second code for measures. A fixed type scale and spacing roles. OKLCH ramps; dark themes composed, not inverted. D13 (cognitive load), D14 (half-finished states). P8. The full state table (§10): the five-part first-use state, a quiet period with a way out, cleared history, a loading skeleton, dense data, long names, midnight and DST. All five component states for every control. The tooltip waits and never covers its mark; portals at any zoom. P0: `DESIGN.md` via `impeccable document`, and a baseline critique with personas. P1: three comps anchored on a real screenshot, varying organisation (ribbons-lead, answer-lead, day-lead), with one approval point. P5: `impeccable detect` and motion captures, then a re-critique. Question 10. Its discovery round asked three questions, and the owner decided: five chapters, ribbons lead, frame fixed. |
| 3 | **ui-ux-pro-max** | D15 (touch gets nothing, though the phone layout shows this window as "Insights"). D16 (three duplicate minute formatters; hard-coded English months). A **list view** with sortable headers behind every main chart. A waffle option for the three-part "Where the time went". A chart-type check of every main chart against its database. One `Intl`-based formatter module. Tap to pin a tooltip. Nearest-row snapping, 24 px pointer and 44 px phone targets, and an equivalent previous/next-day control. Interruptible morphs. A polite live region for changed answers. Value scales on every intensity chart, and granularity named on time charts. Failed-to-load and no-layout-jump states. Heading order, focus not hidden, app zoom. Optional CSV export. Questions 11–12. | The skeleton is now explicitly **static** (its "shimmer" option conflicts with "never loop or pulse"). The heat-map colour advice (cool blue → hot red) was **not** taken: it is a rainbow-style ramp foreign to the theme, so one measure hue in lightness steps stays. "Spring physics" was **not** adopted over impeccable's no-bounce ease-out. apple-design can revisit it with critically damped springs. | Nothing removed. | Its value here is the rule base: accessibility, touch and chart-data checks, the ones that make the window trustworthy rather than just pretty. Its `--design-system` generator was **not run**: the visual world is pinned (theme tokens, Geist, the fixed frame), and a generated palette or font pair would break the owner's rules. Only targeted `chart` and `ux` searches were used. |
| 4 | **dataviz** | **Measured D4**: the validator found grey-reading tasks and sessions (light), an out-of-band palette (dark), and a hard fail in the Mac theme, where focus and tasks are both near-black. **Colour by job**: categorical ≤ 3 all-pairs, sequential for heat and year, status reserved for over plan, emphasis, no colour for change, entity colours for tags. **Snap to passing per theme and mode**, with a proof run passing all checks in light and dark while keeping the theme's hues, a vitest over every theme manifest, and a monochrome fallback. Mark specs: bars ≤ 24 px with 4 px data ends, a 2 px surface gap, solid hairline grids, a solid average line, selective direct labels, a legend for ≥ 2 series. Text never in data colour. Proportional stat figures. The hour crosshair with a "focus on 18 of 30 days" readout. Refetch holds the old render. An anti-pattern check of the kit. Questions 13–14. | **Form before colour:** the Time chapter's main visual is now ranked tag bars under a thin segmented bar, not a full-width band (more than 6 parts). "Where the time went" is now a tall segmented bar (resolves question 12). The dumbbell is one hue in two shades, with rust only past the plan. Habit consistency is a meter list. The **measure switch on the Overview became the ribbons' legend** (toggle to isolate), one control instead of two. Gridlines: dotted → solid. Tabular figures → proportional for stat values. Skeletons only on first load. | The waffle option. Dashed gridlines and the dashed average. The rust-coloured over-plan text. | It made the colour question **computable**. Today's palette fails its checks, which explains "smudged" with numbers, and a passing palette that keeps each theme's hues exists. Not taken from it: a hero figure of 48 px or more (the owner's stat-row rule wins); colouring the change line by "good or bad" (KRNL0 doesn't judge more focus as good); folding tags into "Other" (the no-"+N" rule wins: all tags are listed as ranked bars instead). | **Motion:** the v0.2 ribbon sweep on open is removed. Operate surfaces load straight into the task, so the one authored moment is now *opening a day* (FLIP row expansion, 320 ms in, 200 ms out), which explains a state. **The day panel** (an overlay) became open-in-place plus an anchored popover (modal as first thought). **Stat size** 26–28 px fluid → 22 px fixed. Spacing now has named rhythm. | The ribbon sweep on load. Fluid `clamp()` type. The day-panel overlay. The Rhythm "Spread" view and its two histograms (distill: a wall of options, answered by two stats). | It is the most specific skill for an app surface. Operate mode forbids page-load choreography and modals-first, and asks for standard controls, designed states and earned familiarity. Where it conflicted with frontend-design (the orchestrated load moment), impeccable wins, because the surface is a working window, not a page to persuade with. |
