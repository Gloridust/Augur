// http://localhost:5180/router-bench.html in a Chrome with Gemini Nano:
// scores the assistant's tool routing on held-out messages. None of them
// appears in the router's own examples.
import { route, type ToolCall, type ToolName } from '../src/dashboard/assistant/router';

const CASES: Array<[string, ToolName, ToolCall?]> = [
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
  ['今天上网多久了', 'recap'],
  ['我最常逛哪个网站', 'recap'],
  ['how much time did I spend browsing today', 'recap'],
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
  ['有没有开着飞书', 'find_tab', { tool: 'recap', query: '' }],
  ['换成价格更低的', 'web_search', { tool: 'web_search', query: '降噪耳机 推荐' }],
];

const out = document.getElementById('out')!;
const result = { done: false, ok: 0, n: CASES.length, wrong: [] as string[], queries: [] as string[], ms: [] as number[] };
(window as unknown as { __bench: typeof result }).__bench = result;
for (const [text, want, prev] of CASES) {
  const t = performance.now();
  const got = await route(text, prev).catch((e) => ({ tool: `ERR ${e}`, query: '' }));
  result.ms.push(Math.round(performance.now() - t));
  if (got.tool === want) result.ok++;
  else result.wrong.push(`${text} → ${got.tool}(${got.query}), want ${want}`);
  result.queries.push(`${text} → ${got.query}`);
  out.textContent = JSON.stringify(result, null, 1);
}
result.done = true;
