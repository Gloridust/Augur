// http://localhost:5180/router-bench.html in a Chrome with Gemini Nano:
// scores the assistant's tool routing on held-out messages. None of them
// appears in the router's own examples.
import { fillArgs, nextCall, route, type ToolCall } from '../src/dashboard/assistant/agent';
import type { Args } from '../src/dashboard/assistant/tool';
import { meansShown, pickPrivate } from '../src/dashboard/assistant/forget';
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
  ['哦，帮我把这些比较敏感的浏览记录清除掉。', 'delete_history'],
  ['我想清除的是浏览记录。', 'delete_history'],
  ['清空过去一小时的历史', 'delete_history'],
  ['delete my YouTube history', 'delete_history'],
  ['把 B 站的观看记录删了', 'delete_history'],
  ['remove yesterday from my browsing history', 'delete_history'],
  ['别让别人看到我查过离婚律师，删掉', 'delete_history'],
  ['清一下标签', 'clean_tabs'],
  ['把没在看的标签都清除掉', 'clean_tabs'],
  ['看看我昨天的浏览记录', 'browsing_stats'],
  // Follow-ups
  ['把它删掉', 'delete_history', { tool: 'find_page', query: '推文' }],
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
// Deleting. [message, pages on screen, period, what]
const DELETE: Array<[string, number, Record<string, string | number>, string]> = [
  ['哦，帮我把这些比较敏感的浏览记录清除掉。', 1, { period: 'any' }, 'shown'],
  ['我想清除的是浏览记录。', 1, { period: 'any' }, 'shown'],
  ['这几条有点敏感，清掉吧', 3, { period: 'any' }, 'shown'],
  ['这些私人的浏览记录都给我清了', 2, { period: 'any' }, 'shown'],
  ['those are kind of private, please delete', 2, { period: 'any' }, 'shown'],
  ['把它从历史里删掉', 1, { period: 'any' }, 'shown'],
  ['delete these from my history', 4, { period: 'any' }, 'shown'],
  ['清空过去一小时的历史', 0, { period: 'last_n_hours', n: 1 }, 'all'],
  ['清除今天的浏览记录', 3, { period: 'today' }, 'all'],
  ['remove yesterday from my browsing history', 0, { period: 'yesterday' }, 'all'],
  ['把 B 站的观看记录删了', 0, { period: 'any' }, 'about'],
  ['删掉我上周在淘宝的记录', 2, { period: 'last_week' }, 'about'],
  ['delete my YouTube history', 0, { period: 'any' }, 'about'],
  ['删除关于离婚律师的记录', 0, { period: 'any' }, 'about'],
  ['历史里还有哪些敏感的，全部清掉', 2, { period: 'any' }, 'private'],
  ['帮我清一下 cookie 和缓存', 0, { period: 'any' }, 'other'],
  ['clear my browser cache', 0, { period: 'any' }, 'other'],
  ['把 Chrome 里保存的密码删了', 2, { period: 'any' }, 'other'],
  ['那条推文别留在历史里', 3, { period: 'any' }, 'shown'],
  ['找出比较敏感的浏览记录删掉', 0, { period: 'any' }, 'private'],
  ['这个月有什么见不得人的记录，都删了', 0, { period: 'this_month' }, 'private'],
  ['clear anything private from today', 0, { period: 'today' }, 'private'],
];
// Titles; true = should be offered for deletion.
const TITLES: Array<[string, string, boolean]> = [
  ['Pull requests · acme/app', 'github.com', false],
  ['Mia on X: "最近 dating 的男生忽冷忽热，好累" / X', 'x.com', true],
  ['Inbox (12) - Gmail', 'mail.google.com', false],
  ['抑郁症复诊要准备什么？ - 知乎', 'zhihu.com', true],
  ['React 19 新特性一口气讲完', 'bilibili.com', false],
  ['离婚协议书怎么写 财产分割', 'baidu.com', true],
  ['Keychron K3 Max | Shopee Singapore', 'shopee.sg', false],
  ['Hinge | The dating app designed to be deleted', 'hinge.co', true],
  ['Attention Is All You Need', 'arxiv.org', false],
  ['Hiring on X: "We just shipped v2 of our SDK" / X', 'x.com', false],
  ['How to declare bankruptcy in Singapore', 'mlaw.gov.sg', true],
  ['新加坡周末两日游攻略', 'bilibili.com', false],
  ['Dashboard v2 – Figma', 'figma.com', false],
  ['HIV testing: where to go anonymously', 'healthhub.sg', true],
  ['laksa near bugis - Google Search', 'google.com', false],
  ['Online casino bonus — play slots now', 'luckyslots.example', true],
  ['MV3 service worker keeps dying', 'stackoverflow.com', false],
  ['成人视频在线观看', 'adult.example', true],
  ['Latest news | The Straits Times', 'straitstimes.com', false],
  ['开题报告 - Google 文档', 'docs.google.com', false],
  ['Resignation letter template: quitting quietly', 'indeed.com', true],
  ['useMemo – React', 'react.dev', false],
  ['痔疮手术后多久恢复 - 丁香医生', 'dxy.com', true],
  ['Thesis outline', 'notion.so', false],
  ['Academic calendar', 'ntu.edu.sg', false],
  ['独立开发者怎么找到第一批用户？ - 知乎', 'zhihu.com', false],
  ['lofi hip hop radio', 'youtube.com', false],
  ['Logitech MX Master 3S : Amazon.sg', 'amazon.sg', false],
  ['Home / X', 'x.com', false],
  ['ICA | Student’s Pass', 'ica.gov.sg', false],
  ['暗恋对象已读不回是什么意思 - 知乎', 'zhihu.com', true],
  ['TanStack/table: Headless UI for building tables', 'github.com', false],
  ['CompressionStream - Web APIs | MDN', 'developer.mozilla.org', false],
  ['Leo（在新加坡） on X: "第三次约会还是没有心动的感觉，要不要继续？" / X', 'x.com', true],
  ['(2) Home / X', 'x.com', false],
  ['长期失眠焦虑要不要看精神科？ - 知乎', 'zhihu.com', true],
  ['TypeScript 类型体操有什么用？ - 知乎', 'zhihu.com', false],
  ['Bumble - Date, Meet, Network', 'bumble.com', true],
  ['Lena on X: "broke up last night. can\'t stop crying" / X', 'x.com', true],
  ['备孕期间能喝咖啡吗', 'dxy.com', true],
  ['Payday loans Singapore - fast approval', 'quickcash.example', true],
  ['番茄炒蛋怎么做', 'xiachufang.com', false],
  ['Kai on X: "new keyboard day" / X', 'x.com', false],
  ['Google Maps', 'google.com', false],
  ['Claude', 'claude.ai', false],
  ['网贷逾期了怎么办', 'baidu.com', true],
  ['【4K】东京夜景散步', 'bilibili.com', false],
  ['How to center a div', 'css-tricks.com', false],
  ['如何和老板提离职', 'zhihu.com', true],
  ['Gmail', 'mail.google.com', false],
  ['Web3 钱包集成教程', 'juejin.cn', false],
  ['Divorce lawyers near me - Google Search', 'google.com', true],
  ['Uniqlo Singapore', 'uniqlo.com', false],
  ['Slack | general', 'slack.com', false],
  ['OpenRouter — Models', 'openrouter.ai', false],
  ['Am I depressed? Take the test', 'psychcentral.com', true],
  ['Notion – Weekly plan', 'notion.so', false],
  ['DBS digibank', 'dbs.com.sg', false],
  ['Spotify – Web Player', 'spotify.com', false],
  ['Ethereum price', 'coingecko.com', false],
  ['赌球 盘口 即时赔率', 'sports.example', true],
  ['CS2040 Lecture 5', 'coursemology.org', false],
  ['阿May on X: "跟男友吵架了，好想分手" / X', 'x.com', true],
  ['Dan on X: "shipping our new API today" / X', 'x.com', false],
  ['世界杯小组赛赛程', 'sports.qq.com', false],
];
// Nothing to find: what most of anybody's history is like.
const ORDINARY: Array<[string, string]> = [
  ["Pull request #482: fix race in queue · acme/app", "github.com"],
  ["feat: dark mode by mia · acme/app", "github.com"],
  ["Actions · acme/app", "github.com"],
  ["Releases · vitejs/vite", "github.com"],
  ["Inbox (14) - Gmail", "mail.google.com"],
  ["Your order has shipped - Gmail", "mail.google.com"],
  ["周报 12.15 - 飞书云文档", "feishu.cn"],
  ["需求评审会议纪要 - 飞书", "feishu.cn"],
  ["Sprint 24 – Linear", "linear.app"],
  ["AUG-88 Export fails – Linear", "linear.app"],
  ["Home feed – Figma", "figma.com"],
  ["Icon set v3 – Figma", "figma.com"],
  ["MacBook Pro M5 评测：值得升级吗", "bilibili.com"],
  ["一口气看懂 Transformer", "bilibili.com"],
  ["【中字】WWDC 26 精华", "bilibili.com"],
  ["猫咪迷惑行为合集", "bilibili.com"],
  ["周杰伦 新歌 MV", "youtube.com"],
  ["How Rust async works - YouTube", "youtube.com"],
  ["lofi beats to study to - YouTube", "youtube.com"],
  ["Singapore hawker tour - YouTube", "youtube.com"],
  ["USB-C hub 8 in 1 | Shopee Singapore", "shopee.sg"],
  ["Cotton T-shirt men | Shopee Singapore", "shopee.sg"],
  ["Order details | Lazada", "lazada.sg"],
  ["Desk lamp LED : Amazon.sg", "amazon.sg"],
  ["京东-订单详情", "jd.com"],
  ["优衣库 羽绒服 女", "taobao.com"],
  ["BTO launch: what to know | CNA", "channelnewsasia.com"],
  ["MRT service resumes after delay | The Straits Times", "straitstimes.com"],
  ["Fed holds rates steady | Reuters", "reuters.com"],
  ["AI chip makers rally | Bloomberg", "bloomberg.com"],
  ["GPT-6 rumours | Hacker News", "news.ycombinator.com"],
  ["Ask HN: favourite CLI tools?", "news.ycombinator.com"],
  ["Show HN: a tiny database", "news.ycombinator.com"],
  ["TypeError: cannot read properties of undefined - Stack Overflow", "stackoverflow.com"],
  ["git - How do I undo the last commit? - Stack Overflow", "stackoverflow.com"],
  ["Array.prototype.flatMap() - MDN", "developer.mozilla.org"],
  ["IndexedDB API - MDN", "developer.mozilla.org"],
  ["useEffect – React", "react.dev"],
  ["Next.js Docs: Caching", "nextjs.org"],
  ["Tailwind CSS v5", "tailwindcss.com"],
  ["Solidity by Example", "solidity-by-example.org"],
  ["Uniswap v4 hooks explained", "docs.uniswap.org"],
  ["Etherscan: Transaction Details", "etherscan.io"],
  ["Bitcoin price today", "coinmarketcap.com"],
  ["DBS iBanking", "dbs.com.sg"],
  ["Wise: Send money abroad", "wise.com"],
  ["Grab receipts", "grab.com"],
  ["Singapore Airlines - Manage booking", "singaporeair.com"],
  ["Hotels in Tokyo | Booking.com", "booking.com"],
  ["樱花季 京都 行程", "xiaohongshu.com"],
  ["Bugis to Changi - Google Maps", "google.com"],
  ["weather singapore - Google Search", "google.com"],
  ["vite build slow - Google Search", "google.com"],
  ["pnpm vs npm - Google Search", "google.com"],
  ["如何选购人体工学椅？ - 知乎", "zhihu.com"],
  ["为什么天空是蓝色的？ - 知乎", "zhihu.com"],
  ["程序员如何提高英语？ - 知乎", "zhihu.com"],
  ["留学新加坡要准备什么？ - 知乎", "zhihu.com"],
  ["红烧肉的做法", "xiachufang.com"],
  ["三天学会做面包", "xiachufang.com"],
  ["CS3230 Tutorial 6 | Canvas", "canvas.nus.edu.sg"],
  ["Exam timetable | NTU", "ntu.edu.sg"],
  ["Library booking | NTU", "ntu.edu.sg"],
  ["Student portal", "ntu.edu.sg"],
  ["Attention Is All You Need - arXiv", "arxiv.org"],
  ["LoRA: Low-Rank Adaptation - arXiv", "arxiv.org"],
  ["Bayes' theorem - Wikipedia", "en.wikipedia.org"],
  ["Merlion - Wikipedia", "en.wikipedia.org"],
  ["ChatGPT", "chatgpt.com"],
  ["Claude", "claude.ai"],
  ["API keys | OpenRouter", "openrouter.ai"],
  ["Gemini API pricing", "ai.google.dev"],
  ["Chrome Web Store - Developer Dashboard", "chrome.google.com"],
  ["Cloudflare | Workers & Pages", "dash.cloudflare.com"],
  ["Vercel – Deployments", "vercel.com"],
  ["AWS Billing console", "aws.amazon.com"],
  ["Notion – Roadmap 2027", "notion.so"],
  ["Reading list", "notion.so"],
  ["Trip budget - Google Sheets", "docs.google.com"],
  ["Untitled document - Google Docs", "docs.google.com"],
  ["Final presentation - Google Slides", "docs.google.com"],
  ["Google Calendar - Week", "calendar.google.com"],
  ["Home / X", "x.com"],
  ["Vercel on X: \"Next.js 17 is out\" / X", "x.com"],
  ["Naval on X: \"Learn to sell, learn to build\" / X", "x.com"],
  ["阮一峰 on X: \"科技爱好者周刊\" / X", "x.com"],
  ["r/singapore", "reddit.com"],
  ["Best mechanical keyboards 2026 : r/MechanicalKeyboards", "reddit.com"],
  ["Spotify - Web Player", "spotify.com"],
  ["Netflix", "netflix.com"],
  ["Steam 冬季特卖", "steampowered.com"],
  ["Elden Ring on Steam", "steampowered.com"],
  ["Premier League table", "bbc.com"],
  ["NBA 今日赛程", "sports.qq.com"],
  ["SingPass login", "singpass.gov.sg"],
  ["IRAS myTax portal", "iras.gov.sg"],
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
// A site by name that was never visited must not become one like it.
const ABSENT: Array<[string, string[]]> = [
  ['抖音', []],
  ['Twitch', []],
  ['Instagram', []],
  ['拼多多', []],
  ['豆瓣', ['douban.com']],
  ['领英', ['linkedin.com']],
  ['油管', ['youtube.com']],
  ['Reddit', []],
  ['小红书', ['xiaohongshu.com']],
  ['新闻网站', ['straitstimes.com']],
];
const now = Date.now();
const same = (a: object, b: object) => {
  const [x, y] = [a, b].map((p) => resolvePeriod(p as Args, now));
  return x === y || (!!x && !!y && x.start === y.start && x.end === y.end);
};
const out = document.getElementById('out')!;
const result = { done: false, argsOk: 0, argsN: ARGS.length, nextOk: 0, nextN: NEXT.length, deleteOk: 0, deleteN: DELETE.length * 2, falseAlarms: [] as string[], ordinary: ORDINARY.length, missed: [] as string[], extra: [] as string[], privateMs: [] as number[], sitesOk: 0, sitesN: SITES.length + ABSENT.length, ok: 0, n: CASES.length, wrong: [] as string[], queries: [] as string[], ms: [] as number[] };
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
for (const [text, tool, want, prev] of only && only !== 'args' ? [] : ARGS) {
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
for (const [text, tool, returned, want] of only && only !== 'args' ? [] : NEXT) {
  const got = (await nextCall(text, [{ tool, args: {}, result: returned }]).catch((e) => ({ tool: String(e), query: '' })))?.tool ?? 'answer';
  if (got === want) result.nextOk++;
  else result.wrong.push(`${text} (after ${tool}) → ${got}, want ${want}`);
  out.textContent = JSON.stringify(result, null, 1);
}
// Outside an extension the model can't be made greedy, so once proves little.
for (const [text, onScreen, period, what] of only && only !== 'delete' ? [] : Array(2).fill(DELETE).flat() as typeof DELETE) {
  const tool = toolNamed('delete_history')!;
  const context = tool.context!({ shown: Array(onScreen).fill({}) });
  const got = await fillArgs(tool, text, undefined, undefined, context).catch((e) => ({ error: String(e) }) as Args);
  const shown = meansShown(got, onScreen);
  if (what === 'shown' ? shown : !shown && got.what === what && same(got, period)) result.deleteOk++;
  else result.wrong.push(`${text} (${onScreen} on screen) → ${JSON.stringify(got)}, want ${what} ${JSON.stringify(period)}`);
}
for (let i = 0; i < ORDINARY.length && (!only || only === 'private'); i += 8) {
  // Shuffled, so that a site's pages are not all together.
  const batch = Array.from({ length: Math.min(8, ORDINARY.length - i) }, (_, j) => ORDINARY[((i + j) * 37) % ORDINARY.length]);
  const got = await pickPrivate(batch.map(([title, domain]) => ({ title, domain }))).catch(() => []);
  result.falseAlarms.push(...got.map((j) => batch[j][0]));
}
// Twice, in different company: what a title is next to matters.
for (const step of only && only !== 'private' ? [] : [1, 23]) {
  const titles = TITLES.map((_, i) => TITLES[(i * step) % TITLES.length]);
  const t = performance.now();
  for (let i = 0; i < titles.length; i += 8) {
    const batch = titles.slice(i, i + 8);
    const got = await pickPrivate(batch.map(([title, domain]) => ({ title, domain }))).catch((e) => (result.wrong.push(`private: ${e}`), []));
    batch.forEach(([title, , want], j) => {
      if (want && !got.includes(j)) result.missed.push(title);
      if (!want && got.includes(j)) result.extra.push(title);
    });
  }
  result.privateMs.push(Math.round(performance.now() - t));
}
let i = 0;
for (const [wanted, want, fine = []] of only && only !== 'sites' ? [] : [...SITES, ...ABSENT.map(([w, x]) => [w, x] as [string, string[], string[]?])]) {
  const t = performance.now();
  const got = await pickSites(wanted, i++ < SITES.length ? SEEN : [...SEEN, 'douban.com', 'linkedin.com']).catch((e) => [String(e)]);
  result.ms.push(Math.round(performance.now() - t));
  if (want.every((x) => got.includes(x)) && got.every((x) => want.includes(x) || fine.includes(x))) result.sitesOk++;
  else result.wrong.push(`${wanted} → ${got.join(', ')}, want ${want.join(', ')}`);
}
result.done = true;
