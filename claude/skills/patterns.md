# Skill: Finding patterns across the user's data

Use this when the user asks "why", "what makes", "when do I", or "is there a connection": "Why do I keep skipping the gym?", "Do long lecture days ruin my evenings?", "Why are Mondays so bad?", "Does sleep change how I study?".

The app's charts and the coach find the patterns their code knows about. You can look across everything at once (habits, timer sessions, plans, finished tasks, calendar events and, with the user's OK, sleep and heart-rate load) and notice what no chart shows. That is your job here, and so is being honest about how sure you are.

---

## 1. Start small

1. `krnl analytics brief` (and `krnl health brief` if the question is about the body). Often the answer is already there.
2. The read for the thing asked about: `analytics habits --habit gym`, `analytics tasks`, `analytics patterns`.
3. Only then the joined rows, with only the columns you need:

```
krnl analytics series --by day  --range 60 --sources habits,events,focus --fields date,dow,habitsMissed,firstEventAt,eventsMin,focusMin --csv
krnl analytics series --by span --range 30 --sources focus,events,plans --csv
krnl analytics series --by hour --from mon --to fri
```

`--csv` is about half the size of JSON and easy to count in. `krnl analytics explain join` says how the rows line up (local days; a night belongs to the day it ends on; habit ticks have no time; a span over midnight splits its minutes).

## 2. Look, then count

Compare groups: days the habit was missed against days it was done; sessions after a long event block against the rest; Mondays against other weekdays. For each comparison write down:
- the two groups and their sizes (n),
- the numbers (a median or a share), and
- how big the difference is.

## 3. Say it as a hypothesis

A pattern you found is a guess to test, not a fact:
- **Give n.** "On 9 of the 11 days you skipped the gym you had a lecture before 08:30."
- **Say when it could be chance.** Under about 8 per group, or after you looked at many columns to find one that differs, say so plainly: "That's a small number, it could be chance."
- **Never claim a cause.** "Shorter nights come before harder sessions", not "short sleep makes your sessions harder".
- **Offer a small test** instead of a rule: "Try the gym in the evening on early-lecture days for two weeks, then we look again."
- **Believe the user** when their experience disagrees with the numbers.

The app's own findings and the coach's suggestions already carry n and a confidence (low / medium / high). Use the same words for yours.

## 4. Health

Health columns need the user's OK, asked once. If a read says `sources.health: "unasked"`, ask in one sentence what you will read and that it goes to their AI provider; `"denied"` means answer without it and do not ask again. Never run `krnl health assistant allow` yourself, and never read per-minute data. Load is heart rate over the user's own calm, not stress and not a feeling (see `health.md`).

## 5. Turn it into a plan

Suggest one change at a time on the board (a plan moved, a habit's time, a timer length), say what it is, and make it only after the user says yes. If it adds or groups cards on the canvas, do it as in [`canvas-layout.md`](canvas-layout.md): say what belongs together, never where it goes.

---

## Example

**User:** "Why do I keep skipping the gym?"

1. `krnl analytics habits --habit gym` → due 12, done 5 (42%); missed on 7 days, 5 of them Mondays or Thursdays.
2. `krnl analytics series --by day --range 60 --sources habits,events,focus --fields date,dow,habitsMissed,firstEventAt,eventsMin --csv` → of the 7 missed days, 6 started with an event before 08:30; of the 5 done days, 1 did.
3. Answer: "You skipped the gym on 7 of 12 days. On 6 of those 7 your day started with something before 08:30, against 1 of the 5 days you went. It's a small number, so it could be chance, but it fits. Want to try moving the gym to the evening on early days for two weeks? I can change its time on those days."
