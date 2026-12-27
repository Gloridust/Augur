// Chronological walk over the event log with point-in-time state — the
// offline twin of the service worker's live path. Replay, the forest trainer
// and the evaluator all walk with this, so they agree with each other and
// with live training on:
//   - which opens are "switch" training/test points (arrival on a new domain,
//     not the focused domain, not seen in the last 2 min, not already open in
//     another tab — the live rules; serving never suggests an open domain,
//     so an open domain is not a target either),
//   - the focus history, session start and open-tab domains at each point,
//   - and, via PointInTimeAggregates, the aggregates as of each point.
//
// onEvent is called for EVERY event, BEFORE the point-in-time state advances
// past it, with a SwitchPoint when the event qualifies.

import { isBootstrapEvent } from '../shared/db';
import type { TabEvent } from '../shared/types';
import type { PointInTimeAggregates } from './pit';

export const RECENT_SEEN_MS = 2 * 60 * 1000;
export const SESSION_GAP_MS = 30 * 60 * 1000;
const FOCUS_HISTORY_MAX = 8;

export interface SwitchPoint {
  event: TabEvent;
  focusHistory: string[];
  focusedDomain?: string;
  sessionStartTs: number;
  recentlyFocused: string[];
  // Domains open in OTHER tabs (reconstructed from the log), as live
  // serving/training get from the tab state map.
  openDomains: string[];
}

// The switch-point rule as a resumable step: feed it every event in order and
// it says which ones are points. State is plain data (see ./nextsite/state,
// which stores it between service-worker lifetimes).
export class SwitchDetector {
  constructor(
    private s: {
      focusHistory: string[];
      recent: Array<{ domain: string; ts: number }>;
      // Current domain of every tab the log has shown us; doubles as the
      // open-tab set (a tab leaves it on close).
      tabs: Map<number, string>;
      sessionStartTs: number;
      lastTs: number;
    } = { focusHistory: [], recent: [], tabs: new Map(), sessionStartTs: 0, lastTs: 0 },
  ) {}

  dump() {
    return this.s;
  }

  step(e: TabEvent): SwitchPoint | null {
    const { focusHistory, recent, tabs } = this.s;
    if (e.ts - this.s.lastTs > SESSION_GAP_MS) this.s.sessionStartTs = e.ts;
    this.s.lastTs = e.ts;
    while (recent.length && e.ts - recent[0].ts > RECENT_SEEN_MS) recent.shift();

    let point: SwitchPoint | null = null;
    const openLike = e.type === 'open' || e.type === 'navigate';
    if (openLike && e.domain && e.tabId !== undefined) {
      const arrival = e.type === 'open' || tabs.get(e.tabId) !== e.domain;
      const focusedDomain = focusHistory[focusHistory.length - 1];
      const recentlyFocused = recent.map((r) => r.domain);
      if (
        arrival &&
        !isBootstrapEvent(e) &&
        !e.domain.startsWith('chrome') &&
        e.domain !== focusedDomain &&
        !recentlyFocused.includes(e.domain)
      ) {
        const openDomains = new Set<string>();
        for (const [tab, d] of tabs) if (tab !== e.tabId) openDomains.add(d);
        if (!openDomains.has(e.domain)) {
          point = {
            event: e,
            focusHistory: [...focusHistory],
            focusedDomain,
            sessionStartTs: this.s.sessionStartTs,
            recentlyFocused,
            openDomains: [...openDomains],
          };
        }
      }
      tabs.set(e.tabId, e.domain);
    } else if (e.type === 'close' && e.tabId !== undefined) {
      tabs.delete(e.tabId);
    } else if (e.type === 'focus' && e.tabId !== undefined && e.domain) {
      // Tabs opened before logging began first show up on focus.
      tabs.set(e.tabId, e.domain);
    }

    if (e.domain && (openLike || e.type === 'focus')) recent.push({ domain: e.domain, ts: e.ts });
    if (e.type === 'focus' && e.domain && e.tabId !== undefined && focusHistory[focusHistory.length - 1] !== e.domain) {
      focusHistory.push(e.domain);
      if (focusHistory.length > FOCUS_HISTORY_MAX) focusHistory.shift();
    }
    return point;
  }
}

export async function walkEvents(
  events: TabEvent[],
  pit: PointInTimeAggregates | null, // null = a cheap selection pass
  onEvent: (e: TabEvent, point: SwitchPoint | null) => Promise<void> | void,
): Promise<void> {
  const detector = new SwitchDetector();
  for (const e of events) {
    await onEvent(e, detector.step(e));
    pit?.advance(e);
  }
}
