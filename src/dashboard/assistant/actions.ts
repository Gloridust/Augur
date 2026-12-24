// What a click on a card does. Cards can be minutes old and are shared by
// every open dashboard, so each action re-checks the tabs it is about to
// touch: a tab that navigated elsewhere since is left alone.
import { extractDomain } from '../../shared/db';
import type { Forget } from '../../shared/types';
import { forgetHistory, logUiEvent, reportCleanupFeedback, stashItems } from '../api/recommendations';
import { notifyStashChanged } from '../components/StashSection';
import { closeTabs } from '../hooks/useTabs';
import type { Card, ForgetRow, TabRow, Topic } from './cards';

async function stillThere(rows: TabRow[]): Promise<TabRow[]> {
  const now = new Map((await chrome.tabs.query({})).map((t) => [t.id, t.url]));
  return rows.filter((r) => now.get(r.tabId) === r.url);
}

export async function cleanRows(picked: TabRow[], action: 'closed' | 'stashed'): Promise<TabRow[]> {
  const rows = await stillThere(picked);
  if (rows.length === 0) return [];
  for (const r of rows) {
    const domain = extractDomain(r.url);
    if (r.cleanup && domain) {
      void reportCleanupFeedback(domain, r.cleanup.reason, r.cleanup.features, 'accepted').catch(() => undefined);
    }
  }
  logUiEvent({ type: 'smart_cleanup_committed', count: rows.length, meta: { surface: 'assistant', stashed: action === 'stashed' } });
  if (action === 'stashed') {
    await stashItems(rows.map((r) => ({ url: r.url, title: r.title, favIconUrl: r.icon, source: 'cleanup' as const })));
    notifyStashChanged();
  }
  await closeTabs(rows.map((r) => r.tabId));
  return rows;
}

export async function reopen(rows: TabRow[]): Promise<void> {
  for (const r of rows) await chrome.tabs.create({ url: r.url, active: false });
}

// For good, from Chrome and from Augur's own log. Everything there was
// is deleted by time, which also gets what the list leaves out: local files,
// and what only Augur's log still has.
export async function forgetRows(card: Extract<Card, { kind: 'forget' }>, rows: ForgetRow[]): Promise<Forget> {
  const { start, end } = card;
  const what: Forget = rows[0].urls
    ? { pages: rows.flatMap((r) => r.urls!.map((url) => ({ url, title: r.title }))) }
    : card.everything && rows.length === card.rows.length
      ? { start: start ?? 0, end: end ?? Date.now() }
      : { sites: rows.map((r) => r.domain), start, end };
  await forgetHistory(what);
  // Suggestions shown lately are remembered by address.
  localStorage.removeItem('augur:oracleRecentlyShown');
  return what;
}

const COLORS: Record<Topic, chrome.tabGroups.ColorEnum> = {
  work: 'blue',
  dev: 'purple',
  ai: 'orange',
  docs: 'cyan',
  social: 'pink',
  video: 'red',
  shopping: 'yellow',
  news: 'grey',
  learning: 'green',
  other: 'grey',
};

export async function createGroups(
  groups: Array<{ topic: Topic; title: string; tabs: TabRow[] }>,
): Promise<{ groupIds: number[]; tabIds: number[] }> {
  const groupIds: number[] = [];
  const tabIds: number[] = [];
  for (const g of groups) {
    // Grouping tabs from several windows at once would drag them all into
    // one, so make a group per window.
    const byWindow = new Map<number, number[]>();
    const ids = new Set((await stillThere(g.tabs)).map((r) => r.tabId));
    for (const tab of await chrome.tabs.query({})) {
      if (tab.id !== undefined && ids.has(tab.id)) byWindow.set(tab.windowId, [...(byWindow.get(tab.windowId) ?? []), tab.id]);
    }
    for (const [windowId, members] of byWindow) {
      const groupId = await chrome.tabs.group({ tabIds: members, createProperties: { windowId } });
      await chrome.tabGroups.update(groupId, { title: g.title, color: COLORS[g.topic] });
      groupIds.push(groupId);
      tabIds.push(...members);
    }
  }
  return { groupIds, tabIds };
}

export async function ungroup(groupIds: number[]): Promise<void> {
  const ids = (await chrome.tabs.query({})).filter((t) => groupIds.includes(t.groupId ?? -1)).map((t) => t.id!);
  if (ids.length) await chrome.tabs.ungroup(ids);
}

export async function openPage(hit: { url: string; tabId?: number }): Promise<void> {
  if (hit.tabId !== undefined) {
    const tab = await chrome.tabs.get(hit.tabId).catch(() => null);
    if (tab) {
      await chrome.tabs.update(tab.id!, { active: true });
      await chrome.windows.update(tab.windowId, { focused: true });
      return;
    }
  }
  await chrome.tabs.create({ url: hit.url });
}
