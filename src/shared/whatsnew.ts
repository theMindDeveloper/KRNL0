// What's new after an update (launch-experience.md F5–F9).
//
// The notes ship inside the app, keyed by major.minor, so they work offline
// and always match the installed version. Every feature release adds one
// entry at the top of RELEASES in its release PR. Patch releases need none:
// they only get the small "Updated to x.y.z" notice.

import { minorOf } from './appState';

export type WhatsNewArt = 'mini' | 'menubar' | 'feedback' | 'streak' | 'sessions' | 'guide' | 'board' | 'boards' | 'windows' | 'cards' | 'sync' | 'phone' | 'update' | 'calendar' | 'events' | 'move' | 'calendars' | 'bothways' | 'phonetoday' | 'dragadd' | 'names' | 'accent' | 'layout' | 'clockdrop' | 'calmcanvas' | 'eink' | 'services' | 'health' | 'chapters' | 'oneplan';
/** What "Show me" does for a highlight. */
export type WhatsNewAction = 'pomo' | 'feedback' | 'settings' | 'tour' | 'none';

export interface WhatsNewItem {
  /** Short line in the 01–03 list. */
  label: string;
  /** Small caps line over the picture. */
  kicker: string;
  caption: string;
  /** Headline; "\n" breaks the line. */
  title: string;
  body: string;
  art: WhatsNewArt;
  action: WhatsNewAction;
  /** With action 'tour': which tour "Show me" starts (default: the first-day tour). */
  tour?: string;
}

export interface WhatsNewRelease {
  /** "0.11" — matched against the running version's major.minor. */
  minor: string;
  /** Release date, "6 Nov 2026". */
  date: string;
  /** One line for Settings › Recent versions. */
  summary: string;
  /** Three highlights at most (F6). */
  items: WhatsNewItem[];
  /** Smaller changes, listed in the CLI and the full notes. */
  more: string[];
}

