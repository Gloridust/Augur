import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseBlocks } from '../src/dashboard/assistant/Markdown';
import { asCall, inventedNumbers } from '../src/dashboard/assistant/agent';
import { isFollowUp, relevance } from '../src/dashboard/assistant/lookup';
import { loadProgress } from '../src/dashboard/assistant/nano';
import { isoDay, periodBefore, resolvePeriod } from '../src/dashboard/assistant/period';
import { duplicates, searchQuery, toQuestion } from '../src/dashboard/assistant/tools';
import { bestParagraphs } from '../src/dashboard/assistant/wiki';

afterEach(() => vi.restoreAllMocks());

const tab = (id: number, url: string, extra: Partial<chrome.tabs.Tab> = {}) =>
  ({ id, url, title: url, active: false, pinned: false, lastAccessed: id, ...extra }) as chrome.tabs.Tab;

describe('assistant', () => {
  it('falls back to talking when the routing answer is unusable', () => {
    expect(asCall({ tool: 'clean_tabs', query: ' x ' })).toEqual({ tool: 'clean_tabs', query: 'x' });
    expect(asCall({ tool: 'delete_everything', query: '' }).tool).toBe('chat');
    expect(asCall(undefined).tool).toBe('chat');
  });

  it('matches paraphrased and Chinese queries, and not unrelated pages', () => {
    const visa = { title: '新加坡签证申请 - ICA', url: 'https://www.ica.gov.sg/enter' };
    expect(relevance('签证资料', visa)).toBeGreaterThan(0.3);
    expect(relevance('签证 网页', visa)).toBeGreaterThan(0.5);
    expect(relevance('B站 视频', { title: '一个视频', url: 'https://www.bilibili.com/video/1' })).toBeGreaterThan(0.9);
    expect(relevance('WebGPU', visa)).toBe(0);
    expect(relevance('notion.so', { title: 'Some talk — YouTube', url: 'https://www.youtube.com/' })).toBe(0);
  });

  it('turns the period the model names into real dates', () => {
    const now = new Date(2026, 11, 25, 15).getTime(); // a Friday
    const days = (args: Record<string, string | number>) => {
      const r = resolvePeriod(args, now);
      return r && [isoDay(r.start), isoDay(r.end - 1)];
    };
    expect(days({ period: 'this_month' })).toEqual(['2026-12-01', '2026-12-25']);
    expect(days({ period: 'last_month' })).toEqual(['2026-11-01', '2026-11-30']);
    expect(days({ period: 'this_week' })).toEqual(['2026-12-21', '2026-12-25']);
    expect(days({ period: 'last_week' })).toEqual(['2026-12-14', '2026-12-20']);
    expect(days({ period: 'n_days_ago', n: 2 })).toEqual(['2026-12-23', '2026-12-23']);
    expect(days({ period: 'last_n_days', n: 7 })).toEqual(['2026-12-19', '2026-12-25']);
    expect(days({ period: 'dates', from: '2026-11-03', to: '' })).toEqual(['2026-11-03', '2026-11-03']);
    expect(days({ period: 'dates', from: '2027-01-01', to: '2027-01-31' })).toBeNull();
    expect(days({ period: 'any' })).toBeNull();
  });

  it('compares a running week or month with the same days of the last one', () => {
    const now = new Date(2026, 11, 25, 15).getTime();
    const days = (period: string) => {
      const r = periodBefore({ period }, resolvePeriod({ period }, now)!);
      return [isoDay(r.start), isoDay(r.end - 1)];
    };
    expect(days('this_week')).toEqual(['2026-12-14', '2026-12-18']);
    expect(days('this_month')).toEqual(['2026-11-01', '2026-11-25']);
    expect(days('last_month')).toEqual(['2026-10-01', '2026-10-31']);
    expect(days('yesterday')).toEqual(['2026-12-23', '2026-12-23']);
  });

  it('catches figures the model made up, not reformatted ones', () => {
    const data = 'Period: 2026-12-01 to 2026-12-25\n1. github.com (1234 pages); 5 小时 3 分钟';
    expect(inventedNumbers('12 月 1 日到 25 日，github.com 打开了 1,234 页，共 5 小时 3 分钟。', data)).toEqual([]);
    expect(inventedNumbers('github.com 打开了 1243 页', data)).toEqual(['1243']);
    expect(inventedNumbers('下午 2 点最活跃', '14:00–15:00 (3 小时)')).toEqual([]);
  });

  it('searches for what was asked, not what the model made of it', () => {
    expect(searchQuery('上网查一下珠穆朗玛峰第一次登顶是谁？', '珠穆朗玛峰 周恩来')).toBe('珠穆朗玛峰第一次登顶是谁');
    expect(searchQuery('search the web: who invented the transistor', 'x')).toBe('who invented the transistor');
    expect(searchQuery('明天新加坡天气怎样', 'x')).toBe('明天新加坡天气怎样');
    expect(searchQuery('换成更便宜的', '降噪耳机 便宜')).toBe('降噪耳机 便宜');
  });

  it('shows the previous request only to messages that need it', () => {
    expect(isFollowUp('再来一题')).toBe(true);
    expect(isFollowUp('上周的呢')).toBe(true);
    expect(isFollowUp('打开我的论文工作区')).toBe(false);
    expect(isFollowUp('what about last week')).toBe(true);
    expect(isFollowUp('open my thesis workspace please')).toBe(false);
  });

  it('keeps one copy of a duplicate, never the active or a pinned one', () => {
    const a = 'https://a.com/';
    const ids = duplicates([
      tab(1, a, { active: true }),
      tab(2, a),
      tab(3, a, { pinned: true }),
      tab(4, 'https://b.com/'),
    ]).map((d) => d.tab.id);
    expect(ids).toEqual([2]);
  });

  it('shuffles the right answer in, and rejects unusable questions', () => {
    const q = toQuestion({ question: 'Q', correct: 'a', wrong: ['b', 'c', 'a'], why: '' })!;
    expect(q.options[q.answer]).toBe('a');
    expect(q.options).toHaveLength(3);
    expect(toQuestion({ question: 'Q', correct: 'a', wrong: ['a', 'a', 'b'], why: '' })).toBeNull();
    expect(toQuestion({ question: '哪个对？ A. 圆 B. 方', correct: 'a', wrong: ['b', 'c', 'd'], why: '' })).toBeNull();
    expect(toQuestion({ question: 'Q', correct: 'A. x', wrong: ['B. y', 'C、z', 'D) w'], why: '' })!.options.sort()).toEqual(['w', 'x', 'y', 'z']);
  });

  it('never shows the load as finished before it is', () => {
    expect(loadProgress(16_000, 16_000)).toBeGreaterThan(0.85);
    expect(loadProgress(120_000, 16_000)).toBeLessThan(0.98);
  });

  it('picks the paragraphs that answer the question, not just the intro', () => {
    const filler = Array.from({ length: 20 }, (_, i) => `第${i}段${'别的内容'.repeat(30)}`);
    const text = ['组屋是新加坡的公共房屋，由建屋发展局负责兴建和管理，超过八成居民住在里面。', ...filler, '== 历史 ==', '组屋制度从1960年建屋发展局成立时开始，当时的目标是在五年内兴建五万个单位。'].join('\n');
    const out = bestParagraphs(text, '组屋制度是什么时候开始的');
    expect(out).toContain('1960年');
    expect(out.startsWith('组屋是')).toBe(true);
    expect(out.length).toBeLessThan(1700);
  });

  it('parses the Markdown a small model writes', () => {
    expect(parseBlocks('Hi\n\n1. a\n2. b\n\n```js\nx\n').map((b) => b.kind)).toEqual(['p', 'ol', 'code']);
  });
});
