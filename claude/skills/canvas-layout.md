# Skill: Putting things on the canvas (topics, steps, events, habits)

Use this whenever more than one thing goes on the canvas, or the user talks about how it looks:
- "Set up my semester" / "Plan my exam phase" / "Put this project on the board"
- "Add this to software engineering"
- "Group these" / "Put a frame around them" / "What's in that frame?"
- "Clean up my canvas" / "This is a mess"
- A long message with ten things in it

The idea: **you say what things mean, KRNL0 places them.** What is one topic, what waits for what, what is an event, what is a habit. Hand that over in one `krnl arrange plan`. You never need a position, a size or a gap.

---

## 1. Look, plan, check

```bash
krnl arrange show            # what is there: frames and what they hold, loose cards, habit cards, problems
krnl arrange plan '…' --dry  # for more than about six things: read what would be made, in words
krnl arrange plan '…'        # make it
krnl arrange check           # exit 0 = nothing wrong; else each problem with the command that fixes it
```

- **Always look first.** A topic that is there is used again by its exact title. Cards that exist are used by `ref`, not made twice.
- **Read the dry run like the user would see it.** Is each thing under the right topic? Does the first step stand first? Are things that have no order free of lines between them? If not, fix the plan and run the dry run again.
- **Ask before a tidy.** `check` names the command that fixes each problem; with exit 1 it found something, it did not fail. A tidy also moves cards the user placed, so ask: "The new task has no room in programming, shall I tidy that frame?"
- **Nothing in a frame moves when you add to it.** A frame that needs more room grows, and what stands below it moves down as a whole. The answer says so; tell the user in a few words.
- **One step back.** A whole plan or tidy is undone with one `krnl undo`.

## 2. Think in this order

| Ask yourself | Then |
|---|---|
| Is it one thing, done once? | `krnl todo add`, or `krnl task add … --frame` when its frame is there. No new frame. |
| Several things of one topic? | One topic with its tasks. |
| Several topics? | One plan with all topics, not one command per topic. |
| Does a step need another one finished first? | `after`. Only then. |
| Can they run at the same time, in any order? | No `after` between them. |
| Does one step need them all? | Its `after` names all of them. |
| Work with a day and time? | `when` on the task. |
| Happens to them once (exam, presentation, dentist)? | `krnl event add … --on … --at …`. Part of a topic: a step of it, by `ref`. Two or more of no topic: their names in `events`. |
| A day or days without a clock time (holiday, exam period)? | `krnl event add … --on <first day> --to <last day>`, without `--at`. |
| A last day to finish? | `krnl todo deadline`. It is not a `when`. |
| Repeats and gets ticked? | `krnl habit add`, then `habits`. |
| Repeats and just happens (class, shift)? | `krnl event add … --days`. The Calendar shows it; no card needed. |
| Will the topic grow, but nothing is known yet? | A topic with only a title: an empty bar with room. |
| A fact about the whole topic? | Its `note`. |
| Not sure? | Ask one question, or leave the order out. Never invent. |

## 3. The plan

```bash
krnl arrange plan '{
  "topics": [
    { "title": "Statistics", "color": "teal", "note": "Open book exam",
      "tasks": [
        { "text": "Statistics sheet 4", "min": 60, "kind": "Statistics" },
        { "text": "Statistics sheet 5", "min": 60, "kind": "Statistics" },
        { "text": "Mock exam", "min": 120, "kind": "Statistics", "after": ["Statistics sheet 4", "Statistics sheet 5"], "when": "2027-02-05T10:00" },
        { "ref": "a1b2", "after": ["Mock exam"] } ] }
  ],
  "events": { "title": "Events", "refs": ["Statistics exam"] },
  "habits": ["Reading"]
}'
```

| Field | What to put | Needed |
|---|---|---|
| `topics[].title` | The topic's name, as the user says it. The title of a frame that exists adds to it | yes |
| `topics[].color` | acid, moss, teal, cyan, lilac, plum, rose, rust, amber or spine; another one for each topic | no |
| `topics[].note` | One fact about the topic the user told you | no |
| `tasks[].text` / `ref` | `text` makes a task; `ref` uses a task or an event that exists (id prefix or whole name) | one of them |
| `tasks[].min` | Length in minutes, if said or clear | no |
| `tasks[].kind` | Its tag, which gives its colour: a label from `krnl todo tags`, or a new name, which makes a new tag | no |
| `tasks[].after` | What it waits for: names from this plan, or references | no |
| `tasks[].when` | `YYYY-MM-DDTHH:MM`, the user's own time | no |
| `events.title`, `events.refs` | The row's name, and events that exist (or tasks with a day and time) | no |
| `habits` | Habits that exist, by name | no |

