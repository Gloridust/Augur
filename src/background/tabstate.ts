import { extractDomain } from '../shared/db';
import type { TabRuntimeState } from '../shared/types';

export function freshState(tab: chrome.tabs.Tab, ts: number): TabRuntimeState {
  return {
    tabId: tab.id ?? -1,
    url: tab.url ?? '',
    domain: extractDomain(tab.url),
    title: tab.title,
    openedAt: ts,
    focusMs: 0,
    focusCount: 0,
    pinned: tab.pinned ?? false,
    groupId: tab.groupId ?? -1,
    navigationCount: 0,
  };
}

// State for a tab that was already open before we started watching. It has
// been viewed; Chrome knows when.
export function adoptedState(tab: chrome.tabs.Tab, ts: number): TabRuntimeState {
  const state = freshState(tab, ts);
  const { lastAccessed } = tab;
  if (lastAccessed && lastAccessed < ts) {
    state.openedAt = lastAccessed;
    state.lastFocusedAt = lastAccessed;
    state.focusCount = 1;
  }
  return state;
}
