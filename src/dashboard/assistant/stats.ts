// The browsing_stats tool: numbers about the user's own browsing, for any
// period and site. The model fills in the question; everything it is told
// back is counted here, from the log and Chrome's history.
import type { BrowsingStats } from '../../shared/types';
import { fetchBrowsingStats } from '../api/recommendations';
import type { StatsCard } from './cards';
import { pickSites } from './lookup';
import { PERIOD_GUIDE, PERIOD_PROPERTIES, dayText, isoDay, periodBefore, rangeText, resolvePeriod } from './period';
import type { Args, Tool, Translate } from './tool';

export type Show = 'most_visited' | 'most_time' | 'hours' | 'days' | 'total' | 'compare';
type StatsArgs = Args & { show: Show };

const DAY = 864e5;
const TOP = 8;
// The year a month was last over in, for examples the model should follow.
const yearOf = (month: number) => new Date().getFullYear() - (new Date().getMonth() < month ? 1 : 0);

export function howLong(ms: number, t: Translate): string {
  const min = Math.round(ms / 60_000);
  if (min < 1) return t('duration.seconds', { count: Math.round(ms / 1000) });
  const h = Math.floor(min / 60);
  return [h && t('duration.hours', { count: h }), min % 60 && t('duration.minutes', { count: min % 60 })].filter(Boolean).join(' ');
}

const hourName = (h: number) => `${h}:00–${(h + 1) % 24}:00`;

export const browsingStatsTool: Tool<StatsArgs> = {
  name: 'browsing_stats',
  noQuery: true,
  then: ['find_tab', 'find_page'],
  description: "numbers about the user's own browsing, today or in any past period: time spent online, most used or most visited sites, busiest hours or days.",
  parameters: {
    properties: {
      ...PERIOD_PROPERTIES,
      site: { type: 'string', maxLength: 40 },
      show: { type: 'string', enum: ['most_visited', 'most_time', 'hours', 'days', 'total', 'compare'] satisfies Show[] },
    },
    required: ['period', 'site', 'show'],
    guide: `${PERIOD_GUIDE}
site: the site or kind of site the question is limited to, else "".
show: most_visited = which sites were opened or visited most; most_time = which sites took the most time, or what the user was looking at; hours = at what time of day; days = on which day, or per day; total = how long or how much overall; compare = more or less than before.`,
    examples: [
      ['十月份哪天上网最多', { period: 'dates', from: `${yearOf(10)}-10-01`, to: `${yearOf(10)}-10-31`, site: '', show: 'days' }],
      ['3 月去得最多的网站', { period: 'dates', from: `${yearOf(3)}-03-01`, to: `${yearOf(3)}-03-31`, site: '', show: 'most_visited' }],
      ['我今天都在看什么', { period: 'today', site: '', show: 'most_time' }],
      ['上个月去得最多的网站', { period: 'last_month', site: '', show: 'most_visited' }],
      ['最近两周在 YouTube 上花了多久', { period: 'last_n_days', n: 14, site: 'YouTube', show: 'total' }],
      ['我一般几点上网', { period: 'any', site: '', show: 'hours' }],
      ['did I browse more this week than last week', { period: 'this_week', site: '', show: 'compare' }],
      ['大前天哪些网站看得久', { period: 'n_days_ago', n: 3, site: '', show: 'most_time' }],
      ['四天前打开了什么', { period: 'n_days_ago', n: 4, site: '', show: 'most_visited' }],
      ['这周刷社交网站的时间', { period: 'this_week', site: '社交网站', show: 'total' }],
    ],
  },
  async execute(args, { t, signal }) {
    const now = Date.now();
    const range = resolvePeriod(args, now) ?? resolvePeriod({ period: 'last_n_days', n: 30 }, now)!;
    let stats = await fetchBrowsingStats(range.start, range.end);
    let sites: string[] | undefined;
    if (args.site) {
      const busiest = [...stats.sites].sort((a, b) => b.focusMs - a.focusMs || b.visits - a.visits).map((s) => s.domain);
      sites = await pickSites(String(args.site), busiest, signal);
      if (sites.length === 0) return { empty: true, content: `The user did not visit ${args.site} at all on ${rangeText(range)}: no time spent, no page visits.` };
      stats = await fetchBrowsingStats(range.start, range.end, sites);
    }
    const earlier = args.show === 'compare' ? periodBefore(args, range) : undefined;
    const past = earlier && { ...(await fetchBrowsingStats(earlier.start, earlier.end, sites)), name: earlier.name };
    if (stats.visits === 0 && stats.focusMs === 0 && !past) return { empty: true, content: `No browsing at all was recorded on ${rangeText(range)}.` };
    return {
      content: describe(stats, args, t, { unspecified: args.period === 'any', sites, past }),
      card: statsCard(stats, args.show, sites, past),
    };
  },
};

