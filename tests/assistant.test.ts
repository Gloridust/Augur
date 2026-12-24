import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseBlocks } from '../src/dashboard/assistant/Markdown';
import { relevance, timeRange } from '../src/dashboard/assistant/lookup';
import { loadProgress } from '../src/dashboard/assistant/nano';
import { isFollowUp, parseToolCall } from '../src/dashboard/assistant/router';
import { bestParagraphs, duplicates, searchQuery, toQuestion } from '../src/dashboard/assistant/tools';

afterEach(() => vi.restoreAllMocks());

const tab = (id: number, url: string, extra: Partial<chrome.tabs.Tab> = {}) =>
  ({ id, url, title: url, active: false, pinned: false, lastAccessed: id, ...extra }) as chrome.tabs.Tab;

describe('assistant', () => {
  it('falls back to talking when the routing answer is unusable', () => {
    expect(parseToolCall('{"tool":"clean_tabs","query":" x "}')).toEqual({ tool: 'clean_tabs', query: 'x' });
    expect(parseToolCall('{"tool":"delete_everything","query":""}').tool).toBe('chat');
    expect(parseToolCall('{"tool":"find_ta').tool).toBe('chat');
  });

  it('matches paraphrased and Chinese queries, and not unrelated pages', () => {
    const visa = { title: '新加坡签证申请 - ICA', url: 'https://www.ica.gov.sg/enter' };
    expect(relevance('签证资料', visa)).toBeGreaterThan(0.3);
    expect(relevance('签证 网页', visa)).toBeGreaterThan(0.5);
    expect(relevance('B站 视频', { title: '一个视频', url: 'https://www.bilibili.com/video/1' })).toBeGreaterThan(0.9);
    expect(relevance('WebGPU', visa)).toBe(0);
  });

  it('reads dates from the message', () => {
    const now = new Date(2026, 11, 25, 15).getTime();
    const y = timeRange('昨天看的', now)!;
    expect(new Date(y.start).getDate()).toBe(24);
    expect(new Date(y.end).getDate()).toBe(25);
    expect(new Date(timeRange('3 days ago', now)!.start).getDate()).toBe(22);
    expect(timeRange('那篇文章', now)).toBeNull();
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
