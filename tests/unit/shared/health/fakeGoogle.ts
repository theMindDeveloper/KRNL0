// A fake Google Health for sync tests: heart rate and steps by time, paging, and the token endpoint.
export const MIN = 60_000;
export const utcStart = (d: string): number => Date.parse(`${d}T00:00:00Z`);

export class FakeGoogle {
  hr = new Map<number, number>();
  steps: Array<{ start: number; end: number; count: number }> = [];
  nights: Array<{ start: number; end: number; date: string }> = [];
  calls: Array<{ type: string; from?: string; to?: string }> = [];
  tokenStatus = 200;
  tokenError: string | null = null;
  /** Called before each data answer (to act in the middle of a sync). */
  before?: (type: string) => void;
  addHr(date: string, fromMin: number, toMin: number, bpm = 70, everySec = 60): void {
    const s = utcStart(date);
    for (let t = s + fromMin * MIN; t < s + toMin * MIN; t += everySec * 1000) this.hr.set(t, bpm);
  }
  fetch = async (input: unknown): Promise<Response> => {
    const url = String(input);
    if (url.includes('oauth2.googleapis.com/token')) {
      if (this.tokenError) return json({ error: this.tokenError }, 400);
      return json({ access_token: 'at', expires_in: 3600 }, this.tokenStatus);
    }
    const u = new URL(url);
    if (u.pathname.endsWith('/pairedDevices')) return json({ pairedDevices: [{ name: 'users/me/pairedDevices/d1', model: 'Fitbit Air', battery: { level: 66 } }] });
    const m = /dataTypes\/([^/]+)\/dataPoints/.exec(u.pathname);
    if (!m) return json({}, 404);
    const type = m[1]!;
    const filter = u.searchParams.get('filter') ?? '';
    const q = [...filter.matchAll(/"([^"]+)"/g)].map((x) => x[1]!);
    this.calls.push({ type, from: q[0], to: q[1] });
    this.before?.(type);
    let pts: unknown[] = [];
    if (type === 'heart-rate') {
      const a = Date.parse(q[0]!), b = Date.parse(q[1]!);
      pts = [...this.hr].filter(([t]) => t >= a && t < b).sort((x, y) => x[0] - y[0])
        .map(([t, bpm]) => ({ heartRate: { sampleTime: { physicalTime: new Date(t).toISOString() }, beatsPerMinute: bpm } }));
    } else if (type === 'steps') {
      const a = Date.parse(q[0]!), b = Date.parse(q[1]!);
      pts = this.steps.filter((s) => s.start >= a && s.start < b)
        .map((s) => ({ steps: { interval: { startTime: new Date(s.start).toISOString(), endTime: new Date(s.end).toISOString() }, count: String(s.count) } }));
    }
    return json({ dataPoints: pts });
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
