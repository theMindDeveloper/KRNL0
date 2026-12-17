// `krnl health …` (Decision 76, health-biometrics F1–F16). Reads (brief,
// sessions, session, day, tags, insights, export, status) work from files
// alone, without the window. Connecting, syncing and probing need the app.

import { existsSync, readdirSync, statSync, writeFileSync } from 'fs';
import { dirname, isAbsolute, join, resolve } from 'path';
import { homedir } from 'os';
import type { SysResult } from '../SysFacade';
import { askedUserReply, type HealthPort } from '../../shared/health/port';
import { HealthStore, healthDirOf } from '../../main/health/store';
import { forgetHealthInCoach } from '../../main/coach/store';
import { coachSlot, slotLines } from '../../main/coach/slot';
import { findClientFile, loadHealthReport, localStart, type LoadedReport } from '../../main/health/report';
import { queryTimeLog } from '../../main/persistence/timelog';
import { foldTimeLog } from '../../shared/timelog';
import { addDaysYMD, isValidYMD, localYMD } from '../../shared/ymd';
import { BASELINE_DAYS, prepare, type DaySummary } from '../../shared/health/engine';
import { fmtH } from '../../shared/health/readiness';
import { BIN_MIN } from '../../shared/health/session';
import { rangeOf as sharedRangeOf, resolveDay, pagingOf, type RangeChoice } from '../../shared/insight/args';
import { BRIEF_JSON_MAX_CHARS, BRIEF_MAX_CHARS, BRIEF_MAX_LINES, envelope, localTz, pageRows, type ReadRange, type Truncated } from '../../shared/insight/envelope';
import { explain } from './analyticsReads';
import { workSpansOf } from '../../shared/health/spans';
import { meaningOf } from '../../shared/health/meaning';
import { briefText, dayText, DISCLAIMER, localTime, readinessLine, sessionDetailText, sessionLine, statusLines } from '../../shared/health/digest';
import { utcDateOf } from '../../shared/health/minutes';
import { makeDemo } from '../../shared/health/synthetic';
import { DAY_MS, MINUTE_MS, type HealthState, type WorkSpan } from '../../shared/health/types';
import { setupGuideText } from '../../shared/health/setupSteps';
import { AI_STEPS, aiSetupPrompt, isAiStep, type AiOs } from '../../shared/health/aiSetup';
import { pulseOf } from '../../shared/health/pulse';
import { liveStatusLine, OFF_VIEW, type LiveView } from '../../shared/health/liveHr';
import type { SessionScore } from '../../shared/health/session';

export interface HealthCtx {
  boardPath: string;
  health?: HealthPort;
  now?: () => number;
  /** An AI assistant runs this (bin/krnl.js caller): health reads need the user's one-time OK (F17). */
  byAssistant?: boolean;
}

/** Commands that read the user's health data (F17). */
const READS = new Set(['brief', 'now', 'hr', 'days', 'sessions', 'session', 'day', 'nights', 'tags', 'insights', 'export', 'probe']);

/** F17 — the assistant may read health data only after the user said yes, once. */
function assistantGate(ctx: HealthCtx, sub: string | undefined, args: readonly string[] = []): SysResult | null {
  // F68: `health live` (status) gives a heart rate, so it is a read too
  const reads = !!sub && (READS.has(sub) || (sub === 'live' && (positional(args)[0] ?? 'status') === 'status'));
  if (!ctx.byAssistant || !reads) return null;
  const st = new HealthStore(healthDirOf(ctx.boardPath)).readState();
  if (st.assistant === 'allowed') return null;
  if (st.assistant === 'denied') {
    return { ok: false, message: 'The user chose not to share their health data with the assistant. Do not ask again unless they bring it up; they can change it by typing `krnl health assistant allow` themselves.', data: { exitCode: 3, consent: 'denied' } };
  }
  ctx.health?.requestAssistantConsent();
  return {
    ok: false,
    message: [
      'Health data needs the user\'s OK first (asked once, then remembered).',
      'Tell the user, in your own words: "To answer this I need to read your health data: heart rate, sleep and study load. What I read is sent to your AI provider as part of our chat. You can allow it in KRNL0, or by typing `krnl health assistant allow` yourself."',
      'Then wait for their answer. Never run `krnl health assistant allow` yourself.',
    ].join('\n'),
    data: { exitCode: 3, consent: 'unasked' },
  };
}

const needsApp: SysResult = { ok: false, message: 'Google Health runs in the KRNL0 app: run this in its terminal with the app open.', data: { exitCode: 2 } };

// ── flags ────────────────────────────────────────────────────────────────────

function flag(args: readonly string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  if (i >= 0 && i + 1 < args.length && !args[i + 1]!.startsWith('--')) return args[i + 1];
  const eq = args.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.slice(name.length + 3) : undefined;
}
const has = (args: readonly string[], name: string): boolean => args.includes(`--${name}`);
const positional = (args: readonly string[]): string[] => {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a.startsWith('--')) { if (!a.includes('=') && i + 1 < args.length && !args[i + 1]!.startsWith('--') && !['json', 'yes', 'find', 'wait', 'fresh', 'no-sync', 'prompt'].includes(a.slice(2))) i++; continue; }
    out.push(a);
  }
  return out;
};
// ── loading ──────────────────────────────────────────────────────────────────

function load(ctx: HealthCtx, from: string, to: string): LoadedReport {
  return loadHealthReport(ctx.boardPath, from, to, ctx.now?.() ?? Date.now());
}

const today = (ctx: HealthCtx): string => localYMD(new Date(ctx.now?.() ?? Date.now()));

/** Decision 74 Q4: summaries and patterns share one default range. */
export const HEALTH_DEFAULT_DAYS = 30;

const bad = (message: string): SysResult => ({ ok: false, message, data: { exitCode: 1 } });

function rangeFor(ctx: HealthCtx, args: readonly string[], dflt: number): RangeChoice | string {
  return sharedRangeOf(args, today(ctx), dflt);
}

function rangeOne(ctx: HealthCtx, d: string): ReadRange {
  const r = sharedRangeOf(['--date', d], today(ctx), 1);
  return typeof r === 'string' ? { from: d, to: d, days: 1, tz: localTz() } : r.range;
}

