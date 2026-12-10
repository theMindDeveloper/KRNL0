// `krnl health …` (Decision 73, health-biometrics F1–F16). Reads (brief,
// sessions, session, day, tags, insights, export, status) work from files
// alone, without the window. Connecting, syncing and probing need the app.

import { existsSync, readdirSync, statSync, writeFileSync } from 'fs';
import { dirname, isAbsolute, join, resolve } from 'path';
import { homedir } from 'os';
import type { SysResult } from '../SysFacade';
import type { HealthPort } from '../../shared/health/port';
import { HealthStore, healthDirOf } from '../../main/health/store';
import { queryTimeLog } from '../../main/persistence/timelog';
import { foldTimeLog } from '../../shared/timelog';
import { addDaysYMD, isValidYMD, localYMD } from '../../shared/ymd';
import { BASELINE_DAYS, buildHealthReport, prepare, type HealthReport } from '../../shared/health/engine';
import { workSpansOf } from '../../shared/health/spans';
import { briefText, dayText, DISCLAIMER, localTime, readinessLine, sessionDetailText, sessionLine, statusLines } from '../../shared/health/digest';
import { utcDateOf } from '../../shared/health/minutes';
import { makeDemo } from '../../shared/health/synthetic';
import { DAY_MS, MINUTE_MS, type WorkSpan } from '../../shared/health/types';
import type { SessionScore } from '../../shared/health/session';

export interface HealthCtx {
  boardPath: string;
  health?: HealthPort;
  now?: () => number;
  /** An AI assistant runs this (bin/krnl.js caller): health reads need the user's one-time OK (F17). */
  byAssistant?: boolean;
}

/** Commands that read the user's health data (F17). */
const READS = new Set(['brief', 'sessions', 'session', 'day', 'nights', 'tags', 'insights', 'export', 'probe']);

/** F17 — the assistant may read health data only after the user said yes, once. */
function assistantGate(ctx: HealthCtx, sub: string | undefined): SysResult | null {
  if (!ctx.byAssistant || !sub || !READS.has(sub)) return null;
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
    if (a.startsWith('--')) { if (!a.includes('=') && i + 1 < args.length && !args[i + 1]!.startsWith('--') && !['json', 'yes', 'find', 'wait'].includes(a.slice(2))) i++; continue; }
    out.push(a);
  }
  return out;
};
function rangeOf(args: readonly string[], dflt: number): number | string {
  const raw = flag(args, 'range') ?? flag(args, 'days');
  if (raw === undefined) return dflt;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 365 ? n : '--range must be a whole number of days, 1–365';
}

// ── loading ──────────────────────────────────────────────────────────────────

const localStart = (ymd: string): number => { const [y, m, d] = ymd.split('-').map(Number) as [number, number, number]; return new Date(y, m - 1, d).getTime(); };

interface Loaded {
  store: HealthStore;
  report: HealthReport;
  spans: WorkSpan[];
}

function spansFor(ctx: HealthCtx, store: HealthStore, from: string, to: string): WorkSpan[] {
  const boardDir = dirname(ctx.boardPath);
  let spans: WorkSpan[] = [];
  try {
    const entries = queryTimeLog(boardDir, from, to);
    spans = workSpansOf(foldTimeLog(entries, { fromYMD: from, toYMD: to }).spans);
  } catch { /* no log yet */ }
  if (store.readState().demo) spans = [...spans, ...store.readDemoSpans()].sort((a, b) => a.start - b.start);
  return spans;
}

function load(ctx: HealthCtx, from: string, to: string): Loaded {
  const store = new HealthStore(healthDirOf(ctx.boardPath));
  const winFrom = addDaysYMD(from, -BASELINE_DAYS - 1);
  const days = store.readDays(utcDateOf(localStart(winFrom) - DAY_MS), utcDateOf(localStart(to) + 2 * DAY_MS));
  const spans = spansFor(ctx, store, winFrom, to);
  const report = buildHealthReport({ days, daily: store.readDaily(), spans, from, to, now: ctx.now?.() ?? Date.now() });
  return { store, report, spans };
}

