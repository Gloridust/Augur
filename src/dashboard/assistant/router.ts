// Picks ONE tool for a message. Chrome's Prompt API has no working native
// tool calling (Chrome 159: `tools` is accepted and ignored), and a model
// this small is unreliable at composing calls anyway. So the call is reduced
// to what it does well — a multiple-choice question whose answer is forced
// into shape by a JSON schema — and everything after the choice (running the
// tool, validating, wording the result) is ordinary code.
import type { LMMessage, LMSession } from './nano';
import { baseSession } from './nano';

export const TOOLS = [
  'find_tab',
  'find_page',
  'web_search',
  'clean_tabs',
  'group_tabs',
  'save_workspace',
  'open_workspace',
  'recap',
  'quiz',
  'choices',
  'chat',
] as const;
export type ToolName = (typeof TOOLS)[number];

export interface ToolCall {
  tool: ToolName;
  query: string;
}

const SYSTEM = `You route a browser user's message to ONE tool. Output JSON only.
find_tab: find, list or switch to tabs that are open right now.
find_page: find a site or page visited before (yesterday, last week, "that article I read").
web_search: needs facts from the internet: news, weather, prices, versions, places, how to use a product.
clean_tabs: close, clean up or list old, unused or duplicate tabs.
group_tabs: sort or organize open tabs into groups by topic.
save_workspace: save the open tabs as a workspace to come back to. query = its name, if given.
open_workspace: reopen or list saved workspaces.
recap: the user's own browsing today: time spent, most used sites.
quiz: the user wants to be tested with questions on a topic. query = topic.
choices: the user cannot decide and wants options to pick from.
chat: greetings, writing, translation, math, explanations, general knowledge, questions about you.
query: 1-4 search keywords in the user's language, without filler words; "" when the tool needs none.`;

const shot = (user: string, tool: ToolName, query: string): LMMessage[] => [
  { role: 'user', content: user },
  { role: 'assistant', content: JSON.stringify({ tool, query }) },
];

const PROMPTS: LMMessage[] = [
  { role: 'system', content: SYSTEM },
  ...shot('切到飞书那个标签', 'find_tab', '飞书'),
  ...shot('我开了哪些购物网站', 'find_tab', '购物'),
  ...shot('昨天看的那个 React 教程在哪', 'find_page', 'React 教程'),
  ...shot('明天新加坡会下雨吗', 'web_search', '新加坡 明天 天气'),
  ...shot('标签太多了帮我清一下', 'clean_tabs', ''),
  ...shot('sort my tabs by topic', 'group_tabs', ''),
  ...shot('把这些标签存成「论文」', 'save_workspace', '论文'),
  ...shot('我今天都在看什么', 'recap', ''),
  ...shot('考考我世界地理', 'quiz', '世界地理'),
  ...shot('晚饭不知道吃什么，给我几个选项', 'choices', '晚饭吃什么'),
  ...shot('帮我把这句话翻译成英文：早安', 'chat', ''),
];

const SCHEMA = {
  type: 'object',
  properties: { tool: { type: 'string', enum: TOOLS }, query: { type: 'string', maxLength: 60 } },
  required: ['tool', 'query'],
  additionalProperties: false,
};

export const loadRouter = (): Promise<LMSession> => baseSession('router', PROMPTS, { temperature: 0, topK: 1 });

// Too short, or opening with a connective, to be a request of its own:
// "再来一题", "上周的呢", "what about yesterday".
export function isFollowUp(text: string): boolean {
  const s = text.trim();
  return /[一-鿿]/.test(s)
    ? s.length <= 8 || /^(那|再|换|还有|继续)/.test(s)
    : s.split(/\s+/).length <= 3 || /^(and|what about|how about|another|more|same)\b/i.test(s);
}

// `previous` lets a follow-up keep its tool. Only a follow-up gets to see
// it: shown with a complete request, the model tends to copy the old query.
export async function route(text: string, previous?: ToolCall, signal?: AbortSignal): Promise<ToolCall> {
  if (previous && isFollowUp(text)) {
    const call = await ask(text, previous, signal);
    const leaked = call.tool !== previous.tool && call.query !== '' && call.query === previous.query;
    if (!leaked) return call;
  }
  return ask(text, undefined, signal);
}

async function ask(text: string, previous?: ToolCall, signal?: AbortSignal): Promise<ToolCall> {
  const s = await (await loadRouter()).clone();
  try {
    const input = previous
      ? `(Previous request used ${previous.tool}, query "${previous.query}")\n${text}`
      : text;
    const raw = await s.prompt(input.slice(0, 1500), {
      signal,
      responseConstraint: SCHEMA,
      omitResponseConstraintInput: true,
    });
    return parseToolCall(raw);
  } finally {
    s.destroy();
  }
}

export function parseToolCall(raw: string): ToolCall {
  try {
    const o = JSON.parse(raw) as Partial<ToolCall>;
    if (TOOLS.includes(o.tool as ToolName)) {
      return { tool: o.tool as ToolName, query: String(o.query ?? '').trim() };
    }
  } catch {
    // A truncated or malformed answer: talking is always safe.
  }
  return { tool: 'chat', query: '' };
}
