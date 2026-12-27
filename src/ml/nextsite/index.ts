// The pretrained next-site model, live: loads the weights, keeps the state
// (./state) in step with the event log, ranks the sites.
//
// Nothing has to remember to feed it. Each call first reads the events logged
// since the last one, so the log is the only source of truth, and what
// serving sees is by construction what an offline replay of the log gives. A
// snapshot in kv spares a restarted worker the full replay.

import { db, isBootstrapEvent, NEXT_SITE_SNAPSHOT_KEY } from '../../shared/db';
import { logError } from '../../shared/errorlog';
import type { TabEvent } from '../../shared/types';
import { discardDirty, markDirty } from '../flush';
import { softmax } from '../math';
import { forward, parseWeights, type Weights } from './net';
import { NextSiteState } from './state';

export const NEXT_SITE_MODEL = 'nextSite:v1';
const WEIGHTS_URL = 'model/next-site.bin';
// Fewer known sites than this and there is nothing to rank yet.
const MIN_CANDIDATES = 5;
const SNAPSHOT_EVERY = 400; // events

export interface LikelySite {
  domain: string;
  p: number; // probability that it is the next site opened
}

let weights: Promise<Weights | null> | null = null;

function loadWeights(): Promise<Weights | null> {
  weights ??= fetch(chrome.runtime.getURL(WEIGHTS_URL))
    .then((r) => r.arrayBuffer())
    .then(parseWeights)
    .catch((err) => {
      void logError('nextSite.weights', err);
      return null; // the personal model takes over (see recommendOpen)
    });
  return weights;
}

interface Live {
  state: NextSiteState;
  lastId: number;
  lastTs: number;
  unsaved: number;
}
type Snapshot = { state: ReturnType<NextSiteState['dump']>; lastId: number; lastTs: number };

let live: Live | null = null;
let epoch = 0; // bumped by a reset: work begun before it must not be kept
let chain: Promise<unknown> = Promise.resolve();

const byTime = (a: TabEvent, b: TabEvent) => a.ts - b.ts;

async function replayLog(): Promise<Live> {
  const events = await db.events.toArray();
  const lastId = events.reduce((m, e) => Math.max(m, e.id!), 0);
  events.sort(byTime);
  // Rows made from browser history stand in for the time before live capture.
  const since = events.find((e) => !isBootstrapEvent(e))?.ts ?? Infinity;
  const state = new NextSiteState();
  for (const e of events) if (!isBootstrapEvent(e) || e.ts < since) state.step(e);
  return { state, lastId, lastTs: events[events.length - 1]?.ts ?? 0, unsaved: events.length };
}

async function catchUp(): Promise<Live> {
  let cur = live;
  if (!cur) {
    const snap = (await db.kv.get(NEXT_SITE_SNAPSHOT_KEY))?.value as Snapshot | undefined;
    if (snap?.state?.v === 1) cur = { ...snap, state: NextSiteState.load(snap.state), unsaved: 0 };
  }
  if (cur) {
    const tail = (await db.events.where('id').above(cur.lastId).toArray()).sort(byTime);
    // Older rows arriving late (a history import) change the past.
    if (tail.some((e) => isBootstrapEvent(e) || e.ts < cur!.lastTs - 60_000)) cur = null;
    else {
      for (const e of tail) {
        cur.state.step(e);
        cur.lastId = Math.max(cur.lastId, e.id!);
        cur.lastTs = Math.max(cur.lastTs, e.ts);
      }
      cur.unsaved += tail.length;
    }
  }
  return cur ?? replayLog();
}

function current(): Promise<NextSiteState> {
  const next = chain.then(async () => {
    for (;;) {
      const started = epoch;
      const l = await catchUp();
      if (started !== epoch) continue;
      live = l;
      if (l.unsaved >= SNAPSHOT_EVERY) {
        l.unsaved = 0;
        markDirty('nextSite', async () => {
          const value: Snapshot = { state: l.state.dump(), lastId: l.lastId, lastTs: l.lastTs };
          if (live === l) await db.kv.put({ key: NEXT_SITE_SNAPSHOT_KEY, value, updatedAt: Date.now() });
        });
      }
      return l.state;
    }
  });
  chain = next.catch(() => undefined);
  return next;
}

// The database was changed under us (import, wipe): forget what is in memory.
export function clearNextSiteCache(): void {
  epoch += 1;
  live = null;
  discardDirty('nextSite');
}

// The event log itself was changed (history deleted, rows removed): the
// snapshot still knows the old one, so it goes too.
export async function resetNextSite(): Promise<void> {
  clearNextSiteCache();
  await db.kv.delete(NEXT_SITE_SNAPSHOT_KEY);
}

export function rankSites(w: Weights, state: NextSiteState, now: number, openDomains: Iterable<string>): LikelySite[] {
  const x = state.input(now, openDomains);
  if (x.m === 0) return [];
  // The scores say which candidate, given that it is one of them. How often
  // the next site is one this person has never been to, their own past says.
  const known = 1 - state.newSiteRate;
  return softmax([...forward(w, x)])
    .map((p, i) => ({ domain: x.domains[i], p: p * known }))
    .sort((a, b) => b.p - a.p);
}

// Known sites by how likely they are to be opened next, best first. Null when
// the model cannot say (no weights, or too few sites known).
export async function likelySites(openDomains: Iterable<string>, now = Date.now()): Promise<LikelySite[] | null> {
  const w = await loadWeights();
  if (!w) return null;
  const ranked = rankSites(w, await current(), now, openDomains);
  return ranked.length >= MIN_CANDIDATES ? ranked : null;
}

export { loadWeights as loadNextSiteWeights };
