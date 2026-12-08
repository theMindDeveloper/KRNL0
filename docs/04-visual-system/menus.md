# Menus

One standard for right-click menus, so the same thing is in the same place in every menu. Code: `src/renderer/components/ContextMenu/index.tsx` (a row with `children` opens them in place, with a way back).

## Rules

1. **Six rows at most** (not counting a caption). Everything used less often goes behind **More**.
2. **Same order everywhere:** what happened → when → its name → More → then, under a rule, the two ways out (Won't do / Archive, Delete).
3. **Same words everywhere.** "Rename" (never "Edit text"), "When…" (never "Edit time"), "Mark done" / "Done on Mon 16" / "Not done yet", "Won't do", "Delete".
4. **Delete is always last and red.** The row above it is the gentle way out (Won't do, Archive).
5. **Every row has an icon** from `ui/menuIcons.tsx`.
6. **A hint is two or three words** ("not missed", "keeps history"), or the current value ("Sun 16:05").
7. **A colour strip is not a row** (owner, 2026-12-08, `docs/06-requirements/block-colour.md`). A Calendar or Clock block's menu ends its actions with a strip of colour dots (the `swatches` row: a small caption, ten dots, Auto for plans), under a rule, just above the ways out. It is a picker, not an action, so it has no icon and does not count toward the six rows.

## The plan menu

The same from a Todo row, a board card and a Calendar block's card.

| Row | Notes |
|---|---|
| Mark done · Done on Mon 16 · Not done yet · Bring back | "Done on" when the plan's time has passed (counts on that day) |
| When… | opens the plan card |
| Rename | |
| More | Deadline…, Tag…, Track it now / Focus on it (Advanced); Show; on a card also Length…, Add note, Add next task, Add parallel task, Archive |
| Won't do | open plans only; hint "not missed" |
| Delete | |

## The habit menu

| Row | Notes |
|---|---|
| Days & time… | hint: its days and time |
| Rest today | hint "keeps streak" |
| Rename | |
| More | Color, Icon, Add note, Card on canvas |
| Archive | hint "keeps history" |
| Delete | |

## The repeating-event menu

Skip this one (or Undo skip) · Move this one… (or Back to its usual time) · Edit event… · More (Remind me…, and Move when it was moved) · the colour strip · End after this day · Delete event.

## The Calendar and Clock block menu (a plan)

Details… · Start focus (Advanced) · Mark done · Show on canvas · the colour strip (with Auto) · Unschedule.

## Not converted yet

- The menu on empty Calendar hours and on a recorded span.
