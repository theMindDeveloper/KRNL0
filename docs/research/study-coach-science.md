# The study coach: what the science supports

*Research basis for KRNL0's learning engine and its CLI. Written 2026-12-11 as advice from a biometric, sleep, cognitive-performance and mental-health research view. Covers: what KRNL0 can measure, what the evidence says, which suggestions the app may make and when it must stay quiet, safety, the split between the engine and the AI assistant, and how to check that a suggestion helped. Builds on [health-biometrics.md](../06-requirements/health-biometrics.md) and [Decision 76](../03-architecture/decisions.md). Not a requirements doc: the engine and CLI requirements are written from it.*

**The short version.**

1. The best-supported advice is about **sleep** (enough of it, regularly, for weeks) and **time on task** (people do worse the longer they go without a break, and the later in a tiring day). Both can be acted on with data KRNL0 already has.
2. **Heart-rate "effort" is a useful mirror, not a verdict.** It tells you how hard your body is working while you sit and think. It does not tell you how well you are working, and it is not stress. A rising heart rate inside a session is **not** a sign of tiredness: in the lab, heart rate tends to *fall* as people tire on a long task. So the engine must never turn "your heart rate climbed" into "you are tired, stop".
3. **Most users will not wear a watch.** Eight of the ten first suggestions below work from the timer, tasks, habits and calendar alone.
4. KRNL0 has **no measure of how well work went** (no grades, no accuracy, no mood). That is the biggest gap. A one-tap "How did that block go?" would turn many guesses into checkable answers (section 7).
5. Every suggestion is an **offer to try something**, checked afterwards on the user's own data. The app never diagnoses, never names a condition, and says little: at most one suggestion a day.

---

## 0. How to read the grades

Every claim and every suggestion gets **two grades**, because a solid piece of science can still be measured badly by a wrist sensor, and a clean signal can still rest on weak science.

**Science grade (S): how solid is the general finding?**

| Grade | Meaning |
|---|---|
| **S-A** | Strong. Several controlled studies or meta-analyses agree; consensus statements exist. |
| **S-B** | Moderate. Several studies mostly agree, but much of it is observational, or effects are small. |
| **S-C** | Weak or mixed. One or two studies, small samples, or results that disagree. Worth testing on yourself, not worth asserting. |
| **S-D** | Folklore. Popular, but not supported or contradicted. Never used as a basis. |

**Signal grade (K): how well does KRNL0's data measure the thing the science talks about?**

| Grade | Meaning |
|---|---|
| **K-direct** | KRNL0 records the thing itself (minutes worked, when you stopped, how long you slept as the watch estimates it). |
| **K-proxy** | KRNL0 records something related (heart rate as a stand-in for effort; a stopped-early block as a stand-in for "the block went badly"). |
| **K-none** | KRNL0 cannot see it (mood, learning, caffeine, illness). Only the user can tell us. |

**Watch tag.** `[no watch]` works from the timer, tasks, habits and calendar. `[watch]` needs the Fitbit data. Some suggestions have both versions.

---

## 1. What KRNL0 actually has

Read from the code on this branch (`src/shared/timelog/entries.ts`, `src/renderer/components/nodes/*/types.ts`, `src/shared/health/`).

| Source | Fields that matter | Notes for the coach |
|---|---|---|
| **Time log** (`<boardDir>/timelog/*.jsonl`) | `span.closed`: `startedAt`, `endedAt`, `kind` (work / break), `taskId`, `taskText`, `tag`, `manual`. `span.edited`, `span.retagged`, `span.deleted`. `app.opened` / `app.closed`. | The backbone. Every block and break with its start, end, task and tag. `manual` spans were added afterwards: exclude them from "stopped early" logic. |
| **Timer settings** (pomo node) | `mode` (`pomodoro` / `observe`), `sessionMin`, `shortBreakMin`, `longBreakMin`, `longBreakEvery`; history records with `completed` (reached the threshold) and `durationMin`. | In Pomodoro mode block length is **set by the user**, so history cannot show what length would be best (it only shows the chosen length). In Observe mode people stop when they want, so long blocks are self-selected. Block length can therefore only be *offered as an experiment*, never "learned". Check how pauses are logged before using "stopped early". |
| **Tasks** (todo, time log) | `task.created`, `task.completed` with `plannedMin`, `task.reopened`, `plan.set` (`start`, `durationMin`), item `tag`, `createdAt`, `completedAt`, `scheduledFor`, `dueOn`, `droppedAt`. | Planned minutes against actual work spans on the task: the planning-fallacy signal. `dueOn` gives deadlines; `droppedAt` gives abandoned tasks. |
| **Habits** (habit node) | `log` (dates only, no time of day), `schedule` (`daily` / `weekly` / `weekdays`, optional `timeOfDay`, `durationMin`), `perWeek`, `rest` days, `amount` with per-day counts, `createdAt`. | A tick has a date, not a time. Habits with no `timeOfDay` have no cue: a target for if-then planning. `rest` and `perWeek` are already "slack" (good, see 2.6). |
| **Calendar** | KRNL0 events (habits with `kind: 'routine'`, `startsOn` / `endsOn`, `timeOfDay`, `durationMin`, `place`, `exceptions`) and read-only linked events from Google / Apple / CalDAV (start, end, title, calendar), which are not counted in plan-vs-actual. | Busy time that is not focus work (classes, meetings, shifts). Needed for "too much planned today" and to avoid suggesting deep work during a lecture. |
| **Health, per minute** (`health/minutes/*.json`) | `hr` (mean, min, max, count), `steps`, `hrv` (rare in daytime), `move`. | Only **still minutes** count (F7). Wrist sensors are accurate at rest and much worse while moving (Bent 2020), so the still-minute filter is right. |
| **Health, per night** (`health/daily.json`) | `restingHr`, `hrvRmssd` (nightly), `sleep` (`start`, `end`, `minutesAsleep`, `minutesAwake`, `efficiency`, stage minutes, `wakeCount`, `minutesToFallAsleep`), `respRate`, `spo2`, `tempDelta`. | Sleep start/end and duration are usable. **Stage minutes are not** a basis for advice (see 2.3). |
| **Derived by the engine** | Session `load` 0–100 and effort word, `drift`, `warmup`, `recovery`, `movement`; readiness `state` / `score`; best hours, climb / break after, tags, sleep buckets (`meaning.ts`, `insights.ts`). | Audited in section 3. |

**What KRNL0 cannot see (K-none):** how well the work went (learning, accuracy, grades), mood, how tired the person feels, caffeine and alcohol, illness, the menstrual cycle, medication, what they did in a break, exam periods (unless written as tasks or events). Every suggestion below must hold up without these, or ask for them.

**Outcomes the engine can use today** (no self-report): block finished vs stopped early; blocks per day; focus minutes; tasks completed, completed by `dueOn`, dropped; actual vs planned minutes; longest stretch without a break; first and last work time; habits done vs scheduled; and, with the watch, effort, recovery after a session, and next-night sleep.

---

## 2. The evidence, topic by topic

### 2.1 Block length and breaks

