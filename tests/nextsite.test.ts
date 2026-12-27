import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import fixture from './fixtures/next-site.json';
import { freshWorld, HOUR } from './harness';
import { CANDIDATE_FEATURES, forward, parseWeights, VISIT_FEATURES } from '../src/ml/nextsite/net';
import type { TabEvent } from '../src/shared/types';

const file = readFileSync('public/model/next-site.bin');
const weights = parseWeights(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);

describe('next-site transformer', () => {
  it('gives the scores the training code gives, on made-up inputs', () => {
    fixture.forEach(({ n, m, scores }, c) => {
      const v = (k: number) => Math.sin(k * 0.7 + c) * 1.3;
      const out = forward(weights, {
        n,
        visitDomain: Int32Array.from({ length: n }, (_, k) => (k * k * 7 + k) % 11),
        visit: Float32Array.from({ length: n * VISIT_FEATURES }, (_, k) => v(k)),
        m,
        candidateDomain: Int32Array.from({ length: m }, (_, k) => (k * 3 + 1) % 67),
        candidate: Float32Array.from({ length: m * CANDIDATE_FEATURES }, (_, k) => v(k + 0.5) * 2),
      });
      scores.forEach((s, i) => expect(out[i]).toBeCloseTo(s, 3));
    });
  });
});

// Weeks of made-up browsing over `sites` sites, every tab closed again.
function browsing(sites: number, visits: number, end: number): TabEvent[] {
  const out: TabEvent[] = [];
  let ts = end - visits * HOUR;
  for (let i = 0; i < visits; i++) {
    const domain = `s${(i * 5 + (i % 4) * (i % 7)) % sites}.example`;
    const at = (ms: number, type: TabEvent['type']) => {
      const d = new Date(ts + ms);
      out.push({ ts: ts + ms, type, tabId: 100 + i, domain, url: `https://${domain}/`, title: domain, hourOfDay: d.getHours(), dayOfWeek: d.getDay() });
    };
    at(0, 'open');
    at(500, 'focus');
    at(60_000 + (i % 7) * 90_000, 'close');
    ts += HOUR * (0.5 + (i % 4) * 0.25);
  }
  return out;
}

describe('next-site model, live', () => {
  it('is the same after a restart, from its snapshot, as replaying the whole log', async () => {
    const w = await freshWorld();
    const { NEXT_SITE_SNAPSHOT_KEY } = await import('../src/shared/db');
    const live = await import('../src/ml/nextsite');
    const now = Date.now();
    const events = browsing(12, 300, now);
    await w.db.events.bulkAdd(events.slice(0, 600));
    await live.likelySites([]);
    await w.flush.flushAll();
    expect(await w.db.kv.get(NEXT_SITE_SNAPSHOT_KEY)).toBeDefined();

    live.clearNextSiteCache(); // the worker is stopped; only the database is left
    await w.db.events.bulkAdd(events.slice(600));
    const resumed = await live.likelySites(['s1.example'], now + HOUR);
    await live.resetNextSite();
    const replayed = await live.likelySites(['s1.example'], now + HOUR);
    expect(resumed!.length).toBeGreaterThan(5);
    expect(resumed).toEqual(replayed);
    expect(resumed!.map((s) => s.domain)).not.toContain('s1.example');
    const total = resumed!.reduce((a, s) => a + s.p, 0);
    expect(total).toBeGreaterThan(0.5);
    expect(total).toBeLessThan(1); // the rest: a site never seen before
  });

  it('starts over when older rows arrive late (history import)', async () => {
    const w = await freshWorld();
    const live = await import('../src/ml/nextsite');
    const now = Date.now();
    const events = browsing(12, 200, now);
    await w.db.events.bulkAdd(events.slice(300));
    await live.likelySites([], now);
    await w.db.events.bulkAdd(events.slice(0, 300));
    const got = await live.likelySites([], now);
    await live.resetNextSite();
    expect(got).toEqual(await live.likelySites([], now));
  });

  it('ranks the suggestions, and a dismissed site stays away for the day', async () => {
    const w = await freshWorld();
    const now = Date.now();
    await w.db.events.bulkAdd(browsing(12, 200, now));
    const { rebuildFromEvents } = await import('../src/ml/aggregate');
    await rebuildFromEvents();
    const { NEXT_SITE_MODEL } = await import('../src/ml/nextsite');
    const rpc = (req: object) => new Promise<any>((res) => w.c.runtime.onMessage.listeners[0](req, {}, res)); // eslint-disable-line
    const before = (await rpc({ kind: 'recommend.open' })).data;
    expect(before).toHaveLength(5);
    expect(before[0].model).toBe(NEXT_SITE_MODEL);
    expect(before.map((c: { score: number }) => c.score)).toEqual(before.map((c: { score: number }) => c.score).sort((a: number, b: number) => b - a));
    await rpc({ kind: 'feedback.open', domain: before[0].domain, features: before[0].features, action: 'dismissed' });
    const domains = async () => (await rpc({ kind: 'recommend.open' })).data.map((c: { domain: string }) => c.domain);
    expect(await domains()).not.toContain(before[0].domain);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now + 25 * HOUR);
    expect(await domains()).toContain(before[0].domain);
    vi.useRealTimers();
  });

  it('leaves it to the personal model while few sites are known', async () => {
    const w = await freshWorld();
    await w.db.events.bulkAdd(browsing(4, 60, Date.now()));
    const live = await import('../src/ml/nextsite');
    expect(await live.likelySites([])).toBeNull();
  });
});