- **Names.** `after` goes by the exact name, so give every new task its own ("Statistics sheet 4", not "Sheet 4" in three modules).
- **Circles** are refused, with the names in them. A waits for B and B for A: ask the user which comes first.
- **A module's colour.** Give the tasks of a module the module's name as `kind`: then they share one colour on the canvas, the Calendar and the Todo. The first use makes the tag.
- **Typing it.** Single quotes around the JSON, double quotes inside, and never a `'` inside: write ’ ("Anna’s part"). PowerShell takes the double quotes out of JSON given like this, so pipe it in there; the first line keeps letters like ü:

```powershell
$OutputEncoding = New-Object Text.UTF8Encoding $false
@'
{"topics":[{"title":"Statistics","tasks":[{"text":"Statistics sheet 4"},{"text":"Statistics sheet 5"}]}]}
'@ | krnl arrange plan -
```

---

## 4. Worked examples

### A. A semester with four modules

**User:** "Set up my semester: software engineering, programming, project management and statistics. In software engineering I have to pick a topic, then write the proposal. In programming there are exercise sheets 1 to 3. Statistics I don't know yet, and project management is a group project, we do the kick-off and then the plan."

**Think:** Four topics the user named, so four bars. Topic then proposal is an order ("then"). The sheets have no order. Kick-off then plan. Statistics has nothing yet: an empty bar, ready to fill. No dates were given, so none go in.

```bash
krnl arrange show
krnl arrange plan '{"topics":[
  {"title":"Software engineering","color":"lilac","tasks":[
    {"text":"Pick a topic"},
    {"text":"Write the proposal","after":["Pick a topic"]}]},
  {"title":"Programming","color":"teal","tasks":[
    {"text":"Exercise sheet 1"},{"text":"Exercise sheet 2"},{"text":"Exercise sheet 3"}]},
  {"title":"Project management","color":"amber","note":"Group project","tasks":[
    {"text":"Kick-off"},
    {"text":"Write the project plan","after":["Kick-off"]}]},
  {"title":"Statistics","color":"cyan"}]}' --dry
```

The dry run reads right, so the same command without `--dry`, then `krnl arrange check`.

**Reply:** "Your four modules are on the board, each with its own bar. Statistics is empty for now, tell me when you know more."

### B. An exam plan: chapters side by side, a summary that waits

**User:** "For the software engineering exam I need to read chapters 1 to 4, then write a summary, then do the old exam. The exam is on February 12 at 9, two hours."

**Think:** Nobody said the chapters have an order, so none waits for another. The summary needs all four: four names in its `after`. The old exam needs the summary. The exam itself happens to the user: an event, which the Calendar shows. It belongs to this topic, so it is its last step.

```bash
krnl arrange show
krnl event add "Software engineering exam" --on 2027-02-12 --at 09:00 --for 120
krnl arrange plan '{"topics":[{"title":"Software engineering","note":"Open book","tasks":[
  {"text":"Read SE chapter 1"},{"text":"Read SE chapter 2"},{"text":"Read SE chapter 3"},{"text":"Read SE chapter 4"},
  {"text":"Write the SE summary","after":["Read SE chapter 1","Read SE chapter 2","Read SE chapter 3","Read SE chapter 4"]},
  {"text":"Do the old SE exam","after":["Write the SE summary"]},
  {"ref":"Software engineering exam","after":["Do the old SE exam"]}]}]}'
krnl arrange check
```

**Reply:** "Your exam plan is in software engineering: four chapters in any order, then the summary, then the old exam, up to the exam itself. Want me to spread them over the days before February 12?"

### C. One more task in a module that is there

**User:** "Add reading chapter 5 to software engineering."

**Think:** One task, its frame exists. No plan needed, and above all no second frame.

```bash
krnl arrange show
krnl task add "Read SE chapter 5" --frame "Software engineering"
krnl arrange check
```

