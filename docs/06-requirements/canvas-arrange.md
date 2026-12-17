# Arrange: cards placed so the canvas makes sense

The owner (2026-12-17): the assistant "adds nodes without actually having a spatial recognition about how to visualize them". "The AI knows where to draw the nodes and the engine draws them in a way that makes sense."

**The split.** The assistant says what belongs together and what comes after what. The engine alone decides where things go. Nobody, neither a person asking nor an assistant, ever has to think in coordinates.

## What a good canvas looks like (the owner's own board)

1. **Topics are bars.** A topic (a module, a project, an area) is a frame, wide and low. The bars stand under each other, same left edge, same width, so the board reads like a list of topics. Each keeps free room at its right end for what comes later, or for a note.
2. **Time runs left to right.** What comes after something stands to the right of it, never to the left or on top.
3. **At the same time means under each other.** This is about steps of one chain (they wait for the same thing, or something waits for them all). Tasks of a topic with no order between them stand beside each other, left to right, so the bar stays low. Steps that can run in parallel share a column, evenly spaced, and the step that waits for them stands in the next column, centred on them. Wires do not cross where that can be avoided, and never run behind a card.
4. **Events in a row, by date**, in a frame of their own.
5. **Habit cards under the Habits window**, in a column, in the window's order.
6. **Nothing overlaps**: no card on a card, nothing on or under a window, nothing half out of its frame, no frame across another.
7. **A frame where it says something.** Two or more things of one topic get one. A single loose task does not. Not one frame per category just because categories exist.
8. **What a person placed stays** where it is. The engine fits new things around it. Nothing inside a frame changes its place in it and nothing is centred again, except by `tidy`, which works only where asked; one undo brings everything back.
   - The one thing adding may do is **make room downwards**. A frame that has to grow down sends what stands directly below it down by exactly what is needed, each frame with everything in it as one piece, and so on down the board. A gap that is already there is used up first. Loose things below (notes, pictures, single cards) go only when they would be covered, as a block with their neighbours.
   - Nothing moves sideways and windows never move. A frame grows to the right when the new card belongs there anyway (the next step), never just to avoid pushing.
   - The command's answer says it: "Math" grew; "Thesis" and "Project" moved down to make room.
   - When a window, or something beside the frame, is in the way of growing, the card stands at the nearest free place outside and still belongs to the frame. The answer and `check` name the tidy that brings it in.

## Functional requirements

| # | Requirement |
|---|---|
| F1 | **One pure engine** (`src/shared/arrange/`), used by the app and by `krnl` alike: no React, no store, no file access. Input: the nodes and wires of one board, the windows where they are drawn (`spawnPlace.drawnMotherBoxes`), real card sizes (`boxOf`). Output: positions and frame sizes. Same input, same output. |
| F2 | **Steps** (a wired group of tasks) are laid out in columns by what they wait for, parallel ones stacked, order within a column chosen so wires cross as little as possible, a column centred on what it connects to. A wire that closes a circle is always the same one, and it is the only one that runs back. Cards no wire joins stand in rows, in reading order. |
| F3 | **Bars.** Frames made or tidied by the engine share a left edge and a width, keep free room at the right, stand below the windows, and grow when something is added. A bar is at least 1240 wide: a chain of three and room for the next step. All share the width of the widest, unless that would push something. Unordered cards start a second row when the free room would be used up. Every distance is in `src/shared/arrange/constants.ts`. |
| F4 | `krnl arrange show [--board <ref>] [--json]`: the board as an assistant can understand it: windows, frames (label, what is in them in reading order, by column), loose cards, habit cards, free room, and the problems (F7). In words, not only numbers. |
| F5 | `krnl arrange plan '<json>'` (or `--file <path>`, or `-` for stdin) `[--dry] [--board <ref>] [--json]`: makes and places a whole structure in one go. See the format below. Things that already exist (matched by id prefix or whole name) are used, not made twice. One undo step. `krnl` itself reads the file or stdin (a byte order mark is dropped). Running the same plan again changes nothing. |
| F6 | `krnl arrange tidy [<frame>...] [--all] [--topics] [--dry] [--board <ref>] [--json]`: lays out again what is there: the named frames, or the whole board (also when nothing is named). `--topics` also makes a frame for each kind of task that has two or more loose ones, and one for two or more loose events. Text, notes, pictures and drawings a person placed keep their place unless they would be covered. Text above all cards of a frame is its heading and stays above them. A second tidy moves nothing. |
| F7 | `krnl arrange check [--board <ref>] [--json]`: the problems only, each with the cards it is about and the command that fixes it: overlap, under a window, out of its frame, step left of what it waits for, frames across each other, wire behind a card. Exit 0 when there are none, else 1 (the answer is on stdout either way). Not problems: a wire that closes a circle, and a wire from one frame to another (bars stand under each other, so it has to run back). |
| F8 | `krnl task add "..." --frame <frame>` and `krnl arrange put <ref>... --frame <frame> [--board <ref>] [--json]`: into the next fitting place of that frame, which grows when it must (rule 8). A frame is named by its whole label, its id or the start of it. |
| F9 | **Every automatic spawn uses the engine**, in `krnl` and in the app, with the same result: `task add`, `todo add`, `task addNext`, `task parallel`, `task subtask`, `habit pin`. A new step goes to the next column, level with what it waits for; a parallel one under its siblings; a habit's card to the end of the column under the Habits window; a loose card to the first free place in rows of four under the windows. All may make room downwards (rule 8). A new task joins a frame when one is clearly its place: the frame is called like its kind, or it already holds all the (two or more) other tasks of that kind. `task chain` lays the joined steps out when they do not read left to right yet; other cards do not move for it. |
| F10 | **In the app too**: right-click a frame, "Tidy up"; right-click the empty canvas, "Tidy" (the whole board). The cards glide to their places with their wires (about a third of a second; with reduced motion, or more than 160 at once, they are simply there); one undo, also offered in a notice. Cards moved by `krnl` or an assistant glide the same way. |

