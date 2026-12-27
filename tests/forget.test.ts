// Deleting history has to leave nothing behind, wherever it was copied to.
// These search a full dump of the database (and the session storage) for the
// address, title and site, so a table added later is covered too.
import { describe, expect, it } from 'vitest';
import type { Forget } from '../src/shared/types';
import { freshWorld } from './harness';

const HOUR = 3_600_000;
const SECRET = { url: 'https://social.example/ann/status/77', title: 'Ann on Social: "dating again"' };

type World = Awaited<ReturnType<typeof freshWorld>>;

// Chrome's history as a list of visits.
function withHistory(w: World, visits: Array<{ url: string; title: string; ts: number }>) {
  const byUrl = () => [...new Set(visits.map((v) => v.url))];
  w.c.history.search = async ({ startTime = 0, endTime = Infinity }) =>
    byUrl()
      .filter((url) => visits.some((v) => v.url === url && v.ts >= startTime && v.ts < endTime))
      .map((url) => ({ url, title: visits.find((v) => v.url === url)!.title }));
  w.c.history.getVisits = async ({ url }: { url: string }) => visits.filter((v) => v.url === url).map((v) => ({ visitTime: v.ts, transition: 'link' }));
  const drop = (gone: (v: { url: string; ts: number }) => boolean) => visits.splice(0, visits.length, ...visits.filter((v) => !gone(v)));
  w.c.history.deleteUrl = async ({ url }: { url: string }) => void drop((v) => v.url === url);
  w.c.history.deleteRange = async ({ startTime, endTime }: { startTime: number; endTime: number }) => void drop((v) => v.ts >= startTime && v.ts < endTime);
  return visits;
}

// A few days of real use through the service worker's own handlers, so every
// learner has seen every site.
async function lived() {
  const w = await freshWorld();
  const now = Date.now();
  const pages: Array<[string, string]> = [
    ['https://work.example/board', 'Board'],
    [SECRET.url, SECRET.title],
    ['https://social.example/home', 'Home / Social'],
    ['https://docs.example/a', 'Doc A'],
    ['https://private.example/clinic', 'My clinic'],
  ];
  let id = 10;
  for (let round = 0; round < 3; round++) {
    for (const [url, title] of pages) {
      await w.openTab({ id, windowId: 1, url, title });
      await w.activate(id);
      id++;
    }
  }
  // The same page under another address, and its title under the next one.
  const row = { type: 'navigate' as const, tabId: 5, hourOfDay: 1, dayOfWeek: 1 };
  await w.db.events.bulkAdd([
    { ...row, ts: now, url: `${SECRET.url}?s=20`, domain: 'social.example', title: `(3) ${SECRET.title}` },
    { ...row, ts: now, url: 'https://social.example/bob', domain: 'social.example', title: SECRET.title },
    { ...row, ts: now, type: 'oracle_shown', domains: ['private.example', 'work.example'] },
  ] as never[]);
  await w.db.feedback.bulkAdd([
    { ts: now, surface: 'open', action: 'accepted', domain: 'private.example' },
    { ts: now, surface: 'open', action: 'accepted', domain: 'work.example' },
  ]);
  const rpc = (req: object) => new Promise<any>((res) => w.c.runtime.onMessage.listeners[0](req, {}, res)); // eslint-disable-line
  await rpc({ kind: 'recommend.open' });
  await rpc({ kind: 'cleanup.sweep' });
  await rpc({ kind: 'embedding.retrain' });
  await w.persistAll();
  const { loadBandit, saveBandit } = await import('../src/ml/persistence');
  for (const kind of ['open', 'cleanup'] as const) {
    const bandit = await loadBandit(kind === 'open' ? 'recommend' : 'cleanup');
    bandit.recordAccept(kind === 'open' ? 'private.example' : 'private.example|idle');
    await saveBandit(kind === 'open' ? 'recommend' : 'cleanup', bandit);
  }
  await rpc({ kind: 'data.invalidate' });
  const dump = async () => {
    await w.persistAll();
    const { readAllTables } = await import('../src/shared/backup');
    const { NEXT_SITE_SNAPSHOT_KEY } = await import('../src/shared/db');
    // The next-site snapshot is not in backups, and is not plain JSON.
    const snapshot = JSON.stringify(await w.db.kv.get(NEXT_SITE_SNAPSHOT_KEY), (_k, v) => (v instanceof Map ? [...v] : v)) ?? '';
    return snapshot + JSON.stringify(await readAllTables()) + JSON.stringify(await w.c.storage.session.get(null));
  };
  const forget = async (what: Forget) => {
    const r = await rpc({ kind: 'history.forget', what });
    expect(r).toMatchObject({ ok: true });
  };
  return { ...w, rpc, dump, forget, now };
}

