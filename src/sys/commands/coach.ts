// `krnl coach …` (study-coach F32 to F34, Decision 75). Reads work from files
// alone; a read never writes (an assistant reading does not use up a
// suggestion, F28). Answers (try, dismiss, unmute, …) append to the coach log.
// Every read takes --json and prints the krnl.read/1 envelope (analytics-cli §2.3).

import type { SysResult } from '../SysFacade';
import { loadCoachInput, type CoachLoadOpts } from '../../main/coach/load';
import { CoachStore, coachDirOf } from '../../main/coach/store';
import {
  baselinesText, briefText, coachOf, coachText, explainText, foldCoachLog, HEALTH_WITHHELD_NOTE, isCoachKind, listText, whyText,
  type CoachLogPayload, type CoachMoment, type CoachOutput, type CoachSuggestion,
} from '../../shared/coach';
import { seeded } from '../../shared/coach/stats';
import { envelope } from '../../shared/insight/envelope';
import { addDaysYMD, isValidYMD, localYMD } from '../../shared/ymd';
import { dayStartOf } from '../../shared/coach/days';

import { askedUserReply } from '../../shared/health/port';
import { HealthStore, healthDirOf } from '../../main/health/store';
export interface CoachCtx {
  boardPath: string;
  now?: () => number;
  byAssistant?: boolean;
  /** Runs another krnl command (for Try it); absent in tests that only read. */
  exec?: (argv: string[]) => Promise<SysResult>;
  /** F82: the window asks the user to confirm an assistant's coach reset; absent when no window can ask. */
  confirmByUser?: ((argv: readonly string[], what: string) => void) | undefined;
}

const has = (args: readonly string[], n: string): boolean => args.includes(`--${n}`);
function flag(args: readonly string[], n: string): string | undefined {
  const i = args.indexOf(`--${n}`);
  if (i >= 0 && i + 1 < args.length && !args[i + 1]!.startsWith('--')) return args[i + 1];
  return args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
}
const positional = (args: readonly string[]): string[] => args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1]!.startsWith('--') && !['--json', '--all', '--yes', '--never'].includes(args[i - 1]!)));

/** Splits a command line, keeping "quoted words" together, without the leading `krnl`. */
export function argvOf(line: string): string[] {
  const out: string[] = [];
  const re = /"([^"]*)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) out.push(m[1] ?? m[2]!);
  return out[0] === 'krnl' ? out.slice(1) : out;
}

function run(ctx: CoachCtx, o: CoachLoadOpts = {}): { out: CoachOutput; coverage: Record<string, number | string>; store: CoachStore; now: number } {
  const now = ctx.now?.() ?? Date.now();
  const { input, store, coverage } = loadCoachInput(ctx.boardPath, { now, ...(ctx.byAssistant ? { byAssistant: true } : {}), ...o });
  return { out: coachOf(input), coverage, store, now };
}

function sources(out: CoachOutput, ctx: CoachCtx): Record<string, string> {
  // F33: a user who was never asked is "not asked", not "denied"
  const withheld = (): string => (new HealthStore(healthDirOf(ctx.boardPath)).readState().assistant === 'denied' ? 'denied' : 'not asked');
  return { spans: 'timelog', tasks: 'board+timelog', habits: 'board', events: 'board', coach: 'coach/log.jsonl', health: out.withheld.length ? withheld() : out.tier === 'watch' ? (ctx.byAssistant ? 'allowed' : 'user') : 'absent' };
}

function reply(ctx: CoachCtx, command: string, json: boolean, out: CoachOutput, data: unknown, text: string, more: string[] = []): SysResult {
  if (json) {
    const env = envelope({ command, range: null, now: Date.parse(out.generatedAt), data, demo: out.demo, sources: sources(out, ctx), notes: [...(out.withheld.length ? [HEALTH_WITHHELD_NOTE] : []), ...(out.demo ? ['DEMO DATA: made-up numbers, not the user\'s'] : [])], more });
    return { ok: true, message: JSON.stringify(env), data: env };
  }
  return { ok: true, message: text, data };
}

/** A suggestion by id (or by kind), looked for at every moment of the day. */
function findSuggestion(ctx: CoachCtx, ref: string): CoachSuggestion | null {
  const moments: CoachMoment[] = ['open', 'block-end', 'idle', 'in-block'];
  for (const m of moments) {
    const { out } = run(ctx, { moment: m, all: true });
    const s = [...out.suggestions, ...out.watch].find((x) => x.id === ref || x.kind === ref.toUpperCase());
    if (s) return s;
  }
  return null;
}