## `arrange plan` format

```json
{
  "topics": [
    {
      "title": "Software engineering",
      "color": "lilac",
      "note": "Exam on 12 February",
      "tasks": [
        { "text": "Read chapter 1", "min": 45, "kind": "Study" },
        { "text": "Read chapter 2", "min": 45 },
        { "text": "Summarise both", "min": 30, "after": ["Read chapter 1", "Read chapter 2"], "when": "2026-12-19T14:00" },
        { "ref": "a1b2", "after": ["Summarise both"] }
      ]
    }
  ],
  "events": { "title": "Events", "refs": ["KAS Semester project"] },
  "habits": ["Weight training", "Reading"]
}
```

- Only `topics[].title` and a task's `text` or `ref` are required. `topics` with the title of an existing frame adds to that frame.
- `after` names tasks by their text: first in the same topic, then in the rest of the plan, then existing ones by text or id. A name that is still not unique is refused. A chain starts at the left. Without `after` and with nothing waiting for it, a task is a card of its own, beside the others. A circle is refused with the names in it.
- Two topics may each have a task with the same text; one topic may not.
- A name that exists already means that task: first the one in the topic's own frame, then one in no frame, then one elsewhere that no other topic of the plan holds.
- `kind` is a tag; one that does not exist yet is made. `color` is a palette colour (`acid`, `moss`, `teal`, `cyan`, `lilac`, `plum`, `rose`, `rust`, `amber`, `spine`) or `neutral`. `min` is 1 to 480. `when` is a day and time.
- `events.refs` and `habits` put the cards of existing events and habits on the canvas (made when they have none; one each). `events.refs` takes events (`krnl event add`) and tasks with a day and time.
- Anything wrong, also an unknown field, and nothing is made: the answer lists every mistake.
- `--dry` says in words what would be made and where, and changes nothing.

## Non-functional

| # | Requirement |
|---|---|
| NF1 | 300 cards and 400 wires in under 50 ms. |
| NF2 | Boards stay plain data: no new node kind, no schema change, older apps open the board. |
| NF3 | Easy mode: frames and cards work the same; no wires are made there by a tidy. |

## Finished cards

A finished card that has left the board (engagement.md F4) is not in the way: its place can be taken. It stays a member of its frame and moves with it. The app uses this device's setting; `krnl` uses the default (gone the next day). "Show finished" can therefore show an old card on top of a new one; a tidy sorts that out.

## Privacy

`arrange` prints one card to a line. An event that came from Google Calendar is left out before an assistant or a terminal sees it (Decision 73), and nothing else goes with it.

## Amended 2026-12-17

- **More than four steps at the same time with one job** (they wait for the same and lead to the same: nine lectures before one summary) stand as a block of three to five rows in reading order, not as a tower (`FAN_MAX`, `layoutSteps`). Their wires run behind their neighbours; `arrange check` knows that.
- Found by a trial: a fresh assistant with only `claude/CLAUDE.md` was told a whole semester in one spoken-style message and built it on an empty board (4 modules, 16 tasks, events, habits; nothing overlapped).
- **F11 Seeing it** (owner, 2026-12-17: "why not send coordinates, or a better way for the AI to actually see the canvas"). `arrange show` says the board in words; `--positions` (and always `--json`) adds x, y, width and height of every window, frame, card and note; `arrange picture [--frame]` draws the board or one frame as a PNG (`~/.krnl0/canvas.png`, one file, drawn again each time) that an assistant opens with its image reading tool. The picture is a plain drawing cropped to what is on the canvas, readable at 1240 px wide, with the board's own cards only. The instructions ask for a look after a plan of more than one frame. Where things go is still the engine's decision alone: the picture is for judging meaning, not for moving pixels.

## Events as steps, and topics that wait for each other (2026-12-17)

- **F12** A topic's `tasks[].ref` may name an event that exists, and `after` works to and from it. A `text` that is an event's name means that event. Its card is made when it has none; its lines are drawn only (Decision 87).
- **F13** A step that waits for a step of another topic stands to the right of it (up to six columns in), so the line between the two bars runs on. A tidy keeps that.
