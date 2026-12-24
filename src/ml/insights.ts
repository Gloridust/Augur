import { db, extractDomain, isBootstrapEvent } from '../shared/db';
import type { BrowsingStats, TabEvent, TodayRecap } from '../shared/types';

export interface ActivityHeatmap {
  // [day][hour] = focus minutes during the last 30 days.
  matrix: number[][];
  dayLabels: string[];
  hourLabels: string[];
  totalMinutes: number;
}

export interface DomainTimeRow {
  domain: string;
  totalMs: number;
  visitCount: number;
}

export interface DailyRow {
  dateLabel: string;
  ts: number;
  focusMinutes: number;
}

export interface InsightsBundle {
  heatmap: ActivityHeatmap;
  topDomains: DomainTimeRow[];
  daily: DailyRow[];
  totals: {
    eventCount: number;
    distinctDomains: number;
    focusMinutesLast30d: number;
  };
}

const MS_PER_MIN = 60 * 1000;
const MS_PER_HOUR = 60 * MS_PER_MIN;
const MS_PER_DAY = 24 * MS_PER_HOUR;

// ── Time in view ──────────────────────────────────────────────────────────
// Every time a tab leaves view a 'blur' records how long it had been there.
// The totals on 'close' are not usable for "how long today": a tab still
// open counts as nothing, and a week of use lands on the day it is closed,
// on whichever site it ended up at.
export interface FocusSlice {
  start: number;
  ms: number;
  domain: string;
}

// Idle detection ends a stretch after a minute without input, so one this
// long means its end was missed (sleep, a crash), not two hours of reading.
const MAX_STRETCH_MS = 2 * MS_PER_HOUR;

export function focusSlices(events: TabEvent[], start: number, end: number): FocusSlice[] {
  const out: FocusSlice[] = [];
  // Per tab, the sites it has shown, oldest first.
  const shown = new Map<number, Array<{ ts: number; domain: string }>>();
  const add = (from: number, to: number, domain: string | undefined) => {
    // Cut at the hour, so each slice belongs to one hour of one day.
    for (let t = Math.max(from, start); t < Math.min(to, end); ) {
      const next = Math.min(new Date(t).setMinutes(60, 0, 0), to, end);
      if (domain) out.push({ start: t, ms: next - t, domain });
      t = next;
    }
  };
  for (const e of events) {
    if (e.tabId === undefined || !e.domain) continue;
    const sites = shown.get(e.tabId) ?? [];
    if (e.type === 'open' || e.type === 'navigate' || e.type === 'focus') {
      if (sites[sites.length - 1]?.domain !== e.domain) sites.push({ ts: e.ts, domain: e.domain });
      shown.set(e.tabId, sites);
    } else if (e.type === 'blur' && e.focusMs && e.focusMs <= MAX_STRETCH_MS) {
      // The tab may have moved between sites while in view.
      const from = e.ts - e.focusMs;
      let to = e.ts;
      for (let i = sites.length - 1; i >= 0 && to > from; i--) {
        const begin = i === 0 ? from : Math.max(from, sites[i].ts);
        if (begin < to) add(begin, to, sites[i].domain);
        to = Math.min(to, begin);
      }
      if (sites.length === 0) add(from, to, e.domain);
    }
  }
  return out;
}

async function loadFocusSlices(start: number, end: number): Promise<FocusSlice[]> {
  // A stretch that ends just after the range began before it, and the other
  // way round.
  const events = await db.events
    .where('ts')
    .between(start - MAX_STRETCH_MS, end + MAX_STRETCH_MS, true, true)
    .toArray();
  return focusSlices(events, start, end);
}

const dayStart = (ts: number) => new Date(ts).setHours(0, 0, 0, 0);

// ── Any period ────────────────────────────────────────────────────────────
// Time comes from the event log. Page counts come from Chrome's own history,
// which is complete where our log has gaps; it goes back 90 days, and before
// that the log is all there is.
const HISTORY_MS = 89 * MS_PER_DAY;
const HISTORY_MAX = 20_000;
const NOT_A_VISIT = new Set(['reload', 'auto_subframe', 'manual_subframe']);

async function pageVisits(start: number, end: number): Promise<Array<{ ts: number; domain: string }>> {
  const cut = Math.max(start, Date.now() - HISTORY_MS);
  const out: Array<{ ts: number; domain: string }> = [];
  if (start < cut) {
    const old = await db.events.where('ts').between(start, Math.min(cut, end), true, false).toArray();
    for (const e of old) {
      if ((e.type === 'open' || e.type === 'navigate') && e.domain) out.push({ ts: e.ts, domain: e.domain });
    }
  }
  if (cut >= end) return out;
  const items = await chrome.history.search({ text: '', startTime: cut, endTime: end, maxResults: HISTORY_MAX });
  const pages = items.filter((h) => /^https?:/.test(h.url ?? ''));
  const visits = await Promise.all(pages.map((h) => chrome.history.getVisits({ url: h.url! }).catch(() => [])));
  pages.forEach((h, i) => {
    const domain = extractDomain(h.url);
    for (const v of visits[i]) {
      const ts = v.visitTime ?? 0;
      // Chrome Sync mixes in visits made on the user's other devices.
      if ((v as { isLocal?: boolean }).isLocal === false) continue;
      if (domain && ts >= cut && ts < end && !NOT_A_VISIT.has(v.transition)) out.push({ ts, domain });
    }
  });
  return out;
}

