// Harness bootstrap. Order matters: chrome mock → SW module → seed data →
// dashboard. window.__augur exposes hooks the browser checks drive.
import { ChromeEvent, createChromeMock } from '../tests/chrome-mock';

const { chrome, tabs } = createChromeMock();
(globalThis as { chrome?: unknown }).chrome = chrome;

// The test mock is promise-only; the dashboard also uses callback forms and
// talks to the SW over runtime messaging — route that to the SW's listener.
const rpcCounts: Record<string, number> = {};
chrome.runtime.sendMessage = (msg: { kind: string }, cb?: (r: unknown) => void) => {
  rpcCounts[msg.kind] = (rpcCounts[msg.kind] ?? 0) + 1;
  // ?cleanup: the seeded model never learns to flag tabs; make it flag the
  // five idlest so the cleanup card and the list's marks can be looked at.
  const reply = (r: { data?: Array<{ score: number; features: { timeSinceFocusMs: number } }> }) => {
    if (msg.kind.startsWith('recommend.cleanup') && location.search.includes('cleanup')) {
      return void sweep().then((data) => cb?.({ ok: true, kind: msg.kind, data }));
    }
    cb?.(r);
  };
  for (const l of chrome.runtime.onMessage.listeners) l(msg, {}, reply);
};
const query = chrome.tabs.query;
chrome.tabs.query = (q: Record<string, unknown>, cb?: (t: unknown[]) => void) => {
  const p = query(q);
  if (cb) void p.then(cb);
  return p;
};
chrome.storage.onChanged = new ChromeEvent();
const sessionSet = chrome.storage.session.set;
chrome.storage.session.set = async (values: Record<string, unknown>) => {
  await sessionSet(values);
  const changes = Object.fromEntries(Object.entries(values).map(([k, newValue]) => [k, { newValue }]));
  for (const l of chrome.storage.onChanged.listeners) l(changes, 'session');
};
const tabsRemove = chrome.tabs.remove;
chrome.tabs.remove = async (ids: number | number[]) => {
  await tabsRemove(ids);
  for (const id of [ids].flat()) for (const l of chrome.tabs.onRemoved.listeners) l(id, { windowId: 1, isWindowClosing: false });
};
async function sweep() {
  const { cleanupSweep } = await import('../src/ml/cleanup');
  const { candidates } = await cleanupSweep(await query({}));
  return candidates.slice(0, 5).map((c) => ({ ...c, score: 0.8 }));
}
let nextId = 5000;
chrome.tabs.create = async (t: { url?: string; windowId?: number }) => {
  const tab = { windowId: 1, title: t.url, active: false, lastAccessed: Date.now(), ...t, id: nextId++ };
  tabs.set(tab.id, tab as never);
  for (const l of chrome.tabs.onCreated.listeners) l(tab);
  return tab;
};
chrome.windows.create = async ({ url }: { url: string }) => {
  const id = nextId++;
  await chrome.tabs.create({ url, windowId: id });
  return { id };
};
let nextGroup = 1;
chrome.tabs.group = async ({ tabIds }: { tabIds: number[] }) => {
  const groupId = nextGroup++;
  for (const id of tabIds) await chrome.tabs.update(id, { groupId });
  return groupId;
};
chrome.tabs.ungroup = async (ids: number[]) => {
  for (const id of ids) await chrome.tabs.update(id, { groupId: -1 });
};
chrome.tabGroups.update = async () => undefined;
// In a Chrome that has Gemini Nano the harness uses the real one; elsewhere
// (or with ?stub) a scripted stand-in with a slow first load.
const nano = await window.LanguageModel?.availability().catch(() => 'unavailable');
if (!nano || nano === 'unavailable' || /stub|slow/.test(location.search)) {
  window.LanguageModel = (await import('./fake-nano')).fakeNano(location.search.includes('slow') ? 16_000 : 4_000);
}
const pages = [
  { url: 'https://github.com/TanStack/table', title: 'TanStack/table: Headless UI for building tables', visitCount: 12, lastVisitTime: Date.now() - 2 * 3.6e6 },
  { url: 'https://www.zhihu.com/question/1', title: '如何系统地学习前端性能优化？ - 知乎', visitCount: 3, lastVisitTime: Date.now() - 30 * 3.6e6 },
  { url: 'https://developer.mozilla.org/en-US/docs/Web/API/CompressionStream', title: 'CompressionStream - Web APIs | MDN', visitCount: 5, lastVisitTime: Date.now() - 5 * 3.6e6 },
];
const visits = new Map<string, number[]>(pages.map((p) => [p.url, [p.lastVisitTime]]));
chrome.history.search = async (q: { startTime?: number; endTime?: number }) =>
  pages.filter((p) => visits.get(p.url)!.some((ts) => ts >= (q.startTime ?? 0) && ts < (q.endTime ?? Infinity)));