const today = (ctx: HealthCtx): string => localYMD(new Date(ctx.now?.() ?? Date.now()));

function compactSession(s: SessionScore): Omit<SessionScore, 'bins'> {
  const { bins: _bins, ...rest } = s;
  return rest;
}

// ── setup guide (F2) ─────────────────────────────────────────────────────────

export const SETUP_GUIDE = [
  'Connect with your own Google project (free, about 5 minutes, no limit on you):',
  '',
  '  1. Make a project:      https://console.cloud.google.com/projectcreate   (name it "KRNL0 Health")',
  '  2. Turn on the API:     https://console.cloud.google.com/apis/library/health.googleapis.com   → Enable',
  '  3. Name the app:        https://console.cloud.google.com/auth/branding   → app name "KRNL0", your email, Save',
  '     Audience:            https://console.cloud.google.com/auth/audience   → External, then "Publish app" → In production',
  '                          (left in Testing, Google ends your sign-in every 7 days)',
  '  4. Allow the data:      https://console.cloud.google.com/auth/scopes   → Add or remove scopes → filter "Google Health API" → tick:',
  '                          googlehealth.health_metrics_and_measurements.readonly, googlehealth.activity_and_fitness.readonly,',
  '                          googlehealth.sleep.readonly, googlehealth.settings.readonly → Update → Save',
  '  5. Make the key:        https://console.cloud.google.com/auth/clients   → Create client → Desktop app → Create → Download JSON',
  '  6. Back here:           krnl health setup --find        (picks the newest client_secret_….json in Downloads)',
  '                     or   krnl health setup --client "<path to the downloaded file>"',
  '                     then krnl health connect own',
  '',
  'Google will say "Google hasn\'t verified this app". That is expected: it is your own app. Choose Advanced → Go to KRNL0.',
  'Before connecting, open the Google Health (Fitbit) app on your phone once with the same Google account.',
  'Shortcut for steps 1–2 if you use the gcloud tool:  gcloud projects create krnl0-health-<something> && gcloud services enable health.googleapis.com --project krnl0-health-<something>',
].join('\n');