const cmdOf = (sub: string, args: readonly string[]): string => ['krnl health', sub, ...args.filter((a) => a !== '--json')].join(' ');

/** The krnl.read/1 envelope for a health read (Decision 74 F18). */
function envOut<T>(ctx: HealthCtx, sub: string, args: readonly string[], range: ReadRange | null, data: T, demo: boolean, notes: string[], more: string[], truncated: Truncated | null = null): SysResult {
  const env = envelope({ command: cmdOf(sub, args), range, now: ctx.now?.() ?? Date.now(), data, demo, notes: demo ? ['DEMO DATA: made-up numbers, not the user\'s', ...notes] : notes, more, truncated, sources: { spans: 'timelog', health: ctx.byAssistant ? 'allowed' : 'user' } });
  return { ok: true, message: JSON.stringify(env), data: env };
}

/**
 * Decision 74 F20: a brief stays within 60 lines and 4 KB at any range. The
 * drill-down sections go first, each replaced by the command that gives it.
 */
export function fitBrief(text: string): string {
  const fits = (t: string): boolean => t.length <= BRIEF_MAX_CHARS && t.split('\n').length <= BRIEF_MAX_LINES;
  if (fits(text)) return text;
  let out = text;
  for (const [title, cmd] of [['## Most loaded sessions', 'krnl health sessions'], ['## Load by tag', 'krnl health tags'], ['## Baseline', 'krnl health explain baseline']] as const) {
    const a = out.indexOf(title);
    if (a < 0) continue;
    const b = out.indexOf('\n## ', a + 1);
    out = `${out.slice(0, a)}${title.replace(/^## /, '## ')} (left out to keep this short: ${cmd})${b < 0 ? '' : out.slice(b)}`;
    if (fits(out)) return out;
  }
  return out;
}

/** An exact id wins over ids that start with it (w1 against w10, w11 …). */
export function sessionsMatching<T extends { id: string }>(sessions: readonly T[], ref: string): T[] {
  const exact = sessions.filter((s) => s.id === ref);
  return exact.length ? exact : sessions.filter((s) => s.id.startsWith(ref));
}

/** One session without its 5-minute bins (those come with `health session <id>`). */
function sessionRow(s: SessionScore): Omit<SessionScore, 'bins'> {
  const { bins: _bins, ...rest } = s;
  return rest;
}

function dayRow(d: DaySummary): { date: string; readiness: string; readinessScore: number | null; sleepMin: number | null; restingHr: number | null; hrv: number | null; focusMin: number; sessions: number; scored: number; meanLoad: number | null } {
  return { date: d.date, readiness: d.readiness.state, readinessScore: d.readiness.score, sleepMin: d.sleepMin, restingHr: d.restingHr, hrv: d.hrv, focusMin: d.focusMin, sessions: d.sessions, scored: d.scored, meanLoad: d.meanLoad };
}

// ── setup guide (F2) ─────────────────────────────────────────────────────────

/** The same steps as the Health window's guided setup (health-biometrics F45). */
export const SETUP_GUIDE = setupGuideText();

export { findClientFile };

// ── commands ─────────────────────────────────────────────────────────────────

/** F58: reads that want recent data sync first when the newest sync is older than this. */
export const FRESH_READ_MS = 10 * 60_000;
const FRESH_READS = new Set(['now', 'hr', 'day', 'brief', 'status']);

/**
 * F58: before a read that wants recent data, sync through the running app when
 * the newest sync is more than 10 minutes old (`--fresh` always, `--no-sync`
 * never). The tokens are sealed in the app, so without it the stored data is
 * read and the answer says so. Returns the line that says how old the data is.
 */
async function freshen(ctx: HealthCtx, args: readonly string[]): Promise<string | null> {
  const store = new HealthStore(healthDirOf(ctx.boardPath));
  const before = store.readState();
  const now = ctx.now?.() ?? Date.now();
  const at = (st: typeof before): number | null => (st.lastSyncAt ? Date.parse(st.lastSyncAt) : null);
  const ago = (t: number | null): string => {
    if (t === null) return 'never synced';
    const m = Math.max(0, Math.round(((ctx.now?.() ?? Date.now()) - t) / 60_000));
    const d = Math.floor(m / 1440);
    return `synced ${m < 1 ? 'just now' : m < 60 ? `${m} min ago` : d >= 2 ? `${d} days ago` : `${Math.floor(m / 60)} h ${m % 60} min ago`} (${localTime(new Date(t).toISOString())})`;
  };
  const last = at(before);
  // F58: the age is always said: demo data says it is made up, stored data without a connection how old it is
  if (before.demo) return 'DEMO DATA: made-up numbers, not the user\'s (krnl health demo; krnl health forget --yes removes it).';
  if (!before.connected) return last === null ? (store.listDays().length ? 'Not connected to Google Health: this is stored data of unknown age.' : null) : `Not connected to Google Health: this is the stored data, ${ago(last)}.`;
  const stale = last === null || now - last > FRESH_READ_MS;
  if (has(args, 'no-sync') || (!stale && !has(args, 'fresh'))) return `Data ${ago(last)}.`;
  if (!ctx.health) return `KRNL0 is not running, so this is the stored data, ${ago(last)}.`;
  const r = await ctx.health.sync();
  const after = at(store.readState());
  return r.ok ? `Data ${ago(after)}; synced for this answer.` : `The sync failed (${r.message.replace(/\.$/, '')}), so this is the stored data, ${ago(after)}.`;
}

/** F58: the data's age goes into every fresh read: a note in the envelope, a last line in text. */
function withAge(r: SysResult, line: string | null): SysResult {
  if (!line || !r.ok || r.message === undefined) return r;
  if (r.message.startsWith('{')) {
    try {
      const o = JSON.parse(r.message) as { notes?: unknown; dataAge?: string };
      const d = r.data as { notes?: unknown } | undefined;
      if (d && Array.isArray(d.notes)) d.notes.push(line);
      if (Array.isArray(o.notes)) o.notes.push(line); else o.dataAge = line;
      return { ...r, message: JSON.stringify(o) };
    } catch { return r; }
  }
  return { ...r, message: `${r.message}\n${line}` };
}