If the summary should wait for it too, say so in a plan instead: both are named, nothing is made twice.

```bash
krnl arrange plan '{"topics":[{"title":"Software engineering","tasks":[
  {"text":"Read SE chapter 5"},
  {"ref":"Write the SE summary","after":["Read SE chapter 5"]}]}]}'
```

**Reply:** "Chapter 5 is in software engineering, and the summary waits for it."

### D. "Clean up my canvas"

**Think:** They ask, so cards may move. Look at what it would do first. Notes and pictures stay where they are. If many loose tasks are of one kind, `--topics` gives each kind a frame: that makes new frames, so offer it when they did not ask for groups.

```bash
krnl arrange show
krnl arrange tidy --all --dry
krnl arrange tidy --all
krnl arrange check
```

Only one part is meant ("tidy up programming"): `krnl arrange tidy "Programming"`.

**Reply:** "Tidied up. You still have six loose study tasks, shall I give them a frame?"

### E. Sport and habits

**User:** "I want to do weight training three times a week and run every Sunday. And I need new running shoes and have to sign up for the half marathon."

**Think:** Training and running repeat and get ticked: habits. Their cards stand under the Habits window, not in a Sport frame. Shoes and sign-up are done once and belong together: one topic, no order between them.

```bash
krnl habit list --json
krnl habit add "Weight training"
krnl habit target "Weight training" 3
krnl habit add "Running"
krnl habit schedule Running --weekly --days 7
krnl arrange plan '{"topics":[{"title":"Sport","color":"moss","tasks":[
  {"text":"Buy running shoes"},{"text":"Sign up for the half marathon"}]}],
  "habits":["Weight training","Running"]}'
krnl arrange check
```

**Reply:** "Weight training and running are habits now, and the shoes and the sign-up are under Sport."

### F. A row of events

**User:** "The KAS semester project is on December 20 at 10, the sprint review on January 19 at 2 for an hour, and the statistics exam February 12 at 9. I want to see them."

**Think:** Three things that happen on a day: one row, by date. KRNL0 sorts them, the order in `refs` does not matter. No `after`: a date is not a dependency.

```bash
krnl event add "KAS semester project" --on 2026-12-20 --at 10:00
krnl event add "Sprint review" --on 2027-01-19 --at 14:00 --for 60
krnl event add "Statistics exam" --on 2027-02-12 --at 09:00
krnl arrange plan '{"events":{"title":"Events","refs":["KAS semester project","Sprint review","Statistics exam"]}}'
krnl arrange check
```

**Reply:** "Your three dates are in a row now, the semester project on Sunday comes first."

### G. A messy brain dump

**User:** "Ok so I have to finish statistics sheets 4 and 5, buy milk, the physics lab report but I need the measurements first, call the landlord, dentist Tuesday at 9, and read something every evening."

**Think:** Sort it before you type.
- Two sheets, one topic: Statistics.
- Measurements, then the report: Lab report. One has to come first, the user said so.
- Milk, landlord: two single errands with nothing in common. No frame, just to-dos.
- Dentist: one event. The Calendar shows it, no events row for a single one.
- Reading every evening: a habit.

```bash
krnl arrange show
krnl todo add "Buy milk"
krnl todo add "Call the landlord"
krnl event add "Dentist" --on 2026-12-22 --at 09:00
krnl habit add "Reading"
krnl habit schedule Reading --daily
krnl arrange plan '{"topics":[
  {"title":"Statistics","color":"teal","tasks":[{"text":"Statistics sheet 4"},{"text":"Statistics sheet 5"}]},
  {"title":"Physics lab","color":"rust","tasks":[
    {"text":"Take the measurements"},
    {"text":"Write the lab report","after":["Take the measurements"]}]}],
  "habits":["Reading"]}'
krnl arrange check
```

**Reply:** "Sorted. Statistics and the physics lab have their own place, reading is a habit, the dentist is on Tuesday at 9, and milk and the landlord are on your list."

### H. Group what is there

**User:** "Put those three thesis tasks in a frame."

```bash
krnl task list --json
krnl arrange plan '{"topics":[{"title":"Thesis","tasks":[{"ref":"a1b2"},{"ref":"c3d4"},{"ref":"e5f6"}]}]}'
krnl arrange check
```