// `domains` narrows the hours, days and totals to those sites.
export async function browsingStats(start: number, end: number, domains?: string[]): Promise<BrowsingStats> {
  const keep = (x: { domain: string }) => !domains || domains.includes(x.domain);
  const [slices, visits, firstLive] = await Promise.all([
    loadFocusSlices(start, end).then((x) => x.filter(keep)),
    pageVisits(start, end).then((x) => x.filter(keep)),
    db.events.orderBy('ts').filter((e) => !isBootstrapEvent(e)).first(),
  ]);
  const sites = new Map<string, { domain: string; focusMs: number; visits: number }>();
  const days = new Map<number, { ts: number; focusMs: number; visits: number }>();
  const hours = Array.from({ length: 24 }, () => ({ focusMs: 0, visits: 0 }));
  const count = (ts: number, domain: string, ms: number, visit: number) => {
    const site = sites.get(domain) ?? { domain, focusMs: 0, visits: 0 };
    const day = days.get(dayStart(ts)) ?? { ts: dayStart(ts), focusMs: 0, visits: 0 };
    for (const x of [site, day, hours[new Date(ts).getHours()]]) {
      x.focusMs += ms;
      x.visits += visit;
    }
    sites.set(domain, site);
    days.set(day.ts, day);
  };
  for (const s of slices) count(s.start, s.domain, s.ms, 0);
  for (const v of visits) count(v.ts, v.domain, 0, 1);
  return {
    start,
    end,
    focusMs: slices.reduce((sum, s) => sum + s.ms, 0),
    visits: visits.length,
    sites: [...sites.values()],
    days: [...days.values()].sort((a, b) => a.ts - b.ts),
    hours,
    trackedSince: firstLive?.ts,
  };
}

export async function buildInsights(now: number = Date.now()): Promise<InsightsBundle> {
  const slices = await loadFocusSlices(now - 30 * MS_PER_DAY, now);

  const matrix: number[][] = Array.from({ length: 7 }, () => new Array(24).fill(0));
  const domainTotals = new Map<string, { totalMs: number; visitCount: number }>();
  const dailyMap = new Map<number, number>();

  for (const s of slices) {
    const date = new Date(s.start);
    matrix[date.getDay()][date.getHours()] += s.ms / MS_PER_MIN;
    const day = dayStart(s.start);
    dailyMap.set(day, (dailyMap.get(day) ?? 0) + s.ms / MS_PER_MIN);
    const cur = domainTotals.get(s.domain) ?? { totalMs: 0, visitCount: 0 };
    cur.totalMs += s.ms;
    cur.visitCount += 1;
    domainTotals.set(s.domain, cur);
  }

  const topDomains: DomainTimeRow[] = Array.from(domainTotals.entries())
    .map(([domain, v]) => ({ domain, ...v }))
    .sort((a, b) => b.totalMs - a.totalMs)
    .slice(0, 10);

  const daily: DailyRow[] = Array.from(dailyMap.entries())
    .map(([ts, mins]) => ({
      ts,
      dateLabel: new Date(ts).toLocaleDateString('sv'),
      focusMinutes: Math.round(mins),
    }))
    .sort((a, b) => a.ts - b.ts);

  const totalMinutes = matrix.flat().reduce((s, v) => s + v, 0);
  const distinctDomains = (await db.domains.count());
  const eventCount = await db.events.count();

  return {
    heatmap: {
      matrix,
      dayLabels: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      hourLabels: Array.from({ length: 24 }, (_, h) => `${h}`),
      totalMinutes,
    },
    topDomains,
    daily,
    totals: {
      eventCount,
      distinctDomains,
      focusMinutesLast30d: Math.round(totalMinutes),
    },
  };
}

export async function buildTodayRecap(now: number = Date.now()): Promise<TodayRecap> {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const startTs = start.getTime();

  const todayEvents = await db.events
    .where('ts')
    .between(startTs, now, true, true)
    .toArray();

  const domains = new Set(todayEvents.map((e) => e.domain).filter(Boolean));
  const domainFocus = new Map<string, number>();
  const hourFocus = new Array(24).fill(0);
  let totalFocusMs = 0;
  for (const s of await loadFocusSlices(startTs, now)) {
    domainFocus.set(s.domain, (domainFocus.get(s.domain) ?? 0) + s.ms);
    hourFocus[new Date(s.start).getHours()] += s.ms;
    totalFocusMs += s.ms;
  }

  // tabsOpened: distinct tabs with an 'open' event today, straight off the
  // [type+ts] index. (This used to load the ENTIRE events table — ~4 MB and
  // growing — on every dashboard mount and every 60 s in every open
  // dashboard, to work around a long-fixed bug where the create-then-navigate
  // path logged no 'open'. Both SW creation paths log 'open' now.)
  // History-bootstrap events carry no tabId, so they don't count.
  const todayOpens = await db.events
    .where('[type+ts]')
    .between(['open', startTs], ['open', now], true, true)
    .toArray();
  const tabsOpened = new Set(
    todayOpens.map((e) => e.tabId).filter((id): id is number => id !== undefined),
  ).size;

  let topDomain: TodayRecap['topDomain'];
  for (const [d, fm] of domainFocus) {
    if (!topDomain || fm > topDomain.focusMs) topDomain = { domain: d, focusMs: fm };
  }

  const most = Math.max(...hourFocus);
  const busiestHour = most > 0 ? { hour: hourFocus.indexOf(most) } : undefined;

  return {
    tabsOpened,
    domainsVisited: domains.size,
    focusMinutes: Math.round(totalFocusMs / 60_000),
    topDomain,
    busiestHour,
  };
}
