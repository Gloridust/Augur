// http://localhost:5180/router-bench.html in a Chrome with Gemini Nano:
// scores the assistant's tool routing on held-out messages. None of them
// appears in the router's own examples.
import { fillArgs, nextCall, route, type ToolCall } from '../src/dashboard/assistant/agent';
import type { Args } from '../src/dashboard/assistant/tool';
import { pickSites } from '../src/dashboard/assistant/lookup';
import { resolvePeriod } from '../src/dashboard/assistant/period';
import { toolNamed } from '../src/dashboard/assistant/tools';

const CASES: Array<[string, string, ToolCall?]> = [
  ['我开着的 GitHub 页面在哪', 'find_tab'],
  ['打开我那个 YouTube 标签页', 'find_tab'],
  ['有没有开着邮箱', 'find_tab'],
  ['switch to my Figma tab', 'find_tab'],
  ['现在开着哪些 B 站视频', 'find_tab'],
  ['which docs do I have open?', 'find_tab'],
  ['我上周看过一篇讲 WebGPU 的文章', 'find_page'],
  ['前天逛的那个键盘网店叫什么', 'find_page'],
  ['find the pricing page I visited yesterday', 'find_page'],
  ['之前看过的 3D 打印模型网站', 'find_page'],
  ['我上次查的签证资料', 'find_page'],
  ['帮我找回刚刚关掉的那个论文页面', 'find_page'],
  ['iPhone 最新款多少钱', 'web_search'],
  ['今天有什么科技新闻', 'web_search'],
  ['Chrome 最新版本是多少', 'web_search'],
  ['比特币现在什么价', 'web_search'],
  ['best laksa near Bugis', 'web_search'],
  ['上网查一下马斯克最近说了什么', 'web_search'],
  ['Next.js 怎么部署到 Cloudflare', 'web_search'],
  ['关掉很久没用的标签', 'clean_tabs'],
  ['哪些标签可以关了', 'clean_tabs'],
  ['close duplicate tabs', 'clean_tabs'],
  ['浏览器好乱，把没用的页面关掉', 'clean_tabs'],
  ['把标签按主题分组', 'group_tabs'],
  ['帮我整理一下标签页，分分类', 'group_tabs'],
  ['organize these tabs into groups', 'group_tabs'],
  ['保存现在的标签，明天继续', 'save_workspace'],
  ['save this session as Thesis', 'save_workspace'],
  ['把当前窗口存为工作区', 'save_workspace'],
  ['打开我存的论文工作区', 'open_workspace'],
  ['restore my work workspace', 'open_workspace'],
  ['我有哪些工作区', 'open_workspace'],
  ['今天上网多久了', 'browsing_stats'],
  ['我最常逛哪个网站', 'browsing_stats'],
  ['how much time did I spend browsing today', 'browsing_stats'],
  ['我这个月访问最多的域名是什么？', 'browsing_stats'],
  ['上周我在 GitHub 上花了多少时间', 'browsing_stats'],
  ['我哪天上网最久', 'browsing_stats'],
  ['do I browse more at night or in the morning', 'browsing_stats'],
  ['出几道 JavaScript 选择题', 'quiz'],
  ['quiz me on biology', 'quiz'],
  ['测试一下我的英语词汇', 'quiz'],
  ['周末去哪玩，给我选几个', 'choices'],
  ['help me pick a name for my cat, give me options', 'choices'],
  ['不知道看什么电影，给几个选择', 'choices'],
  ['你好', 'chat'],
  ['写一句生日祝福', 'chat'],
  ['解释一下什么是递归', 'chat'],
  ['12 乘以 15 是多少', 'chat'],
  ['translate 谢谢 to Japanese', 'chat'],
  ['给我讲个笑话', 'chat'],
  ['你可以连接工具吗', 'chat'],
  ['你能做什么', 'chat'],
  ['帮我润色这段话：我们很高兴收到您的来信', 'chat'],
  // Follow-ups
  ['再来一题', 'quiz', { tool: 'quiz', query: '生物' }],
  ['上周的呢', 'find_page', { tool: 'find_page', query: 'React 教程' }],
  ['谢谢', 'chat', { tool: 'clean_tabs', query: '' }],
  ['what is a closure?', 'chat', { tool: 'find_tab', query: 'GitHub' }],
  ['打开我的论文工作区', 'open_workspace', { tool: 'save_workspace', query: '周末' }],
  ['有没有开着飞书', 'find_tab', { tool: 'browsing_stats', query: '' }],
  ['换成价格更低的', 'web_search', { tool: 'web_search', query: '降噪耳机 推荐' }],
];