| Finding | Evidence | S |
|---|---|---|
| Performance drops with time on a demanding task and later in a tiring day; a real break restores part of it. | Danish national tests of all public-school pupils over four school years, with test time effectively random: each hour later in the day cost 0.9 % of an SD; a 20–30 min break *raised* scores by 1.7 % of an SD, most for weaker students ([Sievertsen, Gino & Piovesan 2016, PNAS](https://pmc.ncbi.nlm.nih.gov/articles/PMC4790980)). | **S-B** (large, natural experiment; small effect per hour, adds up) |
| Brief switches away from a task stop the "vigilance decrement" (attention fading over a long, monotonous task). | Two brief goal switches during a long vigilance task prevented the decline ([Ariga & Lleras 2011, Cognition](https://pubmed.ncbi.nlm.nih.gov/21211793/)). | **S-C** (lab, simple task) |
| Short breaks (≤ 10 min) make people feel more energetic and less tired; their effect on performance is small and not reliable; longer breaks help performance more. | Meta-analysis of 22 samples, N = 2,335: vigour d ≈ 0.36, fatigue d ≈ 0.35, performance not significant overall; longer breaks went with larger gains ([Albulescu et al. 2022, PLOS ONE](https://pmc.ncbi.nlm.nih.gov/articles/PMC9432722/)). | **S-B** for feeling, **S-C** for performance |
| Fixed breaks (Pomodoro style) vs breaks when you feel like it. | Students on fixed schedules (24 + 6 or 12 + 3 min) reported better mood, concentration and motivation and finished the same work in less time; self-regulated students worked and rested longer ([Biwer et al. 2023, Br J Educ Psychol](https://pubmed.ncbi.nlm.nih.gov/36859717/)). | **S-C** (one study, n = 87, self-chosen tasks, no learning outcome) |
| A specific "best" block length (25 min, 52 min, 90 min). | No study shows a universal best. The 25-min Pomodoro is a convention. The "90-minute ultradian work cycle" comes from Kleitman's sleep-cycle work; a link to waking performance is contested and masked by motivation and arousal ([Lavie & colleagues 1995 report](https://apps.dtic.mil/sti/pdfs/ADA296199.pdf); [1994 EEG and performance study](https://pubmed.ncbi.nlm.nih.gov/7870505/)). | **S-D** for "90 min is the rhythm", **S-C** for "some rhythm exists" |
| Phone breaks restore less than other breaks. | 414 participants: a phone break before finishing a puzzle task led to slower work and fewer solved problems than a paper or computer break ([Kang & Kurtzberg 2019, J Behav Addict](https://pmc.ncbi.nlm.nih.gov/articles/PMC7044622)). | **S-C** (one lab study) |
| Moving in a break helps thinking a little. | Acute exercise has a small positive effect on cognition, larger right after moderate exercise ([Chang et al. 2012 meta-analysis, Brain Res](https://pubmed.ncbi.nlm.nih.gov/22480735/)). | **S-B** (small effect) |
| "Willpower is a battery that runs out" (ego depletion). | A 23-lab preregistered replication found an effect near zero, d = 0.04 ([Hagger et al. 2016](https://research-portal.uu.nl/en/publications/a-multilab-preregistered-replication-of-the-ego-depletion-effect/)). | **S-D**: never use this language |

**What this means for KRNL0.** The solid part is *time on task*: long stretches without a real break and very long days go with worse work, and a real break helps. The weak part is *the exact length*: the app should not claim 25 or 40 or 90 minutes is right; it can offer to try another length and check (section 7). Signal: span lengths and breaks are **K-direct**; "the block went badly" is only **K-proxy** (stopped early, task not finished).

### 2.2 Time of day and chronotype

| Finding | Evidence | S |
|---|---|---|
| Attention, executive function and memory vary over the day, and the pattern depends on whether someone is an early or late type. | Review ([Schmidt, Collette, Cajochen & Peigneux 2007, Cogn Neuropsychol](https://orbi.uliege.be/handle/2268/4666)). | **S-B** |
| Late types do much worse early in the day. | 56 people tested 08:00–20:00: late types were impaired in the morning on vigilance and executive tasks; their performance varied 26 % across the day vs 7.6 % for early types ([Facer-Childs, Boiling & Balanos 2018](https://pmc.ncbi.nlm.nih.gov/articles/PMC6200828)). | **S-B/C** (small) |
| "Social jet lag" (sleeping much later on free days than on class days) goes with lower grades. | Two years of logins of 14,894 students: most had > 30 min of social jet lag; more of it went with lower grades, worst for late types ([Smarr & Schirmer 2018, Sci Rep](https://www.nature.com/articles/s41598-018-23044-8)). | **S-B** (large, observational) |
| A dip in alertness in the early afternoon. | Widely reported; nap research finds early afternoon the best time for a nap ([Lovato & Lack 2010](https://pubmed.ncbi.nlm.nih.gov/21075238/)). | **S-B** |

**What this means for KRNL0.** "Put hard work in your good hours" rests on solid ground, *but* the good hours differ by person and must come from the person's own data. Two ways to get them:

- `[no watch]` From output by hour of day: share of blocks finished, tasks completed, blocks stopped early (K-proxy). Beware: people choose when they work, so an hour may look good because easy tasks happen then. Compare within the same tag where possible.
- `[watch]` Chronotype from sleep timing: the **midpoint of sleep on free days** (days without early events or classes) is the standard chronotype marker used by the Munich ChronoType Questionnaire, the tool behind Facer-Childs 2018. KRNL0 has sleep `start` / `end` and the calendar, so it can estimate it (K-direct once ≥ 4 free days are known).

Effort by hour (the current "best hours") is a third, weaker input: see section 3.

### 2.3 Sleep and next-day thinking

| Finding | Evidence | S |
|---|---|---|
| Adults need 7 h or more on a regular basis. | AASM / SRS consensus ([Watson et al. 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4434546/)). | **S-A** |
| Sleeping 6 h a night for two weeks impairs attention and working memory as much as one to two nights without sleep, **and people do not notice it**: their sleepiness ratings level off while performance keeps falling. | 48 adults, 4 / 6 / 8 h in bed for 14 days ([Van Dongen et al. 2003, Sleep](https://pubmed.ncbi.nlm.nih.gov/12683469/)). | **S-A** (controlled, replicated in spirit) |
| Sleep loss hits sustained attention hardest; complex reasoning less, but still. | Meta-analysis ([Lim & Dinges 2010, Psychol Bull](https://pmc.ncbi.nlm.nih.gov/articles/PMC3290659)). | **S-A** |
| For students, sleep over the **previous week and month** goes with grades; the single night before an exam does not. | 88 students wore Fitbits through a semester; sleep measures explained about a quarter of grade variance; the night before a test showed no link ([Okano et al. 2019, npj Sci Learn](https://pmc.ncbi.nlm.nih.gov/articles/PMC6773696)). The authors also said in press coverage that going to bed after about 2 am went with worse results even at the same duration ([MIT News](https://news.mit.edu/2019/better-sleep-better-grades-1001)). | **S-B** (observational, one course) |
| Irregular sleep timing goes with worse grades and later body clocks. | 61 students, 30 days; regularity correlated r = 0.37 with grades ([Phillips et al. 2017, Sci Rep](https://pmc.ncbi.nlm.nih.gov/articles/PMC5468315)). | **S-B/C** |
| Caffeine late in the day shortens sleep without people noticing. | 400 mg caffeine 6 h before bed cut measured sleep by more than an hour; participants did not report it ([Drake et al. 2013, J Clin Sleep Med](https://pmc.ncbi.nlm.nih.gov/articles/PMC3805807)). | **S-C** (n = 12, but fits all sleep-hygiene guidance) |
| Short naps (5–15 min) help for 1–3 h; naps over 30 min cause grogginess first. | Review ([Lovato & Lack 2010, Prog Brain Res](https://pubmed.ncbi.nlm.nih.gov/21075238/)). | **S-B** |
| Wrist trackers are good at "asleep vs awake" overall, poor at detecting wake during the night and inconsistent on sleep stages, and worse on disturbed nights. | Seven consumer devices including Fitbit vs polysomnography ([Chinoy et al. 2021, Sleep](https://pmc.ncbi.nlm.nih.gov/articles/PMC8120339)). | **S-A** for the limitation |
| Telling people they slept badly can make them perform or feel worse, regardless of how they slept. | Students told they had "below-average" REM did worse on attention tasks ([Draganich & Erdal 2014](https://pubmed.ncbi.nlm.nih.gov/24417326/)); people with insomnia given negative sham feedback felt sleepier and less alert ([Gavriloff et al. 2018](https://pubmed.ncbi.nlm.nih.gov/29989248/)). | **S-B** (two experiments, consistent) |
| Chasing perfect tracker numbers can itself harm sleep ("orthosomnia"), e.g. lying in bed longer to raise the score. | Case series ([Baron et al. 2017, J Clin Sleep Med](https://pmc.ncbi.nlm.nih.gov/articles/PMC5263088)). | **S-C**, but a clear design warning |

**What this means for KRNL0.** Sleep is the strongest lever in this whole document, and duration and timing are **K-direct** from the watch. Three rules follow:

1. Advise on **weeks, not nights**: the strongest signal is the 7-night pattern, not last night.
2. Never base advice on **stage minutes** (deep, REM) or the device's "restless" estimate. Duration, bedtime and wake time only.
3. Phrase sleep advice as **planning help, never as a verdict on the person**, because the verdict itself can make the day worse (nocebo).

### 2.4 Heart rate and HRV: what they can and cannot say

| Finding | Evidence | S |
|---|---|---|
| Heart rate rises step by step with mental demand (here: harder memory tasks), at the group level. Individual detection is weaker. | On-road n-back study across three age groups ([Mehler, Reimer & Coughlin 2012, Human Factors](https://dblp.org/rec/journals/hf/MehlerRC12)). | **S-B** |
| Effort follows difficulty only while success looks possible and worth it; when a task feels impossible or not worth it, effort (and its cardiovascular signs) drops. | Motivational intensity theory, > 150 cardiovascular studies, mostly blood pressure ([overview, Richter et al. / Gendolla et al.](https://researchonline.ljmu.ac.uk/id/eprint/14995/)). | **S-B** |
| As people tire on a long mental task, heart rate tends to **fall** and vagal HRV to **rise**, compared with people doing something easy for the same time. | 1.5 h working-memory task vs documentaries ([Matuz et al. 2021, PLOS ONE](https://pmc.ncbi.nlm.nih.gov/articles/PMC7928498)). | **S-C** (one well-controlled study), but it directly contradicts "heart rate climbs as you tire" |
| Stress is associated with lower HRV, but there is no accepted standard for measuring stress from HRV. | Meta-analysis / review of 37 studies ([Kim et al. 2018, Psychiatry Investig](https://pmc.ncbi.nlm.nih.gov/articles/PMC5900369)). | **S-B** |
| Worry and rumination keep heart rate up and HRV down after a stressor is over. | Perseverative cognition hypothesis ([Brosschot, Gerin & Thayer 2006](https://pubmed.ncbi.nlm.nih.gov/16439263/)); meta-analysis of 60 studies ([Ottaviani et al. 2016, Psychol Bull](https://pubmed.ncbi.nlm.nih.gov/26689087/)). | **S-B** |
| Wrist heart rate is accurate at rest and during steady effort, much less during movement changes. | [Bent et al. 2020, npj Digit Med](https://pubmed.ncbi.nlm.nih.gov/32047863/). | **S-B** |
| Nightly HRV is best read as a 7-day rolling average of log RMSSD against your own normal band. | Sports-science practice, now in the [Australian Institute of Sport HRV guide (2023)](https://www.ais.gov.au/__data/assets/pdf_file/0013/1130260/HRV-BPG_FINAL.pdf). Fitbit's nightly RMSSD agreed with ECG in a pilot of 8 people ([Fitbit Versa 4 pilot](https://researchexperts.utmb.edu/en/publications/agreement-between-fitbit-versa-4-and-a-reference-standard-on-time/)). | **S-B** for the method in athletes; **S-C** for Fitbit accuracy |
| Alcohol and illness move resting heart rate and HRV far more than training or the menstrual cycle. | 28,000 people, ~1 year each: heavy drinking +6 % heart rate, −12 % HRV; sickness +6 % / −10 %; training and menstrual cycle 1–5 % ([Altini & Plews 2021, Sensors](https://pmc.ncbi.nlm.nih.gov/articles/PMC8659706)). | **S-B** |
| A low HRV / high resting heart rate morning predicts worse **thinking** that day. | No good evidence found: only tiny or preprint studies. The readiness method comes from athletes' training load. | **S-C/D** for cognition |

**What this means for KRNL0.**

- Session **load** (heart rate above your own calm) is a fair **K-proxy for physical arousal while working**: effort, excitement, pressure, but also caffeine, heat, a cold coming on. It is not quality of work, and it is not stress. The window's word "effort" is right; "stress" would be wrong.
- **Low effort is not automatically good.** On a hard task, low effort can mean the person has disengaged (motivational intensity). "Best hours = calmest hours" can therefore point at the hours where you gave up or did easy things.
- **A climb inside a session is not fatigue.** It may be rising pressure, a harder part of the task, caffeine kicking in, or the afternoon. Tiredness, if anything, shows as a *fall*. The current "break after (climb)" logic must be reworded (section 3).
- **Slow come-down after a session** (the `recovery` metric) fits the rumination findings: the body stays up when the mind keeps working. It is a gentle hint to wind down, never evidence of worry.
- **Readiness** says how rested the *body* looks, with alcohol and illness as the big movers. It does not say how well you will think. The verdict must not promise "a good day for deep work".

### 2.5 Stress, recovery, overload and burnout

| Finding | Evidence | S |
|---|---|---|
| Mentally switching off from work in free time ("detachment") protects against strain; demanding periods make switching off harder. | Review of the stressor-detachment model ([Sonnentag & Fritz 2015, J Organ Behav](https://stacks.cdc.gov/view/cdc/203151)). | **S-B** |
| Negative, emotional thinking about work in the evening goes with more fatigue, partly through worse sleep; problem-solving thinking does not. | 719 workers ([Querstret & Cropley 2012, J Occup Health Psychol](https://pubmed.ncbi.nlm.nih.gov/22746369/)). | **S-C** (cross-sectional) |
| Very long working days go with later depression. | Whitehall II, 5-year follow-up: 11 + h a day vs 7–8 h, odds of a major depressive episode about 2.4× ([Virtanen et al. 2012, PLOS ONE](https://pmc.ncbi.nlm.nih.gov/articles/PMC3266289)). | **S-B/C** (observational, civil servants) |
| Burnout is an *occupational phenomenon*: exhaustion, mental distance or cynicism, and reduced efficacy. Not a medical condition. | [WHO, ICD-11](https://www.who.int/standards/classifications/frequently-asked-questions/burn-out-an-occupational-phenomenon). | Definition |
| Going to bed later than intended with nothing stopping you ("bedtime procrastination") goes with too little sleep. | [Kroese et al. 2014, Front Psychol](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2014.00611/pdf). | **S-C** |
| Evening types report somewhat more depressive symptoms. | Meta-analysis of 36 studies ([J Affect Disord 2017](https://pubmed.ncbi.nlm.nih.gov/28463712/)). | **S-B** for a small association; never a reason to judge a late type |

**What this means for KRNL0.** KRNL0 sees the *behavioural* side of overload: long days, no days off, work late at night, short sleep, slow come-down after work. It cannot see exhaustion as felt, cynicism or efficacy, so it can never speak of burnout or depression. It can say what it sees ("long days lately", "no day off in two weeks") and offer rest, and, if a pattern lasts for weeks, mention once that talking to someone helps (section 5).

### 2.6 Habits and planning

| Finding | Evidence | S |
|---|---|---|
| A daily habit takes about two months on average to feel automatic, with huge spread (18–254 days); one missed day does not matter, many do. | [Lally et al. 2010](https://www.ucl.ac.uk/news/2009/aug/how-long-does-it-take-form-habit); confirmed by a 2024 meta-analysis (median 59–66 days, range 4–335; morning and self-chosen habits get stronger) ([Singh et al. 2024, Healthcare](https://pmc.ncbi.nlm.nih.gov/articles/PMC11641623/)). | **S-B** |
| "If-then" plans ("When I finish lunch, I will read 10 pages") help people do what they intend. | Meta-analysis of 94 tests, medium-to-large effect (d ≈ 0.65, as summarised by the [US National Cancer Institute](https://cancercontrol.cancer.gov/brp/research/constructs/implementation-intentions)) ([Gollwitzer & Sheeran 2006](https://www.socmot.uni-konstanz.de/publications/implementation-intentions-and-goal-achievement-meta-analysis-effects-and-processes)). | **S-A** |
| A goal with a few allowed skips ("emergency reserves") keeps people going after a miss better than a rigid goal. | Five studies plus a field experiment, mostly one group ([Sharif & Shu](https://chibe.upenn.edu/publications/nudging-persistence-after-failure-through-emergency-reserves/)). | **S-C** |
| People underestimate how long their own tasks take (the planning fallacy). | Students' thesis finish predictions were far too optimistic, while observers were not ([Buehler, Griffin & Ross 1994, JPSP](https://bear.warrington.ufl.edu/brenner/mar7588/Papers/buehler-et-al-1994.pdf)). | **S-B** for the phenomenon |

**What this means for KRNL0.** KRNL0 already has the right shapes: `rest` days and `perWeek` are emergency reserves; `schedule.timeOfDay` is half of an if-then plan. The planning fallacy is **K-direct**: `plannedMin` against the minutes actually worked on the task. It is one of the most useful and least risky suggestions in this document.

### 2.7 How and when to suggest anything

Just-in-time adaptive interventions (JITAIs) name the parts every proactive coach has: **decision points** (when the app may speak), **tailoring variables** (what it looks at), **intervention options** (including "say nothing"), and **decision rules**; and they stress the person's *receptivity* and the burden of being prompted ([Nahum-Shani et al. 2018, Ann Behav Med](https://pmc.ncbi.nlm.nih.gov/articles/PMC5364076)). Self-experimentation systems for sleep (SleepCoacher) generate a suggestion from correlations, then run a short personal experiment, because a correlation is not a cause ([Daskalova et al. 2016](https://jeffhuang.com/papers/SleepCoacher_UIST16.pdf)). Both shape sections 4–7.

### 2.8 Evidence at a glance

| Topic | Strongest claim the app may make | S | K |
|---|---|---|---|
| Sleep duration | 7 h+ most nights; short weeks hurt focus even when you don't feel it | A | direct (watch) |
| Sleep regularity | A steadier sleep time goes with better results | B/C | direct (watch) |
| Time on task | Long stretches without a real break go with worse work | B | direct |
| Break length | Longer breaks help more than very short ones; get up, leave the phone | B/C | direct (length), none (activity) |
| Block length | No universal best; try and check | C/D | direct (length), proxy (quality) |
| Time of day | Your good hours depend on your type; find them from your data | B | proxy |
| Effort (heart rate) | How hard your body works while you sit and think | B | proxy |
| Effort climb = tired | Not supported | D | — |
| Readiness = good thinking day | Not supported; = "your body looks rested" | C/D | proxy |
| Overload | Long days, no days off, late nights: rest helps | B | direct |
| Habits | Two months, a miss is fine, if-then plans work | A/B | direct |
| Planning | Your tasks take longer than you plan | B | direct |

---

## 3. Audit of what the engine says today

What `meaning.ts`, `insights.ts` and `readiness.ts` do is fine for a **chart the user opens**. A **proactive suggestion** is a stronger act (the app speaks first), so it needs more data and safer words. Items to change, most important first:

| # | Where | What it does now | Problem | Change |
|---|---|---|---|---|
| A1 | `insights.ts` `climbFinding`, `meaning.ts` `throughOf` / `breakAfter`, `adviceOf` | Finds the minute where heart rate rises ≥ 3 bpm over the first 15 min and advises a break 5 min before it ("before the climb"). | A rise is not fatigue; in the lab, tiredness shows as a *fall* (Matuz 2021). The rise can be task difficulty, deadline pressure, caffeine, a meal, the afternoon. | Keep the chart, rename the idea: "your effort usually rises after about X min". A **break suggestion** must rest on time on task and the user's own finished / stopped-early blocks (SC-03), and a changed block length must be an experiment (SC-02). Never "you are getting tired". |
| A2 | `meaning.ts` `adviceOf` | "After you stop, it usually comes back down within 8 minutes." | A fixed number written as if it were the user's own data. | Use the user's median `recovery` when ≥ 10 sessions have one; otherwise drop the sentence. |
| A3 | `meaning.ts` `bestHoursOf` | Best hours = the calmest 2–3 h while working. | Calm ≠ good: low effort can mean easy tasks or disengagement; and people choose when they work (selection). | Call it "calmest hours" in data; a **"best hours" suggestion** needs output too: blocks finished and tasks done per hour, compared within the same tag (SC-10). |
| A4 | `meaning.ts` `verdictOf` | Recovered → "A good day for deep work"; strained → "Go easy today". | No good evidence that the night's HRV predicts thinking (2.4). One night is noisy; alcohol and illness dominate it. | "Your body looks well rested" / "Your body looks less rested than usual". Make "go easy" a proactive suggestion only after 2 strained days in a row (SC-30). |
| A5 | `meaning.ts` `sleepEffectOf` | Sleep need = the shortest sleep bucket within 6 % of the easiest; `MIN_SLEEP_DAYS = 2`. | 2 days per bucket is noise; long-sleep days are often weekends with less or different work (confounding); can output **6 h** as a "need", below the 7 h consensus. | For a suggestion: ≥ 5 days per bucket, ≥ 3 buckets, weekdays only. Never present a need under 7 h: show "7 h or more" and, if the user's data says more, the user's number. |
| A6 | `meaning.ts` tags (F33) | Tags with ≥ 2 scored sessions get an effort. | Two sessions are anecdotes. | Chart: fine. Suggestion: ≥ 5 sessions per tag, ≥ 2 tags, difference ≥ 10 load points (SC-13). |
| A7 | `meaning.ts` `MIN_THROUGH = 3`, `usualOf` | Curve through a session from 3 sessions per point. | Thin. | Chart: fine with a "few sessions" note. Suggestion: ≥ 10 sessions reaching that minute. |
| A8 | `readiness.ts` `MIN_NIGHTS = 5` | A state after 5 baseline nights. | Five nights is a thin base for a personal normal band; the sports practice it comes from builds the band over several weeks. | Chart may show it after 5 nights. A proactive suggestion needs ≥ 14 baseline nights. |
| A9 | Readiness and session load | No word about the large movers. | Alcohol and illness shift resting heart rate and HRV 3–4× more than other factors (Altini & Plews 2021). | Never guess the cause. In the details card only: "Late meals, alcohol, a cold coming on or a hard workout can all show up here." |
| A10 | `insights.ts` findings | Up to 6 findings over 30 days, each tested on its own. | With many tests some will be chance. | Rank by confidence, and only "high" findings may become proactive suggestions (section 6 on false discoveries). |

The load formula itself (`100 × (1 − e^(−elevation / 12))`, still minutes, calm baseline per 4-hour block) is sound as a relative personal index: it compares the person with themselves at a similar time of day and ignores movement. Keep it.

---

## 4. The suggestion catalogue

### 4.1 Rules every suggestion obeys

These sit above the individual entries; the engine enforces them, not each suggestion.

1. **Learning period.** No proactive suggestion in the first **14 days** of use (and none from the watch in the first 14 nights). The window says "Still getting to know your days".
2. **Budget.** At most **one** proactive suggestion per day, shown at a natural moment (opening the app, ending a block, the first look in the morning), never in the middle of a running block, except SC-03 (the break nudge) which the user can turn off.
3. **Cooldown.** The same suggestion is not shown again for **7 days**; dismissed 3 times, it is off for **30 days**; "Don't suggest this" turns it off until the user turns it back on.
4. **Confidence.** A suggestion built on the user's own pattern needs its listed minimum history *and* an effect above its listed threshold. A suggestion built on general science only (e.g. SC-20) needs only the data to be present and trustworthy.
5. **An offer, not an order.** Every suggestion has **Try it** (starts a personal experiment, section 7, or changes a setting the user can undo), **Not now** and **Don't suggest this**.
6. **Words.** Plain sentences for anyone who works or studies. Effort words (calm, steady, high, very high), hours and minutes. No bpm, no HRV, no "strained", no stage names, no "stress", no diagnosis (section 5). Say what was seen ("you worked late 4 nights this week"), then the offer.
7. **Silence by default.** Each entry lists when it must stay silent. In addition, every suggestion is silent on a day the user marked as a day off (a new optional mark, section 8; habit `rest` days are per habit and do not count), when the board is a demo board, and when its data is stale (watch data older than 36 h for watch suggestions).
8. **Explain on demand.** Every suggestion has a "Why?" that says what it rests on in one or two lines: "Based on 23 of your blocks over 4 weeks" and "Research: people tire on long stretches without a real break."
9. **Thresholds are starting values.** The numbers in the triggers below (60 min, 40 %, 1.3×, 10 days…) are cautious starting values chosen for this document, not figures taken from the studies. Tune them with the coach's own evaluation (7.6).

### 4.2 Fields

Each entry gives: **Says** (the user-facing words, an example), **Needs** (fields), **Trigger** (signal and threshold), **History** (minimum before it may show), **Silent when**, **Grades** (S, K), **Check** (how section 7 measures it). IDs are stable so the engine, the CLI and the AI can name them.

### 4.3 Breaks and blocks

**SC-01 Take breaks on a schedule** `[no watch]`
- **Says:** "Most of your blocks run over an hour without a break. Fixed breaks (say 25 minutes on, 5 off) often make long study days feel easier. Try it for a week?"
- **Needs:** `span.closed` work / break, timer `mode`.
- **Trigger:** Observe mode (or Pomodoro with breaks skipped), and on ≥ 5 of the last 10 working days the median stretch without a break of ≥ 5 min is ≥ 60 min, with ≥ 3 h of work that day.
- **History:** 10 working days.
- **Silent when:** the user already runs Pomodoro mode with breaks taken; the long stretches are short days (< 2 h total).
- **Grades:** S-B (time on task) / S-C (fixed vs self-chosen breaks); K-direct.
- **Check:** ABAB weeks (section 7): blocks finished, focus minutes, optional block rating.

**SC-02 Try a different block length** `[no watch]`, watch adds effort
- **Says (shorter):** "You stop about half of your 50-minute blocks early. Shorter blocks with a break between them might fit you better. Try 35 minutes for two weeks?"
- **Says (longer):** "You almost always finish your 25-minute blocks and often skip the break to keep going. Try 40-minute blocks for two weeks?"
- **Needs:** pomo history `completed`, `durationMin`, `sessionMin`, break spans.
- **Trigger (shorter):** in Pomodoro mode, ≥ 40 % of the last 20 work blocks ended before 80 % of `sessionMin` (not `manual`, not ended by a calendar event starting). **Trigger (longer):** ≥ 85 % finished and in ≥ 50 % of them the next work block started within 2 min of the work block's end (break skipped).
- **History:** 20 blocks at the current length.
- **Silent when:** the length was changed in the last 14 days; an experiment is running.
- **Grades:** S-C (no best length exists); K-proxy (stopping early ≠ a bad block).
- **Check:** this suggestion *is* an experiment: alternate weeks, outcome = share of blocks finished and focus minutes per day, effort per block as a second outcome with the watch.

**SC-03 A break now** `[no watch]`, watch adds effort, the only in-block nudge
- **Says:** "You have been working for 1 h 45 without a real break. A 10-minute break away from the screen can make the next block easier." With the watch, when it applies: "…and your effort has been high for half an hour."
- **Needs:** the running span and today's spans; with the watch, live load (F35).
- **Trigger:** continuous work (gaps < 5 min) ≥ 90 min (≥ 60 min if the user's median stretch is under 40 min), and never later than 120 min, however long the user's usual stretches are; once per stretch.
- **History:** none for the general rule; the user's median stretch needs 10 working days.
- **Silent when:** the user turned off in-block nudges; a calendar event says this is an exam or meeting; the user already dismissed it in this stretch.
- **Grades:** S-B; K-direct. The effort clause is K-proxy and never the reason on its own.
- **Check:** after the nudge vs eligible stretches where it was randomly held back (section 7): did the next block finish, how long was the stretch.

**SC-04 Better breaks** `[watch]` (steps), general tip `[no watch]`
- **Says:** "After breaks where you got up and moved, your next block was calmer and you finished it more often."
- **Needs:** break spans with `steps`; next block's load and `completed`.
- **Trigger:** ≥ 10 breaks with ≥ 100 steps and ≥ 10 with < 20 steps; next-block load lower by ≥ 8 points *or* finished share higher by ≥ 15 points after moving breaks.
- **History:** 3 weeks.
- **Silent when:** the difference is below threshold (then say nothing; never claim the opposite).
- **Grades:** S-B (movement, small effect), S-C (phone breaks); K-direct for steps, K-none for screen use.
- **Check:** before-after on the share of moving breaks.
- The no-watch version is a one-time tip in the tour, not a suggestion: "Breaks away from your phone and screen tend to rest you more."

**SC-05 Enough for today** `[no watch]`, watch adds readiness
- **Why no fixed count.** No study supports a number of blocks per day ("stop after 3"). What is supported is that performance falls with time on task and later in a tiring day (Sievertsen 2016) and after short sleep (2.3). So the cap comes from the user's own data, and the words name what was seen, not a rule.
- **Says:** "That is 5 blocks today, about your usual. Your later blocks finish less often than your first ones: a good point to stop, or switch to lighter tasks." With the watch on a less-rested day (SC-30 state): "On days like today, 3 blocks may be enough for hard work."
- **Needs:** today's blocks, `completed` by block number in the day over past days; with the watch, readiness.
- **Trigger:** today's block count ≥ the user's median blocks per working day, *and* across past days blocks beyond that number finished ≥ 20 points less often than the earlier ones (≥ 15 such late blocks). The watch sentence needs readiness `strained` today and ≥ 14 baseline nights.
- **History:** 4 weeks.
- **Silent when:** a deadline is due today or tomorrow (`dueOn`); crunch flag set; shown already today.
- **Grades:** S-B (time on task, sleep) / S-C (a block count); K-proxy.
- **Check:** next-day finished share and focus minutes, days with the suggestion vs randomly held-back days.

### 4.4 When to do what

**SC-10 Hard work in your good hours** `[no watch]`, watch adds effort and chronotype
- **Says:** "You finish more of your blocks between 9 and 12 than in the afternoon (8 in 10 against 5 in 10). Put your hardest task there tomorrow?"
- **Needs:** spans by hour, `completed`, tasks completed by hour, tags; with the watch, load by hour and sleep midpoint on free days.
- **Trigger:** ≥ 20 blocks in each compared window, a difference in finished share ≥ 15 points, holding within the user's most common tag (to avoid "easy tasks happen in the morning"). With the watch, the same window must not be the user's *highest* effort window (a calm window alone is never enough).
- **History:** 4 weeks with ≥ 3 working days a week.
- **Silent when:** the good window is mostly taken by calendar events (classes, shifts) the user cannot move; it falls before 07:00 or after 22:00.
- **Grades:** S-B (time of day, chronotype); K-proxy.
- **Check:** before-after on finished share of the hardest tag; or alternate weeks where the hard task goes in vs out of the window.

**SC-11 Late type: easier mornings** `[watch]`
- **Says:** "You tend to sleep late on free days, and your mornings are your hardest hours. Routine tasks in the morning and thinking work after lunch may suit you better."
- **Needs:** sleep `start` / `end` on free days (no event or class before 10:00 the next morning), blocks by hour.
- **Trigger:** median mid-sleep on free days ≥ 05:00 *and* SC-10 finds the morning the weaker window.
- **History:** ≥ 4 free nights and the SC-10 history.
- **Silent when:** early classes or work are fixed (most weekdays have events before 09:00): the user cannot act on it.
- **Grades:** S-B; K-direct (timing), K-proxy (performance).
- **Never** say "night owl", "you should go to bed earlier" or link late type to mood.

**SC-12 Your tasks take longer than you plan** `[no watch]`
- **Says:** "Your tasks usually take about a third longer than you plan. Plan 40 minutes for this one instead of 30?" (shown inline when a task gets a planned length, not as a pop-up).
- **Needs:** `task.completed` `plannedMin`; work minutes per `taskId` from spans.
- **Trigger:** ≥ 10 completed tasks with a plan, median actual / planned ≥ 1.3 (or ≤ 0.7: "you plan more time than you need"); per tag when a tag has ≥ 6.
- **History:** 10 planned and completed tasks.
- **Silent when:** most work on the task was not timed (actual < 30 % of plan and no spans: not measured, not fast).
- **Grades:** S-B; K-direct.
- **Check:** before-after on the actual / planned ratio and on tasks done by `dueOn`.

**SC-13 What takes the most out of you** `[watch]`
- **Says:** "Thesis writing takes more effort than your other work. It went better in the morning, with shorter blocks."
- **Needs:** load by `tag`, `completed`, hour.
- **Trigger:** ≥ 5 scored sessions per tag, ≥ 2 tags, difference ≥ 10 load points with confidence "high" (`insights.ts` `tagFinding`); the second sentence only if SC-10 or SC-02 data supports it for that tag.
- **History:** 3 weeks.
- **Silent when:** the tag is `untagged`.
- **Grades:** S-B (effort follows difficulty); K-proxy.

**SC-14 Too much planned today** `[no watch]`
- **Says:** "You have planned 7 hours of work today besides 3 hours of classes. On busy days you usually get about 4 hours done. Pick what can move to tomorrow?"
- **Needs:** today's planned tasks (`plan.set` / `scheduledFor`, `durationMin`), calendar busy time (KRNL0 events and linked events), work minutes on past days with similar busy time.
- **Trigger:** planned work > 1.3 × the user's median focus minutes on days with similar calendar load.
- **History:** 3 weeks.
- **Silent when:** shown already today; after 15:00 (too late to replan usefully).
- **Grades:** S-B (planning fallacy); K-direct.
- **Check:** share of planned tasks done the same day, before vs after.

### 4.5 Sleep

**SC-20 After a short night: plan a lighter day** `[watch]`
- **Says:** "You slept 5 h 40. After a shorter night focus can slip even when you don't feel it. Put your hardest task early and keep blocks shorter today."
- **Needs:** `sleep.minutesAsleep`, `start`, `end`; today's plan.
- **Trigger:** last main sleep < 6 h, *or* < the user's median − 75 min and < 7 h.
- **History:** 14 nights (to know the median and trust the device).
- **Silent when:** the sleep record looks broken (watch off part of the night: in bed < 3 h, or a gap in heart rate); a nap later made up for it; it fired yesterday (then SC-21 speaks instead); the user turned sleep suggestions off.
- **Grades:** S-A (Van Dongen, Lim & Dinges); K-direct for duration.
- **Wording:** lead with the plan, not a judgment. Never "you slept badly", never "you will perform worse", never stage or "restless" words (nocebo, 2.3).
- **Check:** on such days, blocks finished and effort vs other short-night days without the suggestion (randomly held back).

**SC-21 A short week of sleep** `[watch]`
- **Says:** "You averaged 6 h 10 of sleep this week. Short nights add up, and most adults need 7 hours or more. An earlier night or two could help."
- **Needs:** 7 nights of `minutesAsleep`.
- **Trigger:** ≥ 5 of the last 7 nights < 7 h *and* the 7-night mean < 6 h 45.
- **History:** 14 nights.
- **Silent when:** < 5 of the 7 nights were recorded; shown in the last 7 days.
- **Grades:** S-A; K-direct.
- **Check:** the next 2 weeks' mean sleep and finished blocks.

**SC-22 Steadier sleep times** `[watch]`
- **Says:** "Your bedtime moves around by about 2 hours from night to night. In studies of students, steadier sleep times went with better results. A steadier time, weekends too, is worth a try."
- **Needs:** sleep `start` and `end` for 14 nights.
- **Trigger:** standard deviation of mid-sleep ≥ 75 min over 14 nights, or free-day mid-sleep ≥ 2 h later than workday mid-sleep (social jet lag).
- **History:** 14 nights including ≥ 3 free nights.
- **Silent when:** the user works shifts (calendar shows night events); fewer than 10 of the 14 nights recorded.
- **Grades:** S-B/C; K-direct.

**SC-23 Late-night work** `[no watch]`, watch adds the sleep link
- **Says:** "You worked past midnight on 4 nights this week. Stopping an hour before bed can make it easier to wind down and fall asleep." With the watch, only if it holds: "On those nights you slept about an hour less."
- **Needs:** span `endedAt`; with the watch, sleep `start`, `minutesAsleep`.
- **Trigger:** a work span ending after 00:00, or within 45 min of the user's median sleep start, on ≥ 3 of the last 7 days. The watch clause needs ≥ 6 such nights and ≥ 6 others and a difference ≥ 30 min.
- **History:** 2 weeks.
- **Silent when:** the user's sleep pattern is consistently late (median sleep start after 02:00) and sleep length is fine: the problem is not lateness but cutting sleep; then only SC-21 may speak.
- **Grades:** S-B (detachment, short sleep) / S-C (bedtime procrastination); K-direct.

**SC-24 A short nap** `[watch]`
- **Says:** "After a short night a 10–20 minute nap after lunch helps many people. Keep it short: longer naps leave you groggy."
- **Trigger:** SC-20 fired today and it is 12:00–15:00 and the user is between blocks.
- **History:** as SC-20.
- **Silent when:** after 15:00; the user has dismissed it twice.
- **Grades:** S-B; K-none for the nap itself (unless the watch detects it).

### 4.6 Load and recovery

**SC-30 Your body looks less rested** `[watch]`
- **Says:** "For a couple of days your body has looked less rested than usual. A lighter plan and an earlier night may help." From the 4th day in a row only, add: "If you feel unwell, rest comes first."
- **Needs:** readiness `state` per day.
- **Trigger:** readiness `strained` on 2 days in a row (one night is noise).
- **History:** 14 baseline nights.
- **Silent when:** fewer than 2 of the last 3 nights recorded; shown in the last 5 days.
- **Grades:** S-B (physiology) / S-C (link to thinking work); K-proxy.
- **Never** guess a cause (no "did you drink?"), never say "illness", "heart", "HRV", "strained".

**SC-31 Wind down after hard sessions** `[watch]`
- **Says:** "After your harder sessions your body takes a while to come back down. A few minutes of something different between work and the rest of your day (a walk, the breather) can help you switch off."
- **Needs:** session `recovery`, load.
- **Trigger:** ≥ 10 sessions with load ≥ 50 and `recovery` known; in ≥ 60 % of them recovery < 2 (the body stayed up after stopping).
- **History:** 3 weeks.
- **Silent when:** the minutes after the session were not still (walking makes recovery unreadable).
- **Grades:** S-B (detachment, perseverative cognition); K-proxy.
- **Never** "you are worrying" or "you are ruminating".

**SC-32 Your effort tends to rise after X minutes** `[watch]`, informational
- **Says:** "Your effort usually rises after about 40 minutes in a block. Would you like to try a short break around then for two weeks and see?"
- **Needs:** the climb finding (A1), ≥ 10 sessions reaching that minute.
- **Grades:** S-C; K-proxy. Offered only as an experiment, never as "take a break, you are tiring".

### 4.7 Overload and rest

**SC-40 A heavy week** `[no watch]`
- **Says:** "This was a heavy week: 52 hours of work, more than your usual 35. A lighter day soon would help you keep going."
- **Needs:** work minutes per day (spans), calendar busy time.
- **Trigger:** last 7 days ≥ 1.4 × the user's 8-week median *and* ≥ 45 h, or ≥ 3 days with ≥ 10 h of work.
- **History:** 4 weeks.
- **Silent when:** the user set a crunch period (see section 8: an optional "exam / deadline week" flag that holds this for up to 14 days); shown in the last 7 days.
- **Grades:** S-B/C (long hours); K-direct.

**SC-41 No day off** `[no watch]`
- **Says:** "You have worked every day for two weeks. A full day off often makes the next week go better."
- **Trigger:** ≥ 14 consecutive days with ≥ 2 h of work.
- **History:** 3 weeks.
- **Silent when:** crunch flag set (but it comes back after the flag ends).
- **Grades:** S-B (recovery); K-direct.

**SC-42 A hard stretch: a gentle check-in** `[no watch]`, watch strengthens it. The only mental-health-adjacent suggestion; section 5 governs its words.
- **Says:** "The last few weeks have been demanding: long days, late nights and little rest. That is a lot to carry. Plan some time off, and if things feel heavy, talking to someone you trust, a counselling service at your university or work, or a doctor can help." With **Show support options** (section 5.4).
- **Trigger:** for ≥ 3 weeks running, at least three of: SC-40 condition met each week; SC-41 condition met; work after midnight on ≥ 3 nights a week; with the watch, 7-night sleep mean < 6 h 30 for ≥ 2 of those weeks; tasks dropped (`droppedAt`) at ≥ 2× the user's usual rate.
- **History:** 6 weeks.
- **Silent when:** shown in the last 30 days; turned off. Never shown on heart data alone.
- **Grades:** S-B (patterns); K-direct for behaviour, K-none for how the person feels.

### 4.8 Habits

**SC-50 Give a habit a cue** `[no watch]`
- **Says:** "'Read 20 pages' gets done on 2 of 7 days. Tie it to something you already do: 'After lunch, I read 20 pages.' Set a time for it?"
- **Needs:** habit `log`, `schedule`, `timeOfDay`; routines and the day's first block (possible anchors).
- **Trigger:** a habit with no `timeOfDay`, done on < 50 % of scheduled days over 3 weeks.
- **History:** 21 days since `createdAt`.
- **Silent when:** the habit has `perWeek` and meets it; it is archived.
- **Grades:** S-A (if-then plans); K-direct.
- **Check:** completion rate 3 weeks before vs after a time is set.

**SC-51 A missed day is fine** `[no watch]`
- **Says:** "You missed yesterday after 12 days in a row. One missed day doesn't undo a habit: just pick it up today."
- **Trigger:** a miss after a streak ≥ 7 days; shown the next day, once.
- **Silent when:** it was a `rest` day (already handled).
- **Grades:** S-B (Lally); K-direct.
- Optional follow-up after a second miss in two weeks: offer `perWeek` or rest days ("allow 1 skip a week"), S-C.

**SC-52 Habits take time** `[no watch]`
- **Says:** "Three weeks in, 'Morning run' is still hard to keep. Most habits take around two months to feel automatic, often longer. Keeping it small makes it easier."
- **Trigger:** day 21–35 of a habit, completion falling (second half of the period < first half by ≥ 20 points).
- **Grades:** S-B; K-direct.

### 4.9 Patterns across sources (found by the AI, tested by the engine)

**SC-60 A pattern of yours** `[either]`
- **Says:** "On days you run in the morning, your afternoon blocks are calmer and you finish more of them (14 days of each). Want to test it for two weeks?"
- **Source:** a hypothesis from the AI or the engine's own scan, confirmed by the engine's test (section 6.3): ≥ 10 days in each group, effect above threshold after correction for the number of patterns tried, labelled "a pattern in your data, not a proven cause".
- **Grades:** S depends on the pair; K-direct or proxy. Always offered as an experiment.

### 4.10 Which ones first

If the engine builds only ten, in this order (no-watch ones first, because most users have no watch):

| Rank | ID | Suggestion | Watch | S | K |
|---|---|---|---|---|---|
| 1 | SC-03 | A break after a long stretch | no | B | direct |
| 2 | SC-12 | Tasks take longer than you plan | no | B | direct |
| 3 | SC-14 | Too much planned today | no | B | direct |
| 4 | SC-50 | Give a habit a cue (if-then plan) | no | A | direct |
| 5 | SC-41 / SC-40 | No day off / a heavy week | no | B | direct |
| 6 | SC-23 | Late-night work | no (watch adds) | B/C | direct |
| 7 | SC-20 | After a short night, plan a lighter day | yes | A | direct |
| 8 | SC-21 | A short week of sleep | yes | A | direct |
| 9 | SC-10 | Hard work in your good hours | no (watch adds) | B | proxy |
| 10 | SC-02 | Try another block length (experiment) | no (watch adds) | C | proxy |

---

## 5. Safety and ethics

### 5.1 What the app must never say

| Never | Why | Say instead |
|---|---|---|
| A diagnosis or condition name: burnout, depression, anxiety, insomnia, sleep apnoea, arrhythmia, "overtraining", "illness", ADHD | KRNL0 cannot know any of these; naming them is a medical claim and can frighten or mislead. | What was seen, in behaviour: "long days lately", "short nights this week". |
| "Stress", "stressed", "stress level" as something measured | Heart rate measures arousal and effort, not stress (2.4; Kim 2018: no accepted standard). | "Effort", "your body was working harder". |
| Numbers from the body: bpm, ms, HRV, resting heart rate, SpO2, temperature, scores out of 100 | F22; numbers invite comparison and worry, and wrist readings have error. | Effort words, hours and minutes of sleep and work. |
| Sleep stages, "restless", sleep scores | Trackers are poor at stages and wake (Chinoy 2021); negative sleep feedback can itself harm the day (Draganich & Erdal 2014, Gavriloff 2018); orthosomnia (Baron 2017). | Duration and timing only. |
| Predictions about the person: "you will do worse today", "you are tired", "you are worrying" | Not knowable from the data; nocebo. | A plan: "put your hardest task early". |
| Causes: "because you drank", "because you are getting sick", "thesis stresses you" | Many causes look the same in the data. | "Several things can show up here." Correlation words: "on days when…, …". |
| Treatment or substance advice: medication, supplements, caffeine amounts, "see a cardiologist" | Medical advice. | General, well-established habits (sleep 7 h+, breaks, a time for habits) and the pointers in 5.4. |
| Comparison with other people or "normal" ranges | Effort is personal by design; the only population number used is the 7 h sleep consensus. | "Compared with your usual". |
| Guilt and streak pressure: "you broke your streak", "you failed" | Shame lowers persistence; a missed day does not undo a habit (Lally 2010). | "Pick it up today." |

**Regulatory line (EU).** Software is a medical device by its *intended purpose*: software for lifestyle and well-being is not, software that informs diagnosis or treatment decisions is ([MDCG 2019-11 rev. 1](https://health.ec.europa.eu/latest-updates/update-mdcg-2019-11-rev1-qualification-and-classification-software-regulation-eu-2017745-and-2025-06-17_en)). Keep every word of the coach on the well-being and productivity side: no "detect", "monitor your health", "screen for", "diagnose", "treat". This applies to the website and the tour too. (A legal check is advised before marketing health features; this document is not legal advice.)

### 5.2 Words for mental-health-adjacent signals

These are the patterns closest to mental health: overload (SC-40, SC-41, SC-42), late nights (SC-23), short sleep (SC-20, SC-21), slow come-down (SC-31).

1. **Describe the week, not the person.** "This was a heavy week", not "you are overworked".
2. **Acknowledge, then offer.** "That is a lot to carry. Plan some time off?"
3. **One or two sentences.** No lists of risks.
4. **Always a way out.** "I'm fine, hide this" is as easy to press as the offer.
5. **No alarm colours, no red, no sounds.** These suggestions use the same calm card as any other.
6. **No escalation from heart data alone.** A high resting heart rate or low HRV never triggers anything mental-health related.

### 5.3 When to point to professional help

KRNL0 cannot detect a crisis and must not try. It points to help in exactly three situations:

| Situation | What happens |
|---|---|
| **SC-42**: a demanding pattern for 3+ weeks (behaviour only) | The check-in card, at most once a month, with **Show support options**. |
| **The body looks off for several days** (readiness strained 4+ days in a row) | SC-30's last line only: "If you feel unwell, rest comes first." Nothing about doctors or hearts unless the user asks. |
| **The user tells the AI assistant** they are not okay, mentions self-harm, hopelessness, or asks for help | The assistant stops coaching, responds with care, and shows the support options (5.4) right away. This is a rule in the assistant's prompt, not an engine feature. |

### 5.4 Support options (the card)

- Germany: **TelefonSeelsorge**, free, anonymous, day and night: **0800 111 0 111**, **0800 111 0 222** or **116 123**, and chat at telefonseelsorge.de ([Bundesregierung list of help lines](https://www.bundesregierung.de/breg-de/service/archiv-bundesregierung/hilfs-und-krisentelefone-1873618)).
- Elsewhere: [findahelpline.com](https://findahelpline.com) lists free help lines by country.
- In immediate danger: **112** (EU) or the local emergency number.
- Students: their university's counselling service; employees: an employee assistance or counselling service if their workplace has one; anyone: a doctor they trust.

The card picks the country from the system locale and shows the international link otherwise. **Check the numbers against telefonseelsorge.de before every release that changes this card.**

### 5.5 Privacy

- Health data is a special category of personal data under the GDPR (Article 9). KRNL0 already keeps it on the device (F5) and asks once before the AI reads it (F17). The coach adds no new destination.
- The coach's own records (which suggestions were shown, dismissed, experiments and results) live next to the health data (`<boardDir>/coach/` or similar), are part of `krnl health export` and are deleted by `krnl health forget`. Suggestions that use only timer, task and habit data may live with the board, but never travel to the KRNL0 server with health-derived words in them.
- The AI gets **summaries, not samples** (section 6.2): no minute lists, no raw sleep records.
- No suggestion text appears in OS notifications that others could read on a lock screen unless the user turns that on; sleep and overload suggestions never do.

### 5.6 Not nagging

- The budget, cooldowns and learning period in 4.1.
- Quiet hours: nothing proactive from 30 min before the user's usual sleep start (with the watch) or 30 min after their usual last work end (without it) until the first time the app is opened the next day. Morning suggestions (SC-14, SC-20) are shown at that first open.
- **Fade.** If the user ignores 5 suggestions in a row, the budget drops to one every 3 days for two weeks.
- **Acceptance tracking.** Shown, tried, dismissed and "don't suggest" counts per suggestion, visible to the user in a "What the coach has suggested" list, so they can turn any of them back on.

### 5.7 Not over-confident

- Every personal suggestion states its base in its "Why?": "23 of your blocks over 4 weeks".
- Only findings of confidence **high** (as `insights.ts` defines it, plus the history minimums above) become proactive suggestions; medium ones may appear in the Patterns view; low ones only in the AI brief, marked low.
- When a test finds nothing, say nothing proactively; in the Patterns view say "no clear difference yet".
- Correct for the number of patterns tried (6.3).

---

## 6. What the engine owns and what the AI does

### 6.1 The split

| The deterministic engine (code, `src/shared/…`, tested) | The AI assistant (in-app, through `krnl`) |
|---|---|
| Cleaning (still minutes, broken nights, manual spans), baselines, scores | Talking it through: explaining a suggestion, answering "why do I…?" |
| Every threshold, minimum history and silence rule in section 4 | Bringing in what the data cannot see: "my exam is on Friday", "I was ill last week" (and passing it back as a flag the engine can use, e.g. crunch week) |
| Wording templates and the never-list (5.1) | Proposing **hypotheses** across sources (habits × sessions × events × sleep × effort) |
| The suggestion budget, cooldowns, quiet hours | Helping the user pick and design an experiment |
| Experiments: schedule, bookkeeping, analysis, verdict (section 7) | A weekly reflection in plain words, from the brief |
| Statistical tests of any pattern, including the AI's | Nothing proactive on its own: it speaks when the user opens the conversation |

The rule: **the AI may suggest that something is worth testing; only the engine may say that something is true of the user.** The AI never computes a statistic from text it read; it asks the engine to test.

### 6.2 What the AI should receive

One command (the CLI session names it; `krnl coach brief` here), about 80 lines or JSON, read under the same consent as health (F17) when it includes watch data:

1. **Coverage.** Days of timer data, tasks with plans, habits, nights with sleep, scored sessions; the learning period's state.
2. **Baselines in words and numbers.** Usual focus minutes per working day, usual stretch without a break, usual first / last work time, usual sleep length and timing, usual effort. (The AI may see numbers; it is told to answer in words, F22, unless the user asks for numbers.)
3. **Active and recent suggestions** with ID, what they rest on, n, effect, confidence, and status (shown / tried / dismissed / off).
4. **Suppressed suggestions and why** ("SC-20 silent: sleep record incomplete"), so the AI does not re-raise them.
5. **Experiments** running and finished, with results and uncertainty.
6. **A day table, last 28 days**, one row per day. This is the cross-source table that makes non-obvious patterns findable:

   `date, weekday, free_day, work_min, blocks, finished_share, breaks, longest_stretch_min, first_work, last_work, tasks_done, tasks_due_done, planned_vs_actual, habits_done/scheduled (by name), events_busy_min, sleep_h, sleep_mid, readiness_word, mean_effort_word, high_effort_min, crunch_flag`

7. **Tags table**: per tag, sessions, minutes, finished share, effort word, best window.
8. **Findings** from `insights.ts` with n, effect and confidence (low ones included, marked).
9. **The rules the AI must follow** (inline, short): the never-list, "hypothesis, not finding", the help pointers.

Never in the brief: minute lists, raw heart-rate or HRV series, sleep stage timelines, free-text task notes beyond task names.

### 6.3 How the AI's hypotheses are tested

An assistant that scans 30 habits × 10 outcomes × several lags will find "patterns" by chance. So:

1. The AI submits a hypothesis to the engine: predictor (e.g. habit `run` done that morning), outcome (e.g. afternoon `finished_share`), direction, lag.
2. The engine tests it on the day table with a **permutation test** (shuffle the predictor across days within the same weekday type, 2,000 times) and reports the effect, its interval and p.
3. The engine keeps a **register** of every hypothesis tested in the last 90 days and applies a false-discovery-rate correction (Benjamini–Hochberg at 10 %) across them. Only survivors may become SC-60.
4. Minimums: ≥ 10 days in each group, effect ≥ a practical threshold per outcome (e.g. 10 points of finished share, 30 min of sleep, 10 load points).
5. The result always carries the label **"a pattern in your data, not a proven cause"** and an offer to test it as an experiment (section 7), which is the only way to learn whether changing it helps.

---

## 7. Measuring whether a suggestion helped

### 7.1 Outcomes

Pick **one primary outcome** per suggestion before it starts, and say which.

| Level | Outcomes KRNL0 has | Use for |
|---|---|---|
| Did they do it (adherence) | Blocks at the new length, breaks taken, bedtime moved, habit time set | Every suggestion: a suggestion not followed cannot help |
| Close outcome | Share of blocks finished, stopped-early share, longest stretch, effort per block, recovery, that night's sleep | Breaks, blocks, timing, wind-down |
| Later outcome | Focus minutes per week, tasks done by `dueOn`, planned vs actual, habit completion, 7-night sleep | Planning, habits, sleep |
| **Missing** | How well the block went, how the person feels | Everything: see 7.5 |

### 7.2 Designs, best first

1. **Alternating periods (ABAB).** For anything the user can switch on and off: block length, fixed breaks, a wind-down, a habit's time. One week A, one week B, repeated twice (4 weeks). Each condition then meets both good and bad weeks, which a single before/after cannot. Use a 1–2 day wash-out at each switch for sleep-related changes. This is a small n-of-1 crossover trial ([Kravitz & Duan, AHRQ user's guide 2014](https://www.aafp.org/content/dam/AAFP/documents/patient_care/nrn/design-implementation-n1-trials.pdf)).
2. **Randomised days.** For day-level suggestions (SC-20's lighter plan, the nap, a morning habit): the engine flips a coin each eligible day. Better than weeks when days are independent; needs ≥ 10 days per arm.
3. **Randomly held-back nudges.** For in-the-moment suggestions (SC-03): on 1 in 3 eligible moments, record the moment but show nothing. Compare what followed. This is the only clean way to learn whether a nudge works, because nudges fire on bad moments (see 7.3). Tell the user in the coach's settings that some suggestions are held back to check they help.
4. **Before / after.** Only when nothing else fits (planning ratio, habit cue). Use ≥ 3 weeks on each side and report it as weaker evidence.

### 7.3 Traps the engine must handle

- **Regression to the mean.** Suggestions fire after unusual days (a very short night, a very long stretch). The next day is usually more normal anyway, so "it got better after the suggestion" proves nothing. Held-back moments (7.2.3) and alternating periods fix this.
- **Time trends.** Exam weeks, semester start, holidays change everything at once. Alternating designs spread them over both arms; the crunch flag lets the engine exclude or mark those weeks.
- **Weekday effects.** Compare like with like (weekdays vs weekdays) or balance them across arms.
- **Many outcomes.** One primary outcome, set before the start. Others are reported as "also".
- **Too short.** A result needs the minimum days per arm; until then the experiment card says "still collecting (9 of 14 days)".
- **Following.** Analyse by what was assigned *and* report adherence; a change that people do not follow is not a success.

### 7.4 Analysis and words

- Effect = difference in the primary outcome's mean or median between arms, with an interval from a permutation or bootstrap (no normality assumptions; days are few).
- Verdict in three words only: **helped**, **no clear difference**, **seemed worse**. "Helped" needs the interval to exclude zero *and* the effect to pass the suggestion's practical threshold.
- Say it plainly: "Over 4 weeks, with 40-minute blocks you finished 8 of 10 blocks, with 25-minute blocks 6 of 10. Keep 40?" / "No clear difference after 4 weeks. Keep whichever you like."
- A finished experiment changes the suggestion: helped → the setting stays and the suggestion retires; no difference → the suggestion goes quiet for 90 days; worse → it is offered back the other way or retired.

### 7.5 One addition that would make all of this much better

KRNL0 has no measure of how a block *went*. Adding an **optional one-tap rating** when a block ends ("How did that go?" three faces: hard going / okay / good) would give a real outcome to every suggestion and to the AI's patterns, cost one second, and need no watch. It should be optional, skippable without a trace, never asked more than 4 times a day, and turned off by default in Easy mode. A second optional tap in the morning ("Slept: badly / okay / well") would let the engine compare the user's own sense with the watch, and catch nights where the device is wrong.

### 7.6 Evaluating the coach itself

Track (locally): suggestions shown, tried, dismissed, turned off; experiments started and finished; verdicts. If a suggestion is turned off by most users who see it (when aggregate numbers exist, opt-in only), it is badly worded or wrongly triggered.

---

## 8. Open questions for the owner

1. **The one-tap rating (7.5).** Add it? It is the single biggest improvement to the coach's accuracy.
2. **A crunch flag and a day-off mark.** An optional "exam / deadline week" switch that holds overload suggestions and marks the period in experiments, and a per-day "day off" mark that silences the coach (4.1 rule 7). Neither exists on the board today. Yes or no?
3. **Held-back nudges (7.2.3).** Acceptable to hold back some suggestions at random to check they work, if the coach settings say so?
4. **Easy mode.** Should proactive suggestions appear in Easy mode at all, or only the no-watch top five?
5. **Locales for help lines.** Germany plus the international link to start, or more countries?
6. **Renaming in the window.** Apply A3 and A4 to the Health window ("calmest hours", "your body looks rested") or keep the current words in the charts and use the safer words only in proactive suggestions?

---

## References

Grouped by topic. Each source was located and checked against its abstract, record or a summary of it for this document; not every full text was read, so re-check any effect size against the paper before quoting it in the app or on the website. Grades are this document's, not the authors'.

**Breaks, time on task, blocks**
- Sievertsen, Gino & Piovesan (2016). Cognitive fatigue influences students' performance on standardized tests. *PNAS*. [PMC4790980](https://pmc.ncbi.nlm.nih.gov/articles/PMC4790980)
- Albulescu et al. (2022). "Give me a break!" Micro-breaks meta-analysis. *PLOS ONE*. [PMC9432722](https://pmc.ncbi.nlm.nih.gov/articles/PMC9432722/)
- Biwer, Wiradhany, oude Egbrink & de Bruin (2023). Comparing "Pomodoro" breaks and self-regulated breaks. *Br J Educ Psychol*. [PubMed 36859717](https://pubmed.ncbi.nlm.nih.gov/36859717/)
- Ariga & Lleras (2011). Brief and rare mental "breaks" keep you focused. *Cognition*. [PubMed 21211793](https://pubmed.ncbi.nlm.nih.gov/21211793/)
- Kang & Kurtzberg (2019). The cognitive costs of media choice for breaks. *J Behav Addict*. [PMC7044622](https://pmc.ncbi.nlm.nih.gov/articles/PMC7044622)
- Chang, Labban, Gapin & Etnier (2012). Acute exercise and cognitive performance: a meta-analysis. *Brain Res*. [PubMed 22480735](https://pubmed.ncbi.nlm.nih.gov/22480735/)
- Hagger et al. (2016). A multilab preregistered replication of the ego-depletion effect. *Perspect Psychol Sci*. [Utrecht record](https://research-portal.uu.nl/en/publications/a-multilab-preregistered-replication-of-the-ego-depletion-effect/)
- Ultradian rhythms in waking performance: [1994 EEG / performance study](https://pubmed.ncbi.nlm.nih.gov/7870505/); [Lavie et al. 1995 report](https://apps.dtic.mil/sti/pdfs/ADA296199.pdf)

**Time of day and chronotype**
- Schmidt, Collette, Cajochen & Peigneux (2007). A time to think: circadian rhythms in human cognition. *Cogn Neuropsychol*. [ORBi](https://orbi.uliege.be/handle/2268/4666)
- Facer-Childs, Boiling & Balanos (2018). Time of day and chronotype on cognitive and physical performance. *Sports Med Open*. [PMC6200828](https://pmc.ncbi.nlm.nih.gov/articles/PMC6200828)
- Smarr & Schirmer (2018). Social jet lag in 3.4 million LMS logins. *Sci Rep*. [Nature](https://www.nature.com/articles/s41598-018-23044-8)

**Sleep**
- Watson et al. (2015). Recommended amount of sleep for a healthy adult (AASM / SRS). [PMC4434546](https://pmc.ncbi.nlm.nih.gov/articles/PMC4434546/)
- Van Dongen et al. (2003). The cumulative cost of additional wakefulness. *Sleep*. [PubMed 12683469](https://pubmed.ncbi.nlm.nih.gov/12683469/)
- Lim & Dinges (2010). Short-term sleep deprivation and cognition: a meta-analysis. *Psychol Bull*. [PMC3290659](https://pmc.ncbi.nlm.nih.gov/articles/PMC3290659)
- Okano et al. (2019). Sleep quality, duration and consistency and academic performance. *npj Sci Learn*. [PMC6773696](https://pmc.ncbi.nlm.nih.gov/articles/PMC6773696)
- Phillips et al. (2017). Irregular sleep/wake patterns and academic performance. *Sci Rep*. [PMC5468315](https://pmc.ncbi.nlm.nih.gov/articles/PMC5468315)
- Drake, Roehrs, Shambroom & Roth (2013). Caffeine 0, 3 or 6 hours before bed. *J Clin Sleep Med*. [PMC3805807](https://pmc.ncbi.nlm.nih.gov/articles/PMC3805807)
- Lovato & Lack (2010). The effects of napping on cognitive functioning. *Prog Brain Res*. [PubMed 21075238](https://pubmed.ncbi.nlm.nih.gov/21075238/)
- Chinoy et al. (2021). Seven consumer sleep-tracking devices vs polysomnography. *Sleep*. [PMC8120339](https://pmc.ncbi.nlm.nih.gov/articles/PMC8120339)
- Baron et al. (2017). Orthosomnia. *J Clin Sleep Med*. [PMC5263088](https://pmc.ncbi.nlm.nih.gov/articles/PMC5263088)
- Draganich & Erdal (2014). Placebo sleep affects cognitive functioning. *J Exp Psychol Learn Mem Cogn*. [PubMed 24417326](https://pubmed.ncbi.nlm.nih.gov/24417326/)
- Gavriloff et al. (2018). Sham sleep feedback biases daytime symptom reports in insomnia. *J Sleep Res*. [PubMed 29989248](https://pubmed.ncbi.nlm.nih.gov/29989248/)

**Heart rate, HRV, effort**
- Mehler, Reimer & Coughlin (2012). Physiological measures and cognitive demand. *Human Factors* 54(3). [dblp](https://dblp.org/rec/journals/hf/MehlerRC12)
- Motivational intensity theory, overview: [The intensity side of volition](https://researchonline.ljmu.ac.uk/id/eprint/14995/)
- Matuz et al. (2021). Enhanced cardiac vagal tone in mental fatigue. *PLOS ONE*. [PMC7928498](https://pmc.ncbi.nlm.nih.gov/articles/PMC7928498)
- Kim et al. (2018). Stress and heart rate variability: meta-analysis and review. *Psychiatry Investig*. [PMC5900369](https://pmc.ncbi.nlm.nih.gov/articles/PMC5900369)
- Brosschot, Gerin & Thayer (2006). The perseverative cognition hypothesis. *J Psychosom Res*. [PubMed 16439263](https://pubmed.ncbi.nlm.nih.gov/16439263/)
- Ottaviani et al. (2016). Physiological concomitants of perseverative cognition: meta-analysis. *Psychol Bull*. [PubMed 26689087](https://pubmed.ncbi.nlm.nih.gov/26689087/)
- Bent et al. (2020). Sources of inaccuracy in wearable optical heart rate sensors. *npj Digit Med*. [PubMed 32047863](https://pubmed.ncbi.nlm.nih.gov/32047863/)
- Australian Institute of Sport (2023). HRV best-practice guidelines. [PDF](https://www.ais.gov.au/__data/assets/pdf_file/0013/1130260/HRV-BPG_FINAL.pdf)
- Agreement between Fitbit Versa 4 and a reference on nocturnal HRV: a pilot. [UTMB record](https://researchexperts.utmb.edu/en/publications/agreement-between-fitbit-versa-4-and-a-reference-standard-on-time/)
- Altini & Plews (2021). What is behind changes in resting heart rate and HRV? *Sensors*. [PMC8659706](https://pmc.ncbi.nlm.nih.gov/articles/PMC8659706)

**Stress, recovery, overload**
- Sonnentag & Fritz (2015). The stressor-detachment model. *J Organ Behav*. [CDC stacks](https://stacks.cdc.gov/view/cdc/203151)
- Querstret & Cropley (2012). Work-related rumination, sleep quality and fatigue. *J Occup Health Psychol*. [PubMed 22746369](https://pubmed.ncbi.nlm.nih.gov/22746369/)
- Virtanen et al. (2012). Overtime work as a predictor of major depressive episode. *PLOS ONE*. [PMC3266289](https://pmc.ncbi.nlm.nih.gov/articles/PMC3266289)
- WHO (2019). Burn-out an "occupational phenomenon". [WHO FAQ](https://www.who.int/standards/classifications/frequently-asked-questions/burn-out-an-occupational-phenomenon)
- Kroese et al. (2014). Bedtime procrastination. *Front Psychol*. [Frontiers](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2014.00611/pdf)
- Chronotype and depressive symptoms: a meta-analysis (2017). *J Affect Disord*. [PubMed 28463712](https://pubmed.ncbi.nlm.nih.gov/28463712/)

**Habits and planning**
- Lally, van Jaarsveld, Potts & Wardle (2010). How are habits formed. *Eur J Soc Psychol*. [UCL summary](https://www.ucl.ac.uk/news/2009/aug/how-long-does-it-take-form-habit)
- Singh, Murphy, Maher & Smith (2024). Time to form a habit: systematic review and meta-analysis. *Healthcare*. [PMC11641623](https://pmc.ncbi.nlm.nih.gov/articles/PMC11641623/)
- Gollwitzer & Sheeran (2006). Implementation intentions and goal achievement: a meta-analysis. *Adv Exp Soc Psychol*. [Konstanz record](https://www.socmot.uni-konstanz.de/publications/implementation-intentions-and-goal-achievement-meta-analysis-effects-and-processes); summary at [NCI](https://cancercontrol.cancer.gov/brp/research/constructs/implementation-intentions)
- Sharif & Shu. Nudging persistence after failure through emergency reserves. *OBHDP*. [Penn CHIBE](https://chibe.upenn.edu/publications/nudging-persistence-after-failure-through-emergency-reserves/)
- Buehler, Griffin & Ross (1994). Exploring the "planning fallacy". *JPSP*. [PDF](https://bear.warrington.ufl.edu/brenner/mar7588/Papers/buehler-et-al-1994.pdf)

**Coaching, experiments, regulation**
- Nahum-Shani et al. (2018). Just-in-time adaptive interventions in mobile health. *Ann Behav Med*. [PMC5364076](https://pmc.ncbi.nlm.nih.gov/articles/PMC5364076)
- Daskalova et al. (2016). SleepCoacher: personalized automated self-experimentation. *UIST*. [PDF](https://jeffhuang.com/papers/SleepCoacher_UIST16.pdf)
- Kravitz & Duan (2014). Design and implementation of N-of-1 trials: a user's guide. AHRQ. [PDF](https://www.aafp.org/content/dam/AAFP/documents/patient_care/nrn/design-implementation-n1-trials.pdf)
- MDCG 2019-11 rev. 1 (2025). Qualification and classification of software under the MDR. [European Commission](https://health.ec.europa.eu/latest-updates/update-mdcg-2019-11-rev1-qualification-and-classification-software-regulation-eu-2017745-and-2025-06-17_en)
- Help lines in Germany: [Bundesregierung](https://www.bundesregierung.de/breg-de/service/archiv-bundesregierung/hilfs-und-krisentelefone-1873618); international: [findahelpline.com](https://findahelpline.com)
