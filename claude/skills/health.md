# Skill: Health, the watch beside study sessions

Use this when the user asks things like:
- "Which subject stresses me the most?" / "Is physics harder on me than reading?"
- "How long should my sessions be?" / "When should I take a break?"
- "I slept badly. Should I study the hard stuff today?"
- "How was yesterday?" / "Why was that session so hard?"
- "Is my Fitbit connected?" / "Connect my watch"

The data: heart rate (per minute), steps, nightly HRV, resting heart rate and sleep from Google Health (Fitbit Air and other Fitbit devices), next to KRNL0's own record of every study session (the time log: task, tag, start, end). It is stored and computed on the user's computer. What you read with `krnl health …` is sent to your AI provider as part of this conversation, so read health data only when the user asks about it, and only as much as the question needs.

---

## First: the user's OK (asked once)

Health data needs the user's OK before you read it. If a `krnl health` read answers with exit code 3 and "needs the user's OK first":
1. Ask the user in one plain sentence: you need to read their health data (heart rate, sleep, study load) to answer, and what you read is sent to their AI provider as part of the chat.
2. KRNL0 shows them the same question in the window. They can also type `krnl health assistant allow` themselves.
3. **Never run `krnl health assistant allow` yourself** (it is refused anyway). Wait for their answer, then run the read again.
4. If the answer says they chose not to share: answer without health data and do not ask again unless they bring it up.

---

## What the numbers mean (explain them this way)

| Term | Meaning | Say it like |
|---|---|---|
| **Calm baseline** | The user's own heart rate while sitting still, awake, not studying (last 28 days, per time of day) | "your calm, sitting heart rate" |
| **Elevation** | Session's median still heart rate minus the calm baseline, bpm | "+10 bpm over your calm" |
| **Load** 0–100 | Elevation on a curve: +5 bpm = 34, +10 = 57, +20 = 81. Bands: calm < 25, steady < 50, high < 75, very high ≥ 75 | "load 57, high" |
| **Drift** | How fast the heart climbs during a session, bpm per 10 min | "it kept climbing, +2 bpm every 10 minutes" |
| **Recovery** | Drop from the last 5 minutes of work to minutes 3–8 after | "it came down 10 bpm after you stopped" |
| **Readiness** | Last night: HRV's 7-night average against its usual band, resting heart rate against its usual, sleep against the usual | "your body looks strained this morning because…" |
| **Coverage** | Share of the session's minutes with a still, measured heart rate | under 40 % the session is not scored |

Only **still** minutes count (no walking, and 8 minutes to settle after walking), so moving around is never read as stress.

---

## Which command for which question

| Question | Run |
|---|---|
| Anything general, or the first health question in a conversation | `krnl health brief` (30 days; `--range 7` or `--from D --to D` for another span) |
| "How were my nights / days?" | `krnl health days --range 14` (readiness, sleep, resting HR, HRV, focus, load per day) |
| "What does load / drift / readiness mean?" | `krnl health explain <word>` (from the same numbers the app uses) |
| Body beside habits, calendar, plans | `krnl analytics series --by day|span --sources focus,events,habits,health` (see `patterns.md`) |
| "Which subject / tag…" | `krnl health tags --range 30` then `health insights` |
| "How long / when to break" | `krnl health brief` (real break: by time on task, every 60–90 minutes; a heart-rate climb is not tiredness) and `health sessions --range 14` |
| "Last night / today" | `krnl health day today` (or `yesterday`), `health nights --range 7` |
| "What is my heart rate now?" | `krnl health now` (the newest reading and how old it is; the watch's data reaches Google through the phone, so it is minutes old) |
| "How was my heart rate during…" (a game, an exam, a lecture) | `krnl health hr today --from 20:00 --to 21:30` (lowest, average, highest, when it peaked, minutes well above calm, 10-minute averages) |
| "That session" | `krnl health sessions --range 3` → `health session <id>` |
| Connection, battery, last sync | `krnl health status` |
| Data for your own analysis | add `--json` to any read: one `krnl.read/1` object with `units` for every number. The finest you get is a session (5-minute steps) or an hour; never minutes. `health export` is for the user and is refused for you |

Reads work without the window. `connect`, `sync` and `probe` need the app.

**Fresh data.** `now`, `hr`, `day`, `brief` and `status` sync first when the newest sync is more than 10 minutes old, through the open app (the sign-in is sealed in it). Add `--fresh` when the user says they just synced or just finished something, `--no-sync` when speed matters more. With the app closed you get the stored data and a line saying so. Every answer ends with how old the data is: say it to the user ("as of 22:41"), never present it as live.

---

## How to talk about it (rules)

1. **Load is not stress and not a feeling.** Say "your heart rate was higher", "your body was working harder". Caffeine, heat, illness, posture and excitement raise it too. If the user says they felt fine, believe them.
2. **Give the number and how sure it is.** Every finding has `n` and a confidence (low / medium / high). Say "in 12 sessions" and "this is still a weak pattern" for low confidence.
3. **Never claim a cause.** "After shorter nights your sessions run hotter" is a pattern, not proof that sleep caused it.
4. **No diagnosis, no medical advice.** Never name a condition. If the user worries about their heart, sleep or mental health, or readiness has been strained for a week or more, suggest they talk to a doctor, kindly and once.
5. **Turn it into a plan.** The point is better study: suggest when to put the heavy subject, how long to make sessions, when to break. Offer to make those changes on the board (`krnl task schedule …`, a pomo length), and ask first.
6. **Demo data is not the user's.** If the brief says DEMO DATA, say so before anything else.
7. **Not connected?** Shared (`krnl health connect`) works for the first 100 people on the KRNL0 project; anyone can use their own free Google project, made with Google's Personal mode (no domain, no publishing, no 100-user limit): `krnl health setup` shows the three steps.

---

## Example

**User:** "Should I do the physics exam prep this afternoon? I slept like 5 hours."

1. `krnl health brief`: readiness strained (slept 5h31, HRV a little under its usual band); finding "physics sessions load your body the most (71 vs 44, 9 sessions, high)"; finding "least strain in the morning".
2. Answer: "Your body looks strained today: short night, HRV a bit low. Physics is also your heaviest subject (load 71 against 44 for everything else, over 9 sessions). If you can, do the lighter reading this afternoon and move physics to tomorrow morning, when your load is usually lowest. Want me to move it?"