export const RELEASES: readonly WhatsNewRelease[] = [
  {
    // 0.21: Health and the study coach (Decisions 74-77), Analytics chapters (78), My layout (79),
    // one plan many boards (80). Notes approved by the owner 2026-12-13; own pictures (health, chapters, oneplan) drawn the same day.
    minor: '0.21',
    date: 'Dec 2026',
    summary: 'Your heart rate beside your work, a study coach, Analytics in chapters, your own layout',
    items: [
      {
        label: 'Your body while you work',
        kicker: 'New · Health',
        caption: 'Your heart rate next to every session.',
        title: 'Your body\nwhile you work.',
        body: 'Connect your Fitbit Air, or any Fitbit on Google Health, and KRNL0 puts your heart rate next to your work sessions. Now follows the session you are in, Today shows how hard the day was on you, Patterns finds your calmest hours, and the coach offers at most one idea a day and checks whether it helped.',
        art: 'health',
        action: 'tour',
        tour: 'health',
      },
      {
        label: 'Analytics in chapters',
        kicker: 'New · Analytics',
        caption: 'Four cards a chapter, each with its whole story.',
        title: 'Analytics\nin chapters.',
        body: 'Analytics reads in five chapters, each opening with four coloured cards. Open a card for its whole story, and point at any chart for the exact value.',
        art: 'chapters',
        action: 'tour',
        tour: 'analytics',
      },
      {
        label: 'Your layout, one plan',
        kicker: 'New · My layout and boards',
        caption: 'Arrange your windows; every board shares one plan.',
        title: 'Your layout,\none plan.',
        body: 'Arrange your windows in one or two rows with the layout maker, or pick a preset. And your plan is now one: every board shows the same calendar, tasks and analytics, and holds only what you put on it.',
        art: 'oneplan',
        action: 'tour',
        tour: 'layout',
      },
    ],
    more: [
      'Claude Code, Codex and other AI tools on your computer can use KRNL0 from any folder (Settings › AI tools).',
      'Live heart rate over Bluetooth while a session runs.',
      'With your own KRNL0 server, Health reaches your other computers and your phone; your server can keep reading your watch while your computer is off.',
      'Health on the phone is under More, and in the side rail on the iPad.',
      'A small card while KRNL0 starts, and a new app icon.',
      'The assistant lives beside the zoom controls in a calm bubble.',
      'Every popup, menu and picker follows your theme and stays with its window when you zoom.',
      'Day moments have painted pictures.',
      'Smoother zoom, pan and window drag; the wheel zooms the canvas over Habits and the Terminal.',
      'Forget reaches every copy: your server, its backups and your other devices.',
      'Commands: krnl health status, sync, brief, sessions, day and more.',
    ],
  },
  {
    // 0.20: data safety (Decision 71), Backups, a smoother canvas. Pictures reuse earlier plates until the owner approves new art.
    minor: '0.20',
    date: 'Dec 2026',
    summary: 'Your board survives a power cut, backups you can see, a smoother canvas',
    items: [
      {
        label: 'Your board survives anything',
        kicker: 'New · saves and sync',
        caption: 'A power cut can no longer empty your board.',
        title: 'Your board\nsurvives anything.',
        body: 'Every save now reaches the disk before it replaces the old one. If a board file is ever damaged, KRNL0 opens your newest good copy instead of a fresh board. And one broken computer can no longer empty your phone or your other computers: your KRNL0 server keeps its board, and its last 50 versions.',
        art: 'sync',
        action: 'none',
      },
      {
        label: 'Backups you can see',
        kicker: 'New · Settings › Backups',
        caption: 'Every copy of your board, one hold away.',
        title: 'Backups you\ncan see.',
        body: 'Settings › Backups lists every copy of your board: one while you work, one a day, one before every update, and the ones you make with Back up now. Hold to load one, and the board as it is now is kept as a copy first. With your server, its last versions are there too.',
        art: 'update',
        action: 'tour',
        tour: 'backups',
      },
      {
        label: 'A smoother canvas',
        kicker: 'Faster · the canvas',
        caption: 'Less work on every frame you pan or zoom.',
        title: 'A smoother\ncanvas.',
        body: 'Zooming, panning and dragging windows do far less work on every frame, and nothing repaints on its own while the canvas sits still. You feel it most on fast screens.',
        art: 'calmcanvas',
        action: 'none',
      },
    ],
    more: [
      'Right-click a plan (Calendar or Clock) or an event (Calendar) to give it one of ten colours.',
      'Point at the red now line to start a new plan or event exactly at now.',
      'In My layout the canvas has a grip like every window: drag it to change places.',
      'The minimap shows your windows again.',
      'Past events leave the board like finished tasks and fold into Past in the Events list.',
      'The Clock has new hands, and Settings › Clock lets the second hand tick or sweep.',
      'Settings › Appearance › Font: any font on your computer for the words in KRNL0.',
      'No blur anywhere: panels are solid and stay sharp.',
      'Accent colour: click your colour to pick any colour from a full picker.',
      'Connected services is a plain list: one row per key, no preview.',
      'The day and week recaps, the good-morning card and the milestone card are redesigned.',
      'The Timer\'s digits shrink to fit a short window instead of being cut off.',
      'Commands: krnl backup list, now and restore; krnl sync history and restore.',
    ],
  },
  {
    // 0.19: the Views API (Decision 69) with the frame fix; pictures in the 0.18 style.
    minor: '0.19',
    date: 'Dec 2026',
    summary: 'Your day on an e-ink screen, keys for other apps, frames as outlines everywhere',
    items: [
      {
        label: 'Your day on an e-ink screen',
        kicker: 'New · KRNL0 server',
        caption: 'Today, on the screen in your hall.',
        title: 'Your day on\nan e-ink screen.',
        body: 'Your KRNL0 server can now show your day to an e-ink screen like TRMNL: what you are focusing on or what comes next, the calendar, your to-dos and habits. The screen only reads; it never changes your board. The ready-made template and its setup are at github.com/theMindDeveloper/krnl0-trmnl.',
        art: 'eink',
        action: 'none',
      },
      {
        label: 'One key per app',
        kicker: 'New · Settings › Connected services',
        caption: 'Make a key, see what it reads, delete it any time.',
        title: 'One key\nper app.',
        body: 'Settings › Connected services gives each screen or app its own read-only key: Home Assistant, a script, or a friend\'s own screen backend. You choose what it may read, see when it last read it, and a deleted key stops working at once. It shows when KRNL0 syncs with your server.',
        art: 'services',
        action: 'tour',
        tour: 'services',
      },
    ],
    more: [
      'Frames on the canvas are just an outline in every style, Pro included.',
      'A finished break no longer shows as a break on other screens.',
      'Commands: krnl view today shows exactly what a screen reads; krnl service-key list, add and remove.',
    ],
  },
  {
    // Designed on the canvas "KRNL0 0.18 · What's new" (approved by the owner, 2026-12-03).
    minor: '0.18',
    date: 'Dec 2026',
    summary: 'Arrange My layout any way, drop plans on the Clock, a calmer canvas',
    items: [
      {
        label: 'Your layout, any way',
        kicker: 'New · My layout',
        caption: 'Drag a window to an edge, or swap two.',
        title: 'Your layout,\nany way.',
        body: 'Drag a window by its grip onto another: near its edge it sits beside it, in its middle the two swap, at the edge of the screen it runs the full height. A see-through box shows where it lands. You now start with your Calendar from top to bottom and the Clock, Timer and Todos beside it.',
        art: 'layout',
        action: 'none',
      },
      {
        label: 'Drop plans on the Clock',
        kicker: 'New · Clock',
        caption: 'Plans and events land on the dial.',
        title: 'Drop plans\non the Clock.',
        body: 'Drag a plan from your Todos, a card, or an event onto the Clock, and it lands at the time under your pointer, the same as on the Calendar.',
        art: 'clockdrop',
        action: 'none',
      },
      {
        label: 'A calmer canvas',
        kicker: 'Better · Canvas',
        caption: 'Lines show what belongs together.',
        title: 'A calmer\ncanvas.',
        body: 'Connections are now simple lines: they show how things belong together and never move or schedule anything. Frames are clean outlines. Adding a task keeps your view where it is, and panning with the middle button never scrolls the Calendar.',
        art: 'calmcanvas',
        action: 'none',
      },
    ],
    more: [
      'My layout: move a window with the keyboard too. Tab to its grip, Enter, then Tab and the arrow keys.',
      'A window you hide comes back where it was, at the same size.',
      'A new board, and Reset, open the Calendar zoomed in on your day.',
      'A board opened in the browser, or on a new computer, starts on the new layout.',
      'The Away card fits the Timer window again, buttons and all.',
      'The AI orb takes on your accent colour.',
      'Add next task no longer gives the new card a time.',
      'Commands: krnl window move puts a window beside another; krnl window list shows your layout.',
    ],
  },
  {
    // Designed on the canvas "KRNL0 0.17 · What's new" (approved by the owner, 2026-11-25).
    minor: '0.17',
    date: 'Nov 2026',
    summary: 'Drag to add your time, name any time you spent, your own colour',
    items: [
      {
        label: 'Drag to add your time',
        kicker: 'New · Calendar and Clock',
        caption: 'Drag across empty time, then say what it is.',
        title: 'Drag to add\nyour time.',
        body: 'Drag across empty hours on the Calendar, or round the Clock. Time that has passed asks what it was and logs it. Time ahead becomes a task, an event or something that repeats. It lands on the edge of the block next to it and can run past midnight.',
        art: 'dragadd',
        action: 'tour',
        tour: 'calendar',
      },
      {
        label: 'Name any time you spent',
        kicker: 'New · What was it?',
        caption: 'Any name, not only a task. Your names come back.',
        title: 'Name any time\nyou spent.',
        body: 'A game, a call, a walk: past time takes any name, not only a task. Names you used come back as you type, even from their first letters, and the kind pill files the time under Play, Study or a kind you make. In Analytics, merge two names and their time adds up.',
        art: 'names',
        action: 'tour',
        tour: 'pomo',
      },
      {
        label: 'Your colour, a smoother canvas',
        kicker: 'New · Settings › Appearance',
        caption: 'Pick a colour, or type your own.',
        title: 'Your colour,\na smoother canvas.',
        body: 'Settings › Appearance › Accent colour: pick one of eight, or type your own. KRNL0 keeps it readable. The canvas moves more smoothly too: no lag when you start to pan, and sharp text while you zoom.',
        art: 'accent',
        action: 'settings',
      },
    ],
    more: [
      'One mode: Easy mode is gone, everyone gets the whole of KRNL0. If you used Easy, your timer stays a stopwatch.',
      'The Clock: a drag carries on round the dial into the other half of the day, or into tomorrow.',
      'Drags move in 5-minute steps and catch on the time now. A drag that starts in the past stops at now.',
      'The Calendar has calmer hour rows and less room on top; the Google note can be hidden.',
      'A new card never lands on a window or on top of another card.',
      'Analytics: merge two names into one, and all their time moves with it.',
      'Commands: krnl pomo add --text, krnl time rename, krnl theme accent.',
    ],
  },
  {
    // Designed on the canvas "KRNL0 0.16 · What's new" (approved by the owner, 2026-11-23).
    minor: '0.16',
    date: 'Nov 2026',
    summary: 'Your Google and iCloud calendars beside your plans, your plans on your phone',
    items: [
      {
        label: 'Your Google and iPhone calendars',
        kicker: 'New · Calendars',
        caption: 'Google and iCloud, beside your plans.',
        title: 'Your other calendars,\nright here.',
        body: 'Sign in with Google or Apple (iCloud) once, in Calendar › Add your calendars. Their events sit on your Calendar next to your plans, outlined so you can tell them apart. KRNL0 never changes them.',
        art: 'calendars',
        action: 'tour',
        tour: 'calendars',
      },
      {
        label: 'Your plans on your phone',
        kicker: 'New · Both ways',
        caption: 'A KRNL0 calendar on your phone, kept in step.',
        title: 'Your plans,\non your phone.',
        body: 'Leave “Put KRNL0 on your Google too” on when you sign in: your events and planned tasks go to a calendar called KRNL0 there. Move or delete one on your phone and KRNL0 follows. Works with Google and iCloud.',
        art: 'bothways',
        action: 'tour',
        tour: 'calendars',
      },
      {
        label: 'Today on one phone screen',
        kicker: 'New · Phone',
        caption: 'The clock, your day and one timer.',
        title: 'Today fits\none screen.',
        body: 'On your phone, Today shows the date, your day on the clock and one timer, with no scrolling. Your todos have their own tab; Insights and Canvas are under More.',
        art: 'phonetoday',
        action: 'none',
      },
    ],
    more: [
      'Add a calendar link or bring in an .ics file; save your plans as one for any other calendar app.',
      'A new tour, “Your other calendars”, in Help › Tutorials.',
      'Commands: krnl cal link, links, sync, import, export, accounts, signout.',
      'The top bar stays still on Saved and Synced, and folds neatly when the window is narrow.',
      'What\'s new fits a phone screen, with Done always in reach.',
      'After signing in with Google, the browser shows a KRNL0 page, not a blank one.',
      'What KRNL0 does with your calendars, in plain words: krnl0.com/privacy.html',
    ],
  },
  {
    // Designed on the canvas "KRNL0 0.15 · What's new and tours", Direction A
    // (picked by the owner, 2026-11-22).
    minor: '0.15',
    date: 'Nov 2026',
    summary: 'A Calendar you can read, events that happen once, one way to move',
    items: [
      {
        label: 'A Calendar you can read',
        kicker: 'New · Calendar',
        caption: 'Whole names, times and rooms. The day fits the window.',
        title: 'A Calendar\nyou can read.',
        body: 'Events and plans are calm cards with their whole name, time and room, and the day fits the window. Pinch, Ctrl + wheel or drag the hour numbers to zoom in. Click anything for its card; right-click to change it.',
        art: 'calendar',
        action: 'tour',
        tour: 'calendar',
      },
      {
        label: 'Events that happen once',
        kicker: 'New · Events',
        caption: 'Type it the way you say it.',
        title: 'Events that\nhappen once.',
        body: 'A dentist, an exam, a train: type it into the Calendar\'s field, like "Dentist fri 15:00", and it is there. Leave out the time to pick Once or Repeats yourself. Plans still come from your Todo: drag them onto a time.',
        art: 'events',
        action: 'tour',
        tour: 'routines',
      },
      {
        label: 'Move anything onto the Calendar',
        kicker: 'New · One way to move',
        caption: 'The exact time shows while you carry it.',
        title: 'Pick it up,\nput it anywhere.',
        body: 'Todo rows, cards on the board, habits and events all move the same way. A line shows the exact time while you carry it, the Clock follows along, and nothing jumps when you let go.',
        art: 'move',
        action: 'tour',
        tour: 'calendar',
      },
    ],
    more: [
      'Your day on your phone: Today lists it in order, with Focus on what\'s next.',
      'The layout menu: My layout (with Reset) or the Free canvas. Each computer keeps its own.',
      'Lines between cards only show an order now; they never move times. Add next plans the new one right after.',
      'Click for a card, right-click to change it. One card or menu at a time.',
      'Blocks and cards show what they are in the corner: plan, event, repeating event or habit.',
      'The Clock\'s dial fills its window.',
      'Analytics in plain words, with lists and bars.',
      'Show on an event card goes straight to the event.',
      'The radio in the app\'s own window style.',
      'Commands: krnl event add --on, krnl settings layout, krnl window size.',
    ],
  },
  {
    minor: '0.14',
    date: 'Nov 2026',
    summary: 'Your server updates in one click, and installs with one command',
    items: [
      {
        label: 'Your server, up to date in one click',
        kicker: 'New · Server updates',
        caption: 'When your server has a new version, the saved badge says so.',
        title: 'Your server,\nup to date in one click.',
        body: 'When your KRNL0 server has a new version, a small dot appears on the saved badge. Click Update server and type your password: it makes a backup, checks that the release is the real one, restarts, and goes back by itself if anything fails. Or let it update itself at night.',
        art: 'update',
        action: 'tour',
        tour: 'sync',
      },
    ],
    more: [
      'Docker in one command, on Linux, Mac and Windows, with the updater included. A server started with docker run moves over with its data.',
      'Settings › Updates shows your server: its version, how it updates, and the night switch.',
      'The website one version behind keeps everything a newer KRNL0 added, and a window it does not know yet shows as a quiet card.',
      'Each KRNL0 release now prepares the matching server release by itself.',
      'Command: krnl sync server.',
    ],
  },
  {
    minor: '0.13',
    date: 'Nov 2026',
    summary: 'Your board on every device through your own server, and on your phone',
    items: [
      {
        label: 'Your board on every device',
        kicker: 'New · Your own server',
        caption: 'Every computer you connect keeps the same boards, plans, habits and time.',
        title: 'Your board,\non every device.',
        body: 'Run your own KRNL0 server at home and connect it from the saved badge in the top bar. Every computer you connect keeps the same boards, plans, habits and time. Offline too: changes wait and go when the server is back. Nothing passes through anyone else.',
        art: 'sync',
        action: 'tour',
        tour: 'sync',
      },
      {
        label: 'Open it on your phone',
        kicker: 'New · In the browser',
        caption: 'Today, the timer, calendar, habits and canvas, laid out for a phone.',
        title: 'Open it on\nyour phone.',
        body: 'Your server also serves KRNL0 to your phone and your iPad: Today with the timer, your plans and habits, the calendar, insights and the canvas, laid out for the screen in your hand. Hold a finger on a plan for its menu. The terminal and the AI stay in this app.',
        art: 'phone',
        action: 'none',
      },
    ],
    more: [
      'The saved badge in the top bar now also tells sync: saved · synced, syncing, saved · offline.',
      'Connecting checks the server’s fingerprint, and the key stays in your system’s keychain.',
      'Edits made on two devices at the same moment are both kept.',
      'Pictures and files sync too.',
      'A tutorial: Help › Tutorials › Saved and synced.',
      'Commands: krnl sync status / connect / disconnect / retry.',
    ],
  },
  {
    minor: '0.12',
    date: 'Nov 2026',
    summary: 'Separate boards, one look for every window, plan cards you can read',
    items: [
      {
        label: 'One board per project',
        kicker: 'New · Separate boards',
        caption: 'Each board has its own todos, habits, calendar, timer history and analytics.',
        title: 'One board\nper project.',
        body: 'Make a board for uni, one for work, one for home. Each has its own todos, habits, calendar, timer history and analytics. Your old canvases became boards by themselves; nothing was deleted.',
        art: 'boards',
        action: 'tour',
        tour: 'boards',
      },
      {
        label: 'One look for every window',
        kicker: 'Redesigned · Every window',
        caption: 'The same header, the same view switch, the same buttons.',
        title: 'The same place,\nin every window.',
        body: 'Every window now has the same header, the same view switch and the same buttons, in normal letters you can read. The Timer got one calm face and a clock of its own. Two styles to choose from, Paper and Pro, in Settings.',
        art: 'windows',
        action: 'settings',
      },
      {
        label: 'Plan cards you can read',
        kicker: 'Redesigned · Cards',
        caption: 'A plan, a habit, an event and logged time use one kind of card.',
        title: 'A day, a time,\na deadline. One card.',
        body: 'Adding a plan, a habit or an event uses one kind of card: a short list you read from top to bottom. Pick the day with one press, add a time or a deadline if it has one. Click away and it is kept.',
        art: 'cards',
        action: 'none',
      },
    ],
    more: [
      'Two styles, Paper and Pro, chosen in Settings. The style picker left the board.',
      'Two volumes in Settings › Sounds: app sounds and the AI voice, each with its own slider.',
      'One timer at a time across boards. If it is still running in another board, a note in the top bar takes you back to it.',
      'Reminders reach you from every board, with the board’s name.',
      'Narrow windows keep their full name; the views get tighter instead of running over the edge.',
      'The Calendar week wraps long names, and the Year view fills its window.',
      'The Timer has one face, a clock font of its own, and its settings as a list.',
      'Connectors only on task cards. Notes, images and frames have none.',
      'A plan card keeps your change when you click elsewhere.',
      'A voiced tutorial for boards (the orb’s menu, Advanced). All older tours match the new look.',
      'Safer storage: a board switch that fails is undone, and every board gets a safety copy before an update.',
      'Commands: krnl board list / new / switch / rename / delete, and krnl sound voice.',
    ],
  },
  {
    minor: '0.11',
    date: 'Nov 2026',
    summary: 'Easy mode and a voiced guide, plans, habits and events on one board, a floating timer',
    items: [
      {
        label: 'Easy mode, and a guide',
        kicker: 'New · Easy mode and voiced tours',
        caption: 'Plan it, do it, see how it went. A spoken tour shows you every part.',
        title: 'Start simple.\nWe’ll show you around.',
        body: 'KRNL0 starts in Easy mode: plan your day, record what you do, see how it went. A guide walks you through your first day out loud, and every window has its own short tour. Advanced is one switch away.',
        art: 'guide',
        action: 'tour',
      },
      {
        label: 'Your week on one board',
        kicker: 'New · When, deadlines, board cards',
        caption: 'Habits and repeating events get cards next to your plans.',
        title: 'Plans, habits and\nevents, together.',
        body: 'Give a plan a day and a time, or just a day, and a deadline if it has one. Classes and shifts repeat on the Calendar by themselves. Habits and events get cards: tick today’s square, skip a class, or Show anything on the Calendar.',
        art: 'board',
        action: 'none',
      },
      {
        label: 'A timer that floats',
        kicker: 'New · floating timer and taskbar',
        caption: 'Minimise KRNL0 while the timer runs: it stays above your other windows.',
        title: 'Your timer, now on\ntop of everything.',
        body: 'A small timer floats over whatever you work in, and the time left shows on the taskbar (Windows) or next to the clock (Mac). Pause, take a break or stop from either.',
        art: 'mini',
        action: 'pomo',
      },
    ],
    more: [
      'Tours for every window, voiced, in Easy and Advanced (the orb’s menu). The first one starts on its own the first time you open KRNL0.',
      'Ask the orb anything: it answers with Claude Code (when it is installed) and can change your board for you.',
      'Show: one click lights up a plan on the board and on the Calendar.',
      'The Calendar: double-click empty hours or press + to add a plan or a repeating class or shift, an ANY TIME strip for plans with a day but no time, deadlines as flags.',
      'Habits: times a week, a daily goal (8 glasses), rest days that keep a streak, Week / Month / Year views, and archive.',
      'Plans: Won’t do for things you drop, and in Advanced a reminder before a plan starts (even with the window closed).',
      'Quick add: type “Gym tomorrow 18:00 1h”, “Pay rent fri” or “Meeting 14:00-15:30” and it lands on the right day and time.',
      'Close the day: in the evening, one card with what you did today.',
      'Night shifts: a repeating event can run past midnight.',
      'Sounds: three sound packs for ticks and the timer, with volume and an off switch (Settings › Sounds).',
      'The floating timer comes in three looks (Dial, Capsule, Box), and the Pomo has a Minimal face.',
      'Align to grid (Settings › Canvas): what you move settles into a neat spot, never on top of something. Cards only, or everything.',
      'Station: a divider you let go near the line above or below clicks onto it.',
      'A new board tour: notes, sticky notes, Show, the habit and event cards, Align to grid.',
      'Send feedback from the app (Help › Send feedback): a filled-in GitHub issue, nothing sent until you post it.',
      'Welcome back: after two or more days away, a short list of what slipped, with one-click fixes.',
      'Milestone cards for streaks and focus sessions, with a Celebrations switch in Settings.',
      'A copy of your board is saved before every update (Settings › Updates › Board backups).',
      'Easier to read: larger labels, stronger contrast, line icons, and button text that never spills out.',
      'Fixed: new wires snapping onto hidden cards; a tour’s highlight jumping to another task when the board moved.',
    ],
  },
  {
    minor: '0.10',
    date: '5 Nov 2026',
    summary: 'updates arrive by themselves',
    items: [],
    more: ['Windows installs download in the background and install when you quit.'],
  },
];