/** F82: what the confirm card says each of these does. */
const CONFIRM_WHAT: Record<string, string> = {
  forget: 'delete your stored health data (heart rate, sleep and the coach\'s health notes)',
  demo: 'replace your health data with made-up demo data',
  disconnect: 'disconnect Google Health',
};

export async function runHealth(ctx: HealthCtx, sub: string | undefined, args: readonly string[]): Promise<SysResult> {
  // health-server-sync F21: handing the Google sign-in to the server (or back) is the owner's own step
  if (ctx.byAssistant && sub === 'server' && (args[0] === 'on' || args[0] === 'off')) {
    const ask = ctx.health?.requestUserConfirm;
    const what = args[0] === 'on' ? 'let your KRNL0 server sync Google Health (it gets your Google sign-in)' : 'stop your KRNL0 server syncing Google Health';
    if (ask) ask(['health', 'server', args[0]], what);
    return askedUserReply(what, !!ask);
  }
  // F82: an assistant never deletes or replaces the user's data itself: the window asks them
  if (ctx.byAssistant && sub && CONFIRM_WHAT[sub]) {
    const ask = ctx.health?.requestUserConfirm;
    const argv = ['health', sub, ...args.filter((a) => a !== '--json')];
    if (sub !== 'disconnect' && !argv.includes('--yes')) argv.push('--yes');
    if (ask) ask(argv, CONFIRM_WHAT[sub]!);
    return askedUserReply(CONFIRM_WHAT[sub]!, !!ask);
  }
  const gate = assistantGate(ctx, sub, args);
  if (gate) return gate;
  if (!ctx.byAssistant) return runHealthPlain(ctx, sub, args);
  // F82: for an assistant, the account, ids and sync error text are left out of every answer,
  // and `status` (open to it before any consent) never starts a sync
  const st = new HealthStore(healthDirOf(ctx.boardPath)).readState();
  const a = sub === 'status' && !args.includes('--no-sync') ? [...args, '--no-sync'] : args;
  return redactForAssistant(await runHealthPlain(ctx, sub, a), st);
}

async function runHealthPlain(ctx: HealthCtx, sub: string | undefined, args: readonly string[]): Promise<SysResult> {
  if (sub && FRESH_READS.has(sub)) {
    const age = await freshen(ctx, args);
    const r = withAge(await runHealthInner(ctx, sub, args), age);
    // F20: the brief with its age line still fits its 60 lines and 4 KB (the age line stays, last)
    if (sub === 'brief' && r.ok && r.message !== undefined && !r.message.startsWith('{')) return { ...r, message: fitBrief(r.message) };
    return r;
  }
  return runHealthInner(ctx, sub, args);
}

const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const HIDDEN_KEYS = new Set(['account', 'dataAccount', 'healthUserId', 'lastSyncError', 'clients']);

/**
 * F82: what an assistant may not see of the user's Google account: the email
 * (anywhere, an error text included), the Google user id, device ids and the
 * text of a sync error (it can hold the email). Keys are dropped from JSON;
 * text has them replaced.
 */
export function redactForAssistant(r: SysResult, st: HealthState): SysResult {
  const ids = [st.healthUserId, ...(st.devices ?? []).map((d) => d.id)].filter((x): x is string => !!x).sort((x, y) => y.length - x.length);
  const err = st.lastSyncError;
  const text = (s: string): string => {
    let o = err ? s.split(err).join('details hidden from the assistant') : s;
    for (const id of ids) o = o.split(id).join(id === st.healthUserId ? '(hidden)' : 'a paired device');
    return o.replace(EMAIL_RE, 'your Google account');
  };
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return text(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        if (HIDDEN_KEYS.has(k)) { if (k === 'lastSyncError' && x) out['lastSyncFailed'] = true; continue; }
        if (k === 'id' && typeof x === 'string' && ids.includes(x)) continue;
        out[k] = walk(x);
      }
      return out;
    }
    return v;
  };
  const out: SysResult = { ok: r.ok };
  if (r.message !== undefined) {
    let m = r.message;
    if (m.startsWith('{')) { try { m = JSON.stringify(walk(JSON.parse(m))); } catch { m = text(m); } } else m = text(m);
    out.message = m;
  }
  if (r.data !== undefined) out.data = walk(r.data);
  return out;
}

