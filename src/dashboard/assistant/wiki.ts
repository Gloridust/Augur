import { ask } from './nano';

// ── Wikipedia ────────────────────────────────────────────────────────────
// The one lookup the assistant can read rather than just open: Wikipedia's
// API allows cross-origin reads, so it needs no host permission. Runs only
// when the user clicks the button on a search card.
export interface WikiPage {
  title: string;
  url: string;
  excerpt: string;
}

const WIKI_PAGES = 2;
const EXCERPT_CHARS = 1_600;

// Wikipedia's search gets worse with every extra word ("新加坡 组屋制度 起源"
// finds Singapore, not public housing), so the model first names the
// articles that would answer the question; then the paragraphs closest to
// the question are picked out of the full text.
export async function searchWikipedia(question: string, query: string, signal: AbortSignal): Promise<WikiPage[]> {
  const lang = /[一-鿿]/.test(question) ? 'zh' : 'en';
  const { titles } = await ask<{ titles: string[] }>(
    'Name the 2 Wikipedia articles most likely to answer the question: the shortest title of the specific subject first, then a broader one. In the language of the question.',
    `Question: ${question.slice(0, 400)}`,
    {
      type: 'object',
      properties: { titles: { type: 'array', items: { type: 'string', maxLength: 40 }, minItems: 2, maxItems: 2 } },
      required: ['titles'],
      additionalProperties: false,
    },
    signal,
  );
  const found = new Map<string, string>(); // title → url
  for (const q of [...titles, query]) {
    if (found.size >= WIKI_PAGES) break;
    const hits = await wiki(lang, { generator: 'search', gsrsearch: q, gsrlimit: '1', prop: 'info', inprop: 'url' }, signal);
    for (const h of hits) found.set(h.title, h.fullurl ?? '');
  }
  const pages: WikiPage[] = [];
  for (const [title, url] of found) {
    const [page] = await wiki(lang, { titles: title, prop: 'extracts', explaintext: '1', redirects: '1' }, signal);
    const excerpt = bestParagraphs(page?.extract ?? '', question);
    if (excerpt) pages.push({ title, url, excerpt });
  }
  return pages;
}

interface WikiHit {
  title: string;
  fullurl?: string;
  extract?: string;
}

async function wiki(lang: string, query: Record<string, string>, signal: AbortSignal): Promise<WikiHit[]> {
  const params = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', origin: '*', ...query });
  if (lang === 'zh') params.set('variant', 'zh-cn');
  const res = await fetch(`https://${lang}.wikipedia.org/w/api.php?${params}`, { signal });
  if (!res.ok) throw new Error(`Wikipedia ${res.status}`);
  return ((await res.json()) as { query?: { pages?: WikiHit[] } }).query?.pages ?? [];
}

const grams = (text: string): Set<string> => {
  const words = text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
  const cjk = text.match(/[一-鿿]+/g) ?? [];
  return new Set([...words, ...cjk.flatMap((run) => Array.from({ length: run.length - 1 }, (_, i) => run.slice(i, i + 2)))]);
};

// The introduction plus whatever shares the most with the question, in the
// article's own order.
export function bestParagraphs(article: string, question: string, budget = EXCERPT_CHARS): string {
  const paragraphs = article.split(/\n+/).filter((p) => p.trim().length > 30 && !p.startsWith('=='));
  const wanted = grams(question);
  const ranked = paragraphs
    .map((p, i) => ({ p: p.slice(0, 500), i, s: i === 0 ? Infinity : [...grams(p)].filter((g) => wanted.has(g)).length }))
    .sort((a, b) => b.s - a.s || a.i - b.i);
  const kept: typeof ranked = [];
  let used = 0;
  for (const r of ranked) {
    if (used + r.p.length > budget) break;
    kept.push(r);
    used += r.p.length;
  }
  return kept.sort((a, b) => a.i - b.i).map((r) => r.p).join('\n');
}