chrome.history.getVisits = async ({ url }: { url: string }) =>
  (visits.get(url) ?? []).map((visitTime) => ({ visitTime, transition: 'link', isLocal: true }));

const dropVisits = (gone: (url: string, ts: number) => boolean) => {
  for (const [url, list] of visits) {
    const left = list.filter((ts) => !gone(url, ts));
    if (left.length) visits.set(url, left);
    else visits.delete(url);
  }
  pages.splice(0, pages.length, ...pages.filter((p) => visits.has(p.url)));
};
chrome.history.deleteUrl = async ({ url }: { url: string }) => dropVisits((u) => u === url);
chrome.history.deleteRange = async ({ startTime, endTime }: { startTime: number; endTime: number }) =>
  dropVisits((_u, ts) => ts >= startTime && ts < endTime);

const HOUR = 3_600_000;
const now = Date.now();
// ?private: pages somebody may want gone, one under several addresses.
if (location.search.includes('private')) {
  const add = (url: string, title: string, h: number) => {
    pages.push({ url, title, visitCount: 1, lastVisitTime: now - h * HOUR });
    visits.set(url, [now - h * HOUR]);
  };
  const tweet = 'Leo（在新加坡） on X: "第三次约会还是没有心动的感觉，要不要继续？" / X';
  add('https://x.com/leo/status/101', tweet, 5);
  add('https://x.com/leo/status/101?s=20', `(2) ${tweet}`, 5.1);
  add('https://x.com/leo/status/101/photo/1', tweet, 5.2);
  add('https://x.com/home', '(2) Home / X', 5.3);
  add('https://www.zhihu.com/question/88', '长期失眠焦虑要不要看精神科？ - 知乎', 28);
  add('https://www.moneysense.gov.sg/debt', 'What to do if you cannot repay your debts', 50);
  add('https://www.zhihu.com/question/2', 'TypeScript 类型体操有什么用？ - 知乎', 29);
}
const dash = chrome.runtime.getURL('src/dashboard/index.html');
const open: Array<[number, number, string, string, number]> = [
  // id, window, url, title, last used (h ago)
  [1, 1, dash, 'New Tab', 0],
  [2, 1, 'https://github.com/acme/app/pulls', 'Pull requests · acme/app', 0.2],
  [3, 1, 'https://linear.app/acme/team/ENG/active', 'ENG · Active', 1],
  [4, 1, 'https://docs.google.com/document/d/1', 'Q4 planning — Google Docs', 30],
  [5, 2, 'https://news.ycombinator.com/', 'Hacker News', 50],
  [6, 2, 'https://www.youtube.com/watch?v=x', 'Some talk — YouTube', 200],
  [7, 2, 'https://en.wikipedia.org/wiki/Bayes', "Bayes' theorem — Wikipedia", 400],
  [8, 2, 'https://feishu.cn/docx/weekly', '工作周报 - 飞书云文档', 3],
];
// ?many: the pile a heavy user really has (median 55 tabs, mostly stale).
if (location.search.includes('many')) {
  const pages: Array<[string, string[]]> = [
    ['https://github.com/', ['vercel/next.js: The React Framework', 'Issues · acme/app', 'Add retry to export by mia · Pull Request #218', 'microsoft/TypeScript', 'Actions · acme/app', 'dexie/Dexie.js']],
    ['https://www.youtube.com/watch?v=', ['How Chrome schedules tabs', '【中字】设计系统入门', 'lofi hip hop radio', 'WebGPU in 100 seconds']],
    ['https://www.bilibili.com/video/BV', ['React 19 新特性一口气讲完', '新加坡周末两日游攻略', '机械键盘声音对比']],
    ['https://www.zhihu.com/question/', ['如何系统地学习前端性能优化？ - 知乎', '独立开发者怎么找到第一批用户？ - 知乎']],
    ['https://developer.mozilla.org/docs/', ['CompressionStream - Web APIs | MDN', 'Container queries - CSS | MDN', 'IndexedDB API - Web APIs | MDN']],
    ['https://stackoverflow.com/questions/', ['How to debounce in React hooks?', 'MV3 service worker keeps dying']],
    ['https://www.notion.so/', ['Thesis outline', 'Reading list', '毕业论文 · 文献笔记']],
    ['https://arxiv.org/abs/', ['Attention Is All You Need', 'Learning to Rank with Selection Bias', 'Next-Page Prediction in Browsers']],
    ['https://docs.google.com/document/d/2', ['Interview notes — Google Docs', '开题报告 - Google 文档']],
    ['https://www.figma.com/file/', ['Augur icon – Figma', 'Dashboard v2 – Figma']],
    ['https://mail.google.com/mail/', ['Inbox (12) - Gmail']],
    ['https://chatgpt.com/c/', ['React 性能优化建议', 'Regex for CJK text']],
    ['https://claude.ai/chat/', ['Thesis structure']],
    ['https://openrouter.ai/', ['Models | OpenRouter']],
    ['https://shopee.sg/', ['Keychron K3 Max | Shopee Singapore', 'USB-C hub 8 in 1 | Shopee']],
    ['https://www.amazon.sg/', ['Logitech MX Master 3S : Amazon.sg']],
    ['https://www.ica.gov.sg/', ['ICA | Student’s Pass']],
    ['https://www.straitstimes.com/', ['Latest news | The Straits Times']],
    ['https://vite.dev/', ['Vite | Next Generation Frontend Tooling']],
    ['https://react.dev/', ['useMemo – React', 'React Compiler – React']],
    ['https://www.ntu.edu.sg/', ['Academic calendar']],
    ['https://www.google.com/search?q=', ['chrome prompt api - Google Search', 'laksa near bugis - Google Search', 'indexeddb quota - Google Search']],
    ['https://github.com/acme/app/', ['Pull requests · acme/app']],
  ];
  let id = 100;
  for (const [base, titles] of pages) {
    for (const [i, title] of titles.entries()) {
      const url = title.startsWith('Pull requests') ? 'https://github.com/acme/app/pulls' : `${base}${i}`;
      open.push([id++, (id % 3) + 1, url, title, 2 + ((id * 37) % 300)]);
    }
  }
}
for (const [id, windowId, url, title, h] of open) {
  tabs.set(id, { id, windowId, url, title, active: id === 1 || id === 5, lastAccessed: now - h * HOUR, index: id });
}

