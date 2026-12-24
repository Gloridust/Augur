import { describe, expect, it } from 'vitest';
import { focusSlices } from '../src/ml/insights';
import type { TabEvent } from '../src/shared/types';
import { freshWorld } from './harness';

const MIN = 60_000;
const at = (h: number, m = 0, day = 10) => new Date(2026, 11, day, h, m).getTime();
const ev = (type: string, ts: number, domain: string, focusMs?: number, tabId = 1) => ({ type, ts, domain, tabId, focusMs }) as TabEvent;
const perSite = (events: TabEvent[], from = at(0), to = at(0, 0, 11)) => {
  const out: Record<string, number> = {};
  for (const s of focusSlices(events, from, to)) out[s.domain] = (out[s.domain] ?? 0) + s.ms / MIN;
  return out;
};

describe('time in view', () => {
  it('counts a tab that is still open', () => {
    expect(perSite([ev('focus', at(9), 'a.com'), ev('blur', at(9, 40), 'a.com', 40 * MIN)])).toEqual({ 'a.com': 40 });
  });

  it('splits a stretch between the sites the tab showed', () => {
    const events = [ev('focus', at(9), 'a.com'), ev('navigate', at(9, 10), 'b.com'), ev('blur', at(9, 30), 'b.com', 30 * MIN)];
    expect(perSite(events)).toEqual({ 'a.com': 10, 'b.com': 20 });
  });

  it('gives each day its own share across midnight', () => {
    const events = [ev('focus', at(23, 50), 'a.com'), ev('blur', at(0, 20, 11), 'a.com', 30 * MIN)];
    expect(perSite(events)).toEqual({ 'a.com': 10 });
    expect(perSite(events, at(0, 0, 11), at(0, 0, 12))).toEqual({ 'a.com': 20 });
  });

  it('ignores a stretch whose end was missed, and the running total on close', () => {
    expect(perSite([ev('blur', at(18), 'a.com', 16 * 60 * MIN), ev('close', at(19), 'a.com', 16 * 60 * MIN)])).toEqual({});
  });
});

describe('browsingStats', () => {
  it('counts pages from Chrome history inside the period, leaving out reloads and other devices', async () => {
    const w = await freshWorld();
    const now = Date.now();
    const DAY = 864e5;
    const visit = (ago: number, extra = {}) => ({ visitTime: now - ago * DAY, transition: 'link', isLocal: true, ...extra });
    const visits: Record<string, unknown[]> = {
      'https://www.a.com/1': [visit(1), visit(2), visit(40), visit(1, { transition: 'reload' })],
      'https://a.com/2': [visit(3)],
      'https://b.com/': [visit(1), visit(1, { isLocal: false })],
    };
    w.c.history.search = async () => Object.keys(visits).map((url) => ({ url }));
    w.c.history.getVisits = async ({ url }: { url: string }) => visits[url];
    const { browsingStats } = await import('../src/ml/insights');
    const month = await browsingStats(now - 30 * DAY, now);
    expect(month.sites.map((s) => [s.domain, s.visits]).sort()).toEqual([['a.com', 3], ['b.com', 1]]);
    expect(month.visits).toBe(4);
    expect((await browsingStats(now - 30 * DAY, now, ['b.com'])).visits).toBe(1);
  });
});