// Arguments the model has to get right. [message, tool, expected, previous]
const y = new Date().getFullYear();
const lastNovember = new Date().getMonth() >= 10 ? y : y - 1;
const ARGS: Array<[string, string, Record<string, string | number | RegExp>, Args?]> = [
  ['我这个月访问最多的域名是什么？', 'browsing_stats', { period: 'this_month', show: 'most_visited', site: '' }],
  ['今天上网多久了', 'browsing_stats', { period: 'today', show: 'total', site: '' }],
  ['昨天看得最久的网站', 'browsing_stats', { period: 'yesterday', show: 'most_time', site: '' }],
  ['上周我在 GitHub 上花了多少时间', 'browsing_stats', { period: 'last_week', show: 'total', site: 'GitHub' }],
  ['我这周比上周上网多吗', 'browsing_stats', { period: 'this_week', show: 'compare' }],
  ['过去 10 天打开次数最多的网站', 'browsing_stats', { period: 'last_n_days', n: 10, show: 'most_visited' }],
  ['11 月我最常去哪里', 'browsing_stats', { period: 'dates', from: `${lastNovember}-11-01`, to: `${lastNovember}-11-30`, show: 'most_visited' }],
  ['我最常逛哪个网站', 'browsing_stats', { period: 'any', show: 'most_visited' }],
  ['我哪天上网最久', 'browsing_stats', { show: 'days' }],
  ['do I browse more at night or in the morning', 'browsing_stats', { show: 'hours' }],
  ['how long was I on YouTube yesterday', 'browsing_stats', { period: 'yesterday', show: 'total', site: 'YouTube' }],
  ['which sites did I visit most last month', 'browsing_stats', { period: 'last_month', show: 'most_visited' }],
  ['这个月花在购物网站上的时间', 'browsing_stats', { period: 'this_month', show: 'total', site: /购物|shop/i }],
  ['前天我都看了什么', 'browsing_stats', { period: 'day_before_yesterday', show: 'most_time' }],
  ['上个月的呢', 'browsing_stats', { period: 'last_month', show: 'most_visited' }, { period: 'this_month', show: 'most_visited' }],
  ['那昨天呢', 'browsing_stats', { period: 'yesterday', show: 'total', site: 'GitHub' }, { period: 'today', site: 'GitHub', show: 'total' }],
  ['今年 9 月我在 B 站待了多久', 'browsing_stats', { period: 'dates', from: `${y}-09-01`, to: `${y}-09-30`, show: 'total', site: /B ?站|bili/i }],
  ['这个月比上个月用得多还是少', 'browsing_stats', { period: 'this_month', show: 'compare' }],
  ['最近一周每天的上网时间', 'browsing_stats', { period: 'last_n_days', n: 7, show: 'days' }],
  ['昨天我几点最活跃', 'browsing_stats', { period: 'yesterday', show: 'hours' }],
  ['五天前我最常开哪些网站', 'browsing_stats', { period: 'n_days_ago', n: 5, show: 'most_visited' }],
  ['我上周看过一篇讲 WebGPU 的文章', 'find_page', { period: 'last_week' }],
  ['前天逛的那个键盘网店叫什么', 'find_page', { period: 'day_before_yesterday' }],
  ['find the pricing page I visited yesterday', 'find_page', { period: 'yesterday' }],
  ['之前看过的 3D 打印模型网站', 'find_page', { period: 'any' }],
  ['这个月看的那个签证页面', 'find_page', { period: 'this_month' }],
];
const NEXT: Array<[string, string, string, string]> = [
  ['我这个月访问最多的域名是什么？', 'browsing_stats', 'Period: 2026-12-01 to 2026-12-25\nMost visited: 1. zhihu.com (200 page visits); 2. github.com (100 page visits)', 'answer'],
  ['今天上网多久了', 'browsing_stats', 'Period: 2026-12-25\nTotal: 2 小时 looking at pages, 80 page visits', 'answer'],
  ['昨天看的那篇 WebGPU 文章', 'find_page', 'Nothing matches "WebGPU" in the open tabs or the browsing history.', 'answer'],
  ['switch to my Figma tab', 'find_tab', '1 open tab matches "Figma": 1. Dashboard (figma.com)', 'answer'],
  ['我有哪些工作区', 'open_workspace', '2 saved workspaces: 论文 (3 tabs), Augur dev (2 tabs)', 'answer'],
  ['我这周最常看的网站，现在开着吗', 'browsing_stats', 'Period: 2026-12-21 to 2026-12-25\nMost visited: 1. arxiv.org (56 page visits)', 'find_tab'],
  ['我这周看得最多的网站，现在开着吗', 'browsing_stats', 'Period: 2026/12/21 – 2026/12/25\nMost time spent: 1. notion.so (3 小时); 2. github.com (1 小时 20 分钟); 3. zhihu.com (1 小时)\nMost visited: 1. arxiv.org (70 page visits); 2. zhihu.com (33 page visits); 3. github.com (17 page visits)\nTotal: 7 小时 28 分钟 looking at pages, 172 page visits, 8 different sites\nNot known from this: which tabs are open right now.', 'find_tab'],
  ['我昨天在 Figma 上待了多久，标签还开着吗', 'browsing_stats', 'Period: 2026/12/24\nOnly these sites: figma.com\nTotal: 2 小时 looking at pages', 'find_tab'],
  ['我一般几点上网', 'browsing_stats', 'Period: 2026/11/26 – 2026/12/25\nBusiest hours of the day: 14:00–15:00 (21 小时)', 'answer'],
  ['我开了哪些视频网站', 'find_tab', '3 open tabs match: 1. lofi (youtube.com) 2. 设计入门 (youtube.com) 3. 旅行 (bilibili.com)', 'answer'],
  ['how long was I on GitHub last week?', 'browsing_stats', 'Period: 2026/12/14 – 2026/12/20\nOnly these sites: github.com\nTotal: 2 hours looking at pages', 'answer'],
  ['find the tab for the site I used most yesterday', 'browsing_stats', 'Period: 2026-12-24\nMost time spent: 1. figma.com (2 hours)', 'find_tab'],
];