// Synthetic habit: 12 days of a work loop (github → linear → slack-ish
// docs) with evening reading, so every model has something to learn.
async function seed() {
  const { db, extractDomain } = await import('../src/shared/db');
  if (location.search.includes('reset')) {
    await db.delete();
    location.replace(location.pathname);
    await new Promise(() => undefined);
  }
  if ((await db.events.count()) > 0) return;
  const day = ['github.com', 'linear.app', 'mail.google.com', 'github.com', 'figma.com', 'docs.google.com', 'stackoverflow.com', 'github.com'];
  const eve = ['news.ycombinator.com', 'www.youtube.com', 'en.wikipedia.org', 'twitter.com'];
  // Domains as the SW derives them (www. stripped), so open-tab exclusion
  // and the event log agree.
  const dom = (host: string) => extractDomain(`https://${host}/`);
  const rows = [];
  let tabId = 1000;
  for (let d = 12; d >= 1; d--) {
    const base = now - d * 24 * HOUR;
    const seq = [...day.map((x, i) => [x, 9 + i * 0.6] as const), ...eve.map((x, i) => [x, 20 + i * 0.5] as const)];
    for (const [host, hour] of seq) {
      const domain = dom(host);
      const ts = base + hour * HOUR + ((d * 7919) % 600) * 1000;
      const id = tabId++;
      const t = new Date(ts);
      const common = { tabId: id, domain, url: `https://${host}/`, title: domain, hourOfDay: t.getHours(), dayOfWeek: t.getDay() };
      rows.push({ ...common, type: 'open', ts, openedFrom: 'direct' });
      rows.push({ ...common, type: 'focus', ts: ts + 500 });
      rows.push({ ...common, type: 'blur', ts: ts + 20 * 60_000, focusMs: 20 * 60_000 });
      rows.push({ ...common, type: 'close', ts: ts + 25 * 60_000, focusMs: 20 * 60_000 });
    }
  }
  await db.events.bulkAdd(rows as never[]);
  const { rebuildFromEvents } = await import('../src/ml/aggregate');
  const { replayImplicitTraining, trainRecommendForest } = await import('../src/ml/rf-train');
  const { trainEmbeddingBatch } = await import('../src/ml/embedding-train');
  const { flushAll } = await import('../src/ml/flush');
  await rebuildFromEvents();
  await trainEmbeddingBatch();
  await replayImplicitTraining();
  await trainRecommendForest();
  await flushAll();
}