describe('deleting history', () => {
  it('leaves no trace of a page, and keeps the rest of its site', async () => {
    const w = await lived();
    const history = withHistory(w, [
      { ...SECRET, ts: w.now - 50 * HOUR },
      { ...SECRET, ts: w.now - HOUR },
      { url: 'https://social.example/home', title: 'Home / Social', ts: w.now - HOUR },
    ]);
    expect(await w.dump()).toContain('dating again');
    await w.forget({ pages: [SECRET] });
    expect(history.map((v) => v.url)).toEqual(['https://social.example/home']);
    const left = await w.dump();
    expect(left).not.toContain('dating again');
    expect(left).not.toContain('status/77');
    expect(left).not.toContain('social.example/ann');
    expect(left).toContain('https://social.example/home');
    expect((await w.db.domains.get('social.example'))?.visitCount).toBe(3);
  });

  it('leaves no trace of a site in anything that was learned', async () => {
    const w = await lived();
    withHistory(w, [{ url: 'https://private.example/clinic', title: 'My clinic', ts: w.now - HOUR }]);
    expect((await w.dump()).split('private.example').length).toBeGreaterThan(10);
    await w.forget({ sites: ['private.example'] });
    const left = await w.dump();
    expect(left).not.toContain('private.example');
    expect(left).not.toContain('My clinic');
    // The others are still known, and the models still work.
    const { getEmbedding } = await import('../src/ml/embedding-train');
    expect((await getEmbedding()).has('work.example')).toBe(true);
    const r = await w.rpc({ kind: 'recommend.open' });
    expect(r.ok).toBe(true);
    expect(JSON.stringify(r.data)).not.toContain('private.example');
  });

  it('leaves no trace in the saved state of the pretrained model', async () => {
    const w = await lived();
    withHistory(w, []);
    const { NEXT_SITE_SNAPSHOT_KEY } = await import('../src/shared/db');
    const sites = ['private.example', 'work.example', 'a.example', 'b.example', 'c.example', 'd.example', 'e.example'];
    // Enough events for a snapshot to be written.
    await w.db.events.bulkAdd(
      Array.from({ length: 900 }, (_, i) => {
        const domain = sites[Math.floor(i / 2) % sites.length];
        return { ts: w.now + i * 60_000, type: i % 2 ? 'close' : 'navigate', tabId: 500 + (i >> 1), url: `https://${domain}/`, domain, title: domain, hourOfDay: 1, dayOfWeek: 1 };
      }) as never[],
    );
    const saved = async () => {
      await w.rpc({ kind: 'sites.likely' });
      await w.persistAll();
      const row = await w.db.kv.get(NEXT_SITE_SNAPSHOT_KEY);
      return row && JSON.stringify(row, (_k, v) => (v instanceof Map ? [...v] : v));
    };
    expect(await saved()).toContain('private.example');
    await w.forget({ sites: ['private.example'] });
    const gone = await w.dump();
    expect(gone).not.toContain('private.example');
    const after = await saved();
    expect(after).toContain('work.example');
    expect(after).not.toContain('private.example');
  });

  it('does not log the page again when a tab still showing it is closed', async () => {
    const w = await lived();
    withHistory(w, []);
    await w.forget({ sites: ['private.example'] });
    for (const [id, tab] of [...w.mock.tabs]) if (tab.url?.includes('private.example')) await w.closeTab(id);
    expect(await w.dump()).not.toContain('private.example');
  });

  it('deletes a period only, of everything or of one site', async () => {
    const w = await freshWorld();
    const now = Date.now();
    const visit = (url: string, h: number) => ({ url, title: url, ts: now - h * HOUR - url.charCodeAt(8) });
    const history = withHistory(w, [visit('https://a.example/', 1), visit('https://a.example/', 30), visit('https://b.example/', 1), visit('https://b.example/', 30)]);
    await w.db.events.bulkAdd(history.map((v) => ({ ts: v.ts, type: 'navigate', url: v.url, domain: new URL(v.url).hostname })) as never[]);
    const rpc = (what: Forget) => new Promise((res) => w.c.runtime.onMessage.listeners[0]({ kind: 'history.forget', what }, {}, res));
    const both = async () => [history.map((v) => [v.url[8], Math.round((now - v.ts) / HOUR)]), (await w.db.events.toArray()).map((e) => [e.url![8], Math.round((now - e.ts) / HOUR)])];
    const day = { start: now - 24 * HOUR, end: now };
    await rpc({ sites: ['a.example'], ...day });
    expect(await both()).toEqual(Array(2).fill([['a', 30], ['b', 1], ['b', 30]]));
    await rpc(day);
    expect(await both()).toEqual(Array(2).fill([['a', 30], ['b', 30]]));
  });

  it('changes nothing in Augur when Chrome refuses', async () => {
    const w = await lived();
    withHistory(w, []);
    w.c.history.deleteUrl = async () => Promise.reject(new Error('no'));
    const before = await w.db.events.count();
    expect(await w.rpc({ kind: 'history.forget', what: { pages: [SECRET] } })).toMatchObject({ ok: false });
    expect(await w.db.events.count()).toBe(before);
  });
});

