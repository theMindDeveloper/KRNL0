# Skill: Habit lifecycle (color, icon, note, rename, schedule, pin, archive)

Use this when the user says something like:
- "Rename meditation to morning sit"
- "Change the meditation color to cyan"
- "Pin my exercise habit to the canvas"
- "Schedule meditation for 7am every weekday"
- "Archive the running habit, I haven't done it in months"
- "Add a note to the writing habit"
- "Show me everything about meditation"

---

## Mental model

A habit lives inside the mother HabitNode. Each habit:

```ts
{
  id: string                  // uuid
  name: string
  createdAt: string           // ISO
  log: string[]               // ['2026-05-17', ...] — sparse YYYY-MM-DD checkins, sorted desc, unique
  archived: boolean           // archived habits hidden from grid
  color: HabitColor           // acid | rust | cyan | plum | spine | ink | amber | rose | teal | lilac | sand | moss
  icon?: string               // an icon's name (krnl habit icons)
  schedule?: HabitSchedule    // ADR 0002 — absence = unscheduled
  note?: string               // free-form
}
```

`schedule` is a discriminated union:

```ts
{ kind: 'daily';    timeOfDay: 'HH:MM'; durationMin?: number }
{ kind: 'weekly';   timeOfDay: 'HH:MM'; days: IsoDow[]; durationMin?: number }  // 1=Mon … 7=Sun
{ kind: 'weekdays'; timeOfDay: 'HH:MM'; durationMin?: number }                   // Mon–Fri
```

Refs accept `id`, ≥4-char id prefix, or exact-name (case-insensitive). Ambiguous names list the matches.

---

## CRUD

```bash
# Create + read
krnl habit add "meditation"
krnl habit list [--json]
krnl habit show meditation --json          # full record incl. log + schedule + note

# Identity
krnl habit rename meditation "morning sit"

# Visual
krnl habit color meditation cyan           # acid|rust|cyan|plum|spine|ink|amber|rose|teal|lilac|sand|moss
krnl habit icon meditation yoga            # by its name or by what it is for; krnl habit icons teeth finds one
krnl habit icon meditation --clear         # back to an automatic one

# Notes
krnl habit note meditation "breath count, 10 min minimum"
krnl habit note meditation --clear

# Schedule (pick one)
krnl habit schedule meditation --daily --at 07:00 --duration 15
krnl habit schedule meditation --weekly --days 1,3,5 --at 07:00 --duration 15
krnl habit schedule meditation --weekdays --at 07:00 --duration 15
krnl habit unschedule meditation

# Check-in
krnl habit done meditation                 # marks today
krnl habit done meditation --date 2026-05-15   # back-fill
krnl habit streak meditation

# Lifecycle end
krnl habit archive meditation              # hide from grid
krnl habit remove meditation               # hard-delete

# Canvas surface
krnl habit pin meditation                  # its card, under the Habits window (window open)
krnl habit unpin meditation                # take the card away
krnl habit view week|month|year            # change the displayed grid range
```

---

## Schedule parsing — strict rules

`--weekly` REQUIRES `--days <csv>` where each token is an ISO day-of-week integer (1=Mon … 7=Sun).

**Accepted:**
- `--days 1,2,3` (Mon, Tue, Wed)
- `--days 7` (Sun only)
- `--days 1,1,2` (duplicates tolerated — deduped + sorted by the handler)

**Rejected with exit 1:**
- `--days mon,tue` (string names)
- `--days monday,friday` (string names)
- `--days 0,7` (0 out of range)
- `--days 1,8` (8 out of range)
- `--days 1,` (trailing comma → empty token)
- `--days ,1` (leading comma)
- `--days "1, 2, 3"` (whitespace tokens)

`--at HH:MM` must match `^(?:[01]\d|2[0-3]):[0-5]\d$`. Examples:

- ✅ `--at 07:00`, `--at 23:59`, `--at 00:00`
- ❌ `--at 7am`, `--at 7:00`, `--at 25:00`, `--at 7:5`

---

## A habit's card on the canvas

```bash
krnl habit pin meditation                  # its card, under the Habits window
krnl habit unpin meditation                # take the card away; the habit stays
```

Both exit 2 without an open window. Several at once: `"habits": ["Meditation", "Reading"]` in a `krnl arrange plan` ([`canvas-layout.md`](canvas-layout.md)). Habit cards have their place in one column; they don't need a frame.

A line from a task to a habit's card is only a line: it ticks nothing (see `skills/wire-edge.md`).

---

## Drag-drop habit → calendar (UI gesture)

The UI lets the user drag a habit onto the calendar and choose "every day / same weekday / weekdays only" + duration + time of day. The CLI equivalent is a `habit schedule` call with the appropriate kind. Pick the schedule kind that says what the user said:

| User says                                       | Command                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------ |
| "every day at 7am"                              | `krnl habit schedule <ref> --daily --at 07:00 --duration <N>`     |
| "Mondays and Wednesdays at 7am"                 | `krnl habit schedule <ref> --weekly --days 1,3 --at 07:00`        |
| "every weekday at 7am"                          | `krnl habit schedule <ref> --weekdays --at 07:00 --duration <N>`  |
| "every Sunday at 9am"                           | `krnl habit schedule <ref> --weekly --days 7 --at 09:00`          |

`--duration <N>` is optional. When omitted, the calendar uses a default block height.

---

## Common pitfalls

- **Names are case-insensitive for matching but preserved on write.** `krnl habit rename meditation "Morning Sit"` stores the capitalized form; future refs `morning sit` still match.
- **Removing a scheduled habit** clears the schedule too (cascade). If the user wants to keep history but stop tracking, prefer `archive`.
- **Color names are fixed.** Custom hex colors are not supported. The 12-palette is the universe.
- **Icons have names** (barbell, tooth, piano-keys, …; `krnl habit icons [words]` finds them among 380). A habit without one gets the icon its name suggests, so set one only to change it. No emoji.
- **Empty / whitespace `note`** clears the note (`habitSetNote` semantics). To set a literal whitespace note, you can't.

---

## Reply templates

- "Renamed to 'morning sit'."
- "Cyan color, meditation glyph set."
- "Scheduled meditation for 7am Mon/Wed/Fri, 15 minutes each."
- "Meditation is on your canvas now."
- "Archived running — still in history but hidden from the grid."
- "I see 'meditation' and 'meditate' — which one?"

---

## Anti-patterns

- ❌ `--weekly --days mon,tue` → rejected. Use integers.
- ❌ Setting both `--daily` and `--weekly` in one call → undefined; the parser picks one.
- ❌ Pinning a habit while the app is closed → exit 2. Tell the user to open the app.
- ❌ Hex colors. Stick to the 12 palette names.
- ❌ Promising automatic check-in when a wired task completes. Edges don't auto-fire yet — see `skills/wire-edge.md`.