const usage = 'Usage: krnl coach [now|list [--all]|why <id>|baselines|history [--range N]|explain [topic]|brief|try <id>|dismiss <id> [--never]|unmute <kind>|experiment start SC-02 --a N --b N|experiment status|experiment stop|rate hard|okay|good|nudges on|off|dayoff [date]|crunch on --until <date>|crunch off|on|off|reset --yes] [--json]';

export async function runCoach(ctx: CoachCtx, sub: string | undefined, args: readonly string[]): Promise<SysResult> {
  const json = has(args, 'json');
  const store = new CoachStore(coachDirOf(ctx.boardPath));
  const now = ctx.now?.() ?? Date.now();
  const today = localYMD(new Date(now));
  const write = (p: CoachLogPayload[]): void => { store.append(p, now); };

  switch (sub ?? 'now') {
    case 'now': {
      const r = run(ctx);
      return reply(ctx, 'coach', json, r.out, { status: r.out.status, learning: r.out.learning, suggestions: r.out.suggestions, checks: r.out.checks.filter((x) => x.status === 'running') }, coachText(r.out), ['krnl coach list --all', 'krnl coach baselines']);
    }
    case 'list': {
      const r = run(ctx, { all: has(args, 'all') });
      return reply(ctx, 'coach list', json, r.out, { suggestions: r.out.suggestions, watch: r.out.watch, silent: r.out.silent ?? [], muted: r.out.muted }, listText(r.out));
    }
    case 'why': {
      const ref = positional(args)[0];
      if (!ref) return { ok: false, message: 'coach why needs a suggestion id or a kind (e.g. SC-03)' };
      const s = findSuggestion(ctx, ref);
      if (!s) {
        const r = run(ctx, { all: true });
        const why = r.out.silent?.find((x) => x.kind === ref.toUpperCase());
        return why ? { ok: true, message: `${why.kind} is silent: ${why.reason} (${why.detail}).`, data: why } : { ok: false, message: `No suggestion "${ref}" right now. \`krnl coach list --all\` shows every kind.` };
      }
      const r = run(ctx);
      return reply(ctx, 'coach why', json, r.out, s, whyText(s));
    }
    case 'baselines': {
      const r = run(ctx);
      return reply(ctx, 'coach baselines', json, r.out, { baselines: r.out.baselines }, baselinesText(r.out));
    }
    case 'history': {
      const days = Number(flag(args, 'range') ?? 30);
      if (!Number.isInteger(days) || days < 1 || days > 365) return { ok: false, message: '--range must be a whole number of days, 1–365' };
      const st = foldCoachLog(store.read());
      const since = now - days * 86_400_000;
      const hide = (x: { usesHealth: boolean }) => !(ctx.byAssistant && x.usesHealth && run(ctx).out.withheld.length);
      const shown = st.shown.filter((s) => s.at >= since).filter(hide);
      const acted = st.acted.filter((s) => s.at >= since).filter(hide);
      const verdicts = st.verdicts.filter((v) => v.at >= since).filter(hide);
      const text = [
        `Offered (${days} days): ${shown.length}; tried ${acted.filter((a) => a.action === 'tried').length}, not now ${acted.filter((a) => a.action === 'notNow').length}, turned off ${acted.filter((a) => a.action === 'dontSuggest').length}.`,
        ...verdicts.map((v) => `- ${v.kind}: ${v.result}. ${v.words}`),
        st.muted.size ? `Turned off: ${[...st.muted].join(', ')} (\`krnl coach unmute <kind>\`)` : '',
      ].filter(Boolean).join('\n');
      const r = run(ctx);
      return reply(ctx, 'coach history', json, r.out, { shown, acted, verdicts, muted: [...st.muted] }, text);
    }
    case 'explain': {
      const topic = positional(args)[0];
      return { ok: true, message: explainText(topic), data: { topic: topic ?? null } };
    }
    case 'brief': {
      const r = run(ctx, { all: true });
      return reply(ctx, 'coach brief', json, r.out, { coverage: r.coverage, ...r.out, due: undefined }, briefText(r.out, r.coverage), ['krnl analytics series --by day', 'krnl coach explain']);
    }

    // ── answers ──
    case 'try': {
      const ref = positional(args)[0];
      if (!ref) return { ok: false, message: 'coach try needs a suggestion id (see `krnl coach`)' };
      const s = findSuggestion(ctx, ref);
      if (!s) return { ok: false, message: `No suggestion "${ref}" to try right now.` };
      write([{ type: 'acted', suggestionId: s.id, kind: s.kind, subject: s.subject, action: 'tried', usesHealth: s.usesHealth }]);
      if (s.kind === 'SC-02') {
        const d = s.details as { setting: number; try: number };
        return startExperiment(ctx, store, now, today, d.setting, d.try);
      }
      const action = s.actions?.[0];
      if (!action) return { ok: true, message: 'Noted. The coach will check, on your own data, whether it helped.' };
      if (action.command.includes('<')) return { ok: true, message: `Noted. To do it: ${action.command} (fill in the part in < >).` };
      if (s.kind === 'SC-20' && s.revertsAt) {
        const { input } = loadCoachInput(ctx.boardPath, { now });
        // what the coach sets is kept, so the revert never overwrites a length the user chose since (audit)
        const set = Number(/--session\s+(\d+)/.exec(action.command)?.[1]);
        write([{ type: 'revertDue', suggestionId: s.id, on: addDaysYMD(today, 1), command: `krnl pomo config --session ${input.timer.sessionMin}`, ...(Number.isFinite(set) ? { set } : {}) }]);
      }
      if (!ctx.exec) return { ok: true, message: `Noted. Run: ${action.command}` };
      const res = await ctx.exec(argvOf(action.command));
      return { ok: res.ok, message: res.ok ? `Done: ${action.label}. The coach will check whether it helped.` : `Noted, but "${action.command}" failed: ${res.message ?? ''}` };
    }
    case 'dismiss': {
      const ref = positional(args)[0];
      if (!ref) return { ok: false, message: 'coach dismiss needs a suggestion id' };
      const s = findSuggestion(ctx, ref);
      if (!s) return { ok: false, message: `No suggestion "${ref}" right now.` };
      const never = has(args, 'never');
      write([{ type: 'acted', suggestionId: s.id, kind: s.kind, subject: s.subject, action: never ? 'dontSuggest' : 'notNow', usesHealth: s.usesHealth }]);
      return { ok: true, message: never ? `${s.name}: turned off. \`krnl coach unmute ${s.kind}\` turns it back on.` : 'Not now. It rests for a while.' };
    }
    case 'unmute': {
      const k = positional(args)[0]?.toUpperCase();
      if (!k || !isCoachKind(k)) return { ok: false, message: 'coach unmute needs a kind, e.g. SC-50' };
      write([{ type: 'unmuted', kind: k }]);
      return { ok: true, message: `${k} is back on.` };
    }
    case 'experiment': {
      const verb = positional(args)[0];
      const st = foldCoachLog(store.read());
      const running = st.experiments.filter((x) => x.stoppedAt === null && dayStartOf(x.startDay) + x.order.length * x.weekDays * 86_400_000 > now);
      if (verb === 'start') {
        const kind = positional(args)[1]?.toUpperCase();
        const a = Number(flag(args, 'a')), b = Number(flag(args, 'b'));
        if (kind !== 'SC-02') return { ok: false, message: 'Only SC-02 (block length) can be an experiment for now: krnl coach experiment start SC-02 --a 25 --b 35' };
        if (![a, b].every((x) => Number.isInteger(x) && x >= 10 && x <= 120) || a === b) return { ok: false, message: '--a and --b must be two different lengths in minutes, 10–120' };
        if (running.length) return { ok: false, message: 'An experiment is already running: `krnl coach experiment stop` ends it.' };
        return startExperiment(ctx, store, now, today, a, b);
      }
      if (verb === 'stop') {
        if (!running.length) return { ok: false, message: 'No experiment is running.' };
        write(running.map((x) => ({ type: 'experiment.stopped' as const, experimentId: x.id })));
        return { ok: true, message: 'Experiment stopped. Your timer stays as it is now.' };
      }
      const r = run(ctx);
      const xs = r.out.checks.filter((x) => x.design === 'abab');
      return reply(ctx, 'coach experiment status', json, r.out, { experiments: xs }, xs.length ? xs.map((x) => `${x.arms.b} against ${x.arms.a}: ${x.status}, ${x.progress.have} of ${x.progress.need} days${x.today ? `, today ${x.today === 'a' ? x.arms.a : x.arms.b}` : ''}${x.verdict ? `. ${x.verdict.words}` : ''}`).join('\n') : 'No experiment.');
    }
    case 'rate': {
      const v = positional(args)[0];
      const rating = v === 'hard' ? 'hard' : v === 'ok' || v === 'okay' ? 'ok' : v === 'good' ? 'good' : null;
      if (!rating) return { ok: false, message: 'coach rate hard|okay|good (the block that just ended)' };
      const r = run(ctx);
      if (!r.out.rateBlock) return { ok: false, message: 'No block ended in the last 20 minutes, or it is already rated.' };
      write([{ type: 'rated', rating, blockEnd: r.out.rateBlock.end }]);
      return { ok: true, message: 'Thanks. The coach counts it when it checks its ideas.' };
    }
    case 'nudges': {
      const v = positional(args)[0];
      if (v !== 'on' && v !== 'off') return { ok: false, message: 'coach nudges on|off' };
      write([{ type: 'nudges', on: v === 'on' }]);
      return { ok: true, message: `Break nudges ${v}.` };
    }
    case 'dayoff': {
      const day = positional(args)[0] ?? today;
      if (!isValidYMD(day)) return { ok: false, message: 'coach dayoff [YYYY-MM-DD]' };
      write([{ type: 'dayOff', day }]);
      return { ok: true, message: `${day} is a day off: the coach stays quiet.` };
    }
    case 'crunch': {
      const v = positional(args)[0];
      if (v === 'off') { write([{ type: 'crunch', until: null }]); return { ok: true, message: 'Crunch period over.' }; }
      const until = flag(args, 'until');
      if (v !== 'on' || !until || !isValidYMD(until) || until < today || until > addDaysYMD(today, 14)) return { ok: false, message: 'coach crunch on --until YYYY-MM-DD (at most 14 days) | coach crunch off' };
      write([{ type: 'crunch', until }]);
      return { ok: true, message: `Crunch period until ${until}: no suggestions about rest or long days until then.` };
    }
    case 'on': case 'off': {
      write([{ type: 'coach', on: sub === 'on' }]);
      return { ok: true, message: sub === 'on' ? 'The coach is on.' : 'The coach is off. It keeps learning quietly.' };
    }
    case 'reset': {
      // F82: an assistant never resets the coach itself: the window asks the user
      if (ctx.byAssistant) {
        const what = 'reset the coach (it forgets what it offered, your answers and its checks)';
        ctx.confirmByUser?.(['coach', 'reset', '--yes'], what);
        return askedUserReply(what, !!ctx.confirmByUser);
      }
      if (!has(args, 'yes')) return { ok: false, message: 'This forgets what the coach offered, your answers and its checks (your own data stays). Run `krnl coach reset --yes`.' };
      write([{ type: 'reset' }]);
      return { ok: true, message: 'The coach starts fresh.' };
    }
    case 'help': return { ok: true, message: usage };
    default: return { ok: false, message: usage };
  }
}

async function startExperiment(ctx: CoachCtx, store: CoachStore, now: number, today: string, a: number, b: number): Promise<SysResult> {
  const experimentId = `x${Math.round(now / 1000).toString(36)}`;
  const r = seeded(`order:${experimentId}`);
  const pair = (): Array<'a' | 'b'> => (r() < 0.5 ? ['a', 'b'] : ['b', 'a']);
  const order = [...pair(), ...pair()];
  const first = order[0]!;
  const value = first === 'a' ? a : b;
  store.append([
    { type: 'experiment.started', experimentId, kind: 'SC-02', a, b, startDay: today, order, weekDays: 7 },
    { type: 'experiment.switch', experimentId, arm: first, value },
  ], now);
  const cmd = `krnl pomo config --session ${value}`;
  const res = ctx.exec ? await ctx.exec(argvOf(cmd)) : null;
  const weeks = order.map((x) => `${x === 'a' ? a : b}`).join(', ');
  return { ok: true, message: `Experiment started: four weeks of ${weeks}-minute blocks, one week each. ${res?.ok ? `This week: ${value} minutes (timer set).` : `This week: ${value} minutes. Run: ${cmd}`} \`krnl coach experiment status\` shows how it goes.` };
}