const byTime = (a: { focusMs: number }, b: { focusMs: number }) => b.focusMs - a.focusMs;
const byVisits = (a: { visits: number }, b: { visits: number }) => b.visits - a.visits;

export function describe(
  s: BrowsingStats,
  { show }: { show: Show },
  t: Translate,
  { unspecified = false, sites, past }: { unspecified?: boolean; sites?: string[]; past?: BrowsingStats & { name: string } } = {},
): string {
  const time = (ms: number) => howLong(ms, t);
  const used = s.sites.filter((x) => x.focusMs >= 1000);
  const top = (sorted: BrowsingStats['sites'], value: (x: BrowsingStats['sites'][number]) => string) =>
    sorted.slice(0, 5).map((x, i) => `${i + 1}. ${x.domain} (${value(x)})`).join('; ');
  const lines = [`Period: ${rangeText(s)}${unspecified ? ' (the last 30 days, since the question named no period)' : ''}`];
  if (sites) lines.push(`Only these sites: ${sites.join(', ')}`);
  const total = `Total${sites ? ' for these sites' : ''}: ${time(s.focusMs)} looking at pages, ${s.visits} page visits${sites ? '' : `, ${s.sites.length} different sites`}`;
  const totalFirst = show === 'total' || show === 'compare';
  if (totalFirst) lines.push(total);
  if (show === 'most_visited' || show === 'most_time' || show === 'total') {
    const visited = `Most visited: ${top([...s.sites].sort(byVisits), (x) => `${x.visits} page visits`)}`;
    const viewed = `Most time spent: ${top([...used].sort(byTime), (x) => time(x.focusMs)) || 'none'}`;
    if (!sites || sites.length > 1) lines.push(...(show === 'most_visited' ? [visited, viewed] : [viewed, visited]));
  }
  if (show === 'hours') {
    const hours = s.hours.map((x, h) => ({ ...x, h })).filter((x) => x.focusMs > 0).sort(byTime).slice(0, 4);
    lines.push(`Busiest hours of the day, by time spent: ${hours.map((x) => `${hourName(x.h)} (${time(x.focusMs)})`).join('; ')}`);
  }
  if (show === 'days') {
    const days = [...s.days].sort(byTime).slice(0, 4);
    lines.push(`Busiest days, by time spent: ${days.map((x) => `${dayText(x.ts)} (${time(x.focusMs)}, ${x.visits} page visits)`).join('; ')}`);
  }
  if (past) {
    const change = (a: number, b: number) => (b === 0 ? '' : a === b ? ' (the same)' : ` (${Math.round((Math.abs(a - b) / b) * 100)}% ${a > b ? 'more' : 'less'} now)`);
    lines.push(
      `${past.name}, ${rangeText(past)}: ${time(past.focusMs)} looking at pages${change(s.focusMs, past.focusMs)}, ${past.visits} page visits${change(s.visits, past.visits)}`,
    );
  }
  if (!totalFirst) lines.push(total);
  lines.push('Not known from this: which tabs are open right now.');
  const from = Math.min(s.start, past?.start ?? s.start);
  if (s.trackedSince && s.trackedSince > from + DAY) {
    lines.push(`Note: time spent is only known from ${dayText(s.trackedSince)}, when Augur started recording.`);
  }
  return lines.join('\n');
}

export function statsCard(s: BrowsingStats, show: Show, sites?: string[], past?: BrowsingStats): StatsCard {
  const rows =
    show === 'hours'
      ? s.hours.map((x, h) => ({ label: hourName(h), focusMs: x.focusMs, visits: x.visits }))
      : show === 'days'
        ? everyDay(s)
        : past
          ? [s, past].map((x) => ({ label: `${isoDay(x.start)}/${isoDay(x.end - 1)}`, focusMs: x.focusMs, visits: x.visits }))
          : [...s.sites]
              .sort(show === 'most_visited' ? byVisits : byTime)
              .slice(0, TOP)
              .map((x) => ({ label: x.domain, focusMs: x.focusMs, visits: x.visits }));
  return { kind: 'stats', show, start: s.start, end: s.end, only: sites, focusMs: s.focusMs, visits: s.visits, sites: s.sites.length, rows };
}

// Days without a single visit are part of the picture.
function everyDay(s: BrowsingStats) {
  const rows = [];
  for (const d = new Date(s.start); d.getTime() < s.end; d.setDate(d.getDate() + 1)) {
    const x = s.days.find((day) => day.ts === d.getTime());
    rows.push({ label: isoDay(d.getTime()), focusMs: x?.focusMs ?? 0, visits: x?.visits ?? 0 });
  }
  return rows.slice(-62);
}