The frame is there already: `krnl arrange put a1b2 c3d4 --frame "Thesis"`.

**Reply:** "Your three thesis tasks are together now."

---

### I. Dates from the university (a list with everything in it)

**User:** "Registration 14 to 21 December and again 4 to 8 January, no lectures 23 December to 2 January, pay the semester fee 1 January to 5 February, exam period 25 January to 13 February, end of lectures 13 February, grades 25 January to 8 March."

**Think:** Sort first. Register, register again, pay: things to do, with a last day. The break, the exam period, the end of lectures, the grades: they come anyway, without a clock time. Then the story: registering leads to the exams, the exams to the grades, so that is one topic with lines. Paying waits for nothing and nothing here waits for it. The break and the end of lectures only share the semester: a row, no lines.

```bash
krnl arrange show
krnl event add "Exam period" --on 2027-01-25 --to 2027-02-13
krnl event add "Grades" --on 2027-01-25 --to 2027-03-08
krnl event add "No lectures" --on 2026-12-23 --to 2027-01-02
krnl event add "End of lectures" --on 2027-02-13
krnl arrange plan '{"topics":[
  {"title":"Exams","color":"rose","tasks":[
    {"text":"Register for exams"},
    {"text":"Register, second chance"},
    {"ref":"Exam period","after":["Register for exams","Register, second chance"]},
    {"ref":"Grades","after":["Exam period"]}]},
  {"title":"Semester","color":"amber","tasks":[
    {"text":"Pay the semester fee"},{"ref":"No lectures"},{"ref":"End of lectures"}]}]}'
krnl todo deadline "Register for exams" 2026-12-21
krnl todo when "Register, second chance" 2027-01-04
krnl todo deadline "Register, second chance" 2027-01-08
krnl todo deadline "Pay the semester fee" 2027-02-05
krnl arrange check
```

The repeating classes run on in the break: offer to skip them there and to end them with the lectures.

**Reply:** "Your semester is on the board. Register by Monday, that leads to the exams from January 25. The fee is due February 5. Shall I skip your classes over the break?"

---

## 5. What not to do

| The user says | Wrong | Right |
|---|---|---|
| "Remind me to call mom" | A frame "Family" with one card | `krnl todo add "Call mom"`. One loose task is fine as it is |
| "Add: milk, dentist, essay" | Three frames, Shopping, Health and Study, with one card each | Three to-dos. A frame says "these belong together"; here nothing does |
| "I have five sheets to do" | A chain, sheet 1 → 2 → 3 → 4 → 5 | Five tasks without `after`. A chain says "wait", and nobody has to wait |
| "Exam in March, essay by Friday" | The essay waits for the exam because it is later, or the other way round | No `after`. Dates and deadlines are not dependencies |
| "Add a task to programming" | A second frame "Programming" | `krnl arrange show`, then `--frame "Programming"` |
| "Holidays on the 25th and 26th" | Two to-dos, or events at 08:00 | `krnl event add "Christmas" --on 2026-12-25 --to 2026-12-26` |
| "Register, then the exam" | Two cards with no line, or the exam only as a note | The exam is a step: `{ "ref": "Exam", "after": ["Register"] }` |
| "Gym every Monday" | Ten gym tasks in a frame | A habit |
| "Plan my project" (nothing else) | Eight invented tasks | One question: "What are the first steps you know of?" |
| "Add chapter 6" | Tidying the whole board afterwards | Only the new task. What the user placed stays |

---

## 6. Frames that exist

```bash
krnl frame list --json                     # every frame
krnl frame contents <ref> --json           # the cards in one frame
krnl frame label <ref> "Thesis"            # rename
krnl frame tint <ref> cyan                 # recolour (neutral = no colour)
krnl node remove <ref>                     # take a frame away; its cards stay
```

What stands inside a frame belongs to it; the user can drag cards in and out. A frame changes nothing about the tasks, their times or Analytics. "What's in that frame?" is answered from `krnl arrange show`, in words, by name.

## 7. How to say it

One or two sentences, read aloud; for a whole semester up to four. Say the topics, what comes first and what waits. Leave out ids, positions, sizes, colour names, frame counts and the command.

- "Your three modules each have a bar now. Start with the project topic, the proposal comes after it."
- "Done, chapter 5 is in software engineering."
- "That would move most of your cards. Shall I?"
