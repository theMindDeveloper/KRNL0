// The nights and naps the Calendar and the Clock show (health-biometrics F88): asked for
// when drawn, from this computer's health files or the website's synced copy,
// and again when new health data arrives. Nothing of it goes on the board.

import { useEffect, useState } from 'react';
import type { SleepOnCalendar } from '../../shared/health/sleepSpans';
import type { Node } from '../../shared/types/node';
import { calendarLayersOf, type CalendarState } from '../components/nodes/CalendarNode/types';
import { useBoardStore } from '../store/boardStore';

/** `ready`: the answer is in (before it, "no nights" would be a guess). */
export type SleepData = SleepOnCalendar & { ready?: boolean };
const NONE: SleepData = { spans: [], any: false };

const calendarOf = (nodes: readonly Node[] | undefined): Node | undefined => nodes?.find((n) => n.kind === 'calendar' && n.isMother);

/** One switch for both windows: the Calendar's "Sleep and naps". */
export const useSleepShown = (): boolean =>
  useBoardStore((s) => calendarLayersOf(calendarOf(s.board?.nodes)?.state as CalendarState | undefined).sleep);

/** The second switch: the stages as a coloured graph. */
export const useStagesShown = (): boolean =>
  useBoardStore((s) => calendarLayersOf(calendarOf(s.board?.nodes)?.state as CalendarState | undefined).sleepStages);

/** Changes them, on the Calendar that holds them. */
export function setSleepLayers(layers: { sleep?: boolean; sleepStages?: boolean }): void {
  const id = calendarOf(useBoardStore.getState().board?.nodes)?.id;
  if (id) void import('../components/Canvas/commandDispatch').then(({ makeCommandHandler }) => makeCommandHandler(id)('calendar.setLayers', layers));
}

/** The last answers, so a window shown again has its nights in the first frame. */
const kept = new Map<string, SleepData>();

export function useSleep(from: string, to: string): SleepData {
  const [data, setData] = useState<SleepData>(() => kept.get(`${from}|${to}`) ?? NONE);
  useEffect(() => {
    const api = window.krnl;
    if (!api?.healthSleep || !from || !to) return undefined;
    let gone = false;
    const read = (): void => {
      void api.healthSleep!(from, to).then((d) => { const next = { ...(d as SleepOnCalendar), ready: true }; if (kept.size > 12) kept.clear(); kept.set(`${from}|${to}`, next); if (!gone) setData(next); }).catch(() => { /* no health data: no sleep */ });
    };
    read();
    const off = api.onHealthChanged?.(read);
    return () => { gone = true; off?.(); };
  }, [from, to]);
  return data;
}
