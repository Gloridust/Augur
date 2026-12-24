// Score calibration and history seeding — both pinned by the November 2026
// backup, where they had silently broken the live ranking and the event log.
import { describe, expect, it } from 'vitest';
import { freshWorld, HOUR } from './harness';
import type { TabEvent } from '../src/shared/types';

const DAY = 24 * HOUR;

function ev(p: Partial<TabEvent> & { type: TabEvent['type']; ts: number }): TabEvent {
  const d = new Date(p.ts);
  return { hourOfDay: d.getHours(), dayOfWeek: d.getDay(), ...p } as TabEvent;
}

// 40 impressions; `opened(i)` says whether the top pick was then opened.
async function impressions(
  w: Awaited<ReturnType<typeof freshWorld>>,
  model: string,
  opened: (i: number) => boolean,
) {
  const t0 = Date.now() - 20 * DAY;
  const rows: TabEvent[] = [];
  for (let i = 0; i < 40; i++) {
    const ts = t0 + i * HOUR;
    const score = 0.1 + 0.02 * i;
    rows.push(ev({ type: 'oracle_shown', ts, domains: ['a.com'], meta: { model, scores: [score] } }));
    if (opened(i)) rows.push(ev({ type: 'open', ts: ts + 1000, tabId: i, domain: 'a.com', url: 'https://a.com/' }));
  }
  await w.db.events.bulkAdd(rows);
}

describe('blend calibration', () => {
  it('never reverses the ranking: a fit with a non-positive slope is discarded', async () => {
    const w = await freshWorld();
    const { calibrateFrom, loadBlendCalib, trainBlendCalib } = await import('../src/ml/blendcalib');
    const { RECOMMEND_MODEL_VERSION } = await import('../src/ml/persistence');
    // Low scores opened, high scores ignored → the fitted slope is negative.
    await impressions(w, RECOMMEND_MODEL_VERSION, (i) => i < 10);
    expect((await trainBlendCalib()).samples).toBe(40);
    const state = await loadBlendCalib();
    expect(calibrateFrom(state, 0.9)).toBeGreaterThan(calibrateFrom(state, 0.1));
    // The exact row found in the wild, handed over directly.
    const bad = { a: -0.2212984631955186, b: -1.4925682004798186, n: 30, updatedAt: 1 };
    expect(calibrateFrom(bad, 0.9)).toBe(0.9);
  });

  it('keeps a sane fit, and ignores impressions scored by another model', async () => {
    const w = await freshWorld();
    const { calibrateFrom, loadBlendCalib, trainBlendCalib } = await import('../src/ml/blendcalib');
    const { RECOMMEND_MODEL_VERSION } = await import('../src/ml/persistence');
    await impressions(w, 'model:recommend:v9', (i) => i > 25);
    expect((await trainBlendCalib()).samples).toBe(0);
    await impressions(w, RECOMMEND_MODEL_VERSION, (i) => i > 25);
    await trainBlendCalib();
    const state = await loadBlendCalib();
    expect(state.n).toBe(40);
    const out = [0.1, 0.4, 0.9].map((s) => calibrateFrom(state, s));
    expect(out).toEqual([...out].sort((a, b) => a - b));
    expect(out[2]).not.toBe(0.9);
  });
});

describe('history seeding', () => {
  it('fills only the time before live capture, from visits made on this device', async () => {
    const w = await freshWorld();
    const { bootstrapFromHistory } = await import('../src/ml/history-bootstrap');
    const now = Date.now();
    const live = now - 5 * DAY;
    await w.db.events.add(ev({ type: 'open', ts: live, tabId: 1, domain: 'live.com', url: 'https://live.com/' }));
    const history = w.c.history as unknown as Record<string, unknown>;
    history.search = async () => [{ url: 'https://a.com/', title: 'A', visitCount: 3, lastVisitTime: now - DAY }];
    history.getVisits = async () => [
      { visitTime: now - 9 * DAY, isLocal: true },
      { visitTime: now - 8 * DAY, isLocal: false }, // synced from another device
      { visitTime: now - 1 * DAY, isLocal: true }, // Augur was already watching
    ];
    expect((await bootstrapFromHistory()).events).toBe(1);
    const seeded = await w.db.events.where('domain').equals('a.com').toArray();
    expect(seeded.map((e) => e.ts)).toEqual([now - 9 * DAY]);
  });

  it('drops seeded rows that a later import or old build left inside the live log', async () => {
    const w = await freshWorld();
    const { dropCoveredBootstrapEvents } = await import('../src/shared/db');
    const now = Date.now();
    const meta = { source: 'history-bootstrap' };
    await w.db.events.bulkAdd([
      ev({ type: 'navigate', ts: now - 9 * DAY, domain: 'a.com', meta }),
      ev({ type: 'open', ts: now - 5 * DAY, tabId: 1, domain: 'a.com' }),
      ev({ type: 'navigate', ts: now - 3 * DAY, domain: 'a.com', meta }),
    ]);
    expect(await dropCoveredBootstrapEvents()).toBe(1);
    expect((await w.db.events.orderBy('ts').toArray()).map((e) => e.type)).toEqual(['navigate', 'open']);
  });
});
