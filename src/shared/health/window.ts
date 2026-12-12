// What the Health window receives from the main process (IPC health:data,
// health-biometrics F18-F27). Pure types, shared by main and renderer.

import type { HealthReport } from './engine';
import type { Pulse } from './pulse';
import type { SessionScore } from './session';
import type { HealthState } from './types';
import type { HealthMeaning } from './meaning';

/** The timer's running session, as the window passes it (health-biometrics F35). */
export interface LiveSpanInput {
  /** ms epoch the work started (pauses not counted out). */
  start: number;
  label: string;
  tag: string | null;
  taskId: string | null;
}

/** What the Health window draws for one local day (F21). */
export interface HealthDayDetail {
  date: string;
  /** Heart rate per 5 minutes of the local day (288 values, walking left out). */
  curve: Array<number | null>;
  /** Heart rate per minute of the local day (1440 values, walking kept), for the zoomable chart (F54). */
  minutes?: Array<number | null>;
  /** Walks: [start minute, end minute] of the local day. */
  walks: Array<[number, number]>;
  /** Minute of the day the night ended / the next night began (null when unknown). */
  wakeMin: number | null;
  bedMin: number | null;
  sessions: SessionScore[];
  calm: number | null;
  steps: number;
  /** Latest heart rate in the last 20 minutes, today only. */
  nowHr: number | null;
  /** Minute of the day now (today only). */
  nowMin: number | null;
}

export interface HealthWindowData {
  state: HealthState;
  storedDays: number;
  report: HealthReport;
  day: HealthDayDetail;
  /** What it means for work (F29-F34): verdict, session rows, advice, patterns. */
  meaning: HealthMeaning;
  /** Sleep stage minutes per night of the report's days. */
  stages: Record<string, { deep: number | null; rem: number | null; light: number | null }>;
  /** The newest heart rate and its age (F51); null when nothing in the last 12 hours. */
  pulse?: Pulse | null;
}