/** The notes for this version's major.minor, if any. */
export function notesFor(version: string): WhatsNewRelease | null {
  const minor = minorOf(version);
  return RELEASES.find((r) => r.minor === minor && r.items.length > 0) ?? null;
}

/** The newest notes that have highlights (Help › What's new, `krnl whatsnew`). */
export function latestNotes(): WhatsNewRelease | null {
  return RELEASES.find((r) => r.items.length > 0) ?? null;
}

/** Should the dialog open on this launch? Once per feature release (F5). */
export function shouldShowWhatsNew(args: { kind: string; version: string; seen: string | null }): boolean {
  if (args.kind !== 'feature') return false;
  const notes = notesFor(args.version);
  return notes !== null && args.seen !== notes.minor;
}

/** Plain text for the terminal. */
export function describeWhatsNew(r: WhatsNewRelease): string {
  const lines = [`What's new in KRNL0 ${r.minor} · ${r.date}`, ''];
  r.items.forEach((it, i) => {
    lines.push(`${String(i + 1).padStart(2, '0')}  ${it.label}`);
    lines.push(`    ${it.body}`);
  });
  if (r.more.length > 0) {
    lines.push('', 'Also:');
    for (const m of r.more) lines.push(`  · ${m}`);
  }
  return lines.join('\n');
}