describe('finding what to delete', () => {
  it('lists what Chrome has already lost and only Augur still has', async () => {
    const w = await lived();
    withHistory(w, []);
    const { deleteHistoryTool } = await import('../src/dashboard/assistant/forget');
    const ctx = { t: ((k: string) => k) as never, signal: new AbortController().signal, shown: [], progress: async () => undefined };
    const site = await deleteHistoryTool.execute({ on_screen: 'no', period: 'any', what: 'about', query: 'private.example' } as never, ctx);
    expect(site.card).toMatchObject({ rows: [{ domain: 'private.example' }] });
    const page = await deleteHistoryTool.execute({ on_screen: 'no', period: 'any', what: 'about', query: 'dating' } as never, ctx);
    const rows = (page.card as { rows: Array<{ title: string; urls: string[] }> }).rows;
    expect(rows).toHaveLength(1);
    await w.forget({ pages: rows[0].urls.map((url) => ({ url, title: rows[0].title })) });
    await w.forget({ sites: ['private.example'] });
    const left = await w.dump();
    expect(left).not.toContain('dating again');
    expect(left).not.toContain('private.example');
  });

  it('leaves the cleanup sweep working after everything from today is gone', async () => {
    const w = await lived();
    withHistory(w, []);
    const before = await w.rpc({ kind: 'cleanup.sweep' });
    await w.forget({ start: w.now - 24 * HOUR, end: Date.now() + 1000 });
    const after = await w.rpc({ kind: 'cleanup.sweep' });
    expect(after.ok).toBe(true);
    expect(after.data.totalTabs).toBe(before.data.totalTabs);
    expect(await w.db.events.count()).toBe(0);
  });
});

