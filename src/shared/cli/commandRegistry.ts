// Command registry — single source of truth for help text generation.
// TNF8: No hand-maintained HELP_TEXT constant survives — all help is generated from here.

export interface CliSubcommand {
  name: string;
  usage: string;
  summary: string;
}

export interface CliCommandSpec {
  group: string;
  summary: string;
  subcommands: CliSubcommand[];
}

export const CLI_REGISTRY: CliCommandSpec[] = [
  {
    group: 'task',
    summary: 'Manage TaskNodes linked to the mother TodoNode',
    subcommands: [
      { name: 'add', usage: 'task add "<text>" [--todo <todoId>] [--duration <min>] [--frame <frame>]', summary: 'Create a task + linked TodoItem; --frame puts its card in the next free place of that frame (its name or id)' },
      { name: 'edit', usage: 'task edit <id> "<text>"', summary: 'Update task text' },
      { name: 'toggle', usage: 'task toggle <id> [--at <YYYY-MM-DDTHH:MM>]', summary: 'Toggle done/undone (mirrors to TodoItem); --at says when it was really done' },
      { name: 'archive', usage: 'task archive <id> [--undo]', summary: 'Take a done card off the board and Done today now (Analytics keeps it); --undo brings it back' },
      { name: 'delete', usage: 'task delete <id>', summary: 'Delete task and all descendants; cancels active pomo' },
      { name: 'pomo', usage: 'task pomo <id>', summary: 'Tag the pomo with this task and start it if idle' },
      { name: 'subtask', usage: 'task subtask <parentId> "<text>"', summary: 'Add a child task' },
      { name: 'duration', usage: 'task duration <id> <minutes>', summary: 'Set task duration in minutes' },
      { name: 'sibling', usage: 'task sibling <id>', summary: 'Add a task beside this one, at the same start (same as task parallel)' },
      { name: 'parallel', usage: 'task parallel <id> [--with <id2>]', summary: 'Add a task at the same start, or with --with put an existing task at the start of <id2>' },
      { name: 'reset-pomo', usage: 'task reset-pomo <id>', summary: 'Reset pomo session count for task' },
      { name: 'chain', usage: 'task chain <ref1> <ref2> [<ref3>...]', summary: 'Connect tasks in order (a drawn line only: their times stay)' },
      { name: 'schedule', usage: 'task schedule <ref> --at <YYYY-MM-DDTHH:MM> [--duration <min>]', summary: 'Schedule a task at a wall-clock time (cascade anchor)' },
      { name: 'unschedule', usage: 'task unschedule <ref>', summary: 'Clear the scheduled time from a task' },
      { name: 'remind', usage: 'task remind <ref> <minutes-before|off>', summary: 'A system notification before it starts (0 = at the start); works with the window closed' },
      { name: 'color', usage: 'task color <ref> <acid|moss|teal|cyan|lilac|plum|rose|rust|amber|spine|auto>', summary: 'Its own colour on the Calendar, Clock and Todo (auto = its automatic colour)' },
      { name: 'addNext', usage: 'task addNext <sourceRef> "<text>" [--duration <min>]', summary: 'Add a task after source, at its own time where source ends' },
      { name: 'list', usage: 'task list [<todoId>] [--json]', summary: 'List tasks, optionally filtered by TodoNode. IDs/refs accept ≥4-char prefix or unique text.' },
      { name: 'kind', usage: 'task kind <ref> <focus|event>', summary: 'Task kind (event only since #180 — focus is refused). Kept for script compatibility.' },
      { name: 'note', usage: 'task note <ref> "<text>" | --clear', summary: 'Set or clear a free-form note on a task' },
    ],
  },
  {
    group: 'todo',
    summary: 'Manage TodoItems on the mother TodoNode',
    subcommands: [
      { name: 'add', usage: 'todo add "<text>" [--tag <label>]', summary: 'Add a TodoItem + linked TaskNode (both created, bidirectional link)' },
      { name: 'check', usage: 'todo check <ref>', summary: 'Toggle a TodoItem done/undone — <ref> accepts id-prefix or text match' },
      { name: 'list', usage: 'todo list [--done|--archived|--all] [--json]', summary: 'List TodoItems — default: open + done today; --done today only, --archived past days, --all everything. [Tag?] = auto tag' },
      { name: 'drop', usage: 'todo drop <ref>', summary: 'Not doing it any more: to the Archive as "dropped" (not done), off the Calendar.' },
      { name: 'undrop', usage: 'todo undrop <ref>', summary: 'Bring a dropped item back to the list' },
      { name: 'when', usage: 'todo when <ref> <YYYY-MM-DD|today|tomorrow|mon..sun|off> [HH:MM]', summary: 'When it happens: a day and a time (on the Calendar) or a day at any time (the ANY TIME strip); off = no day' },
      { name: 'deadline', usage: 'todo deadline <ref> <YYYY-MM-DD|today|tomorrow|mon..sun|off>', summary: 'The day it must be done by, apart from when it happens (todo due is the same)' },
      { name: 'tag', usage: 'todo tag <ref> <tag|auto>', summary: 'Hand-tag a TodoItem (id or label; unknown labels create a custom tag). "auto" hands it back to the classifier' },
      { name: 'tags', usage: 'todo tags [list|add "<label>" [--keywords a,b] [--color c]|color <tag> <colour|auto>|remove <id>] [--json]', summary: 'List, create, recolour or remove tags. A tag gives every task of its kind its colour. Built-ins: code, study, writing, reading, meetings, admin, planning, health, chores, social, creative' },
      { name: 'archive', usage: 'todo archive', summary: 'Move every done item to the archive now (otherwise they move when the day ends)' },
      { name: 'clear-archive', usage: 'todo clear-archive', summary: 'Delete archived items and their task nodes. Analytics history is kept' },
    ],
  },
  {
    group: 'habit',
    summary: 'Manage habits on the mother HabitNode',
    subcommands: [
      { name: 'add', usage: 'habit add "<name>"', summary: 'Add a new habit' },
      { name: 'done', usage: 'habit done <id|name> [--date YYYY-MM-DD]', summary: 'Mark a habit done for a date (idempotent)' },
      { name: 'undo', usage: 'habit undo <id|name> [--date YYYY-MM-DD]', summary: 'Un-mark a habit for a date' },
      { name: 'streak', usage: 'habit streak <id|name>', summary: 'Show current streak' },
      { name: 'color', usage: 'habit color <id|name> <acid|rust|cyan|plum|spine|ink|amber|rose|teal|lilac|sand|moss>', summary: 'Set habit color (12 colours)' },
      { name: 'remove', usage: 'habit remove <id|name>', summary: 'Remove a habit' },
      { name: 'view', usage: 'habit view <week|month|year>', summary: 'Set habit view mode' },
      { name: 'list', usage: 'habit list [--json]', summary: 'List all habits' },
      { name: 'rename', usage: 'habit rename <id|name> "<new>"', summary: 'Rename a habit' },
      { name: 'icon', usage: 'habit icon <id|name> <icon> | --clear', summary: 'Set a habit icon by its name or by what it is for (barbell, teeth, piano); without one a habit gets the icon its name suggests' },
      { name: 'icons', usage: 'habit icons [words]', summary: 'The habit icons there are (380), by group, or the ones that fit some words' },
      { name: 'note', usage: 'habit note <id|name> "<text>" | --clear', summary: 'Set or clear a free-form note on a habit' },
      { name: 'schedule', usage: 'habit schedule <id|name> --daily|--weekdays|--weekly --days 1,3 [--at HH:MM] [--duration N]', summary: 'Set which days (--daily / --weekly --days 1,2,5 / --weekdays); --at HH:MM gives it a time, without --at it is "any time" (a routine always needs --at).' },
      { name: 'kind', usage: 'habit kind <id|name> routine|habit', summary: 'Turn a habit into a routine (repeats at a time, never ticked) or back; the log is kept' },
      { name: 'unschedule', usage: 'habit unschedule <id|name>', summary: 'Clear habit schedule' },
      { name: 'archive', usage: 'habit archive <id|name>', summary: 'Archive a habit (hidden from grid, history kept)' },
      { name: 'unarchive', usage: 'habit unarchive <id|name>', summary: 'Bring an archived habit back, history and all' },
      { name: 'amount', usage: 'habit amount <id|name> <2-999|off> [unit]', summary: 'An amount a day, e.g. 8 glasses: each tick adds one; the day counts once reached' },
      { name: 'count', usage: 'habit count <id|name> <n> [--on YYYY-MM-DD]', summary: "Set a day's count toward its amount" },
      { name: 'target', usage: 'habit target <id|name> <1-6|off>', summary: 'Aim for N times a week, any days (the streak counts weeks)' },
      { name: 'rest', usage: 'habit rest <id|name> [--on YYYY-MM-DD] [--to YYYY-MM-DD] [--off]', summary: 'Rest days (sick, away, a break): they never break the streak. Default today' },
      { name: 'show', usage: 'habit show <id|name> [--json]', summary: 'Show full habit detail including schedule and log count' },
      { name: 'pin', usage: 'habit pin <id|name>', summary: 'Spawn a habit.lane card on the canvas (requires open renderer, exit 2 if detached)' },
      { name: 'unpin', usage: 'habit unpin <id|name>', summary: 'Remove the habit.lane card (requires open renderer, exit 2 if detached)' },
    ],
  },
  {
    group: 'routine',
    summary: 'Repeating events (a class, a shift): set days, a set time, never ticked. `krnl event …` is the same command',
    subcommands: [
      { name: 'add', usage: 'routine add "<name>" (--days mon,wed | --on YYYY-MM-DD) --at HH:MM --for <minutes>  |  routine add "<name>" --on YYYY-MM-DD [--to YYYY-MM-DD]', summary: 'Add an event: repeating (--days: mon..sun, 1..7, daily, weekdays), once (--on a date), or all day (--on without --at; --to for its last day: holidays, an exam period). A one-time event gets its card on the canvas' },
      { name: 'dates', usage: 'routine dates <id|name> --on YYYY-MM-DD [--to YYYY-MM-DD]', summary: 'Make an event all day on these days (its clock time goes), or change its days' },
      { name: 'list', usage: 'routine list [--json]', summary: 'List routines with their next date' },
      { name: 'skip', usage: 'routine skip <id|name> [--on YYYY-MM-DD]', summary: 'Skip one occurrence (default: the next one)' },
      { name: 'unskip', usage: 'routine unskip <id|name> --on YYYY-MM-DD', summary: 'Undo a skip or a move' },
      { name: 'move', usage: 'routine move <id|name> --on YYYY-MM-DD --at HH:MM', summary: 'Move one occurrence to another time that day' },
      { name: 'end', usage: 'routine end <id|name> [--on YYYY-MM-DD]', summary: 'End it after a date (default today); nothing is deleted' },
      { name: 'restart', usage: 'routine restart <id|name>', summary: 'Bring an ended routine back' },
      { name: 'remind', usage: 'routine remind <id|name> <minutes-before|off>', summary: 'A notification before each time it happens (0 = at the start)' },
      { name: 'delete', usage: 'routine delete <id|name>', summary: 'Delete the event from every day (event delete is the same)' },
    ],
  },
  {
    group: 'pomo',
    summary: 'Control the Pomodoro timer',
    subcommands: [
      { name: 'start', usage: 'pomo start [--label "..."] [--minutes 25]', summary: 'Start a pomo session' },
      { name: 'stop', usage: 'pomo stop [--at HH:MM|YYYY-MM-DDTHH:MM]', summary: 'Stop the timer and record the in-flight span (--at: end it at an earlier moment, e.g. when you left)' },
      { name: 'pause', usage: 'pomo pause', summary: 'Pause a running session' },
      { name: 'resume', usage: 'pomo resume', summary: 'Resume a paused session, or go back to work from a break (records the break)' },
      { name: 'break', usage: 'pomo break', summary: 'Switch from work to an open-ended break' },
      { name: 'extend', usage: 'pomo extend', summary: 'Count the session as complete and keep working' },
      { name: 'discard', usage: 'pomo discard', summary: 'Abandon the in-flight span without recording it' },
      { name: 'tag', usage: 'pomo tag <taskRef|none>', summary: 'Label what the pomo is observing (only tags recorded time, never changes the timer)' },
      { name: 'retag', usage: 'pomo retag <segmentId> <taskRef|none>', summary: 'Change which task a recorded span counts toward' },
      { name: 'segments', usage: 'pomo segments [--date YYYY-MM-DD] [--json]', summary: 'List tracked focus/break spans for a day (ids for retag / delete-segment)' },
      { name: 'segment', usage: 'pomo segment <segmentId> [--start HH:MM] [--end HH:MM]', summary: 'Move a recorded session (e.g. to where you really stopped)' },
      { name: 'add', usage: 'pomo add --start HH:MM --end HH:MM [--task <ref>] [--text "what"]', summary: 'Record time you did not record (HH:MM = today, or YYYY-MM-DDTHH:MM)' },
      { name: 'delete-segment', usage: 'pomo delete-segment <segmentId>', summary: 'Delete a recorded focus/break span (Calendar/Clock right-click → Delete segment)' },
      { name: 'status', usage: 'pomo status', summary: 'Show current pomo status' },
      { name: 'label', usage: 'pomo label "<what you are doing>" [--tag <id>]', summary: 'Name what the timer records, in a session or on the stopwatch; "" clears it' },
      { name: 'config', usage: 'pomo config [--mode observe|pomodoro] [--session N] [--short N] [--long N] [--every N] [--face auto|minimal|ascii|lcd|blocks|vapor|vu|outline|mac] [--count-stopped on|off]', summary: 'Timer settings: --mode observe (a stopwatch) or pomodoro (sessions and breaks); count-stopped: does Stop record the session so far' },
    ],
  },
  {
    group: 'text',
    summary: 'Manage TextNodes on the canvas',
    subcommands: [
      { name: 'add', usage: 'text add [--text "..."] [--at x,y] [--near <ref>] [--sticky] [--shape rect|ellipse|diamond] [--color <css>]', summary: 'Add a text node, a sticky note (--sticky) or a shape (--shape). --near positions at srcX + srcW + 24, srcY' },
      { name: 'set', usage: 'text set <id> --text "..."', summary: 'Update text node content' },
      { name: 'resize', usage: 'text resize <id> --w N --h N', summary: 'Resize a text node' },
      { name: 'rotate', usage: 'text rotate <id> <degrees>', summary: 'Turn a note (0 straightens it)' },
      { name: 'format', usage: 'text format <id> [--words "..."] [--bold on|off] [--italic on|off] [--underline on|off] [--strike on|off] [--color <id>|none] [--highlight <id>|none] [--font app|rounded|serif|hand|mono|pixel|stencil|none] [--size N|none] [--align left|center|right] [--clear]', summary: 'Format a text, or only some of its words. Colours: acid, moss, teal, cyan, lilac, plum, rose, rust, amber, spine' },
      { name: 'look', usage: 'text look <id> --note | --sticky [--color <css>] | --shape rect|ellipse|diamond [--color <css>] | --color <css>', summary: 'Turn a note into a sticky or a shape (or back), or recolour it' },
    ],
  },
  {
    group: 'image',
    summary: 'Manage ImageNodes on the canvas',
    subcommands: [
      { name: 'add', usage: 'image add <abs-path> [--at x,y] [--near <ref>]', summary: 'Add an image node. --near positions at srcX + srcW + 24, srcY' },
      { name: 'replace', usage: 'image replace <id> <abs-path>', summary: 'Replace image asset' },
      { name: 'resize', usage: 'image resize <id> --w N --h N', summary: 'Resize an image node' },
      { name: 'alt', usage: 'image alt <id> "<text>"', summary: 'Describe what the picture shows (screen readers)' },
      { name: 'clear', usage: 'image clear <id>', summary: 'Remove image asset from node' },
    ],
  },
  {
    group: 'arrange',
    summary: 'Cards, frames and steps in their places: you say what belongs together and what comes after what, KRNL0 decides where it goes',
    subcommands: [
      { name: 'show', usage: 'arrange show [--positions] [--board <ref>] [--json]', summary: 'The board in words: frames and what is in them, steps by column, loose cards, habit cards, free room, problems. --positions adds where each thing is, in px' },
      { name: 'picture', usage: 'arrange picture [--frame <frame>] [--board <ref>] [--json]', summary: 'Draws the board (or one frame) as an image and says where the file is: open it to look at the layout as a person does' },
      { name: 'plan', usage: "arrange plan '<json>' | --file <path> | - [--dry] [--board <ref>] [--json]", summary: `Make a whole structure at once; what already exists (same name) is used, not made twice. "-" reads the JSON from stdin. --dry only says what would happen. Example:
      krnl arrange plan - <<'END'
      { "topics": [ { "title": "Math", "color": "cyan", "note": "Exam on 12 February", "tasks": [
          { "text": "Read chapter 1", "min": 45, "kind": "Study" },
          { "text": "Read chapter 2", "min": 45 },
          { "text": "Summarise both", "min": 30, "after": ["Read chapter 1", "Read chapter 2"], "when": "2026-12-19T14:00" } ] } ],
        "events": { "title": "Events", "refs": ["Project talk"] }, "habits": ["Reading"] }
      END` },
      { name: 'put', usage: 'arrange put <ref>... --frame <frame> | --out [--board <ref>] [--json]', summary: 'Put cards that exist into the next free places of a frame, which grows when it must; --out takes them out of the frame they are in' },
      { name: 'tidy', usage: 'arrange tidy [<frame>...] [--all] [--topics] [--dry] [--board <ref>] [--json]', summary: 'Lay out again what is there: the named frames, or the whole board. --topics also makes a frame for each kind of task with two or more loose ones. One undo brings it back' },
      { name: 'check', usage: 'arrange check [--board <ref>] [--json]', summary: 'Only what is wrong with the layout, each with the command that fixes it. Exit 0 when nothing is' },
    ],
  },
  {
    group: 'frame',
    summary: 'Manage FrameNodes (grouping containers) on the canvas',
    subcommands: [
      { name: 'add', usage: 'frame add [--label "..."] [--at x,y] [--w N] [--h N] [--tint <colour>|neutral] [--near <ref>]', summary: 'Add a frame. --near auto-sizes to fit source + padding and seeds childIds' },
      { name: 'label', usage: 'frame label <ref> "<text>"', summary: 'Update frame label' },
      { name: 'resize', usage: 'frame resize <ref> --w N --h N', summary: 'Resize a frame' },
      { name: 'tint', usage: 'frame tint <ref> <acid|moss|teal|cyan|lilac|plum|rose|rust|amber|spine|neutral>', summary: 'Colour a frame (neutral: no colour)' },
      { name: 'list', usage: 'frame list [--json]', summary: 'List all frames' },
      { name: 'contents', usage: 'frame contents <ref> [--json]', summary: 'List persisted childIds of a frame (reads state, no geometry recompute)' },
      { name: 'fit', usage: 'frame fit <ref> [--padding N]', summary: 'Resize & reposition the frame to wrap its childIds with N px padding (default 40). Run after spawning tasks into a frame.' },
    ],
  },
  {
    group: 'coach',
    summary: 'The study coach: at most one idea a day from your own history, each checked on your data afterwards (Decision 75)',
    subcommands: [
      { name: 'now', usage: 'coach [now] [--json]', summary: "Today's suggestion, the break nudge if it applies, and any running check" },
      { name: 'list', usage: 'coach list [--all] [--json]', summary: 'Suggestions; --all also says why every kind is silent' },
      { name: 'why', usage: 'coach why <id|SC-xx> [--json]', summary: 'What a suggestion rests on: its numbers, window, grades and the commands that print them' },
      { name: 'baselines', usage: 'coach baselines [--json]', summary: 'Your usual values: stretch without a break, blocks a day, hours a week, sleep' },
      { name: 'history', usage: 'coach history [--range N] [--json]', summary: 'What the coach offered, what you did, and whether it helped' },
      { name: 'explain', usage: 'coach explain [topic]', summary: 'Every threshold with its value and its source in the research' },
      { name: 'brief', usage: 'coach brief [--json]', summary: "The assistant's entry: coverage, your usual, suggestions, silent ones and why, checks, rules" },
      { name: 'try', usage: 'coach try <id>', summary: 'Try a suggestion (runs its action; block length starts a four-week experiment)' },
      { name: 'dismiss', usage: 'coach dismiss <id> [--never]', summary: 'Not now, or with --never turn that kind off' },
      { name: 'unmute', usage: 'coach unmute <SC-xx>', summary: 'Turn a kind back on' },
      { name: 'experiment', usage: 'coach experiment start SC-02 --a N --b N | status | stop', summary: 'Alternate two block lengths week by week, then see which gave you more focus' },
      { name: 'rate', usage: 'coach rate hard|okay|good', summary: 'Rate the block that just ended, in one word (the coach checks its ideas with it)' },
      { name: 'nudges', usage: 'coach nudges on|off', summary: 'The break nudge during a long stretch' },
      { name: 'dayoff', usage: 'coach dayoff [YYYY-MM-DD]', summary: 'A day off: the coach stays quiet' },
      { name: 'crunch', usage: 'coach crunch on --until YYYY-MM-DD | off', summary: 'An exam or deadline period: no suggestions about rest or long days' },
      { name: 'onoff', usage: 'coach on|off', summary: 'Turn the coach on or off (it keeps learning quietly)' },
      { name: 'reset', usage: 'coach reset --yes', summary: "Forget the coach's memory (your data stays)" },
    ],
  },
  {
    group: 'health',
    summary: 'Google Health (Fitbit) beside your study sessions: load per session, nights, patterns (Decision 76)',
    subcommands: [
      { name: 'status', usage: 'health status [--fresh|--no-sync] [--json]', summary: 'Connection, device and battery, last sync, days stored' },
      { name: 'setup', usage: 'health setup [--client <file> | --find | --prompt | ai <step>]', summary: 'Use your own Google project (Personal mode: no domain, no 100-user limit). Without a flag: the steps, with links; --prompt: a prompt for your own AI tool; ai <step>: an AI tool reports its progress to the Health window' },
      { name: 'connect', usage: 'health connect [shared|own] [--days N]', summary: 'Sign in with Google (the browser opens) and read the last N days (default 14, max 90)' },
      { name: 'sync', usage: 'health sync [--days N] [--json]', summary: 'Read new data now (also every 15 minutes while the app is open)' },
      { name: 'disconnect', usage: 'health disconnect', summary: 'Sign out; stored data stays until forget' },
      { name: 'brief', usage: 'health brief [--range N | --from D --to D] [--fresh|--no-sync] [--json]', summary: 'One page with everything: status, baseline, last night, findings, loaded sessions, tags. Start here. Syncs first when the data is over 10 minutes old (--fresh always, --no-sync never)' },
      { name: 'now', usage: 'health now [--fresh|--no-sync] [--json]', summary: 'The newest heart rate, when it was, and its effort word' },
      { name: 'hr', usage: 'health hr [--from HH:MM --to HH:MM] [--date D] [--fresh|--no-sync] [--json]', summary: 'Heart rate minute by minute for a stretch of a day' },
      { name: 'server', usage: 'health server [status|on|off] [--json]', summary: 'Your KRNL0 server syncs Google Health, also while this computer is off: status, on (hands it this computer\'s sign-in), off' },
      { name: 'live', usage: 'health live [status|on|off|pick [NAME]] [--json]', summary: 'Live heart rate over Bluetooth while a session runs: how it is (newest bpm), on, off, or pick a watch' },
      { name: 'days', usage: 'health days [--range N | --from D --to D] [--json]', summary: 'One row per day: readiness, sleep, resting heart rate, HRV, focus minutes, mean load' },
      { name: 'explain', usage: 'health explain [metric|topic] [--json]', summary: 'What load, the calm baseline, still minutes, drift, recovery, readiness and findings mean, with their thresholds' },
      { name: 'sessions', usage: 'health sessions [--range N | --from D --to D] [--tag t] [--limit N] [--json]', summary: 'Each study session: load 0-100, bpm over your calm baseline, drift' },
      { name: 'session', usage: 'health session <id> [--json]', summary: 'One session in 5-minute steps (id from health sessions, prefix ok)' },
      { name: 'day', usage: 'health day [YYYY-MM-DD|today|yesterday] [--fresh|--no-sync] [--json]', summary: 'Readiness, sleep, sessions and heart rate per hour for a day' },
      { name: 'nights', usage: 'health nights [--range N] [--json]', summary: 'Readiness per night: HRV against its usual band, resting heart rate, sleep' },
      { name: 'tags', usage: 'health tags [--range N] [--json]', summary: 'Load per tag' },
      { name: 'insights', usage: 'health insights [--range N] [--json]', summary: 'Patterns (tag, time of day, climb point, sleep, readiness, recovery) with n and confidence' },
      { name: 'export', usage: 'health export --out <file.csv> [--range N]', summary: 'Every stored minute with the session it belongs to (the user runs it; refused for assistants)' },
      { name: 'forget', usage: 'health forget --yes', summary: 'Delete the stored health data on this computer' },
      { name: 'demo', usage: 'health demo [--days N] [--seed n]', summary: 'Synthetic data (marked demo) to try it without a watch; not while connected' },
      { name: 'window', usage: 'health window [--view now|today|sleep|patterns|coach] [--range 14|30|90] [--stage lime|dark]', summary: 'The Health window: its view (Coach: what the study coach learned, is trying and offered), range and the device stage colour' },
      { name: 'probe', usage: 'health probe [--date YYYY-MM-DD]', summary: 'Raw Google answers for one UTC day, to check the connection' },
      { name: 'assistant', usage: 'health assistant [allow|deny|reset]', summary: 'May the in-app assistant read your health data? Asked once; only the user can change it (refused when an assistant runs it)' },
    ],
  },
  {
    group: 'analytics',
    summary: 'Analytics reads from board state (headless-capable)',
    subcommands: [
      { name: 'brief', usage: 'analytics brief [--range N | --from D --to D] [--compare] [--json]', summary: 'Start here: focus, tasks, habits, tags, best hours, calendar, data quality and suggestions in one page (Decision 74)' },
      { name: 'days', usage: 'analytics days [range] [--fields a,b] [--limit N] [--offset N] [--json|--csv]', summary: 'One row per day: focus, breaks, sessions, tasks done, plans, habits due and done, event time' },
      { name: 'sessions', usage: 'analytics sessions [range] [--kind work|break|all] [--tag t] [--task ref] [--json|--csv]', summary: 'Each recorded span from the time log: task, tag, length, plan, place in the day, time since a break (default 7 days)' },
      { name: 'tasks', usage: 'analytics tasks [range] [--open|--done] [--json|--csv]', summary: 'Planned vs spent per task, deadlines met, missed or overdue' },
      { name: 'habits', usage: 'analytics habits [range] [--habit ref] [--json]', summary: 'Per habit: due vs done, rate, streak, done by weekday, missed days' },
      { name: 'tags', usage: 'analytics tags [range] [--json]', summary: 'Focus and finished tasks per tag (one tag rule for every read)' },
      { name: 'patterns', usage: 'analytics patterns [range] [--metric focusMin|tasksDone|habitsDone|sessions] [--json]', summary: 'Weekday, hour, weekday x hour and month buckets' },
      { name: 'series', usage: 'analytics series --by day|hour|span [--sources focus,breaks,tasks,plans,habits,events,linked,health] [range] [--fields a,b] [--json|--csv]', summary: 'Rows joined on time across sources, for finding patterns (linked calendars and health only when named)' },
      { name: 'timeline', usage: 'analytics timeline [--date D | --from D --to D] [--sources …] [--json]', summary: 'Everything of up to 7 days in time order: spans, tasks done, plans, events, habit ticks' },
      { name: 'explain', usage: 'analytics explain [metric|join|sources|hypotheses] [--json]', summary: 'What a number means, how it is made, its thresholds and its store' },
      { name: 'show', usage: 'analytics show [--view overview|calendar|patterns|sources|estimates|tags] [--range 7|30|90|365] [--metric taskCount|habitCount|focusMin|sessions] [--json]', summary: 'Show analytics summary for a range' },
      { name: 'set', usage: 'analytics set [--chapter overview|rhythm|time|plans|habits] [--chart week|year|spread|river|log|tasks|days] [--range 7|30|90|365] [--offset N] [--compare on|off] [--emphasis focus|tasks|none] [--view overview|calendar|patterns|insights|estimates|time|sources] [--metric taskCount|habitCount|focusMin|sessions] [--year YYYY]', summary: 'Set the chapter, chart, range, period and Compare of the Analytics window' },
      { name: 'totals', usage: 'analytics totals [--range N] [--json]', summary: 'Show task/habit/focus totals over N days (default 30)' },
      { name: 'streaks', usage: 'analytics streaks [--json]', summary: 'Show habit streak data' },
      { name: 'summary', usage: 'analytics summary [--range N] [--json]', summary: 'Plain-language summary (the text on top of the Overview tab)' },
      { name: 'open', usage: 'analytics open', summary: 'Show the Analytics window (station mode: its panel beside the terminal)' },
      { name: 'close', usage: 'analytics close', summary: 'Hide the Analytics window (station mode panel)' },
      { name: 'toggle', usage: 'analytics toggle', summary: 'Toggle the Analytics window' },
      { name: 'cards', usage: 'analytics cards [--json]', summary: 'List the chart cards and whether each is shown' },
      { name: 'hide', usage: 'analytics hide <card-id>', summary: 'Hide a chart card (same as the settings panel)' },
      { name: 'unhide', usage: 'analytics unhide <card-id>', summary: 'Show a hidden chart card again' },
      { name: 'reset-cards', usage: 'analytics reset-cards', summary: 'Show every chart card again' },
      { name: 'clear-history', usage: 'analytics clear-history --yes', summary: 'Delete every recorded pomo span and the completion ledger (cannot be undone; same as the settings button)' },
    ],
  },
  {
    group: 'log',
    summary: 'EventLog reads (requires open renderer — exit 2 if detached)',
    subcommands: [
      { name: 'tail', usage: 'log tail [--limit N] [--json]', summary: 'Tail the in-memory event ring buffer (200 entries max, cleared on reload). Requires open renderer.' },
      { name: 'stats', usage: 'log stats [--json]', summary: 'Show event log summary stats. Reads in-memory ring buffer (200 entries max, cleared on reload). Requires open renderer.' },
    ],
  },
  {
    group: 'edge',
    summary: 'Manage edges (event → command wires)',
    subcommands: [
      { name: 'add', usage: 'edge add --from <nodeRef:event> --to <nodeRef:command>', summary: 'Create a wired edge (refs accept prefix)' },
      { name: 'remove', usage: 'edge remove <ref>', summary: 'Remove an edge (ref accepts id-prefix)' },
      { name: 'enable', usage: 'edge enable <ref>', summary: 'Enable a disabled edge' },
      { name: 'disable', usage: 'edge disable <ref>', summary: 'Disable an edge without removing it' },
      { name: 'label', usage: 'edge label <ref> [name]', summary: 'Name a connection (shown on the wire); no name clears it' },
      { name: 'list', usage: 'edge list [--json]', summary: 'List all edges' },
    ],
  },
  {
    group: 'node',
    summary: 'Low-level node management — all refs accept id-prefix or unique text',
    subcommands: [
      { name: 'read', usage: 'node read <ref> [--json]', summary: 'Print full state + config + incident edges for one node' },
      { name: 'remove', usage: 'node remove <ref> [--force]', summary: 'Remove a node (cascades for tasks; main windows can never be removed)' },
      { name: 'set-position', usage: 'node set-position <ref> --x N --y N', summary: 'Set node position directly' },
      { name: 'move', usage: 'node move <ref> --to x,y', summary: 'Animate node move (requires renderer)' },
      { name: 'list', usage: 'node list [--kind <k>] [--mother|--child] [--json]', summary: 'List all nodes' },
    ],
  },
  {
    group: 'board',
    summary: 'Your boards: one plan (todos, habits, calendar, timer, analytics) on every board; each board holds its own cards, notes and drawings',
    subcommands: [
      { name: 'show', usage: 'board show [--json]', summary: 'Print board: --json emits bare JSON; default is a human summary' },
      { name: 'summary', usage: 'board summary [--json]', summary: 'One-line counts of nodes + edges' },
      { name: 'stats', usage: 'board stats [--json]', summary: 'Per-kind node counts + per-event edge counts' },
      { name: 'list', usage: 'board list [--json]', summary: 'List your boards (* = the open one) with their cards and other items' },
      { name: 'new', usage: 'board new <name>', summary: 'Create a board and open it (the plan is shared; the board starts with no cards or notes)' },
      { name: 'switch', usage: 'board switch <id|name>', summary: 'Open a board' },
      { name: 'rename', usage: 'board rename <id|name> <new name>', summary: 'Rename a board' },
      { name: 'delete', usage: 'board delete <id|name>', summary: 'Delete a board with its notes, drawings and wires (tasks and habits stay; not the last board)' },
    ],
  },
  {
    group: 'card',
    summary: 'A task or habit card on several boards (each board has its own spot for it)',
    subcommands: [
      { name: 'show', usage: 'card show <task|habit> [board]', summary: 'Show the card on a board too (default: the open board)' },
      { name: 'hide', usage: 'card hide <task|habit> [board]', summary: 'Take the card off a board; it stays on its other boards' },
    ],
  },
  {
    group: 'media',
    summary: 'Video, audio, PDF, embeds and links on the canvas (drop files/links in the app)',
    subcommands: [
      { name: 'add', usage: 'media add <url> [--at x,y]', summary: 'YouTube/Vimeo/SoundCloud/… → embedded player; other URLs → link card' },
      { name: 'list', usage: 'media list [--json]', summary: 'List media nodes' },
      { name: 'resize', usage: 'media resize <id> --w N --h N', summary: 'Resize a media node' },
      { name: 'title', usage: 'media title <id> "<title>"', summary: 'Rename a media card' },
      { name: 'page', usage: 'media page <id> <n>', summary: 'Show page n of a PDF card' },
    ],
  },
  {
    group: 'draw',
    summary: 'Pen tool drawings on the canvas (dock Pen / P to draw; right-click for the tool wheel)',
    subcommands: [
      { name: 'list', usage: 'draw list [--json]', summary: 'List strokes (id, tool, colour, points)' },
      { name: 'delete', usage: 'draw delete <strokeId>', summary: 'Delete one stroke' },
      { name: 'clear', usage: 'draw clear', summary: 'Delete every stroke' },
      { name: 'stroke', usage: 'draw stroke --points "x,y x,y …" [--tool pen|marker|highlighter|arrow] [--color <css>] [--size N]', summary: 'Draw a stroke through the given canvas points (arrow: first → last)' },
    ],
  },
  {
    group: 'canvas',
    summary: 'The boards, by their storage name (same as `board …`; kept for scripts)',
    subcommands: [
      { name: 'list', usage: 'canvas list [--json]', summary: 'List canvases (* = active) with free-node counts' },
      { name: 'add', usage: 'canvas add <name>', summary: 'Create a canvas and switch to it' },
      { name: 'switch', usage: 'canvas switch <id|name>', summary: 'Make a canvas active' },
      { name: 'rename', usage: 'canvas rename <id|name> <new name>', summary: 'Rename a canvas' },
      { name: 'delete', usage: 'canvas delete <id|name>', summary: 'Delete a canvas and its free content (never mother data; not the last one)' },
    ],
  },
  {
    group: 'cal',
    summary: 'Calendar view of cascade-scheduled tasks (ADR 0003/0005)',
    subcommands: [
      { name: 'view', usage: 'cal view <day|week|month|year> [--date YYYY-MM-DD]', summary: 'Switch the Calendar view (year = 12 mini-months with focus heat)' },
      { name: 'search', usage: 'cal search <words> [--json]', summary: 'Find plans and events on the calendar by name (as the Calendar\'s header field does): when each is, and the day to show' },
      { name: 'goto', usage: 'cal goto <words>', summary: 'Move the Calendar to the day of the best match, in the view it is on (as picking a result in the header field)' },
      { name: 'zoom', usage: 'cal zoom <1-6>', summary: 'Week / day view hour height (1 = hourly grid … 6 = 5-minute grid), as the zoom buttons'},
      { name: 'direction', usage: 'cal direction [columns|rows] [--json]', summary: 'How the day and week views lie: columns = days side by side, hours down; rows = days under each other, hours to the right (as the Calendar menu does); alone, says which' },
      { name: 'layers', usage: 'cal layers [recorded|habits|routines|linked|sleep|stages|week-stages on|off] [--json]', summary: 'Show or hide the recorded rail, the habit pills, the routine bands, the events of other calendars, sleep and naps from the watch, and the sleep stages (on the day you look at and the night you point at; week-stages: on every night of a week), as the Calendar menu does' },
      { name: 'lineup', usage: 'cal lineup <task> <task> [...] [--json]', summary: 'Put plans that clash one after another, in start order, from the first (never in the past), as the Fix overlap button on the Calendar' },
      { name: 'show', usage: 'cal show [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--json]', summary: 'List all scheduled task placements, sorted by time' },
      { name: 'link', usage: 'cal link ics <address> [--name "Work"] [--color lilac|amber|teal|rose|moss|sand] | cal link check <address> [--json] | cal link set <calendar> [--name …] [--color …] [--show|--hide]', summary: 'Show another calendar (Google, iCloud, any .ics address) on the Calendar, read-only; check reads an address without adding it; set renames, recolours, shows or hides one' },
      { name: 'link apple', usage: 'cal link apple --user <apple-id-email> --password <app-specific password> [--calendars "Work,Family"] [--no-send]', summary: 'Sign in to iCloud (an app-specific password from account.apple.com, never the Apple ID password): show its calendars and keep a KRNL0 calendar on the iPhone the same both ways' },
      { name: 'link caldav', usage: 'cal link caldav <server> --user <name> --password <password> [--calendars "…"] [--no-send]', summary: 'The same with any CalDAV server (Nextcloud, Fastmail…)' },
      { name: 'link google', usage: 'cal link google [--calendars "…"] [--no-send]', summary: 'Sign in with Google (the browser opens): show its calendars and keep a KRNL0 calendar there the same both ways' },
      { name: 'accounts', usage: 'cal accounts [--json]', summary: 'The calendar accounts signed in on this computer, and what each shows on this board' },
      { name: 'signout', usage: 'cal signout <account email>', summary: 'Forget a signed-in account: its calendars leave the Calendar (nothing in the account is deleted)' },
      { name: 'links', usage: 'cal links [--json]', summary: 'List the other calendars on this board: colour, where from, last check, events' },
      { name: 'unlink', usage: 'cal unlink <calendar>', summary: 'Remove another calendar: its events leave the Calendar, its address is forgotten (the calendar itself is untouched)' },
      { name: 'sync', usage: 'cal sync [<calendar>]', summary: 'Check other calendars now (they are checked every 15 minutes anyway)' },
      { name: 'export', usage: 'cal export [--out <file.ics>]', summary: "Save this board's events and planned tasks as one .ics file (prints it without --out)" },
      { name: 'import', usage: 'cal import <file.ics> [--dry-run] [--json]', summary: "Add a file's events as KRNL0 events (never tasks); --dry-run says what it would add; the same file twice adds nothing" },
    ],
  },
  {
    group: 'clock',
    summary: 'Clock day-selector and wall-clock task view (ADR 0004)',
    subcommands: [
      { name: 'day', usage: 'clock day <YYYY-MM-DD|today|+1|-1>', summary: 'Set the clock selected date (absolute, today, or ±1 day)' },
      { name: 'dial', usage: 'clock dial [on|off]', summary: 'Dial-only view: the clock face as big as the window allows (toggles without an argument)' },
      { name: 'half', usage: 'clock half [am|pm]', summary: 'Which half of the day the dial shows (toggles without an argument)' },
      { name: 'week', usage: 'clock week [on|off]', summary: 'Last 7 days as small clock faces (toggles without an argument)' },
      { name: 'now', usage: 'clock now', summary: 'Show today and the 12-hour half that contains now' },
      { name: 'show', usage: 'clock show [--json]', summary: 'Show scheduled tasks for the clock\'s selected date and view window' },
    ],
  },
  {
    group: 'time',
    summary: 'Durable time log: what you did, when, on what (Decision 35)',
    subcommands: [
      { name: 'log', usage: 'time log --from YYYY-MM-DD --to YYYY-MM-DD [--json]', summary: 'Raw time-log entries logged on those days (spans, plans, completions, corrections)' },
      { name: 'report', usage: 'time report --month YYYY-MM [--by task|tag|day] [--json]', summary: 'Month folded from the log: minutes per task (plan vs actual), per tag (on the days worked) or per day' },
    ],
  },
  {
    group: 'info',
    summary: 'AI-oriented "where am I" snapshot',
    subcommands: [
      { name: 'info', usage: 'info [--json]', summary: 'Counts + mother-node ids + theme + viewport — one call to bootstrap context' },
    ],
  },
  {
    group: 'settings',
    summary: 'Read and set app settings',
    subcommands: [
      { name: 'show', usage: 'settings show [--json]', summary: 'theme + viewport + boardPath + version' },
      { name: 'mode', usage: 'settings mode', summary: 'Show the UI mode (always advanced: Easy mode is retired)' },
      { name: 'clock-seconds', usage: 'settings clock-seconds [tick|sweep]', summary: 'Show or set how the Clock second hand moves: tick (once a second) or sweep (smoothly)' },
      { name: 'grid', usage: 'settings grid [off|cards|all]', summary: 'Show or set Align to grid: cards only, or everything (things you move settle on an invisible grid, never on top of each other)' },
      { name: 'layout', usage: 'settings layout [classic|free|reset]', summary: 'Show or pick the layout, as in the layout menu of the top bar: classic = My layout (yours to arrange, kept as you leave it), free = Free canvas. reset puts My layout back as it came (every window in its first place and size). "mine", "station" and "canvas" work too; Ctrl+Shift+L flips Station and Free' },
      { name: 'station-layout', usage: 'settings station-layout [classic]', summary: 'Show which arrangement the Station uses (My layout, classic; the Grid and Planner presets were retired)' },
    ],
  },
  {
    group: 'finished',
    summary: 'Finished task cards on the canvas (same as Settings → Finished cards)',
    subcommands: [
      { name: 'status', usage: 'finished status', summary: 'When finished cards leave the board, and whether they are shown anyway' },
      { name: 'policy', usage: 'finished <overnight|hour|keep>', summary: 'Leave the board overnight, after 1 hour, or keep them' },
      { name: 'show', usage: 'finished show', summary: 'Show finished cards on the board anyway' },
      { name: 'hide', usage: 'finished hide', summary: 'Hide finished cards again (the policy applies)' },
    ],
  },
  {
    group: 'recap',
    summary: 'Close the day — the day recap, yesterday, last week',
    subcommands: [
      { name: 'today', usage: 'recap [today]', summary: 'Today: tasks done, planned done, recorded time, top streak' },
      { name: 'yesterday', usage: 'recap yesterday', summary: 'The same for yesterday (the morning line)' },
      { name: 'week', usage: 'recap week', summary: 'Last week, Monday to Sunday, and its best day' },
      { name: 'show', usage: 'recap show', summary: 'Open the day recap card in the window' },
    ],
  },
  {
    group: 'sound',
    summary: 'UI sounds — the pack, volume and on/off (same as Settings → Sounds)',
    subcommands: [
      { name: 'status', usage: 'sound status', summary: 'On or off, the pack, the volume (default when no subcommand)' },
      { name: 'list', usage: 'sound list', summary: 'The packs (snd01, zen, crisp) and the moments' },
      { name: 'pack', usage: 'sound pack <snd01|zen|crisp>', summary: 'Choose the sound pack' },
      { name: 'volume', usage: 'sound volume <0-100>', summary: 'Set the UI sound volume' },
      { name: 'voice', usage: 'sound voice <0-100>', summary: 'Set how loud the AI voice speaks (0 = silent)' },
      { name: 'on', usage: 'sound on', summary: 'Turn UI sounds on' },
      { name: 'off', usage: 'sound off', summary: 'Turn UI sounds off' },
      { name: 'play', usage: 'sound play <moment>', summary: 'Play one moment in the current pack (add, done, start, …)' },
    ],
  },
  {
    group: 'radio',
    summary: 'Ambient Radio — the sound mix in the open window',
    subcommands: [
      { name: 'list', usage: 'radio list', summary: 'The presets you can mix (dark, rain, fire, synth, white, brown)' },
      { name: 'status', usage: 'radio status', summary: 'Playing or paused, the layers in the mix, master volume' },
      { name: 'play', usage: 'radio play [<preset>]', summary: 'Play (resume) the mix; with a preset, add that layer to it' },
      { name: 'remove', usage: 'radio remove <preset>', summary: 'Take a layer out of the mix' },
      { name: 'stop', usage: 'radio stop', summary: 'Pause the mix (it is kept for the next play)' },
      { name: 'volume', usage: 'radio volume <0-100>', summary: 'Set the master volume' },
    ],
  },
  {
    group: 'update',
    summary: 'App updates from GitHub Releases (Windows installs on restart; macOS/Linux link the download)',
    subcommands: [
      { name: 'status', usage: 'update status [--json]', summary: 'Current version and update state (default when no subcommand)' },
      { name: 'check', usage: 'update check [--json]', summary: 'Check GitHub now; on Windows a newer version starts downloading' },
      { name: 'install', usage: 'update install', summary: 'Restart into the downloaded update (Windows) or open the download page (macOS/Linux)' },
      { name: 'open', usage: 'update open', summary: 'Open the release page (what\'s new) in the browser' },
      { name: 'skill', usage: 'update skill [--check]', summary: 'Install or update the KRNL0 skill for Claude Code, Codex and other AI tools on this computer (Settings › Updates); --check only says whether there is a newer one' },
    ],
  },
  {
    group: 'sync',
    summary: 'Sync this computer with your own KRNL0 server (same as Settings › Sync)',
    subcommands: [
      { name: 'status', usage: 'sync status [--json]', summary: 'Synced / syncing / offline, the server, last sync (default when no subcommand)' },
      { name: 'connect', usage: 'sync connect <address>', summary: 'Reach a server and show its fingerprint to compare with "krnl0 fingerprint"' },
      { name: 'pair', usage: 'sync pair --password-stdin [--code <2FA>]', summary: 'Pair this computer after the fingerprint matched (password read from stdin)' },
      { name: 'disconnect', usage: 'sync disconnect', summary: 'Stop syncing; the boards on this computer stay' },
      { name: 'retry', usage: 'sync retry', summary: 'Sync everything again now (after "sync paused")' },
      { name: 'history', usage: 'sync history [<board>] [--json]', summary: "The server's last 50 versions of a board (default: the open one)" },
      { name: 'restore', usage: 'sync restore <version> [<board>]', summary: 'Bring a version back as the newest; every device receives it' },
    ],
  },
  {
    group: 'backup',
    summary: 'Copies of the open board on this computer (same as Settings › Backups)',
    subcommands: [
      { name: 'list', usage: 'backup list [--json]', summary: 'Every copy, newest first: made by you, daily, last good, before an update (default)' },
      { name: 'now', usage: 'backup now', summary: 'Copy the board as it is now' },
      { name: 'restore', usage: 'backup restore <id>', summary: 'Load a copy; the board as it is now is kept as a copy first' },
    ],
  },
  {
    group: 'view',
    summary: 'What other apps and screens read from your server (Views API), built from the board on this computer',
    subcommands: [
      { name: 'today', usage: 'view today [--board <name>] [--json]', summary: 'Today: plans, events, timer, habits — exactly what a key for "today" reads' },
      { name: 'week', usage: 'view week [--board <name>] [--json]', summary: 'The seven days from Monday with their plans and events' },
      { name: 'timer', usage: 'view timer [--board <name>] [--json]', summary: 'Only the focus timer' },
    ],
  },
  {
    group: 'service-key',
    summary: 'Read-only keys for other apps and screens (same as Settings › Connected services)',
    subcommands: [
      { name: 'list', usage: 'service-key list [--json]', summary: 'The keys, what each may read, when each was last used (default)' },
      { name: 'add', usage: 'service-key add <name> [--views today,week,timer] [--board <name>]', summary: 'Make a key; it is shown once, with the address to paste' },
      { name: 'remove', usage: 'service-key remove <id>', summary: 'Delete a key: the app using it stops getting data at once' },
    ],
  },
  {
    group: 'mini',
    summary: 'The floating timer: the Timer over other apps while KRNL0 is minimised',
    subcommands: [
      { name: 'status', usage: 'mini status [--json]', summary: 'On or off, showing or hidden, collapsed, and whether a session runs (default)' },
      { name: 'show', usage: 'mini show', summary: 'Show it now, even with KRNL0 open, while a session runs' },
      { name: 'hide', usage: 'mini hide', summary: 'Hide it until KRNL0 is minimised again' },
      { name: 'on', usage: 'mini on', summary: 'Turn the floating timer on' },
      { name: 'off', usage: 'mini off', summary: 'Turn the floating timer off' },
      { name: 'look', usage: 'mini look [dial|capsule|box]', summary: 'How it looks: a round dial (default), a capsule, or the Timer window as a box'},
    ],
  },
  {
    group: 'whatsnew',
    summary: "What's new in this version (the box shown once after a feature update)",
    subcommands: [
      { name: 'print', usage: 'whatsnew [--json]', summary: 'Print the newest release notes (default)' },
      { name: 'show', usage: 'whatsnew show', summary: "Open the What's new box in the KRNL0 window" },
    ],
  },
  {
    group: 'feedback',
    summary: 'Send feedback: a filled-in GitHub issue the user posts themselves',
    subcommands: [
      { name: 'open', usage: 'feedback ["title"] [--kind bug|idea|question|love] [--link]', summary: 'Open Send feedback with the title filled in (or print the GitHub link with --link / without a window)' },
    ],
  },
  {
    group: 'catchup',
    summary: 'Welcome back: what slipped while KRNL0 was closed',
    subcommands: [
      { name: 'print', usage: 'catchup [--json]', summary: 'Tasks past their planned day, each on its own, and habit streaks (default)' },
      { name: 'show', usage: 'catchup show', summary: 'Open the Welcome back dialog in the window, even when nothing slipped' },
    ],
  },
  {
    group: 'share',
    summary: 'Milestone cards: habit streaks and focus sessions, as an image to save or share',
    subcommands: [
      { name: 'list', usage: 'share list [--json]', summary: 'Streaks and focus sessions, and the next milestone of each (default)' },
      { name: 'streak', usage: 'share streak ["habit"]', summary: 'Open the card for a habit streak (longest one when no name is given)' },
      { name: 'sessions', usage: 'share sessions', summary: 'Open the card for your focus sessions' },
    ],
  },
  {
    group: 'app',
    summary: 'The app itself: version, board backups, time away, celebrations, AI tools',
    subcommands: [
      { name: 'status', usage: 'app status [--json]', summary: 'Version, the version it updated from, backups, time away, settings (default)' },
      { name: 'backups', usage: 'app backups [--json]', summary: 'The board copies made before each update, and their folder' },
      { name: 'celebrations', usage: 'app celebrations [on|off]', summary: 'Milestone cards on or off (shows the setting without an argument)' },
      { name: 'ai-tools', usage: 'app ai-tools [on|off]', summary: 'Let AI tools on this computer use KRNL0 through krnl from any folder (on by default; shows the setting without an argument)' },
    ],
  },
  {
    group: 'show',
    summary: 'Highlight something in the KRNL0 window while explaining it (alias: highlight)',
    subcommands: [
      { name: 'target', usage: 'show <plan name|window|day> [--note "<text>"] [--for <sec>]', summary: 'A plan (its card + its place on the Calendar), a window (todo, calendar, pomo, habits, clock, analytics, terminal) or a day (today, tomorrow, YYYY-MM-DD)' },
      { name: 'plan', usage: 'show plan "<name|id>" [--note "<text>"]', summary: 'A plan by name, part of its name, or id' },
      { name: 'node', usage: 'show node <id> [--note "<text>"]', summary: 'Any node on the canvas by id or id prefix' },
      { name: 'day', usage: 'show day <YYYY-MM-DD|today|tomorrow> [--note "<text>"]', summary: 'That day on the Calendar' },
      { name: 'ui', usage: 'show ui "<label|test id>" [--note "<text>"]', summary: 'Any button or part of the screen by its label, tooltip, text or test id' },
      { name: 'clear', usage: 'show clear', summary: 'Remove the highlights' },
    ],
  },
  {
    group: 'tour',
    summary: 'Guided tutorials — one per part of the app',
    subcommands: [
      { name: 'list', usage: 'tour list', summary: 'List the tutorials' },
      { name: 'start', usage: 'tour start <id>', summary: 'Start a tutorial in the KRNL0 window (first-day, welcome, pomo, todo, calendar, clock, habits, analytics, board, boards, terminal)' },
    ],
  },
  {
    group: 'term',
    summary: 'Control the active TerminalNode session',
    subcommands: [
      { name: 'setTitle', usage: 'term setTitle "<title>"', summary: 'Update terminal window title' },
      { name: 'setFontSize', usage: 'term setFontSize <N>', summary: 'Set terminal font size' },
      { name: 'clear', usage: 'term clear', summary: 'Clear the terminal screen' },
      { name: 'claude', usage: 'term claude [--bypass]', summary: 'Show the terminal and start Claude Code in it (--bypass skips permission prompts)' },
      { name: 'setShell', usage: 'term setShell <shell>', summary: 'Choose the shell the terminal starts (e.g. powershell, pwsh, cmd, bash)' },
    ],
  },
  {
    group: 'marquee',
    summary: 'Select by rectangle (requires open renderer)',
    subcommands: [
      { name: '--rect', usage: 'marquee --rect x1,y1,x2,y2 --delete', summary: 'Delete every node on the current canvas whose top-left corner is inside the rectangle (mother windows excepted). --delete is required; one undo brings them all back.' },
    ],
  },
  {
    group: 'viewport',
    summary: 'Canvas viewport control (requires open renderer)',
    subcommands: [
      { name: 'pan', usage: 'viewport pan --dx N --dy N', summary: 'Pan canvas by delta' },
      { name: 'zoom', usage: 'viewport zoom --factor N', summary: 'Zoom canvas by factor' },
      { name: 'show', usage: 'viewport show [--json]', summary: 'Print current viewport (read-only, no renderer required)' },
    ],
  },
  {
    group: 'history',
    summary: 'Undo/redo (requires open renderer)',
    subcommands: [
      { name: 'undo', usage: 'undo', summary: 'Undo last action' },
      { name: 'redo', usage: 'redo', summary: 'Redo last undone action' },
    ],
  },
  {
    group: 'theme',
    summary: 'UI theme',
    subcommands: [
      { name: 'set', usage: 'theme set <light|dark>', summary: 'Switch renderer theme (requires open renderer)' },
      { name: 'show', usage: 'theme show [--json]', summary: 'Read current theme from settings (headless-capable)' },
      { name: 'frames', usage: 'theme frames [--json]', summary: 'List the window frame styles' },
      { name: 'frame', usage: 'theme frame <style>', summary: 'Set the window frame style' },
      { name: 'font', usage: 'theme font <font name|default>', summary: 'Set the app font from the fonts on this computer (default = the app fonts; requires open renderer)' },
      { name: 'accent', usage: 'theme accent <rrggbb|name|reset>', summary: 'Set the accent colour (reset = KRNL0 green; requires open renderer)' },
    ],
  },
  {
    group: 'window',
    summary: 'Show, hide and arrange the main windows in My layout (one or two rows; windows side by side or stacked)',
    subcommands: [
      { name: 'list', usage: 'window list [--json]', summary: 'The layout as a tree (row 31/69 [ column … ]) and each window, shown or hidden' },
      { name: 'show', usage: 'window show <todo|timer|habits|calendar|clock|terminal|analytics|canvas>', summary: 'Show a window where it was before it was hidden' },
      { name: 'hide', usage: 'window hide <name>', summary: 'Hide a window' },
      { name: 'swap', usage: 'window swap <a> <b>', summary: 'Swap the places and sizes of two windows' },
      { name: 'move', usage: 'window move <window> <left|right|top|bottom> <other|screen>', summary: 'Put a window beside another (taking half its place), or along the edge of the screen (full height or width). With another window, the Free canvas follows: beside its column, above it or under it' },
      { name: 'preset', usage: 'window preset <laptop|calendar-first>', summary: 'Use a ready-made layout, as the quick buttons in the layout menu: Laptop (Timer 27 %, Clock 21 %, Todos 52 % on top; the Calendar across the bottom) or Calendar first ("calendar" works too: Clock, Timer, Todos stacked in a 20 % column on the left; the Calendar top to bottom). Reset: krnl settings layout reset' },
      { name: 'size', usage: 'window size <name> [size]', summary: 'Show a window\'s size on the Free canvas, or resize the calendar (it keeps its shape, 540 to 1400 px; this device only)' },
    ],
  },
  {
    group: 'sfx',
    summary: 'UI sounds',
    subcommands: [
      { name: 'play', usage: 'sfx play <clipId>', summary: 'Play one UI sound' },
      { name: 'stop', usage: 'sfx stop', summary: 'Stop sounds that are playing' },
      { name: 'list', usage: 'sfx list', summary: 'List the sound ids' },
    ],
  },
  {
    group: 'help',
    summary: 'Show this help',
    subcommands: [
      { name: 'help', usage: 'help [<group>] [<sub>]', summary: 'Show help for a group or subcommand' },
    ],
  },
];

