<div align="center">

<img src="public/icons/icon128.png" width="96" alt="Augur logo"/>

# Augur

**A learning new-tab dashboard for Chrome — anticipates what you'll open, organizes the tabs you've got, and chats with you via on-device Gemini. Fully local, zero telemetry.**
**·**
**一个会学习的 Chrome 新标签页——预判你接下来想打开什么、管好你已经开着的一堆标签、和本地 Gemini 边用边聊。全程本地，零遥测。**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6.svg)](./tsconfig.app.json)
[![Local-first](https://img.shields.io/badge/data-100%25%20local-2EA043.svg)](#privacy--隐私)
[![Built with](https://img.shields.io/badge/built%20with-Vite%20%C2%B7%20React%2018%20%C2%B7%20MUI%20v6-C2410C.svg)](#tech-stack--技术栈)
[![Bundle](https://img.shields.io/badge/bundle-~280%20KB%20zip-555.svg)](#releasing--%E5%8F%91%E5%B8%83)

</div>

---

## What it is · 是什么

Augur replaces Chrome's new tab page with a calm, paper-textured dashboard built around a single idea: **the page should know what you'll need before you ask**. · Augur 用一块克制的纸面仪表板替换 Chrome 新标签页，所有设计围绕一个核心：**这一页应该在你开口前就知道你想要什么。**

A small transformer, pretrained on public browsing data and run entirely on your device, ranks what you are likely to open next. Beside it, on-device models keep learning from every tab open, focus, dismiss and pin: they order the Pinned row and find tabs to clean up. · 一个用公开浏览数据预训练的小型 Transformer **完全在本机运行**，预测你接下来要打开什么；另有本机模型从每次开标签、聚焦、忽略、置顶中持续学习，负责置顶行排序和清理建议。

Nothing leaves your browser. Ever. · 没有任何数据离开浏览器，永远不会。

---

## Demo · 截图

![homepage](public/demo/Screenshot%202026-04-27%20at%2001.11.18.png)

![setting1](public/demo/Screenshot%202026-04-27%20at%2001.11.30.png)

![setting2](public/demo/Screenshot%202026-04-27%20at%2001.11.38.png)

![setting3](public/demo/Screenshot%202026-04-27%20at%2001.51.52.png)

## Features · 功能

### 🔮 Anticipation · 预判

- **Oracle Hint** — when the model is genuinely confident (top candidate ≥ 0.55 calibrated), a Dynamic-Island capsule slides in at the top of the new tab with the three most-likely sites. ←/→ navigates, Enter opens, Esc dismisses, auto-hides after 3 s. · **灵动岛预测**：模型对"你下一步要打开什么"高把握时（top 候选概率 ≥0.55），新标签页顶部会弹出灵动岛胶囊，列出三个最可能的站点。←/→ 切换、Enter 打开、Esc 关闭，3 秒未操作自动消失。
- **Smart Suggestions** rank up to 64 of your sites with the pretrained transformer: it reads your last 128 visits and how recently, how often and after which site each candidate was opened. On the author's own log the site opened next was among the top 3 in 24.9 % of cases, against 14.4 % for frecency; half of all opens go to a site never visited before. · **智能推荐**用预训练 Transformer 给最多 64 个网站排序：它读最近 128 次访问，以及每个候选网站多久前、多频繁、在哪个网站之后被打开。在作者自己的记录上，下一个打开的网站有 24.9% 的次数排在前 3，按频次排序是 14.4%；约一半的打开是从没去过的网站。
- **Pin row** uses the on-device model — pins reorder by predicted relevance, with a 6-hour cooldown after you drag so manual arrangements stick. · **置顶行**用本机学习的模型——按预测相关度自动重排，但**手动拖动后 6 小时内冻结**，保证你刚整理好的不被打散。
- **Cleanup card** flags open tabs you're about to abandon. Three-key feedback (close / stash / keep) trains the model in real time. · **清理卡片**标记你即将放弃的标签。三键反馈（关掉 / 暂存 / 保留）实时训练模型。
- **Declutter** — for tab-hoarders. One button opens a review sheet of *every* stale tab, grouped by tier (never-viewed / idle ≥1w / ≥1d / ≥2h), safe tiers pre-checked, bulk close or stash. A count badge on the toolbar icon keeps the zombie total visible even when you're not on the dashboard. · **整理**：给标签囤积党。一键列出**所有**不活跃标签，按时效分层（从未查看 / 一周+ / 一天+ / 数小时），安全分层默认勾选，批量关闭或暂存。工具栏图标常驻显示僵尸标签数。

### 🪄 Augur AI · 本地 AI 对话

- Magic-wand button in the nav opens a chat panel powered by Chrome's built-in **Gemini Nano** (Prompt API, Chrome 138+); enlarge it for longer chats. · 顶栏的魔法棒按钮打开聊天面板，由 Chrome 内置 **Gemini Nano**（Prompt API，Chrome 138+）驱动；可放大成大窗口长聊。
- **It can do things**: find an open tab or a page from your history by description, clear out old and duplicate tabs, group tabs by topic, save and reopen workspaces, delete browsing history (from Chrome and from Augur's own data), answer questions about your own browsing ("which site did I visit most this month?"), search the web, summarize from Wikipedia, quiz you, offer choices. The model picks the tool, fills in its arguments and writes the answer from what comes back, and every call is shown above the answer; nothing is closed, grouped, deleted or sent until you click the card. · **会办事**：按描述找标签页或历史网页、清理旧标签和重复标签、按主题分组、保存/打开工作区、删除浏览记录（Chrome 和 Augur 自己的数据一起删）、回答关于你自己浏览数据的问题（「我这个月访问最多的网站是哪个？」）、上网搜索、总结维基百科、出选择题、给选项。模型自己选工具、填参数，再根据查到的结果写回答，每次调用都显示在回答上方；关闭、分组、删除、联网都要你在卡片上点了才执行。
- **No API key, and the chat is never uploaded** — the model runs on-device. First use downloads about 4 GB, once. After that, loading it into memory takes up to ~20 s when it hasn't been used for a few minutes; it starts as soon as you open the panel. · **无需 API key，对话不上传**——模型在本机运行。首次使用需下载约 4 GB，仅一次。之后隔几分钟没用，再打开要把模型读进内存，最多约 20 秒，打开面板就开始载入。
- **Cross-tab synced** via `chrome.storage.session` — open Augur in two tabs and they share the same conversation in real time, streaming text appears in both. · **跨标签同步**：用 `chrome.storage.session` 存储，开两个 Augur 标签会共享同一段对话，回答流式生成时两边都能看到字一个个出来。
- Auto-clears after 30 minutes of inactivity (timer anchored to `lastActivity` in storage), or click the refresh icon for an immediate wipe. Stop button aborts an in-flight stream. · 30 分钟无新消息自动清空（基于存储中的 `lastActivity`），也可点刷新图标手动清。流式回答中可点停止。

### ⌨️ Launcher · 搜索面板

- **One box for tabs, history and the web.** ⌘K on the page, or **⌘⇧K / Ctrl+Shift+K from any page** (rebind at `chrome://extensions/shortcuts`). Matches open tabs (Enter switches to it), pins and the last 90 days of history by title, URL or domain — and Chinese titles by **pinyin initials** (`gzzb` → 工作周报). · **一个框搜标签、历史和网页**：页面内 ⌘K，或在**任意网页按 ⌘⇧K / Ctrl+Shift+K**（可在 `chrome://extensions/shortcuts` 改键）。按标题、网址、域名匹配已打开标签（回车直接切过去）、置顶和近 90 天历史，中文标题支持**拼音首字母**（`gzzb` → 工作周报）。
- **Site search:** type a keyword and press Tab — `gh` GitHub, `so` Stack Overflow, `npm`, `mdn`, `yt` YouTube, `bili` 哔哩哔哩, `zh` 知乎, `wiki`, `bd` 百度. · **站内搜**：输入简写后按 Tab 直达站内搜索。
- **Zen mode:** `/zen` or the leaf button — just the brand and the launcher. · **Zen 模式**：输入 `/zen` 或点叶子按钮，只留品牌和搜索框。

### 🗂 Tab management · 标签管理

- **Group by domain or by window** with deterministic per-window color stripes. · **按域名或按窗口分组**，每个窗口有稳定的颜色条。
- **Full keyboard control**: ↑↓ moves focus, Space selects, Enter activates, Delete closes, ⌘A selects all. · **全键盘可控**：方向键移焦、Space 选中、Enter 跳转、Delete 关闭、⌘A 全选。
- **Bulk close / bulk stash** with a 3-key feedback loop into the cleanup model. · **批量关闭 / 批量暂存**，反馈直接喂给清理模型。
- **Stash** parks tabs into a holding pen instead of closing — one click to restore. · **暂存**把标签放进侧边收纳区，不真的关掉，一键恢复。

### 🎯 Workspaces · 工作区

- Save the current set of tabs as a named session. Restore into the current window or a new one. · 把当前标签集保存为命名会话，可在当前窗口或新窗口恢复。
- Update / rename / delete from a tap menu. · 三点菜单可重命名、覆盖更新、删除。

### 🌅 Today · 今日

- Glanceable strip: tabs opened today, domains visited, focus minutes, top domain, busiest hour. Hidden until there's data. · 一条信息：今天打开的标签、访问域名、专注分钟、Top 域名、最忙时段；没数据时自动隐藏。
- Focus heatmap (day × hour) over the last 30 days. · 近 30 天的「星期 × 小时」专注热力图。

### 🔍 Built-in web search · 内置搜索

- Nav search bar with **Google / Bing toggle (remembered)**, auto-suggest, recent searches, ⌘K to focus. · 顶栏搜索条，**Google / Bing 切换并记住选择**、实时建议、最近搜索、⌘K 聚焦。

### ✨ The little things · 一点小事

- Italiana display wordmark · Iowan / Charter / Source Serif body — paper aesthetic throughout. · Italiana 衬线 wordmark + 系统衬线正文，整套纸面美学。
- 3D mechanical "expansion ball" greeting mark that follows your cursor. · 问候语左侧是会跟随光标转动的 3D 机械伸缩球。
- Onboarding modal with privacy promise + learning-progress widget. · 首次引导：隐私承诺 + 实时学习进度。
- Settings dialog: name, language, data export / **import** / wipe, **model debug panel** with live LR coefficients + bandit α/β + nearest-neighbor preview + backtest. Backups are gzip-compressed and read/written by the page itself, so any history size works. Import accepts a `.json.gz` / `.json` backup (full replace) or a debug-bundle `.zip` (merge lost history back in, deduped, then auto-retrains every model). The backtest is leak-free (point-in-time features) and reports 95% intervals plus a typed / link / in-tab breakdown. · 设置面板：姓名、语言、数据导出 / **导入** / 清除、**模型调试面板**（实时 LR 系数 + bandit α/β + 最近邻预览 + 回测）。备份为 gzip 压缩、由页面直接读写，历史再大也能导出导入。导入支持 `.json.gz` / `.json` 备份（整体替换）或调试包 `.zip`（合并找回历史、去重、自动重训所有模型）。回测无数据泄漏（按时间点重建特征），给出 95% 置信区间和「输入 / 链接 / 页内跳转」分类统计。
- **Durable by design**: a stable manifest `key` pins the extension ID (and its IndexedDB) across reloads/paths, and `unlimitedStorage` exempts it from Chrome's eviction — your months of learned history don't silently vanish. · **数据不丢**：固定的 manifest `key` 钉死扩展 ID 与数据库（跨重载/路径不变），`unlimitedStorage` 豁免 Chrome 驱逐——积累几个月的学习历史不会悄悄清零。
- Toast feedback for every destructive action. · 每个破坏性操作都有 toast 反馈。

---

## Quick start · 快速开始

```bash
git clone https://github.com/YOUR_HANDLE/augur.git
cd augur
npm install
npm run package          # produces augur-<version>.zip + dist/
```

Then in Chrome / Edge / Brave: · 在 Chrome / Edge / Brave 里：

1. `chrome://extensions` → toggle **Developer mode** (top-right). · `chrome://extensions` → 右上角开**开发者模式**。
2. **Load unpacked** → select `dist/`. · **加载已解压的扩展程序** → 选 `dist/`。
3. Open a new tab — that's it. · 开个新标签页——搞定。

> **Heads-up:** Chrome attaches a "Customize Chrome / extension name" footer to *any* page registered as a newtab override, and the role sticks once attached — no JS / redirect / CSS can detach it. Augur dodges that by NOT registering an override and instead listening to `chrome.tabs.onCreated`, rewriting `chrome://newtab/` → its dashboard URL via `chrome.tabs.update` *before* Chrome assigns the newtab role. Same convenience, no Chrome footer. Tradeoff: Chrome's anti-focus-stealing policy holds the omnibox focus on ⌘T, so Oracle Hint's ←/→ keyboard nav only activates after you click anywhere on the page or press Tab once (mouse always works). · **小提示**：Chrome 给所有"newtab override"的页面强制挂底部条，且 newtab 角色一旦标记就摘不掉——JS/重定向/CSS 都不行。Augur 选择**不**注册 override，而是用 `chrome.tabs.onCreated` 在 Chrome 给 tab 标记 newtab 角色**之前**就把 `chrome://newtab/` 改写到 dashboard URL，等效但没有底部条。代价是：⌘T 后地址栏被 Chrome 锁住焦点，**灵动岛**胶囊的左右键要等用户随便点一下页面或按一次 Tab 才会响应（鼠标始终可用）。

---

## Architecture · 架构

```
┌─ Service Worker ───────────────────────────────┐
│  chrome.tabs / windows / idle / alarms events  │
│             │                                   │
│             ▼                                   │
│       Event logger ──► IndexedDB (Dexie)        │
│             │                                   │
│             ▼                                   │
│   Aggregator (domain stats, co-occurrence,     │
│               time-series velocity, sessions)   │
│             │                                   │
│             ▼                                   │
│   ┌── Head A · Open recommender (v9) ─────────┐ │
│   │   feat(30) → LogReg + RandomForest        │ │
│   │            + optional TinyMLP (wide&deep) │ │
│   │   + Skip-gram embeddings (32-dim)         │ │
│   │   + 3-timescale seq memory + DIN attn     │ │
│   │   + Platt + blend calibration             │ │
│   └──┬────────────────────────────────────────┘ │
│      │                                           │
│      └──► Smart Suggestions │ Pin reranking │   │
│           OracleHint │ Cold-start candidates      │
│                                                  │
│   ┌── Head B · Cleanup recommender ───────────┐ │
│   │   feat(26) → LogReg → Bandit + Platt      │ │
│   │   + rule-based Declutter tiers (bulk)     │ │
│   └──┬────────────────────────────────────────┘ │
│      │                                           │
│      └──► Inline card │ Declutter │ stale badge  │
└─────────────────────────────────────────────────┘
                          ▲
                          │ chrome.runtime.sendMessage
                          │ (typed RpcRequest union)
                          ▼
┌─ Dashboard (new-tab page) ────────────────────┐
│  React 18 + MUI v6 (paper theme)               │
│  i18next (en / zh)                             │
│  Pins · Suggestions · TabWall · Cleanup        │
│  Stash · Workspaces · Insights · Settings      │
└────────────────────────────────────────────────┘
```

### Why one on-device model · 为什么本机只用一个模型

> Smart Suggestions now come from the pretrained transformer ([doc/ML.md](doc/ML.md) §22); the on-device head below sorts pins and takes over when the transformer cannot run. · 智能推荐现在由预训练 Transformer 给出，下面的本机模型负责置顶排序，并在前者不可用时接替。

Three places need to answer "is this URL relevant **right now** for **this user**?": Smart Suggestions, the Pin row, and (in cold-start) the candidate generator. Sharing one model means: · 三个地方都要回答"这个 URL 此刻对这个用户有多相关"：智能推荐、置顶行、冷启动候选生成。共享一个模型的意义：

1. A click on a Smart Suggestion improves your Pin order. A drag on a Pin doesn't directly train the model, but everything you do *around* that pin (visit, focus, cooccurrence) does. · 点击智能推荐 → Pin 排序变好；拖动 Pin 本身不训模型，但围绕这个 Pin 的访问 / 聚焦 / 共现都会。
2. There's one set of weights, one bandit, one set of embeddings to debug, calibrate, and inspect. · 只有一组权重、一个 bandit、一组 embedding 要调试、校准、检视。
3. The model gets ~3-5× more training samples than three separate models would. · 模型拿到的样本量是三个独立模型的 3-5 倍。

### Feature pipeline · 特征管线

The open head is now a **30-feature ensemble** (`recommend:v9`): `LogReg + RandomForest + optional TinyMLP`, blended and calibrated. Feature families (full list + rationale in [doc/ML.md](doc/ML.md) §2): · 开启头现在是 30 特征的集成模型（LR + 随机森林 + 可选 wide&deep MLP），完整列表见 [doc/ML.md](doc/ML.md)：

| Family · 类 | Features · 特征 |
|---|---|
| **Frecency / engagement · 频次/投入** | `freqDecay` (τ=14d), `avgFocusMs` |
| **Temporal · 时段** | `hourMatch`, `dowMatch` (softmaxed histograms) + cyclic `hourSin/Cos`, `dowSin/Cos` (23h ≈ 0h) |
| **Recency / time-series · 最近性/时序** | `recencyHours`, `visitVelocity` (24h vs 14d), `sessionContext` (last 30 min) |
| **Co-occurrence / embedding · 共现/嵌入** | `cooccurrenceWithFocused`, `embedSimToFocused` (32-dim skip-gram, retrained every 12h) |
| **Sequence memory (v4) · 序列记忆** | `seqProbShort`, `seqProbLong`, `seqProbTime` — three timescales, LR learns the mix |
| **Directed / session / decision (v8) · 有向/会话/决策** | `transitionAffinity`, `sessionSim`, `sessionCohesion`, `minutesIntoSession`, `isSessionStart`, `hourActivityZ`, `banditLogit`, `prefixConcentration` |
| **Semantic + factorized (v8) · 语义/因子化** | `titleSimToFocused`, `titleSimToSession` (hashed text vectors), `factorizedTransition` (u·v) |
| **Target attention (v9) · 目标注意力** | `dinAttention` — DIN-style candidate-as-query attention over the recent focus history |
| **State · 状态** | `isCurrentlyOpen`, `isPinnedSomewhere` |

The cleanup head (26 features) additionally uses per-tab + per-window state: `tabAgeMs`, `timeSinceFocusMs`, `focusMs`, `focusCount`, `focusRate`, `isPinned`, `isGrouped`, `sameDomainOpenCount`, `embedSimToOpen`, `isDiscarded`, `tabIndex`, `isInActiveWindow`, `windowSameDomainCount`, `isInNamedGroup`, `navCount`, `isIdle`. Tabs with `tab.audible === true` are hard-excluded — never auto-flagged. The **Declutter** bulk sweep adds rule-based staleness tiers on top (never-viewed / stale ≥1w / ≥1d / ≥2h) that bypass the conservative model threshold for a review-then-close surface. · 清理头额外用每标签+窗口状态；正在播放的 tab 硬性排除。批量「整理」在模型之上叠加了基于时效的规则分层。

### Online training · 在线学习

```
predict      = sigmoid(calibA · z + calibB)              ← Platt calibration
            where z = w·standardize(x) + bias

update(x, y, weight) =
  Adam step on z (lr=0.01, β1=0.9, β2=0.999, ε=1e-8)
  + L2 (1e-4) added to gradient
  + L1 (1e-5) proximal soft-threshold on weights → sparsity
  + Platt SGD on (calibA, calibB) once trainedSamples ≥ 20
  + Bandit α += accept ? weight : 0, β += dismiss ? weight : 0

weight = 0.5  (snoozed)
       | 1.0  (accepted | dismissed)
       | 2.0  (dismissed-after-suggestion — user toggled off an AI auto-pick)
```

The Beta-Bernoulli bandit per `(domain, reason)` arm makes "you keep ignoring this kind of suggestion → stop suggesting it" emerge from data, no hand-coded rules. · 按 `(domain, reason)` 维护 Beta 后验，「你一直忽略这种建议 → 不再推荐」自然从数据里浮现，零规则。

Tabs scoring **0.60** or more (calibrated) are marked in the tab list as probably done with; the cleanup card starts at 0.55. Nothing is ticked for you: closing always takes a click. · 校准概率 ≥ 0.60 的标签会在列表里标记为「可能用不上了」，清理建议的门槛是 0.55。不会替你勾选，关闭永远由你点击。

---

## Tech stack · 技术栈

| Layer · 层 | Choice · 选型 |
|---|---|
| Build | Vite + `@crxjs/vite-plugin` (Manifest V3) |
| Language | TypeScript (strict, no `any`) |
| UI | React 18 + MUI v6 with a custom theme |
| Display font | Italiana (wordmark only); everything else is the system sans |
| Persistence | Dexie (IndexedDB) — 7 tables, 4 schema versions |
| RPC | `chrome.runtime.sendMessage` with a typed `RpcRequest` discriminated union |
| ML | Hand-rolled online LR · Welford z-score · Beta-Bernoulli Thompson sampling · Skip-gram (32d) · Platt scaling — **no TF.js, no ONNX, no chart library** |
| Built-in AI | Chrome's Prompt API (`window.LanguageModel`, Chrome 138+) — Gemini Nano on-device, no key, no host permissions |
| Icons | Resvg (`@resvg/resvg-js`) renders 16 / 32 / 48 / 128 PNGs from one SVG source at build time |

Total bundle: **~600 KB raw / ~180 KB gzipped**, zip ~280 KB. · 总打包：原始 ~600KB / gzip ~180KB，zip ~280KB。

---

## Privacy · 隐私

Augur is local-first. Its own code makes three kinds of request: site icons from `https://www.google.com/s2/favicons` for items that have none, Google search suggestions while you type in the search box, and a Wikipedia lookup only when you click for one in Augur AI. Details and how to turn icons off: [PRIVACY.md](doc/PRIVACY.md). · Augur 本地优先，自身代码只发三种请求：给没有图标的条目向 Google 拉取站点图标、你在搜索框输入时获取 Google 搜索建议、以及你在 Augur AI 里点击后才进行的维基百科查询。细节和关闭方法见 [PRIVACY.md](doc/PRIVACY.md)。

> Augur AI talks to Chrome's built-in Gemini Nano via the on-device Prompt API — prompts and responses stay in the browser unless you click a lookup. The model itself is downloaded once by Chrome (not by Augur) the first time you use the assistant, and lives in Chrome's own storage afterwards. · Augur AI 通过浏览器的本地 Prompt API 调用内置 Gemini Nano，除非你点击联网查询，对话内容不离开浏览器。模型本体由 Chrome（非 Augur）在你首次使用时下载一次，之后存在 Chrome 自己的存储里。

- **No telemetry, no analytics, no error reporting.** · 无埋点、无遥测、无错误上报。
- **No cloud sync.** Events, model weights, bandit posteriors, embeddings, stash, workspaces, and pins all live in IndexedDB (`augur` database). Dexie schema is **purely additive** — extension updates never drop or migrate destructive data. · 无云同步，全部在 `augur` IndexedDB 数据库里。Dexie schema **纯追加式**——扩展更新永远不会破坏性迁移数据。
- **No host permissions.** The manifest declares `tabs`, `tabGroups`, `history`, `topSites`, `sessions`, `storage`, `alarms`, `idle` — and nothing else. The install dialog is short and reads like a normal productivity extension. · 无 host 权限，安装弹窗短小，看着就是普通生产力扩展。
- **Wipe at any time.** Settings → Data → Wipe — clears every table, resets onboarding, deletes localStorage prefs. · 随时清除，设置 → 数据 → 清除，重置一切。

### First-install bootstrap from browser history · 首装从浏览器历史种子

On first install, the service worker reads the user's last 30 days of Chrome history (`chrome.history.search` + `chrome.history.getVisits` for the top 200 URLs by visit count) and replays them as `navigate` events into `db.events`, then runs a full `rebuildFromEvents` so domain stats and co-occurrence are populated immediately. The model has a real distribution to learn from on day one instead of waiting days for live tab events to accumulate. The bootstrap is **gated by `chrome.runtime.onInstalled` reason === 'install'** so it never re-runs on extension update. A "Seed from browser history" button in **Settings → Data** lets the user re-run it on demand (deletes prior bootstrap-tagged events first to avoid duplicates). · 首次安装时，service worker 会读取过去 30 天的 Chrome 历史（`chrome.history.search` + 对访问最多的 200 个 URL 调 `chrome.history.getVisits` 拿真实时间分布），把它们当作 `navigate` 事件回放进 `db.events`，然后跑一次 `rebuildFromEvents` 让域名统计和共现表立刻就绪——模型从第一天起就有真实分布可学，不用等几天积累。bootstrap **只在 `chrome.runtime.onInstalled` 的 reason 是 `'install'` 时跑**，扩展更新不会重跑。**设置 → 数据**里的"从浏览器历史导入"按钮可以手动重跑（会先删掉之前 bootstrap 打过 tag 的事件，避免重复）。

### Update preservation · 更新数据保留

- **IndexedDB persists across extension updates** by Chrome contract — Dexie tables (events, feedback, domains, cooccurrence, stash, workspaces, pins, kv) survive untouched. · IndexedDB 在扩展更新时由 Chrome 保证持久化，所有 Dexie 表都不会动。
- **Dexie schema is append-only.** v1 → v4 has only added new tables; no `.upgrade()` callbacks (because none are needed — additive migrations are automatic). · Dexie schema 纯追加，v1→v4 都只加表，无破坏性迁移。
- **Stale KV keys cleanup**: When schema bumps require resetting model weights (e.g., feature-count change `model:cleanup:v2` → `v3`), the `onInstalled` handler with `reason === 'update'` deletes the stale keys via `db.kv.bulkDelete` so they don't accumulate as dead bytes. Adding to the cleanup list is safe — `bulkDelete` ignores missing keys. · 字段顺序变化要 bump 模型 KV key 时，`onInstalled` 在 `reason === 'update'` 分支用 `db.kv.bulkDelete` 删除旧 key，不会越积越多。
- **What does get reset on schema bump:** model weights only (the LR / Adam state). Events, feedback, domain stats, embeddings — all retained. The new model warms back up via incremental updates as new events come in (and immediately if the user clicks "Seed from browser history"). · bump 时只重置模型权重；事件、反馈、域名统计、嵌入都保留。新模型通过增量学习自动热起来——点一下"从浏览器历史导入"会立刻热完。

---

## Project structure · 项目结构

```
src/
├── manifest.ts                       # MV3 manifest (consumed by @crxjs)
├── shared/
│   ├── db.ts · types.ts · rpc.ts     # cross-boundary contracts
│   ├── backup.ts · zip.ts            # backup / restore / debug bundle (runs in the page)
├── background/
│   ├── index.ts                      # SW entry · listeners · alarms
│   ├── queue.ts                      # serial event queue (no interleaved listeners)
│   ├── messaging.ts                  # RPC dispatch table
│   └── state.ts                      # in-memory tab state, persisted to chrome.storage.session
├── ml/
│   ├── aggregate.ts                  # incremental + batch aggregation, exact decay
│   ├── sources.ts · pit.ts · walk.ts # live / point-in-time aggregate sources, event walker
│   ├── candidate-features.ts         # THE feature builder (serve · train · eval)
│   ├── features.ts                   # feature extraction + model-input transforms
│   ├── timeseries.ts                 # visit-velocity & session-context
│   ├── cleanup.ts                    # Head B
│   ├── recommend.ts                  # Head A · candidate pool
│   ├── rf-train.ts · eval.ts         # forest · replay warm-up · backtest
│   ├── flush.ts · lazy.ts            # batched model writes · cached loads
│   ├── nextsite/                     # pretrained transformer (Smart Suggestions, Oracle Hint)
│   ├── pins.ts                       # Pin reranker (Head A consumer)
│   ├── insights.ts                   # heatmap · today · any period
│   ├── persistence.ts                # model + bandit state via kv
│   ├── data-ops.ts                   # flush/invalidate hooks · wipe · reset · inspect
│   ├── stash.ts · workspaces.ts      # session-style storage helpers
│   ├── math.ts                       # sigmoid · sampleBeta · Welford · softmax
│   ├── embedding-train.ts            # nightly skip-gram batch
│   └── models/
│       ├── logreg.ts                 # OnlineLogReg + Platt
│       ├── bandit.ts                 # BetaBandit (Thompson sampling)
│       └── embedding.ts              # SkipGramEmbedding
└── dashboard/
    ├── main.tsx · theme.ts · styles.css
    ├── App.tsx
    ├── api/recommendations.ts        # SW RPC client + page-side backup I/O
    ├── liveRefresh.ts                # visibility-gated, debounced refresh plumbing
    ├── components/
    │   ├── AppHeader · NavSearchBar · AiAssistant · MagicBall · AugurMark
    │   ├── Greeting · TodayRecap · PinsRow · Suggestions · OracleHint
    │   ├── TabWall · InlineCleanupCard · StashSection · WorkspacesSection
    │   ├── Insights · SettingsDialog
    │   ├── ModelDebugPanel · SetAsHomepageGuide · Onboarding · Toaster
    ├── hooks/
    │   ├── useTabs · usePins · useSmartPinSort
    │   ├── useUserName · useDataSummary · useSearchEngine
    │   └── useRecentSearches · useSearchSuggestions
    ├── assistant/                   # Augur AI: model loading, agent loop, tools, cards
    └── i18n/{index.ts, en.json, zh.json}
public/
├── _locales/{en,zh_CN}/messages.json # MV3 manifest-level strings
└── icons/
    └── icon.svg                       # source — 16 / 32 / 48 / 128 PNGs
                                       # are built from this at prebuild
```

---

## Developing · 开发

```bash
npm run dev          # Vite + CRX hot-reload · 热加载
npm run typecheck    # tsc -b --noEmit
npm run icons        # regenerate PNG icons from public/icons/icon.svg
npm run build        # production bundle in dist/
npm run package      # build + zip dist into augur-<version>.zip
npm test             # vitest: SW pipeline, data layer, point-in-time parity, backup
```

Run the real dashboard + the real service-worker module in an ordinary page (chrome mock, synthetic browsing, the browser's own IndexedDB; `?reset` reseeds) · 在普通网页里运行真实的仪表板和 SW 代码（chrome 模拟、合成浏览数据，`?reset` 重新生成）:

```bash
npm run harness
```

Check the built extension end to end in real Chrome — installs `dist/` into a throwaway headless profile, browses, and verifies capture → aggregation → live training → prediction through the real service worker · 在真实 Chrome 里端到端检查构建产物（临时无头配置，不碰你的浏览器）:

```bash
npm run e2e
```

Validate the models on a real backup (read locally, seeded, nothing is written back) · 用真实备份验证模型（本地读取、固定随机种子、不回写）:

```bash
AUGUR_BACKUP=~/Downloads/augur-backup-2026-10-29.json.gz npx vitest run tests/real-data.test.ts
```

`npm run dev` rebuilds on save. Service-worker changes need a manual reload via the extension card. · `npm run dev` 保存即编译。SW 改动需要在扩展卡片上点刷新。

### Inspecting the model live · 实时查看模型

Settings → Advanced has: · 设置 → 高级里有：

- LR coefficients sorted by magnitude · 按绝对值排序的 LR 系数
- Bias · trained samples · positive samples · Platt `a / b / n` · bias 项、训练样本数、正样本数、Platt 校准 `a / b / n`
- Bandit posteriors (top arms by impressions, with α / β / mean) · Bandit 后验（按曝光排序的 Top arms，附 α/β/均值）
- Embedding stats — vocab, training steps, last-trained time, **live nearest-neighbor preview for top 3 domains** · 嵌入统计 + Top-3 域名的最近邻
- One-click **Retrain embeddings** & **Reset models** · 一键重训嵌入、重置模型

### Debugging the service worker · 调试 SW

`chrome://extensions` → click the **service worker** link on Augur's card. DevTools opens scoped to the SW context. The SW sleeps after ~30 s of inactivity — trigger any tab event to wake it. · 在 Augur 卡片上点 **service worker** 链接打开 DevTools。SW 30 秒不活动就睡，开/关任意标签可唤醒。

---

## Releasing · 发布

Augur has **two distinct package commands** for different audiences. Pick the right one or your upload will be rejected. · Augur 有**两个不同的打包命令**，适用于不同场景。用错商店会拒收。

| Command | Output | For | Dev `key` allowed? |
|---|---|---|---|
| `npm run package` | `augur-<version>.zip` | Local install · 本地安装 | ✓ |
| `npm run release` | `augur-v<version>-cws.zip` | Chrome Web Store submission · 上架商店 | ✗ (enforced · 强制检查) |

```bash
# Local / private distribution · 本地分发
npm run package          # → augur-<version>.zip

# Chrome Web Store submission · 商店上架
npm run release          # → augur-v<version>-cws.zip with pre-flight checks
```

**`npm run release` runs strict pre-flight checks before building** (no developer `key` in manifest, version match between `package.json` and `src/manifest.ts`, all four icon sizes present, no stray source maps / .DS_Store / .vite artifacts, service worker built). Aborts if any check fails — so you can't accidentally ship a broken zip to CWS. · `npm run release` 在打包前做严格预检查：manifest 里不能有开发者 `key`、版本号必须对齐、四个尺寸的 icon 都在、不能混进 source map 和 .DS_Store、SW 必须构建成功——任一不过就直接 abort，杜绝把坏 zip 误传到商店。

**Full Chrome Web Store walkthrough** in [`doc/RELEASE.md`](doc/RELEASE.md), covering:
- Pre-release checklist (version bump, key removal, smoke test) · 发布前检查清单
- Permission justifications (paste-ready text for each of 8 declared permissions) · 8 项权限的提交文案（可直接粘贴）
- Store listing copy (EN + 简中) · 商店描述文案
- Screenshots / promotional tiles requirements · 截图与商店瓦片要求
- Common rejection reasons and fixes · 常见拒收原因及修复

---

## Roadmap · 路线图

✅ shipped · 已完成

- Core ML: online LR + bandit + skip-gram embeddings + Platt calibration · 核心 ML
- Time-series enrichment (visit velocity, session context) · 时序特征
- Pin reranker on the same Head A model · Pin 接入同一模型
- Onboarding · settings (incl. debug panel) · 引导 · 设置 · 调试面板
- Tab stash · workspaces · today recap · cleanup inline card · 暂存 · 工作区 · 今日 · 内联清理
- Web search bar with engine memory · 引擎记忆搜索栏
- Warm paper theme · custom mark · Italiana wordmark · 3D MagicBall · 暖纸主题 · 定制 mark · 3D 球
- Full keyboard nav · ⌘K palette deprecated in favor of inline filters · 全键盘导航
- Oracle Hint dynamic-island capsule for high-confidence next-tab predictions · 灵动岛风预测胶囊
- Augur AI: Chrome built-in Gemini Nano chat in the nav, cross-tab synced via `chrome.storage.session`, 30-min idle clear · 顶栏内置 Gemini Nano 对话，跨标签同步 + 30 分钟自动清空

🚧 next ideas · 后续

- Last-3-domain sequence features (RNN-lite) · 序列特征
- Multi-objective bandit: dwell time vs click-through · 多目标 bandit
- Drag-to-reorder + custom non-domain non-window groups · 自定义分组
- Auto-snapshot daily workspace (opt-in) · 每日自动工作区快照
- Encrypted blob sync of model weights (events stay local) · 加密权重同步

---

## Docs · 文档

Deep-dive docs for each subsystem live in [`doc/`](./doc/). · 各子系统的详细文档在 [`doc/`](./doc/)。

| Doc | Topic |
|---|---|
| [doc/DESIGN.md](./doc/DESIGN.md) | Visual identity, theme tokens, component-level UX decisions |
| [doc/ARCHITECTURE.md](./doc/ARCHITECTURE.md) | SW / dashboard / RPC split, build pipeline |
| [doc/ML.md](./doc/ML.md) | Online LR + Adam + L1, Platt calibration, bandit, embeddings, smart-cleanup feedback loop |
| [doc/STORAGE.md](./doc/STORAGE.md) | Dexie schema, KV keys, chrome.storage usage rules, update preservation |
| [doc/PRIVACY.md](./doc/PRIVACY.md) | What's collected, where it lives, what leaves the browser, wipe procedure |
| [doc/API.md](./doc/API.md) | Typed RPC reference — every `RpcRequest` / `RpcResponse` variant |
| [doc/CONTRIBUTING.md](./doc/CONTRIBUTING.md) | Dev workflow, code conventions, how to add a feature / RPC / ML feature |

---

## Contributing · 贡献

PRs welcome. The codebase is structured around three boundaries: · 欢迎 PR。代码三道边界：

- **`ml/`** — all model & training logic. Self-contained, pure functions where possible. · 所有模型与训练逻辑，尽量纯函数。
- **`background/`** — service worker, RPC, event collection. · service worker、RPC、事件采集。
- **`dashboard/`** — UI only. Talks to `background/` via the typed `RpcRequest` union. · 纯 UI，通过类型化 RPC 信封跟 `background/` 对话。

Read the [Architecture](#architecture--架构) section before sending non-trivial PRs. The model is the heart of the product — changes there should come with a quick justification of how the new feature integrates with the existing pipeline. · 提非平凡 PR 前请读架构章节。模型是产品核心——新特征要附一句"如何接入现有管线"的说明。

Style: TypeScript strict, no `any`, no `console.log` in committed code, prefer composition over inheritance, prefer explicit RPC types over loose `unknown`. · 风格：TS strict、不用 any / console.log、组合优于继承、RPC 全类型化。

---

## License · 许可证

[MIT](./LICENSE) for the code. The pretrained weights in [`public/model`](./public/model/NOTICE.md) are **CC BY-NC 4.0 (non-commercial)**, like the public data they were trained on. · 代码为 MIT 协议；`public/model` 里的预训练权重与其训练数据一样，采用 **CC BY-NC 4.0（仅限非商业使用）**。
