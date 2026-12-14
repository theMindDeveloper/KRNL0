// "Let my AI help" for the Google Health setup (health-biometrics F86-F87).
// The person copies one prompt into their own AI tool (Claude Code, Codex, …).
// The AI connects to KRNL0 through `krnl` (Decision 84), reports each step with
// `krnl health setup ai <step>`, and the Health window shows that log live, so
// the person sees their AI is connected and where it is. Pure: the prompt text,
// the step words and the log itself.

import { PERSONAL_PROJECT, SETUP_STEPS } from './setupSteps';

export const AI_STEPS = ['start', 'twostep', 'personal', 'api', 'key', 'connect', 'user', 'done', 'stuck'] as const;
export type AiStep = typeof AI_STEPS[number];
export const isAiStep = (s: unknown): s is AiStep => typeof s === 'string' && (AI_STEPS as readonly string[]).includes(s);

export interface AiLogEntry {
  at: number;
  step: AiStep;
  /** The AI's own name for itself ("Claude Code"), from `--agent` (kept from the first entry). */
  agent?: string;
  /** One short line from the AI ("Waiting for you to type the code from your phone"). */
  note?: string;
}

/** What each step reads as in the window's log. */
export function aiStepWords(e: AiLogEntry): string {
  const who = e.agent ?? 'Your AI';
  switch (e.step) {
    case 'start': return `${who} is connected to KRNL0`;
    case 'twostep': return 'Checking 2-Step Verification';
    case 'personal': return 'Making your personal key';
    case 'api': return 'Turning on the Google Health API';
    case 'key': return 'Handed the key to KRNL0';
    case 'connect': return 'Opened Google’s sign-in';
    case 'user': return 'Waiting for you';
    case 'done': return 'Connected';
    case 'stuck': return 'Needs your help';
  }
}

const MAX_ENTRIES = 40;
const KEEP_MS = 2 * 60 * 60_000;

/** The log of one setup: the newest 40 entries of the last two hours. */
export class AiSetupLog {
  private entries: AiLogEntry[] = [];
  constructor(private readonly now: () => number = Date.now) {}

  add(step: AiStep, opts: { agent?: string | undefined; note?: string | undefined } = {}): AiLogEntry {
    const clean = (s: string | undefined, n: number): string | undefined => {
      const t = s?.replace(/\s+/g, ' ').trim().slice(0, n);
      return t ? t : undefined;
    };
    const agent = clean(opts.agent, 40) ?? this.list().find((e) => e.agent)?.agent;
    const note = clean(opts.note, 200);
    const e: AiLogEntry = { at: this.now(), step, ...(agent ? { agent } : {}), ...(note ? { note } : {}) };
    // a new start begins a new setup
    if (step === 'start') this.entries = [];
    this.entries.push(e);
    if (this.entries.length > MAX_ENTRIES) this.entries = this.entries.slice(-MAX_ENTRIES);
    return e;
  }

  list(): AiLogEntry[] {
    const since = this.now() - KEEP_MS;
    this.entries = this.entries.filter((e) => e.at >= since);
    return [...this.entries];
  }
}

export type AiOs = 'win' | 'mac' | 'linux';

/** How the AI calls KRNL0's stable `krnl` (Decision 84; nothing is on PATH). */
export function krnlPath(os: AiOs): string {
  return os === 'win' ? '~/.krnl0/bin/krnl.cmd  (PowerShell: & "$env:USERPROFILE\\.krnl0\\bin\\krnl.cmd")' : '~/.krnl0/bin/krnl';
}

const link = (id: string): string => SETUP_STEPS.find((s) => s.id === id)?.links[0]?.url ?? '';

/** The prompt the person pastes into their own AI tool. */
export function aiSetupPrompt(os: AiOs): string {
  const k = os === 'win' ? '~/.krnl0/bin/krnl.cmd' : '~/.krnl0/bin/krnl';
  return [
    'Help me connect my Fitbit to KRNL0 (my desktop planner) through Google Health. Work with me one step at a time.',
    '',
    '## Connect to KRNL0 first',
    `KRNL0 is open on this computer. Run its command line by its full path: ${krnlPath(os)}`,
    `1. Run \`${k} info --json\`. If it fails, ask me to open KRNL0 and turn on Settings > AI tools, then try again.`,
    `2. Run \`${k} health setup ai start --agent "<your name, e.g. Claude Code>"\`. My Health window then shows that you are connected.`,
    `3. After every step below, report it the same way: \`${k} health setup ai <step> --note "<one short line>"\`. Steps: twostep, personal, api, key, connect, done. When you wait for me, use \`user\`; when something fails, use \`stuck\`. I watch this log in KRNL0.`,
    `4. Run \`${k} health status\`. If it already says connected, tell me and stop.`,
    '',
    '## Before you start, tell me plainly',
    '- What you will do, and that I do these myself: sign in to Google, type any 2-Step Verification code, tick Google\'s agreement box, and press Allow at the end. Never type my password or a code, and never accept terms for me.',
    '- If you can use my browser or my screen (for example Claude in Chrome or computer use), offer to click through the Google pages for me. Say which page you open and what you are about to press, and stop at every sign-in, code, agreement or Allow screen and hand it to me.',
    '- If you cannot, give me one step at a time with its link and wait for my "done".',
    '',
    '## The steps (Google\'s Personal mode: no website, no domain, no publishing)',
    `1. twostep: My Google account needs 2-Step Verification, or Google Cloud blocks it. Link: ${link('twostep')}. If it is already on, go on.`,
    `2. personal: Open ${link('personal')}. Leave "Create a new project" and "Desktop app" as they are; I tick the agreement; press Create and wait until a client ID and secret show. Then press Download JSON (no button? open Clients on the left and use the download arrow next to the new client). Leave the file in Downloads.`,
    `3. api: Open ${link('api')}. In the project picker at the top choose "${PERSONAL_PROJECT}" (the project step 2 made), then press Enable. "Manage" or "API enabled" means it is already on.`,
    `4. key: Run \`${k} health setup --find\`. It takes the newest client_secret_….json from Downloads. If it was saved elsewhere, ask me where and use \`${k} health setup --client "<path>"\`. Never open, print or copy that file: it holds a secret.`,
    `5. connect: Run \`${k} health connect own\`. My browser opens Google's sign-in: I pick the account, tick every box (heart rate is required) and press Continue.`,
    `6. done: Run \`${k} health status\`. When it says connected, report \`done\` and tell me in one line. Do not read my health data afterwards unless I ask; KRNL0 asks me first.`,
    '',
    '## If something goes wrong',
    '- "Access blocked" or "2-Step Verification required": do step 1 first.',
    '- "Publish app" or "verification" screens: ignore them, Personal mode needs neither.',
    '- Connected but no data: I need to open the Google Health (Fitbit) app on my phone once with the same account, then run `health sync` later.',
    '- Exit code 2 means the KRNL0 window is closed; exit code 3 means it needs my OK. Tell me and wait; do not retry in a loop.',
  ].join('\n');
}
