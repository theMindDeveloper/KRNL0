// The Health window's own state (health-biometrics F18-F27). The numbers come
// from the main process (IPC health:data); the board keeps only what the window
// shows, so it reopens the way it was left.

/** Now (the running session), Today (can I work hard, how it went), Sleep (your nights and the days after them) and Patterns (what works for you), design v4, owner 2026-12-11. */
export type HealthView = 'now' | 'today' | 'sleep' | 'patterns' | 'coach';
export type HealthStage = 'lime' | 'dark';
export const HEALTH_RANGES = [14, 30, 90] as const;
export type HealthRange = (typeof HEALTH_RANGES)[number];

export interface HealthNodeState {
  view: HealthView;
  rangeDays: HealthRange;
  /** The panel the Fitbit Air sits on: KRNL0 lime (owner's pick, 2026-12-11) or dark. */
  stage: HealthStage;
}

export type HealthConfig = Record<string, unknown>;

export const defaultHealthState = (): HealthNodeState => ({ view: 'today', rangeDays: 30, stage: 'lime' });

const VIEWS: readonly HealthView[] = ['now', 'today', 'sleep', 'patterns', 'coach'];
/** The first window's views (Day, Nights) open as Today. */
export const viewOf = (v: unknown): HealthView => (v === 'patterns' ? 'patterns' : v === 'now' ? 'now' : v === 'coach' ? 'coach' : v === 'sleep' ? 'sleep' : 'today');

/** health.set — change the view, range or stage; anything else is ignored. */
export function healthSet(state: Partial<HealthNodeState> | undefined, args: Record<string, unknown>): HealthNodeState {
  const base = { ...defaultHealthState(), ...(state ?? {}) };
  const view = VIEWS.includes(args['view'] as HealthView) ? (args['view'] as HealthView) : viewOf(base.view);
  const r = Number(args['rangeDays']);
  const rangeDays = (HEALTH_RANGES as readonly number[]).includes(r) ? (r as HealthRange) : base.rangeDays;
  const stage = args['stage'] === 'lime' || args['stage'] === 'dark' ? args['stage'] : base.stage;
  return { view, rangeDays, stage };
}