/** The newest Google client file in a folder (F2 "--find"). */
export function findClientFile(dir: string): string | null {
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir)
    .filter((f) => /^client_secret_.*\.json$/i.test(f))
    .map((f) => ({ f: join(dir, f), t: statSync(join(dir, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  return files[0]?.f ?? null;
}

// ── commands ─────────────────────────────────────────────────────────────────

export async function runHealth(ctx: HealthCtx, sub: string | undefined, args: readonly string[]): Promise<SysResult> {
  const json = has(args, 'json');
  const gate = assistantGate(ctx, sub);
  if (gate) return gate;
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
      if (json) return { ok: true, message: JSON.stringify(data), data };
      const lines = statusLines(st, stored.length);
      if (clients) lines.push(`  can connect with: ${[clients.shared ? 'KRNL0 shared app' : null, clients.own ? 'your own Google project' : null].filter(Boolean).join(', ') || 'nothing yet (krnl health setup)'}`);
      return { ok: true, message: lines.join('\n'), data };
    }

    case 'setup': {
      let file = flag(args, 'client');
      if (has(args, 'find')) {
        file = findClientFile(join(homedir(), 'Downloads')) ?? undefined;
        if (!file) return { ok: false, message: 'No client_secret_….json in your Downloads folder. Download it from step 5, or give the path: krnl health setup --client "<file>"' };
      }
      if (!file) return { ok: true, message: SETUP_GUIDE };
      if (!ctx.health) return needsApp;
      const abs = isAbsolute(file) ? file : resolve(file);
      const res = await ctx.health.useOwnClient(abs);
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
      const res = await ctx.health.connect(mode, { ...(days ? { days: Number(days) } : {}), ...(has(args, 'wait') ? { wait: true } : {}) });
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
      const range = rangeOf(args, 14);
      if (typeof range === 'string') return { ok: false, message: range };
      const to = today(ctx);
      const { store, report } = load(ctx, addDaysYMD(to, -(range - 1)), to);
      if (json) {
        const data = {
          note: DISCLAIMER, from: report.from, to: report.to, demo: report.demo, status: store.readState(), baseline: report.baseline, quality: report.quality,
          lastNight: [...report.days].reverse().find((d) => d.readiness.state !== 'unknown')?.readiness ?? null,
          findings: report.findings, tags: report.tags,
          topSessions: report.sessions.filter((s) => s.status === 'scored').sort((a, b) => b.load! - a.load!).slice(0, 8).map(compactSession),
          days: report.days.map((d) => ({ date: d.date, focusMin: d.focusMin, sessions: d.sessions, meanLoad: d.meanLoad, sleepMin: d.sleepMin, restingHr: d.restingHr, hrv: d.hrv, readiness: d.readiness.state, readinessScore: d.readiness.score })),
        };
        return { ok: true, message: JSON.stringify(data), data };
      }
      return { ok: true, message: briefText(report, store.readState(), store.listDays().length), data: { findings: report.findings.length } };
    }

    case 'sessions': {
      const range = rangeOf(args, 7);
      if (typeof range === 'string') return { ok: false, message: range };
      const to = today(ctx);
      const { report } = load(ctx, addDaysYMD(to, -(range - 1)), to);
      const tag = flag(args, 'tag')?.toLowerCase();
      const list = report.sessions.filter((s) => !tag || (s.tag ?? 'untagged').toLowerCase() === tag);
      if (json) { const data = list.map(compactSession); return { ok: true, message: JSON.stringify(data), data }; }
      if (!list.length) return { ok: true, message: `No study sessions in the last ${range} days${tag ? ` tagged ${tag}` : ''}.`, data: [] };
      return { ok: true, message: [`sessions · last ${range} days${report.demo ? ' · DEMO DATA' : ''}`, ...list.map(sessionLine)].join('\n'), data: list.length };
    }

    case 'session': {
      const ref = positional(args)[0]?.replace(/^#/, '');
      if (!ref) return { ok: false, message: 'health session <id> (the #id at the end of a `health sessions` line)' };
      const to = today(ctx);
      const { report } = load(ctx, addDaysYMD(to, -89), to);
      const hits = report.sessions.filter((s) => s.id === ref || s.id.startsWith(ref));
      if (hits.length !== 1) return { ok: false, message: hits.length ? `"${ref}" matches ${hits.length} sessions; give more of the id` : `No session "${ref}" in the last 90 days` };
      const s = hits[0]!;
      return json ? { ok: true, message: JSON.stringify(s), data: s } : { ok: true, message: sessionDetailText(s), data: s };
    }

    case 'day': {
      const date = positional(args)[0] ?? today(ctx);
      const d = date === 'today' ? today(ctx) : date === 'yesterday' ? addDaysYMD(today(ctx), -1) : date;
      if (!isValidYMD(d)) return { ok: false, message: 'health day [YYYY-MM-DD|today|yesterday]' };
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
      if (json) { const data = { ...day, sessions: report.sessions.map(compactSession), hourly }; return { ok: true, message: JSON.stringify(data), data }; }
      return { ok: true, message: dayText(day, report.sessions, hourly), data: { date: d } };
    }

    case 'tags': {
      const range = rangeOf(args, 30);
      if (typeof range === 'string') return { ok: false, message: range };
      const to = today(ctx);
      const { report } = load(ctx, addDaysYMD(to, -(range - 1)), to);
      if (json) return { ok: true, message: JSON.stringify(report.tags), data: report.tags };
      if (!report.tags.length) return { ok: true, message: 'No study sessions in range.', data: [] };
      return {
        ok: true,
        message: [`load by tag · last ${range} days`, ...report.tags.map((t) => `${t.tag.padEnd(12)} ${String(t.sessions).padStart(3)} sessions (${t.scored} scored) ${String(t.minutes).padStart(5)} min  load ${t.meanLoad ?? '–'}  ${t.meanElevation === null ? '–' : `${t.meanElevation > 0 ? '+' : ''}${t.meanElevation}`} bpm  drift ${t.meanDrift ?? '–'}/10m`)].join('\n'),
        data: report.tags,
      };
    }

    case 'insights': {
      const range = rangeOf(args, 30);
      if (typeof range === 'string') return { ok: false, message: range };
      const to = today(ctx);
      const { report } = load(ctx, addDaysYMD(to, -(range - 1)), to);
      if (json) return { ok: true, message: JSON.stringify(report.findings), data: report.findings };
      if (!report.findings.length) return { ok: true, message: 'No patterns yet: they need about two weeks of study sessions with the watch on.', data: [] };
      return { ok: true, message: report.findings.map((f, i) => `${i + 1}. [${f.confidence}, n=${f.n}] ${f.title}\n   ${f.evidence}\n   try: ${f.suggestion}`).join('\n'), data: report.findings };
    }

    case 'nights': {
      const range = rangeOf(args, 14);
      if (typeof range === 'string') return { ok: false, message: range };
      const to = today(ctx);
      const { report } = load(ctx, addDaysYMD(to, -(range - 1)), to);
      const rows = report.days.map((d) => d.readiness);
      if (json) return { ok: true, message: JSON.stringify(rows), data: rows };
      return { ok: true, message: rows.map(readinessLine).join('\n'), data: rows.length };
    }

    case 'export': {
      const out = flag(args, 'out');
      if (!out) return { ok: false, message: 'health export --out <file.csv> [--range N]' };
      const range = rangeOf(args, 30);
      if (typeof range === 'string') return { ok: false, message: range };
      const to = today(ctx);
      const from = addDaysYMD(to, -(range - 1));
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
      new HealthStore(healthDirOf(ctx.boardPath)).forget();
      return { ok: true, message: 'Stored health data deleted.' };
    }

    case 'demo': {
      const store = new HealthStore(healthDirOf(ctx.boardPath));
      const st = store.readState();
      if (st.connected) return { ok: false, message: 'Connected to Google Health: demo data would mix with yours. Disconnect first, or use another worktree.' };
      const realDays = store.listDays().filter((d) => !store.readDay(d)?.demo).length;
      if (realDays && !has(args, 'yes')) return { ok: false, message: `This folder holds ${realDays} days of your real health data. Demo data replaces it: run \`krnl health export --out backup.csv\` first if you want it, then \`krnl health demo --yes\`.` };
      const range = rangeOf(args, 21);
      if (typeof range === 'string') return { ok: false, message: range };
      const to = today(ctx);
      const from = addDaysYMD(to, -(range - 1));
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

    default:
      return { ok: false, message: `unknown: health ${sub}\n${HELP}` };
  }
}

export const HELP = [
  'krnl health: your watch (Google Health / Fitbit) beside your study sessions',
  '  status [--json]                      connection, device, last sync, data stored',
  '  setup [--client <file> | --find]     use your own Google project (no user limit); without a file: the steps',
  '  connect [shared|own] [--days N]      sign in (browser); the last N days (default 14, up to 90) are read in the background',
  '  sync [--days N]                      read new data now (it also runs every 15 minutes)',
  '  disconnect                           sign out (stored data stays)',
  '  brief [--range N] [--json]           everything in one page: start here (assistants too)',
  '  sessions [--range N] [--tag t]       each study session: load, bpm over calm, drift',
  '  session <id> [--json]                one session, every 5 minutes',
  '  day [YYYY-MM-DD] [--json]            a day: readiness, sleep, sessions, heart rate per hour',
  '  nights [--range N] [--json]          readiness per night (HRV, resting heart rate, sleep)',
  '  tags | insights [--range N]          load per tag · patterns with their evidence',
  '  export --out <file.csv> [--range N]  every stored minute with its session',
  '  forget --yes                         delete stored health data',
  '  demo [--days N] [--yes]              synthetic data to try it without a watch (--yes replaces real stored data)',
  '  probe [--date YYYY-MM-DD]            raw Google answers for one day (checks the connection)',
  '  assistant [allow|deny|reset]         may the in-app assistant read your health data? (you are asked once)',
].join('\n');
