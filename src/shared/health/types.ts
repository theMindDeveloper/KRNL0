// Study biometrics (Decision 76, docs/06-requirements/health-biometrics.md).
// Shared types for what KRNL0 stores from Google Health and what the
// analytics give back. Pure: no fs, no Electron, no React.

/** Minutes in a UTC day; every minute file holds arrays of this length. */
export const MINUTES_PER_DAY = 1440;
export const MINUTE_MS = 60_000;
export const DAY_MS = 86_400_000;

/**
 * One UTC day of minutes (F5). Index i = minute i after 00:00 UTC. `null` =
 * nothing measured that minute. Heart rate is folded from every sample in the
 * minute; steps are summed; HRV (RMSSD, ms) is the mean of the minute's samples.
 */
export interface MinuteDay {
  v: 1;
  /** UTC date, YYYY-MM-DD. */
  date: string;
  hr: Array<number | null>;
  hrMin: Array<number | null>;
  hrMax: Array<number | null>;
  /** Samples folded into the minute. */
  hrN: Array<number | null>;
  steps: Array<number | null>;
  hrv: Array<number | null>;
  /** Share (0–1) of the minute's heart-rate samples Google marked as moving (motion context); absent on older files. */
  move?: Array<number | null>;
  /** F67: 1 where the minute's heart rate was read over Bluetooth during a session (Google had none yet); absent on older files. */
  ble?: Array<number | null>;
  /** Synthetic (krnl health demo, F16). */
  demo?: boolean;
}

export interface SleepNight {
  /** ISO start / end of the main sleep. */
  start: string;
  end: string;
  minutesAsleep: number;
  minutesAwake: number;
  minutesInBed: number;
  /** asleep ÷ in bed, 0–1. */
  efficiency: number;
  deepMin?: number;
  lightMin?: number;
  remMin?: number;
  /** Times woken (AWAKE stages). */
  wakeCount?: number;
  minutesToFallAsleep?: number;
}

/** A sleep beside the night's main one (F88). */
export interface SleepNap {
  start: string;
  end: string;
  minutesAsleep: number;
}

/** Daily values (civil date of the wearer, the day the night ends on). */
export interface DailyHealth {
  restingHr?: number;
  /** Nightly HRV, RMSSD in ms. */
  hrvRmssd?: number;
  hrvDeepRmssd?: number;
  nonRemHr?: number;
  respRate?: number;
  spo2?: number;
  /** Sleep skin-temperature change from the personal baseline, °C. */
  /** Mean skin temperature during sleep (°C) and the user's 30-night median, from Google. */
  tempNightly?: number;
  tempBaseline?: number;
  tempDelta?: number;
  sleep?: SleepNight;
  /** F88: every other sleep that ended that day. Only shown (the Calendar, `krnl health nights`): readiness goes by the night. */
  naps?: SleepNap[];
  /** F89: the night's stages in order (stages.ts), for the night that began at `start`. Beside `sleep`, not in it, so a KRNL0 that does not know them never drops them in a merge. */
  stages?: { start: string; seq: string };
  demo?: boolean;
  /** health-server-sync F2: when Google last gave each value (field → ISO): a newer read wins on every device, also when it is smaller. */
  read?: Record<string, string>;
}

export interface DailyFile {
  v: 1;
  days: Record<string, DailyHealth>;
}

export type HealthMode = 'shared' | 'own';

export type HealthScopeKey = 'metrics' | 'activity' | 'sleep' | 'settings';

export interface PairedDevice {
  id: string;
  model: string;
  type?: string;
  battery?: number;
  batteryStatus?: string;
  lastSyncTime?: string;
}

/** Sync state, not secret (F6). */
export interface HealthState {
  v: 1;
  connected: boolean;
  mode?: HealthMode;
  account?: string;
  healthUserId?: string;
  scopes?: HealthScopeKey[];
  devices?: PairedDevice[];
  /** Last finished sync (ISO). */
  lastSyncAt?: string;
  lastSyncError?: string;
  /** Per type, the last sync's values sent by Google and values read. */
  lastSyncParse?: Record<string, { raw: number; parsed: number }>;
  /** F60: how long the last sync took (ms) and how many requests it sent. */
  lastSyncMs?: number;
  lastSyncRequests?: number;
  /** Last UTC day fully read for minute types (YYYY-MM-DD). */
  minutesThrough?: string;
  /** Last civil day read for daily types. */
  dailyThrough?: string;
  /** Decision 76: may the in-app assistant read health data? Unset = not asked yet. */
  assistant?: 'allowed' | 'denied';
  assistantAt?: string;
  /** Data came from krnl health demo. */
  demo?: boolean;
  /** F73: UTC days whose minute file was unreadable (moved aside): the next sync reads them whole again. */
  refetchDays?: string[];
  /** F73: daily.json was unreadable and had no good copy: the next sync reads 90 days of nights again. */
  backfillDaily?: boolean;
  /** F88, F89: naps and stages were read for the last 90 days (a KRNL0 before them stored neither); then routine syncs keep up. */
  sleepDetailRead?: boolean;
  /** F80: the Google account whose data is stored (kept through a disconnect, cleared by forget). */
  dataAccount?: string;
  /** F80: counts `krnl health forget`; a sync that sees it change stops writing. */
  forgetGen?: number;
  /** F73: this state was rebuilt from the files after state.json was unreadable; the app confirms the sign-in. */
  rebuiltAt?: string;
  /** F63: live heart rate over Bluetooth: turned on, and the watch picked in the guided setup. */
  live?: { on: boolean; device?: { id: string; name: string } };
}

/** A work span from the time log, as the analytics need it. */
export interface WorkSpan {
  id: string;
  taskId: string | null;
  label: string;
  tag: string | null;
  kind: 'work' | 'break';
  /** ms epoch */
  start: number;
  end: number;
  /** F74 (audit): a joined block's worked time in ms, its pieces summed without the pauses between them. */
  worked?: number;
}