describe('the conversation', () => {
  const run = async (what: Forget) => {
    const { redact } = await import('../src/dashboard/assistant/useAssistant');
    const say = (id: string, x: object) => ({ id, role: 'assistant', content: 'ok', ...x });
    const messages = [
      { id: 'user', role: 'user', content: SECRET.title },
      say('answer', { content: `It is ${SECRET.title}.` }),
      say('tab card', { card: { kind: 'clean', rows: [{ title: `(3) ${SECRET.title}`, url: 'https://social.example/x' }] } }),
      say('step', { steps: [{ tool: 'browsing_stats', args: {}, result: 'Most visited: private.example' }] }),
      say('other', { content: 'Recursion calls itself.' }),
    ];
    return redact(messages as never, what, 'GONE').filter((m) => m.content === 'GONE').map((m) => m.id);
  };
  it('loses every message that names what was deleted, and no other', async () => {
    expect(await run({ pages: [SECRET] })).toEqual(['answer', 'tab card']);
    expect(await run({ sites: ['private.example'] })).toEqual(['step']);
    expect(await run({ start: 0, end: Date.now() })).toEqual(['step']);
  });
});

describe('what the card deletes', () => {
  const row = (domain: string) => ({ key: domain, title: domain, domain, count: 2 });
  const chosen = async (card: object, rows: object[]) => {
    const w = await freshWorld();
    let sent: Forget | undefined;
    (w.c.runtime as any).sendMessage = (m: { what: Forget }, cb: (r: object) => void) => void ((sent = m.what), cb({ ok: true, kind: 'history.forget', data: {} })); // eslint-disable-line
    (globalThis as any).localStorage ??= { removeItem: () => undefined }; // eslint-disable-line
    const { forgetRows } = await import('../src/dashboard/assistant/actions');
    await forgetRows(card as never, rows as never);
    return sent;
  };
  const week = { start: 1000, end: 2000 };

  it('one site in a period: never the whole period, even with every row ticked', async () => {
    const rows = [row('figma.com')];
    expect(await chosen({ kind: 'forget', rows, everything: false, ...week }, rows)).toEqual({ sites: ['figma.com'], ...week });
  });

  it('everything in a period: by time when all are ticked, else by site', async () => {
    const rows = [row('a.com'), row('b.com')];
    const card = { kind: 'forget', rows, everything: true, ...week };
    expect(await chosen(card, rows)).toEqual(week);
    expect(await chosen(card, [rows[1]])).toEqual({ sites: ['b.com'], ...week });
  });

  it('pages: every address in the row', async () => {
    const rows = [{ ...row('x.com'), title: 'T', urls: ['https://x.com/1', 'https://x.com/1?s=20'] }];
    expect(await chosen({ kind: 'forget', rows }, rows)).toEqual({ pages: [{ url: 'https://x.com/1', title: 'T' }, { url: 'https://x.com/1?s=20', title: 'T' }] });
  });

  it('the tool marks only "all" as everything', async () => {
    const w = await freshWorld();
    const now = Date.now();
    withHistory(w, [{ url: 'https://figma.com/a', title: 'A', ts: now - HOUR }, { url: 'https://b.com/', title: 'B', ts: now - HOUR }]);
    const { deleteHistoryTool } = await import('../src/dashboard/assistant/forget');
    const ctx = { t: ((k: string) => k) as never, signal: new AbortController().signal, shown: [], progress: async () => undefined };
    const args = { on_screen: 'no', period: 'last_n_hours', n: 5 };
    const site = await deleteHistoryTool.execute({ ...args, what: 'about', query: 'figma' } as never, ctx);
    expect(site.card).toMatchObject({ everything: false, rows: [{ domain: 'figma.com' }] });
    const all = await deleteHistoryTool.execute({ ...args, what: 'all', query: '' } as never, ctx);
    expect(all.card).toMatchObject({ everything: true, rows: [{}, {}] });
  });
});