const SEEN = ['zhihu.com', 'github.com', 'notion.so', 'shopee.sg', 'youtube.com', 'bilibili.com', 'arxiv.org', 'mail.google.com', 'x.com', 'lazada.sg', 'news.ycombinator.com', 'chatgpt.com', 'claude.ai', 'straitstimes.com', 'figma.com', 'xiaohongshu.com'];
// [description, has to be picked, may be picked]
const SITES: Array<[string, string[], string[]?]> = [
  ['购物网站', ['shopee.sg', 'lazada.sg'], ['xiaohongshu.com']],
  ['视频网站', ['youtube.com', 'bilibili.com'], ['xiaohongshu.com']],
  ['AI 工具', ['chatgpt.com', 'claude.ai']],
  ['social media', ['x.com', 'xiaohongshu.com'], ['zhihu.com', 'bilibili.com', 'youtube.com']],
  ['论文', ['arxiv.org']],
  ['游戏', []],
  ['B站', ['bilibili.com']],
];
const now = Date.now();
const same = (a: object, b: object) => {
  const [x, y] = [a, b].map((p) => resolvePeriod(p as Args, now));
  return x === y || (!!x && !!y && x.start === y.start && x.end === y.end);
};
const out = document.getElementById('out')!;
const result = { done: false, argsOk: 0, argsN: ARGS.length, nextOk: 0, nextN: NEXT.length, sitesOk: 0, sitesN: SITES.length, ok: 0, n: CASES.length, wrong: [] as string[], queries: [] as string[], ms: [] as number[] };
(window as unknown as { __bench: typeof result }).__bench = result;
const only = new URLSearchParams(location.search).get('only');
for (const [text, want, prev] of only ? [] : CASES) {
  const t = performance.now();
  const got = await route(text, prev).catch((e) => ({ tool: `ERR ${e}`, query: '' }));
  result.ms.push(Math.round(performance.now() - t));
  if (got.tool === want) result.ok++;
  else result.wrong.push(`${text} → ${got.tool}(${got.query}), want ${want}`);
  result.queries.push(`${text} → ${got.query}`);
  out.textContent = JSON.stringify(result, null, 1);
}
for (const [text, tool, want, prev] of only === 'sites' ? [] : ARGS) {
  const t = performance.now();
  const got = await fillArgs(toolNamed(tool)!, text, prev).catch((e) => ({ error: String(e) }) as Args);
  result.ms.push(Math.round(performance.now() - t));
  // Two ways of naming the same days are both right.
  const wrong = Object.entries(want).filter(([k, v]) =>
    ['period', 'n', 'from', 'to'].includes(k)
      ? !same(got, want)
      : v instanceof RegExp
        ? !v.test(String(got[k]))
        : String(got[k] ?? '').toLowerCase() !== String(v).toLowerCase(),
  );
  if (wrong.length === 0) result.argsOk++;
  else result.wrong.push(`${text} → ${JSON.stringify(got)}, want ${JSON.stringify(Object.fromEntries(wrong))}`);
  out.textContent = JSON.stringify(result, null, 1);
}
for (const [text, tool, returned, want] of only === 'sites' ? [] : NEXT) {
  const got = (await nextCall(text, [{ tool, args: {}, result: returned }]).catch((e) => ({ tool: String(e), query: '' })))?.tool ?? 'answer';
  if (got === want) result.nextOk++;
  else result.wrong.push(`${text} (after ${tool}) → ${got}, want ${want}`);
  out.textContent = JSON.stringify(result, null, 1);
}
for (const [wanted, want, fine = []] of SITES) {
  const t = performance.now();
  const got = await pickSites(wanted, SEEN).catch((e) => [String(e)]);
  result.ms.push(Math.round(performance.now() - t));
  if (want.every((x) => got.includes(x)) && got.every((x) => want.includes(x) || fine.includes(x))) result.sitesOk++;
  else result.wrong.push(`${wanted} → ${got.join(', ')}, want ${want.join(', ')}`);
}
result.done = true;
