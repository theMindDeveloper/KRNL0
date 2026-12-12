// The coach service (Decision 75, study-coach F28, F48): the Health window asks
// for the coach's answer over IPC (coach:get). The engine is pure; this is where
// what it says is due gets done once: derived events written to the coach log,
// due commands (an experiment's week, a day's shorter blocks going back) run
// through the same `krnl` path as the terminal. What the window shows is logged
// as "shown" (cooldowns and the day's one count from it). Answers (Try it, Not
// now, the block rating) go through `krnl coach …` (sys:run), the CLI's own path.

import { coachOf, type CoachLogPayload, type CoachMoment, type CoachOutput } from '../../shared/coach';
import { argvOf } from '../../sys/commands/coach';
import { loadCoachInput } from './load';

const MOMENTS: readonly CoachMoment[] = ['open', 'block-end', 'idle', 'in-block', 'task-length'];
/** Kinds that do not use the day's one (F18): the break nudge and the inline planning offer. */
const EXEMPT = new Set(['SC-03', 'SC-12']);

interface LiveIn { start: number; label: string; tag: string | null }
function liveOf(v: unknown): LiveIn | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o['start'] !== 'number' || !Number.isFinite(o['start'])) return null;
  return { start: o['start'], label: typeof o['label'] === 'string' ? o['label'].slice(0, 200) : '', tag: typeof o['tag'] === 'string' ? o['tag'] : null };
}

export interface CoachServiceDeps {
  boardPath: () => string;
  runSys: (argv: string[]) => Promise<{ ok: boolean; message: string }>;
  now?: () => number;
  /** study-coach F31: the running session's effort as Health last scored it (load, minutes old), or null. */
  liveEffort?: () => { load: number; ageMin: number } | null;
}

/** One at a time: the window's answer and the main-process timer never do the same due work twice. */
let busy: Promise<unknown> = Promise.resolve();
function serial<T>(job: () => Promise<T>): Promise<T> {
  const next = busy.then(job, job);
  busy = next.catch(() => undefined);
  return next;
}

/**
 * What is due, done: derived events logged, due commands run through `krnl`
 * (an experiment's week, a day's shorter blocks going back). A command's
 * `onDone` is logged only when it worked, so a failure is tried again.
 */
async function doDue(deps: CoachServiceDeps, out: CoachOutput, logs: CoachLogPayload[]): Promise<void> {
  for (const d of out.due) {
    if (d.type === 'log') { logs.push(d.event); continue; }
    const r = await deps.runSys(argvOf(d.command)).catch(() => ({ ok: false, message: '' }));
    if (r.ok && d.onDone) logs.push(d.onDone);
  }
}

/**
 * Audit: the coach's own timer changes (SC-20's revert, SC-02's weekly
 * switch) are done by the main process on a timer, whether or not a window
 * asks (the Health window is hidden by default). Nothing is shown here.
 */
export function coachDueNow(deps: CoachServiceDeps): Promise<void> {
  return serial(async () => {
    const now = deps.now?.() ?? Date.now();
    const { input, store } = loadCoachInput(deps.boardPath(), { now });
    const out = coachOf(input);
    if (out.demo) return;
    const logs: CoachLogPayload[] = [];
    await doDue(deps, out, logs);
    store.append(logs, now);
  });
}

/** One answer for the window: compute, do what is due, log what is shown. */
export function coachForWindow(deps: CoachServiceDeps, momentIn: unknown, liveIn: unknown): Promise<CoachOutput> {
  return serial(async () => {
    const now = deps.now?.() ?? Date.now();
    const live = liveOf(liveIn);
    const moment: CoachMoment = MOMENTS.includes(momentIn as CoachMoment) ? (momentIn as CoachMoment) : live ? 'in-block' : 'open';
    const { input, store } = loadCoachInput(deps.boardPath(), { now, moment });
    if (live) {
      input.running = live;
      // F31 (audit): the effort of the session running now, from Health's own score of it
      if (input.health === 'user') input.liveEffort = deps.liveEffort?.() ?? null;
    }
    const out = coachOf(input);
    if (!out.demo) {
      const logs: CoachLogPayload[] = [];
      await doDue(deps, out, logs);
      for (const s of out.suggestions) logs.push({ type: 'shown', suggestionId: s.id, kind: s.kind, subject: s.subject, usesHealth: s.usesHealth, text: s.headline, proactive: !EXEMPT.has(s.kind) });
      store.append(logs, now);
    }
    return { ...out, due: [] };
  });
}