// ── Help text generation ──────────────────────────────────────────────────

function pad(s: string, len: number): string {
  return s + ' '.repeat(Math.max(0, len - s.length));
}

/** Generate the top-level `krnl help` overview. */
export function generateHelp(version: string): string {
  const lines: string[] = [
    `krnl0 v${version} — canvas CLI`,
    `Usage: krnl <command> [args]`,
    '',
  ];
  for (const spec of CLI_REGISTRY) {
    lines.push(`  ${pad(spec.group, 12)}  ${spec.summary}`);
  }
  lines.push('');
  lines.push(`Run 'krnl help <group>' for subcommand detail.`);
  return lines.join('\n');
}

/** Generate help for a single group. */
export function generateGroupHelp(group: string): string | null {
  const spec = CLI_REGISTRY.find((s) => s.group === group);
  if (!spec) return null;
  const lines: string[] = [`${spec.group} — ${spec.summary}`, ''];
  for (const sub of spec.subcommands) {
    lines.push(`  ${sub.usage}`);
    lines.push(`      ${sub.summary}`);
    lines.push('');
  }
  return lines.join('\n').trimEnd();
}

/** Generate help for a single subcommand. */
export function generateSubHelp(group: string, sub: string): string | null {
  const spec = CLI_REGISTRY.find((s) => s.group === group);
  if (!spec) return null;
  const subSpec = spec.subcommands.find((s) => s.name === sub);
  if (!subSpec) return null;
  return [`Usage: krnl ${subSpec.usage}`, `       ${subSpec.summary}`].join('\n');
}
