// The Health window's own state (health-biometrics F18-F27). The numbers come
// from the main process (IPC health:data); the board keeps only what the window
// shows, so it reopens the way it was left.

export type HealthView = 'day' | 'nights' | 'patterns';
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

export const defaultHealthState = (): HealthNodeState => ({ view: 'day', rangeDays: 30, stage: 'lime' });

const VIEWS: readonly HealthView[] = ['day', 'nights', 'patterns'];

/** health.set — change the view, range or stage; anything else is ignored. */
export function healthSet(state: Partial<HealthNodeState> | undefined, args: Record<string, unknown>): HealthNodeState {
  const base = { ...defaultHealthState(), ...(state ?? {}) };
  const view = VIEWS.includes(args['view'] as HealthView) ? (args['view'] as HealthView) : base.view;
  const r = Number(args['rangeDays']);
  const rangeDays = (HEALTH_RANGES as readonly number[]).includes(r) ? (r as HealthRange) : base.rangeDays;
  const stage = args['stage'] === 'lime' || args['stage'] === 'dark' ? args['stage'] : base.stage;
  return { view, rangeDays, stage };
}
