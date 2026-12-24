// A scripted LanguageModel for working on the assistant's UI in browsers
// without Gemini Nano. It says nothing about the real model's accuracy —
// router-bench.html measures that.
import type { LMPromptOptions, LMSession } from '../src/dashboard/assistant/nano';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const ROUTES: Array<[RegExp, string, (t: string) => string]> = [
  [/访问最多|花了|多久|看了什么|visit most|how long/i, 'browsing_stats', () => ''],
  [/记录|history/i, 'delete_history', (t) => (/知乎/.test(t) ? '知乎' : '')],
  [/清理|没用|clear|clean/i, 'clean_tabs', () => ''],
  [/分组|group/i, 'group_tabs', () => ''],
  [/考考|quiz/i, 'quiz', (t) => t.replace(/考考我|quiz me on/i, '').trim()],
  [/选项|options/i, 'choices', () => ''],
  [/工作区|workspace/i, 'open_workspace', () => ''],
  [/昨天|上周|yesterday|last week/i, 'find_page', (t) => (/github/i.test(t) ? 'GitHub' : t)],
  [/开着|tab/i, 'find_tab', (t) => (/youtube/i.test(t) ? 'YouTube' : '')],
  [/天气|上网|look up|weather/i, 'web_search', (t) => t.replace(/上网查一下|look up/i, '').trim()],
];

function answer(input: string, constraint?: { properties?: Record<string, unknown> }): string {
  const props = constraint?.properties;
  if (props?.tool) {
    const text = input.split('\n').pop()!;
    const hit = ROUTES.find(([re]) => re.test(text));
    return JSON.stringify(hit ? { tool: hit[1], query: hit[2](text) } : { tool: 'chat', query: '' });
  }
  if (props?.next) return JSON.stringify({ next: 'answer', query: '' });
  if (props?.what) {
    const what = /知乎/.test(input) ? 'about' : /敏感|private/.test(input) ? 'private' : 'all';
    return JSON.stringify({ period: /昨天|yesterday/.test(input) ? 'yesterday' : 'any', on_screen: /On screen/.test(input) ? 'yes' : 'no', what });
  }
  if (props?.private) return JSON.stringify({ private: input.split('\n').flatMap((l) => (/约会|焦虑|debt/.test(l) ? [l.split(':')[0]] : [])) });
  if (props?.period) {
    const text = input.split('\n').pop()!;
    const period = /这个月|this month/i.test(text) ? 'this_month' : /昨天|yesterday/i.test(text) ? 'yesterday' : 'any';
    return JSON.stringify({ period, n: 0, from: '', to: '', site: '', show: /几点/.test(text) ? 'hours' : 'most_visited' });
  }
  if (props?.sites) return JSON.stringify({ sites: [] });
  if (input.includes('\nRESULT:\n')) return `（假模型）${input.split('\nRESULT:\n')[1].split('\n')[0]}`;
  if (props?.wrong) {
    const n = /another/i.test(input) ? 1 + Math.floor(Math.random() * 2) : 0;
    return JSON.stringify(
      [
        { question: '世界上面积最大的国家是哪个？', correct: '俄罗斯', wrong: ['加拿大', '中国', '美国'], why: '俄罗斯约 1,710 万平方公里，横跨 11 个时区。' },
        { question: '赤道没有经过下面哪个国家？', correct: '埃及', wrong: ['肯尼亚', '印度尼西亚', '巴西'], why: '埃及位于北非，整个国家都在赤道以北。' },
        { question: '最深的湖是哪一个？', correct: '贝加尔湖', wrong: ['里海', '坦噶尼喀湖', '苏必利尔湖'], why: '贝加尔湖最深处约 1,642 米。' },
      ][n],
    );
  }
  if (props?.options) return JSON.stringify({ options: ['海南鸡饭', '叻沙', '日式咖喱', '自己煮面'] });
  if (props) {
    const topic = (line: string) =>
      /github|linear/i.test(line) ? 'dev' : /docs|feishu/i.test(line) ? 'docs' : /wikipedia|news/i.test(line) ? 'learning' : 'other';
    const lines = input.split('\n');
    return JSON.stringify(Object.fromEntries(Object.keys(props).map((k) => [k, topic(lines.find((l) => l.startsWith(`${k}:`)) ?? '')])));
  }
  return '**递归**就是函数调用自己。写的时候要想清楚两件事：\n\n1. 什么时候停下来（终止条件）\n2. 每次怎么把问题变小\n\n```js\nconst fact = (n) => (n <= 1 ? 1 : n * fact(n - 1));\n```\n\n少了终止条件，`fact` 就会一直调用到栈溢出。';
}

function session(): LMSession {
  return {
    async prompt(input, opts) {
      await wait(700);
      return answer(input, opts?.responseConstraint as never);
    },
    promptStreaming(input: string, opts?: LMPromptOptions) {
      return new ReadableStream<string>({
        async start(c) {
          for (const piece of answer(input).match(/[\s\S]{1,6}/g)!) {
            if (opts?.signal?.aborted) return c.error(new DOMException('stopped', 'AbortError'));
            await wait(50);
            c.enqueue(piece);
          }
          c.close();
        },
      });
    },
    clone: async () => session(),
    destroy: () => undefined,
  };
}

export function fakeNano(coldMs: number): NonNullable<Window['LanguageModel']> {
  let warm = false;
  return {
    availability: async () => 'available',
    create: async () => {
      await wait(warm ? 150 : coldMs);
      warm = true;
      return session();
    },
  };
}
