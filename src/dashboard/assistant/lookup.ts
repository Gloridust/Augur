// Finding a tab or page from words a model picked out of a sentence. Looser
// than the launcher's matcher (which requires every typed term to match):
// here the terms are a paraphrase, so partial matches count and rank lower.
import { extractDomain } from '../../shared/db';
import { matchScore } from '../search/match';

// What people call a site vs. what its URL and title say.
const ALIASES: Array<[RegExp, string]> = [
  [/^(b站|哔哩|bili)/i, 'bilibili'],
  [/^油管/, 'youtube'],
  [/^(推特|twitter)/i, 'x.com'],
  [/^飞书/, 'feishu'],
  [/^(lark)/i, 'larksuite'],
  [/^知乎/, 'zhihu'],
  [/^小红书/, 'xiaohongshu'],
  [/^淘宝/, 'taobao'],
  [/^京东/, 'jd.com'],
  [/^微博/, 'weibo'],
  [/^豆瓣/, 'douban'],
  [/^领英/, 'linkedin'],
  [/^(邮箱|邮件|email|mail|gmail)/i, 'mail'],
  [/^(谷歌|google)\s*(文档|docs)/i, 'docs.google'],
];
// Say nothing about which page: every page is one.
const FILLER = /^(的|那个|这个|一个|网站|网页|页面|标签|标签页|链接|文章|视频|site|website|page|tab|tabs|article|the|a|an|my|about|on|for|link|video|开着|打开|开过|看过|前天|昨天|昨晚|今天|刚刚|刚才|上周|这周|最近|上个?月|yesterday|today|last|week|month)$/i;

const CJK = /[一-鿿]/;

export function terms(query: string): string[] {
  const words = query.toLowerCase().split(/[\s,，、。.!?！？"'「」]+/).filter(Boolean);
  const kept = words.filter((w) => !FILLER.test(w));
  return kept.length ? kept : words;
}

// 0..1: how much of the query the page accounts for.
export function relevance(query: string, page: { title?: string; url?: string }): number {
  const ts = terms(query);
  if (ts.length === 0) return 0;
  const domain = extractDomain(page.url);
  const fields = { title: page.title, url: safeDecode(page.url), domain };
  let sum = 0;
  for (const t of ts) {
    const alias = ALIASES.find(([re]) => re.test(t))?.[1];
    let s = matchScore(t, fields) / 100;
    if (alias) s = Math.max(s, matchScore(alias, fields) / 100, `${domain}/`.includes(alias) ? 1 : 0);
    // Chinese isn't written with spaces, so a term may be several words:
    // "签证资料" should still find "新加坡签证申请".
    if (s === 0 && CJK.test(t) && t.length > 2) {
      const grams = Array.from({ length: t.length - 1 }, (_, i) => t.slice(i, i + 2));
      const hit = grams.filter((g) => (page.title ?? '').toLowerCase().includes(g)).length;
      if (hit > 0) s = 0.3 + 0.5 * (hit / grams.length);
    }
    sum += s;
  }
  return sum / ts.length;
}

function safeDecode(url: string | undefined): string {
  try {
    return decodeURIComponent(url ?? '');
  } catch {
    return url ?? '';
  }
}

const DAY = 864e5;
const startOfDay = (ts: number) => new Date(ts).setHours(0, 0, 0, 0);

// Reading "昨天" out of the message is a job for a regex, not a 4B model.
export function timeRange(text: string, now = Date.now()): { start: number; end: number } | null {
  const today = startOfDay(now);
  const day = (n: number) => ({ start: today - n * DAY, end: today - (n - 1) * DAY });
  if (/前天|day before yesterday/i.test(text)) return day(2);
  if (/昨天|昨晚|yesterday|last night/i.test(text)) return day(1);
  if (/今天|今早|刚才|刚刚|today|just now|this morning/i.test(text)) return { start: today, end: now };
  const n = /(\d+)\s*(天前|days? ago)/i.exec(text);
  if (n) return day(Number(n[1]));
  if (/上周|上星期|last week/i.test(text)) return { start: today - 14 * DAY, end: now - 2 * DAY };
  if (/这周|本周|最近|this week|recently/i.test(text)) return { start: today - 7 * DAY, end: now };
  if (/上个?月|last month/i.test(text)) return { start: today - 62 * DAY, end: now - 7 * DAY };
  return null;
}

export interface PageHit {
  title: string;
  url: string;
  domain: string;
  ts?: number;
  tabId?: number;
  icon?: string;
}

export const MIN_RELEVANCE = 0.3;
export const MAX_HITS = 8;

export async function findTabs(query: string, tabs: chrome.tabs.Tab[]): Promise<PageHit[]> {
  const all = tabs
    .filter((t) => t.id !== undefined && /^https?:/.test(t.url ?? ''))
    .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))
    .map((t) => ({ title: t.title || t.url!, url: t.url!, domain: extractDomain(t.url), ts: t.lastAccessed, tabId: t.id, icon: t.favIconUrl }));
  return query ? rank(query, all) : all;
}

export async function findPages(query: string, text: string): Promise<PageHit[]> {
  const range = timeRange(text);
  const items = await chrome.history.search({
    text: '',
    startTime: range?.start ?? Date.now() - 90 * DAY,
    ...(range ? { endTime: range.end } : {}),
    maxResults: 5000,
  });
  const pages = items
    .filter((h) => /^https?:/.test(h.url ?? ''))
    .map((h) => ({ title: h.title || h.url!, url: h.url!, domain: extractDomain(h.url), ts: h.lastVisitTime }));
  return query ? rank(query, pages) : pages.slice(0, MAX_HITS);
}

function rank(query: string, pages: PageHit[]): PageHit[] {
  const seen = new Set<string>();
  return pages
    .map((p) => ({ p, s: relevance(query, p) }))
    .filter((x) => x.s >= MIN_RELEVANCE)
    .sort((a, b) => b.s - a.s || (b.p.ts ?? 0) - (a.p.ts ?? 0))
    .map((x) => x.p)
    .filter((p) => {
      // Same page under tracking parameters or anchors.
      const key = `${p.url.split(/[?#]/)[0]}|${p.title}`;
      return seen.has(key) ? false : (seen.add(key), true);
    })
    .slice(0, MAX_HITS);
}