async function runHealthInner(ctx: HealthCtx, sub: string | undefined, args: readonly string[]): Promise<SysResult> {
  const json = has(args, 'json');
  switch (sub) {
    case 'assistant': {
      const store = new HealthStore(healthDirOf(ctx.boardPath));
      const what = positional(args)[0];
      if (what === undefined) {
        const st = store.readState();
        const word = st.assistant === 'allowed' ? 'may read your health data' : st.assistant === 'denied' ? 'may not read your health data' : 'has not been allowed yet (you will be asked once)';
        return { ok: true, message: `The in-app assistant ${word}.${st.assistantAt ? ` (set ${localTime(st.assistantAt)})` : ''}`, data: { assistant: st.assistant ?? null } };
      }
      if (what !== 'allow' && what !== 'deny' && what !== 'reset') return { ok: false, message: 'health assistant [allow|deny|reset]' };
      if (ctx.byAssistant) return { ok: false, message: 'Only the user can answer this. Ask them to allow it in KRNL0 or to type the command themselves.', data: { exitCode: 3 } };
      store.patchState(what === 'reset' ? { assistant: undefined, assistantAt: undefined } : { assistant: what === 'allow' ? 'allowed' : 'denied', assistantAt: new Date(ctx.now?.() ?? Date.now()).toISOString() });
      return { ok: true, message: what === 'allow' ? 'The assistant may now read your health data. What it reads goes to your AI provider. Turn it off any time: krnl health assistant deny' : what === 'deny' ? 'The assistant may not read your health data.' : 'Reset: you will be asked again the next time the assistant wants your health data.' };
    }

    case undefined:
    case 'help':
      return { ok: true, message: HELP };

    case 'status': {
      const store = new HealthStore(healthDirOf(ctx.boardPath));
      const st = store.readState();
      const stored = store.listDays();
      const clients = ctx.health?.clients();
      const data = { ...st, storedDays: stored.length, firstDay: stored[0] ?? null, lastDay: stored[stored.length - 1] ?? null, clients: clients ?? null, appOpen: !!ctx.health };
      if (json) return envOut(ctx, 'status', args, null, data, st.demo === true, [], ['krnl health brief']);
      const lines = statusLines(st, stored.length);
      if (clients) lines.push(`  can connect with: ${[clients.shared ? 'KRNL0 shared app' : null, clients.own ? 'your own Google project' : null].filter(Boolean).join(', ') || 'nothing yet (krnl health setup)'}`);
      return { ok: true, message: lines.join('\n'), data };
    }

    case 'setup': {
      // F85: the prompt for the person's own AI tool
      if (has(args, 'prompt')) {
        const want = flag(args, 'os');
        const os: AiOs = want === 'win' || want === 'mac' || want === 'linux' ? want : process.platform === 'win32' ? 'win' : process.platform === 'darwin' ? 'mac' : 'linux';
        return { ok: true, message: aiSetupPrompt(os) };
      }
      // F86: an AI tool reports a step; the Health window shows it live
      if (positional(args)[0] === 'ai') {
        const step = positional(args)[1];
        if (!isAiStep(step)) return { ok: false, message: `health setup ai <${AI_STEPS.join('|')}> [--agent NAME] [--note TEXT]` };
        if (!ctx.health?.setupLog) return needsApp;
        const e = ctx.health.setupLog(step, { agent: flag(args, 'agent'), note: flag(args, 'note') });
        return { ok: true, message: step === 'start' ? 'KRNL0 shows that you are connected. Report each step the same way.' : 'Logged: the person sees it in the Health window.', data: e };
      }
      let file = flag(args, 'client');
      if (has(args, 'find')) {
        file = findClientFile(join(homedir(), 'Downloads')) ?? undefined;
        if (!file) return { ok: false, message: 'No client_secret_….json in your Downloads folder. Download it in step 1, or give the path: krnl health setup --client "<file>"' };
      }
      if (!file) return { ok: true, message: SETUP_GUIDE };
      if (!ctx.health) return needsApp;
      const abs = isAbsolute(file) ? file : resolve(file);
      const res = await ctx.health.useOwnClient(abs);
      if (res.ok && ctx.byAssistant) ctx.health.setupLog?.('key');
      return res.ok ? { ok: true, message: res.message, data: res.data } : { ok: false, message: res.message };
    }

    case 'connect': {
      if (!ctx.health) return needsApp;
      const want = positional(args)[0];
      if (want !== undefined && want !== 'shared' && want !== 'own') return { ok: false, message: 'health connect [shared|own] [--days N]' };
      const clients = ctx.health.clients();
      const mode = want ?? (clients.own ? 'own' : 'shared');
      const days = flag(args, 'days');
      if (days !== undefined && !(Number.isInteger(Number(days)) && Number(days) >= 1 && Number(days) <= 90)) return { ok: false, message: '--days must be a whole number, 1–90' };
      if (ctx.byAssistant && mode === 'own') ctx.health.setupLog?.('connect');
      const res = await ctx.health.connect(mode, { ...(days ? { days: Number(days) } : {}), ...(has(args, 'wait') ? { wait: true } : {}) });
      if (ctx.byAssistant && mode === 'own') ctx.health.setupLog?.(res.ok ? 'done' : 'stuck', res.ok ? {} : { note: res.message });
      return res.ok ? { ok: true, message: res.message, data: res.data } : { ok: false, message: res.message };
    }

    case 'disconnect': {
      if (!ctx.health) return needsApp;
      const res = await ctx.health.disconnect();
      return { ok: res.ok, message: res.message };
    }

    case 'sync': {
      if (!ctx.health) return needsApp;
      const days = flag(args, 'days');
      if (days !== undefined && !(Number(days) >= 1 && Number(days) <= 90)) return { ok: false, message: '--days must be 1–90' };
      const res = await ctx.health.sync(days ? { days: Number(days) } : {});
      return res.ok ? { ok: true, message: json ? JSON.stringify(res.data) : res.message, data: res.data } : { ok: false, message: res.message };
    }

    case 'probe': {
      if (!ctx.health) return needsApp;
      const date = flag(args, 'date');
      if (date !== undefined && !isValidYMD(date)) return { ok: false, message: '--date must be YYYY-MM-DD (a UTC day)' };
      const res = await ctx.health.probe(date);
      return res.ok ? { ok: true, message: res.message, data: res.data } : { ok: false, message: res.message };
    }

    case 'brief': {
      const rc = rangeFor(ctx, args, HEALTH_DEFAULT_DAYS);
      if (typeof rc === 'string') return bad(rc);
      const { range } = rc;
      const { store, report } = load(ctx, range.from, range.to);
      if (json) {
        const m = meaningOf(report, report.to);
        const meaning = { verdict: m.verdict, advice: m.advice, soFar: m.soFar, best: m.best, breakAfter: m.breakAfter, stretchMin: m.stretchMin, tags: m.tags, sleepNeedH: m.sleepNeedH, climbAt: m.climbAt, lastNight: m.lastNight };
        const st = store.readState();
        const data = {
          baseline: report.baseline, quality: report.quality,
          status: { connected: st.connected, demo: st.demo ?? false, lastSyncAt: st.lastSyncAt ?? null, devices: st.devices ?? [] },
          lastNight: [...report.days].reverse().find((d) => d.readiness.state !== 'unknown')?.readiness ?? null,
          meaning,
          findings: report.findings, tags: report.tags,
          topSessions: report.sessions.filter((s) => s.status === 'scored').sort((x, y) => y.load! - x.load!).slice(0, 3).map(sessionRow),
          suggestions: coachSlot(ctx.boardPath, { now: ctx.now?.() ?? Date.now(), ...(ctx.byAssistant ? { byAssistant: true } : {}) }).suggestions,
        };
        const more = ['krnl health days', 'krnl health sessions', 'krnl health insights', 'krnl health explain load', 'krnl analytics series --by span --sources focus,health'];
        // F20: the findings grow with the data (some days have more, with longer evidence); past the
        // budget they shed detail, then count, and the envelope says where the rest is. Room is kept
        // for the data-age line a fresh read adds (F58).
        const budget = BRIEF_JSON_MAX_CHARS - 240;
        const all = report.findings;
        type F = (typeof all)[number];
        const steps: Array<{ findings: Array<Partial<F>>; top: number }> = [
          { findings: all, top: 3 },
          { findings: all.map(({ data: _d, ...f }) => f), top: 3 },
          { findings: all.map(({ data: _d, evidence: _e, ...f }) => f), top: 3 },
          { findings: all.slice(0, 3).map(({ data: _d, evidence: _e, ...f }) => f), top: 2 },
          { findings: all.slice(0, 2).map(({ data: _d, evidence: _e, ...f }) => f), top: 1 },
        ];
        let out = envOut(ctx, 'brief', args, range, data, report.demo, [DISCLAIMER], more);
        for (let i = 1; i < steps.length && (out.message ?? '').length > budget; i++) {
          const st2 = steps[i]!;
          const shown = st2.findings.length;
          out = envOut(ctx, 'brief', args, range, { ...data, findings: st2.findings, topSessions: data.topSessions.slice(0, st2.top) }, report.demo,
            [DISCLAIMER, 'Findings shortened to keep the brief small: krnl health insights --json has each one in full.'], more,
            { shown, total: all.length, next: 'krnl health insights --json' });
        }
        return out;
      }
      const slot = coachSlot(ctx.boardPath, { now: ctx.now?.() ?? Date.now(), ...(ctx.byAssistant ? { byAssistant: true } : {}) });
      return { ok: true, message: fitBrief(`${briefText(report, store.readState(), store.listDays().length).trimEnd()}\n\n## What to try (coach)\n${slotLines(slot).map((l) => `  ${l}`).join('\n')}`), data: { findings: report.findings.length } };
    }

    case 'days': {
      const rc = rangeFor(ctx, args, HEALTH_DEFAULT_DAYS);
      if (typeof rc === 'string') return bad(rc);
      const { report } = load(ctx, rc.range.from, rc.range.to);
      const rows = report.days.map(dayRow);
      if (json) return envOut(ctx, 'days', args, rc.range, { rows }, report.demo, [], ['krnl health day <date>', 'krnl health explain readiness']);
      return { ok: true, message: [`days · ${rc.range.from} → ${rc.range.to}${report.demo ? ' · DEMO DATA' : ''}`, ...rows.map((r) => `${r.date}  ${r.readiness.padEnd(9)} ${r.readinessScore ?? '–'}  slept ${r.sleepMin === null ? '–' : fmtH(r.sleepMin)}  rest HR ${r.restingHr ?? '–'}  HRV ${r.hrv ?? '–'}  focus ${r.focusMin}m  load ${r.meanLoad ?? '–'} (${r.scored}/${r.sessions} scored)`)].join('\n'), data: rows.length };
    }

    case 'sessions': {
      const rc = rangeFor(ctx, args, 7);
      if (typeof rc === 'string') return bad(rc);
      const { report } = load(ctx, rc.range.from, rc.range.to);
      const tag = flag(args, 'tag')?.toLowerCase();
      const list = report.sessions.filter((s) => !tag || (s.tag ?? 'untagged').toLowerCase() === tag);
      if (json) {
        const pg = pagingOf(args);
        if (typeof pg === 'string') return bad(pg);
        const page = pageRows(list.map(sessionRow), pg.limit, pg.offset, cmdOf('sessions', args));
        return envOut(ctx, 'sessions', args, rc.range, { rows: page.rows }, report.demo, [], ['krnl health session <id>', 'krnl health explain load'], page.truncated);
      }
      if (!list.length) return { ok: true, message: `No study sessions from ${rc.range.from} to ${rc.range.to}${tag ? ` tagged ${tag}` : ''}.`, data: [] };
      return { ok: true, message: [`sessions · ${rc.range.from} → ${rc.range.to}${report.demo ? ' · DEMO DATA' : ''}`, ...list.map(sessionLine)].join('\n'), data: list.length };
    }

    case 'session': {
      const ref = positional(args)[0]?.replace(/^#/, '');
      if (!ref) return { ok: false, message: 'health session <id> (the #id at the end of a `health sessions` line)' };
      const to = today(ctx);
      const from = addDaysYMD(to, -89);
      const { report } = load(ctx, from, to);
      const hits = sessionsMatching(report.sessions, ref);
      if (hits.length !== 1) return { ok: false, message: hits.length ? `"${ref}" matches ${hits.length} sessions; give more of the id` : `No session "${ref}" in the last 90 days` };
      const s = hits[0]!;
      if (json) return envOut(ctx, 'session', args, null, { session: s }, report.demo, [`bins are ${BIN_MIN}-minute steps`], ['krnl health explain drift', 'krnl health explain recovery']);
      return { ok: true, message: sessionDetailText(s), data: s };
    }

    case 'day': {
      const date = positional(args)[0] ?? flag(args, 'date') ?? today(ctx);
      const d = resolveDay(date, today(ctx));
      if (!d) return { ok: false, message: 'health day [YYYY-MM-DD|today|yesterday|mon..sun]' };
      if (d > today(ctx)) return { ok: false, message: `${d} has not happened yet: health day reads today or earlier.` };
      const { report, store, spans } = load(ctx, d, d);
      const day = report.days[0]!;
      const a = localStart(d);
      const p = prepare({ days: store.readDays(utcDateOf(a - DAY_MS), utcDateOf(a + 2 * DAY_MS)), daily: store.readDaily(), spans }, a, a + DAY_MS);
      const hourly: Array<{ hour: number; hr: number | null; steps: number }> = [];
      for (let h = 0; h < 24; h++) {
        const vals: number[] = []; let steps = 0;
        for (let i = 0; i < 60; i++) {
          const k = h * 60 + i;
          if (k >= p.series.length) break;
          if (Number.isFinite(p.series.hr[k]!)) vals.push(p.series.hr[k]!);
          if (Number.isFinite(p.series.steps[k]!)) steps += p.series.steps[k]!;
        }
        vals.sort((x, y) => x - y);
        hourly.push({ hour: h, hr: vals.length ? vals[Math.floor(vals.length / 2)]! : null, steps: Math.round(steps) });
      }
      if (json) return envOut(ctx, 'day', args, rangeOne(ctx, d), { day: dayRow(day), readiness: day.readiness, sessions: report.sessions.map(sessionRow), hourly }, report.demo, ['hourly.hr is the median heart rate of the hour (bpm)'], ['krnl health session <id>']);
      return { ok: true, message: dayText(day, report.sessions, hourly), data: { date: d } };
    }

    case 'tags': {
      const rc = rangeFor(ctx, args, HEALTH_DEFAULT_DAYS);
      if (typeof rc === 'string') return bad(rc);
      const { report } = load(ctx, rc.range.from, rc.range.to);
      if (json) return envOut(ctx, 'tags', args, rc.range, { tags: report.tags }, report.demo, [], ['krnl health sessions --tag <tag>', 'krnl health explain load']);
      if (!report.tags.length) return { ok: true, message: 'No study sessions in range.', data: [] };
      return {
        ok: true,
        message: [`load by tag · ${rc.range.from} → ${rc.range.to}`, ...report.tags.map((t) => `${t.tag.padEnd(12)} ${String(t.sessions).padStart(3)} sessions (${t.scored} scored) ${String(t.minutes).padStart(5)} min  load ${t.meanLoad ?? '–'}  ${t.meanElevation === null ? '–' : `${t.meanElevation > 0 ? '+' : ''}${t.meanElevation}`} bpm  drift ${t.meanDrift ?? '–'}/10m`)].join('\n'),
        data: report.tags,
      };
    }

    case 'insights': {
      const rc = rangeFor(ctx, args, HEALTH_DEFAULT_DAYS);
      if (typeof rc === 'string') return bad(rc);
      const { report } = load(ctx, rc.range.from, rc.range.to);
      if (json) return envOut(ctx, 'insights', args, rc.range, { findings: report.findings }, report.demo, [DISCLAIMER], ['krnl health explain findings']);
      if (!report.findings.length) return { ok: true, message: 'No patterns yet: they need about two weeks of study sessions with the watch on.', data: [] };
      return { ok: true, message: report.findings.map((f, i) => `${i + 1}. [${f.confidence}, n=${f.n}] ${f.title}\n   ${f.evidence}\n   try: ${f.suggestion}`).join('\n'), data: report.findings };
    }

    case 'now': {
      // F51: the newest heart rate Google has, when it was, and its effort word (never shown as live)
      const now = ctx.now?.() ?? Date.now();
      const d = today(ctx);
      const { report, store } = load(ctx, addDaysYMD(d, -1), d);
      const p = pulseOf(store.readDays(utcDateOf(now - DAY_MS), utcDateOf(now)), report.baseline, now);
      const ago = p ? (p.ageMin < 1 ? 'just now' : p.ageMin < 60 ? `${p.ageMin} min ago` : `${Math.floor(p.ageMin / 60)} h ${p.ageMin % 60} min ago`) : '';
      const data = p ? { bpm: p.bpm, at: p.at, ageMin: p.ageMin, effort: p.effort, lastHour: p.spark } : null;
      const notes = ['Google gets heart rate when the watch syncs through the phone, so the newest reading is minutes old'];
      if (json) return envOut(ctx, 'now', args, rangeOne(ctx, d), data, report.demo, notes, ['krnl health sync', 'krnl health explain load']);
      if (!p) return { ok: true, message: 'No heart rate in the last 12 hours. Sync the watch through the phone, then run krnl health sync.', data: null };
      return { ok: true, message: `heart rate ${p.bpm} bpm · ${localTime(p.at)} (${ago})${p.effort ? ` · ${p.effort}` : ''}`, data };
    }

    case 'hr': {
      // F54: heart rate over a stretch of one day (a game, a lecture): what the Today chart zooms into
      const d = resolveDay(positional(args)[0] ?? flag(args, 'date') ?? today(ctx), today(ctx));
      const hm = (v: string | undefined, dflt: number): number | null => {
        if (v === undefined) return dflt;
        const mm = /^(\d{1,2}):(\d{2})$/.exec(v);
        return mm && Number(mm[1]) < 24 && Number(mm[2]) < 60 ? Number(mm[1]) * 60 + Number(mm[2]) : null;
      };
      const from = hm(flag(args, 'from'), 0), to = hm(flag(args, 'to'), 1440);
      if (!d || from === null || to === null || to <= from) return { ok: false, message: 'health hr [YYYY-MM-DD|today|yesterday] [--from HH:MM] [--to HH:MM] [--json]' };
      if (d > today(ctx)) return { ok: false, message: `${d} has not happened yet: health hr reads today or earlier.` };
      const { report, store, spans } = load(ctx, d, d);
      const a = localStart(d);
      const p = prepare({ days: store.readDays(utcDateOf(a - DAY_MS), utcDateOf(a + 2 * DAY_MS)), daily: store.readDaily(), spans }, a, a + DAY_MS);
      const calm = report.baseline.centerHr;
      const clock = (m: number): string => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      let n = 0, sum = 0, lo = Infinity, hi = -Infinity, hiAt = -1, above = 0;
      const tens: Array<{ at: string; hr: number | null }> = [];
      for (let t = from; t < to; t += 10) {
        let ts = 0, tn = 0;
        for (let i = t; i < Math.min(to, t + 10) && i < p.series.length; i++) {
          const v = p.series.hr[i]!;
          if (!Number.isFinite(v)) continue;
          n++; sum += v; tn++; ts += v;
          if (v < lo) lo = v;
          if (v > hi) { hi = v; hiAt = i; }
          if (calm !== null && v > calm + 15) above++;
        }
        tens.push({ at: clock(t), hr: tn ? Math.round(ts / tn) : null });
      }
      const data = n ? { from: clock(from), to: clock(to % 1440), minutes: n, min: Math.round(lo), avg: Math.round(sum / n), max: Math.round(hi), maxAt: clock(hiAt), calm: calm === null ? null : Math.round(calm), minutesAboveCalm: calm === null ? null : above, tenMinutes: tens } : null;
      if (json) return envOut(ctx, 'hr', args, rangeOne(ctx, d), data, report.demo, ['tenMinutes.hr is the mean of each 10 minutes (bpm); minutesAboveCalm counts minutes more than 15 bpm over your calm heart rate'], ['krnl health day', 'krnl health sync']);
      if (!data) return { ok: true, message: `No heart rate on ${d} between ${clock(from)} and ${clock(to % 1440)}. If it is today, the phone may not have sent it yet: krnl health sync.`, data: null };
      const bars = tens.filter((x) => x.hr !== null).map((x) => `  ${x.at}  ${String(x.hr).padStart(3)} bpm`).join('\n');
      return { ok: true, message: `${d} ${data.from}-${data.to}: ${data.min}-${data.max} bpm, average ${data.avg}, highest at ${data.maxAt}${data.calm !== null ? ` · your calm ${data.calm}, ${data.minutesAboveCalm} min well above it` : ''} (${n} minutes with a reading)\n${bars}`, data };
    }

    case 'nights': {
      const rc = rangeFor(ctx, args, 14);
      if (typeof rc === 'string') return bad(rc);
      const { report, store } = load(ctx, rc.range.from, rc.range.to);
      // F88: naps beside each night (readiness goes by the night alone)
      const daily = store.readDaily().days;
      const napMin = (date: string): number => (daily[date]?.naps ?? []).reduce((a, n) => a + n.minutesAsleep, 0);
      const rows = report.days.map((d) => ({ ...d.readiness, napMinutes: napMin(d.date) }));
      if (json) return envOut(ctx, 'nights', args, rc.range, { rows }, report.demo, ['a night belongs to the day it ends on'], ['krnl health explain readiness']);
      return { ok: true, message: rows.map((r) => `${readinessLine(r)}${r.napMinutes ? ` · naps ${r.napMinutes} min` : ''}`).join('\n'), data: rows.length };
    }

    case 'explain':
      return explain(positional(args)[0], json, ctx.now?.() ?? Date.now(), 'health');

    case 'export': {
      // Decision 74 F17: per-minute data is for the user, never for an assistant.
      if (ctx.byAssistant) return { ok: false, message: 'health export writes every stored minute to a file: it is for the user to run, not an assistant. Use health days, sessions or session <id> instead.', data: { exitCode: 1 } };
      const out = flag(args, 'out');
      if (!out) return { ok: false, message: 'health export --out <file.csv> [--range N | --from D --to D]' };
      const rc = rangeFor(ctx, args, 30);
      if (typeof rc === 'string') return bad(rc);
      const { from, to } = rc.range;
      const { store, spans } = load(ctx, from, to);
      const a = localStart(from); const b = localStart(addDaysYMD(to, 1));
      const p = prepare({ days: store.readDays(utcDateOf(a - DAY_MS), utcDateOf(b + DAY_MS)), daily: store.readDaily(), spans }, a, b);
      const work = spans.filter((s) => s.kind === 'work');
      const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
      const lines = ['utc_time,local_time,heart_rate,steps,hrv_rmssd,still,session_id,task,tag'];
      let wi = 0; let rows = 0;
      for (let i = 0; i < p.series.length; i++) {
        const t = p.series.start + i * MINUTE_MS;
        const hr = p.series.hr[i]!; const st = p.series.steps[i]!; const hv = p.series.hrv[i]!;
        if (!Number.isFinite(hr) && !Number.isFinite(st) && !Number.isFinite(hv)) continue;
        while (wi < work.length && work[wi]!.end <= t) wi++;
        const w = wi < work.length && work[wi]!.start <= t ? work[wi] : undefined;
        lines.push([new Date(t).toISOString(), localTime(new Date(t).toISOString()), Number.isFinite(hr) ? hr : '', Number.isFinite(st) ? st : '', Number.isFinite(hv) ? hv : '', p.still[i] ? 1 : 0, w ? esc(w.id) : '', w ? esc(w.label) : '', w?.tag ? esc(w.tag) : ''].join(','));
        rows++;
      }
      const path = isAbsolute(out) ? out : resolve(out);
      writeFileSync(path, lines.join('\n') + '\n', 'utf8');
      return { ok: true, message: `Wrote ${rows} minutes to ${path}`, data: { path, rows } };
    }

    case 'forget': {
      if (!has(args, 'yes')) return { ok: false, message: 'This deletes every stored heart-rate minute and night on this computer. Run `krnl health forget --yes` to go ahead.' };
      const fstore = new HealthStore(healthDirOf(ctx.boardPath));
      const before = fstore.readState();
      const stillConnected = before.connected;
      // health-server-sync F9: the owner's real data is forgotten everywhere; demo data only here.
      fstore.forget({ byOwner: before.demo !== true, at: ctx.now?.() ?? Date.now() });
      forgetHealthInCoach(ctx.boardPath, ctx.now?.() ?? Date.now());
      // F80: forget deletes the stored data and stops a sync that is running; it keeps the Google
      // connection, and (health-server-sync F25) no sync reads again what came before the forget
      return { ok: true, message: `${before.demo === true ? 'Demo data deleted.' : 'Stored health data deleted (and the coach\'s health-based notes), also on your KRNL0 server and other devices if sync is on.'}${stillConnected && before.demo !== true ? ' You are still connected to Google Health: syncs go on from now, and nothing from before this moment is read again (run `krnl health disconnect` to stop syncing).' : ''}` };
    }

    case 'demo': {
      const store = new HealthStore(healthDirOf(ctx.boardPath));
      const st = store.readState();
      if (st.connected) return { ok: false, message: 'Connected to Google Health: demo data would mix with yours. Disconnect first, or use another worktree.' };
      const realDays = store.listDays().filter((d) => !store.readDay(d)?.demo).length;
      if (realDays && !has(args, 'yes')) return { ok: false, message: `This folder holds ${realDays} days of your real health data. Demo data replaces it: run \`krnl health export --out backup.csv\` first if you want it, then \`krnl health demo --yes\`.` };
      const rc = rangeFor(ctx, args, 21);
      if (typeof rc === 'string') return bad(rc);
      const { from, to } = rc.range;
      const now = ctx.now?.() ?? Date.now();
      let real: WorkSpan[] = [];
      try { real = workSpansOf(foldTimeLog(queryTimeLog(dirname(ctx.boardPath), addDaysYMD(from, -BASELINE_DAYS - 1), to), { fromYMD: addDaysYMD(from, -BASELINE_DAYS - 1), toYMD: to }).spans); } catch { /* none */ }
      const seed = Number(flag(args, 'seed') ?? 7);
      const demo = makeDemo({ from, to, spans: real, seed: Number.isFinite(seed) ? seed : 7, now });
      store.forget();
      for (const d of demo.days) store.writeDay(d);
      store.mergeDaily(demo.daily);
      store.writeDemoSpans(demo.spans);
      store.patchState({ demo: true, connected: false, lastSyncAt: new Date(now).toISOString() });
      return { ok: true, message: `Demo data: ${demo.days.length} days of minutes, ${Object.keys(demo.daily).length} nights, ${demo.spans.length} made-up sessions (marked demo). Try: krnl health brief`, data: { days: demo.days.length, nights: Object.keys(demo.daily).length, sessions: demo.spans.length } };
    }

    case 'server': {
      // health-server-sync F21, F27: the KRNL0 server's Google Health sync, through the running app (it holds the sign-in)
      const [op = 'status'] = positional(args);
      if (op !== 'status' && op !== 'on' && op !== 'off') return { ok: false, message: 'health server [status|on|off] [--json]' };
      if (!ctx.health?.server) return needsApp;
      const r = await ctx.health.server(op);
      if (json) return envOut(ctx, 'server', args, null, ('data' in r && r.data ? r.data : {}) as object, false, [], []);
      return r.ok ? { ok: true, message: r.message, ...(r.data !== undefined ? { data: r.data } : {}) } : { ok: false, message: r.message };
    }

    case 'live': {
      // F68: live heart rate over Bluetooth, through the running app (the radio lives in the window)
      const [op = 'status', ...rest] = positional(args);
      if (op !== 'status' && op !== 'on' && op !== 'off' && op !== 'pick') return { ok: false, message: 'health live [status|on|off|pick [NAME]] [--json]' };
      if (!ctx.health?.live) {
        if (op !== 'status') return needsApp;
        const l = new HealthStore(healthDirOf(ctx.boardPath)).readState().live;
        const v: LiveView = { ...OFF_VIEW, on: !!l?.on, device: l?.device ?? null };
        const line = `${liveStatusLine(v, ctx.now?.() ?? Date.now())}\nKRNL0 is not running, so nothing is read now.`;
        if (json) return envOut(ctx, 'live', args, null, { ...v, appOpen: false }, false, ['KRNL0 is not running, so nothing is read now.'], []);
        return { ok: true, message: line, data: { ...v, appOpen: false } };
      }
      const r = await ctx.health.live(op, rest.length ? rest.join(' ') : undefined);
      if (!r.ok) return { ok: false, message: r.message };
      if (json) return envOut(ctx, 'live', args, null, { ...(r.data as object), appOpen: true }, false, [], []);
      return { ok: true, message: r.message, data: r.data };
    }

    default:
      return { ok: false, message: `unknown: health ${sub}\n${HELP}` };
  }
}

export const HELP = [
  'krnl health: your watch (Google Health / Fitbit) beside your study sessions',
  '  status [--json]                      connection, device, last sync, data stored',
  '  setup [--client <file> | --find]     use your own Google project (no user limit); without a file: the steps',
  '  setup --prompt [--os win|mac|linux]  a prompt for your own AI tool to do the setup with you',
  '  setup ai <step> [--agent N] [--note T]  (for AI tools) report a setup step; the Health window shows it live',
  '  connect [shared|own] [--days N]      sign in (browser); the last N days (default 14, up to 90) are read in the background',
  '  sync [--days N]                      read new data now (it also runs every 15 minutes, every 5 in a session)',
  '  disconnect                           sign out (stored data stays; your KRNL0 server stops syncing it too)',
  '  server [status|on|off]               your KRNL0 server syncs Google Health, also while this computer is off (on hands it the sign-in)',
  '  brief [range] [--json]               everything in one page: start here (assistants too); range = --range N | --from D --to D (default 30 days)',
  '  (status, brief, day, now, hr: sync first when the data is over 10 minutes old; --fresh always, --no-sync never)',
  '  days [range] [--json]                one row per day: readiness, sleep, resting HR, HRV, focus, load',
  '  sessions [range] [--tag t]           each study session: load, bpm over calm, drift (default 7 days)',
  '  session <id> [--json]                one session, every 5 minutes',
  '  day [YYYY-MM-DD] [--json]            a day: readiness, sleep, sessions, heart rate per hour',
  '  now [--json]                         the newest heart rate, when it was, and its effort word',
  '  live [status|on|off] [--json]        live heart rate over Bluetooth while a session runs: on, off, or how it is (newest bpm)',
  '  live pick [NAME]                     find a watch sharing heart rate whose name holds NAME (default fitbit), test it, use it',
  '  hr [DAY] [--from HH:MM] [--to HH:MM] [--json]   heart rate over a stretch of a day: lowest, average, highest, per 10 minutes',
  '  nights [--range N] [--json]          readiness per night (HRV, resting heart rate, sleep)',
  '  tags | insights [range]              load per tag · patterns with their evidence (default 30 days)',
  '  explain [metric|topic] [--json]      what load, baseline, drift, readiness … mean and how they are made',
  '  export --out <file.csv> [range]      every stored minute with its session (for you; refused for assistants)',
  '  forget --yes                         delete stored health data',
  '  demo [--days N] [--yes]              synthetic data to try it without a watch (--yes replaces real stored data)',
  '  window [--view now|today|patterns|coach] [--range 14|30|90] [--stage lime|dark]   the Health window: Now, Today, Patterns or Coach',
  '  probe [--date YYYY-MM-DD]            raw Google answers for one day (checks the connection)',
  '  assistant [allow|deny|reset]         may the in-app assistant read your health data? (you are asked once)',
].join('\n');