// ?stats: 75 days in which every period has its own favourite, so a question
// answered for the wrong one shows.
async function seedStats() {
  const { db } = await import('../src/shared/db');
  await db.events.clear();
  const at = (daysAgo: number, hour: number) => new Date(new Date().setHours(0, 0, 0, 0)).setDate(new Date().getDate() - daysAgo) + hour * HOUR;
  const d = new Date();
  const monday = (d.getDay() + 6) % 7;
  const rows: object[] = [];
  let tabId = 9000;
  const use = (host: string, daysAgo: number, opened: number, minutes: number, hour: number) => {
    const url = `https://${host}/`;
    if (!visits.has(url)) {
      visits.set(url, []);
      pages.push({ url, title: host, visitCount: 1, lastVisitTime: 0 });
    }
    const start = at(daysAgo, hour);
    if (start + minutes * 60_000 > now) return;
    for (let i = 0; i < opened; i++) visits.get(url)!.push(start + i * 60_000);
    const common = { tabId: tabId++, domain: host.replace('www.', ''), url, title: host };
    rows.push({ ...common, type: 'focus', ts: start }, { ...common, type: 'blur', ts: start + minutes * 60_000, focusMs: minutes * 60_000 });
  };
  for (let n = 75; n >= 0; n--) {
    const day = new Date(at(n, 12));
    const thisMonth = day.getMonth() === d.getMonth();
    use('github.com', n, 4, 20, 10);
    use('www.notion.so', n, 1, 45, 14);
    use('mail.google.com', n, 2, 5, 9);
    if (n === 0) use('news.ycombinator.com', 0, 9, 3, 0);
    if (n === 1) use('www.shopee.sg', 1, 30, 55, 20);
    if (n <= monday) use('arxiv.org', n, 14, 10, 0.1);
    else if (n <= monday + 7) use('www.figma.com', n, 16, 10, 16);
    use(thisMonth ? 'www.zhihu.com' : 'www.bilibili.com', n, 8, 15, 21);
  }
  await db.events.bulkAdd(rows as never[]);
}

await import('../src/background/index');
await seed();
if (location.search.includes('stats')) await seedStats();
if (location.search.includes('many')) {
  const { db } = await import('../src/shared/db');
  if ((await db.stash.count()) === 0) {
    const page = (url: string, title: string) => ({ url, title, pinned: false });
    await db.stash.bulkAdd(
      [['https://web.dev/articles/inp', 'Interaction to Next Paint (INP)'], ['https://www.nngroup.com/articles/tabs/', 'Tabs, Used Right'], ['https://sspai.com/post/1', '2026 年终盘点 - 少数派']].map(
        ([url, title], i) => ({ url, title, domain: new URL(url).hostname, source: 'manual', stashedAt: now - i * 30 * HOUR }),
      ) as never[],
    );
    await db.pins.bulkAdd(
      [['https://github.com/', 'GitHub'], ['https://mail.google.com/', 'Gmail'], ['https://www.notion.so/', 'Notion'], ['https://www.bilibili.com/', '哔哩哔哩'], ['https://claude.ai/', 'Claude'], ['https://www.ntu.edu.sg/', 'NTU — Nanyang Technological University']].map(
        ([url, title], i) => ({ key: url, url, title, domain: new URL(url).hostname.replace('www.', ''), manualOrder: i, pinnedAt: now }),
      ) as never[],
    );
    await db.workspaces.bulkAdd([
      { name: '毕业论文', tabs: [page('https://arxiv.org/abs/1', 'Attention'), page('https://www.notion.so/1', 'Thesis outline'), page('https://docs.google.com/document/d/9', '开题报告')], domains: ['arxiv.org', 'notion.so', 'docs.google.com'], createdAt: now - 50 * HOUR, updatedAt: now - 5 * HOUR },
      { name: 'Augur dev', tabs: [page('https://github.com/acme/app', 'acme/app'), page('https://vite.dev/', 'Vite')], domains: ['github.com', 'vite.dev'], createdAt: now - 90 * HOUR, updatedAt: now - 70 * HOUR },
    ] as never[]);
  }
}
// Types a question into the open assistant and returns what it did.
async function say(q: string) {
  const box = [...document.querySelectorAll('textarea')].find((x) => x.placeholder && !x.ariaHidden)!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, q);
  box.dispatchEvent(new Event('input', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 100));
  const t0 = performance.now();
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await new Promise((r) => setTimeout(r, 200));
  for (;;) {
    const all = (await chrome.storage.session.get('augur:ai:messages'))['augur:ai:messages'] ?? [];
    const last = all[all.length - 1];
    if (last?.role === 'assistant' && !last.streaming) {
      return { q, ms: Math.round(performance.now() - t0), steps: last.steps, answer: last.content, card: last.card?.kind };
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}
(window as unknown as { __augur: unknown }).__augur = { chrome, tabs, rpcCounts, ChromeEvent, say };
await import('../src/dashboard/main');
