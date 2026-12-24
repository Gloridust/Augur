import { db, extractDomain } from '../shared/db';
import type {
  CleanupCandidate,
  CleanupFeatures,
  CleanupSweep,
  CleanupTier,
  DomainStats,
  TabRuntimeState,
} from '../shared/types';
import { getIdleState, getStateMap } from '../background/state';
import { adoptedState } from '../background/tabstate';
import { getDomainStats } from './aggregate';
import { clusterByEmbedding, type ClusterMember } from './cluster';
import { getEmbedding } from './embedding-train';
import {
  buildCleanupFeatures,
  summarizeCleanupReason,
  vectorFromCleanup,
} from './features';
import { BetaBandit } from './models/bandit';
import { OnlineLogReg } from './models/logreg';
import { clamp } from './math';
import {
  loadBandit,
  loadCleanupModel,
  saveBandit,
  saveCleanupModel,
} from './persistence';
import { CLEANUP_FEATURE_NAMES } from './features';
import { markDirty } from './flush';
import { lazy } from './lazy';

const FEATURE_COUNT = CLEANUP_FEATURE_NAMES.length;
const MIN_TAB_AGE_FOR_SUGGEST_MS = 30 * 60 * 1000;
const MAX_SUGGESTIONS = 5;
const SCORE_THRESHOLD = 0.55;

// ── Bulk-sweep staleness rules (Phase: cleanup overhaul) ──────────────────
// The LR head is calibrated for PRECISION — it only flags ~5 tabs it's very
// sure about (86% real accept rate). But heavy tab-hoarders sit on 50-100
// open tabs, almost all stale, and the precise head can't surface them all.
// The bulk sweep is a REVIEW surface (the user deselects before closing), so
// recall matters more than precision: include anything that trips a simple,
// explainable staleness rule, regardless of the model score, and let the
// user uncheck the few keepers.
// Not focused in ≥12h → eligible for the sweep (opt-in tier). Was 2h, but the
// owner's log shows backgrounded tabs idle 0.5–2h are refocused 99% of the
// time and 2–6h 98%; closing only becomes common past ~6h (24%) and >24h
// (32%). The model tier still surfaces fresher tabs it is confident about.
const STALE_HOURS_FLOOR = 12;
const SWEEP_CAP = 200; // hard ceiling so a pathological 500-tab window stays bounded

const TIER_RANK: Record<CleanupTier, number> = {
  never_opened: 0,
  stale_week: 1,
  stale_day: 2,
  stale: 3,
  model: 4,
};

// Classify how obviously a tab is a zombie from its features alone.
// `modelFlagged` lets a model-confident tab that trips no staleness rule
// still appear in the sweep under the 'model' tier. Returns null when the
// tab is fresh enough that it shouldn't be in the sweep at all.
function classifyTier(features: CleanupFeatures, modelFlagged: boolean): CleanupTier | null {
  // Respect explicit user intent — a named tab group is a deliberate bucket.
  if (features.isInNamedGroup) return modelFlagged ? 'model' : null;
  const hrs = features.timeSinceFocusMs / 3_600_000;
  if (features.focusCount === 0) return 'never_opened'; // age floor enforced by caller
  if (hrs >= 24 * 7) return 'stale_week';
  if (hrs >= 24) return 'stale_day';
  if (hrs >= STALE_HOURS_FLOOR) return 'stale';
  return modelFlagged ? 'model' : null;
}

const modelCache = lazy<OnlineLogReg>(() => loadCleanupModel(FEATURE_COUNT));
const banditCache = lazy<BetaBandit>(() => loadBandit('cleanup'));

function getModel(): Promise<OnlineLogReg> {
  return modelCache.get();
}

function getBandit(): Promise<BetaBandit> {
  return banditCache.get();
}

function persistModel(model: OnlineLogReg): void {
  markDirty('cleanup.model', () => saveCleanupModel(model));
}
function persistBandit(bandit: BetaBandit): void {
  markDirty('cleanup.bandit', () => saveBandit('cleanup', bandit));
}

function banditArmId(domain: string, reason: string): string {
  return `${domain}|${reason}`;
}

export async function scoreCleanupCandidates(
  tabs: chrome.tabs.Tab[],
  now: number = Date.now(),
  opts: { limit?: number; bulk?: boolean } = {},
): Promise<CleanupCandidate[]> {
  const bulk = opts.bulk ?? false;
  const limit = opts.limit ?? (bulk ? SWEEP_CAP : MAX_SUGGESTIONS);
  if (tabs.length === 0) return [];
  const model = await getModel();
  const bandit = await getBandit();
  const stateMap = await getStateMap();
  const embedding = await getEmbedding();
  const idleState = await getIdleState();

  // Pre-compute same-domain counts and the set of "engaged" open domains —
  // these are what cleanup similarity is measured against.
  const domainCount = new Map<string, number>();
  const engagedOpenDomains = new Set<string>();
  for (const t of tabs) {
    const d = extractDomain(t.url);
    domainCount.set(d, (domainCount.get(d) ?? 0) + 1);
    if (d && (t.pinned || t.active)) engagedOpenDomains.add(d);
  }

  // Per-window stats — count tabs and same-domain tabs per window. Cheap;
  // single pass keeps it O(n).
  const windowTabCount = new Map<number, number>();
  const windowDomainCount = new Map<string, number>(); // key: `${windowId}|${domain}`
  for (const t of tabs) {
    if (t.windowId === undefined) continue;
    windowTabCount.set(t.windowId, (windowTabCount.get(t.windowId) ?? 0) + 1);
    const d = extractDomain(t.url);
    if (!d) continue;
    const k = `${t.windowId}|${d}`;
    windowDomainCount.set(k, (windowDomainCount.get(k) ?? 0) + 1);
  }

  // Pre-fetch the focused window id and tab-group titles. These are the
  // only async chrome.* calls we need for the new features and they're
  // cheap (one round-trip each, regardless of tab count).
  let activeWindowId: number | undefined;
  try {
    const win = await chrome.windows.getLastFocused({ populate: false });
    activeWindowId = win?.id;
  } catch {
    // chrome.windows can throw in restricted contexts — leave undefined.
  }
  const groupTitleById: Record<number, string | undefined> = {};
  try {
    if (chrome.tabGroups?.query) {
      const groups = await chrome.tabGroups.query({});
      for (const g of groups) groupTitleById[g.id] = g.title;
    }
  } catch {
    // chrome.tabGroups requires the tabGroups permission (we have it) but
    // can still fail in some flows — degrade gracefully.
  }

  // Hardcoded dashboard URL pattern — we can compute it via chrome.runtime
  // here too, but a string check works in the SW context without touching
  // chrome.runtime.getURL (which can be undefined in some test paths).
  // MUST be declared before the cluster code below references it — `const`
  // bindings are in their TDZ until the line they're declared on, so any
  // earlier reference (like the embedding-cluster filter that uses it)
  // throws "Cannot access 'dashboardUrlMatch' before initialization".
  const dashboardUrlMatch = (url: string | undefined): boolean => {
    if (!url) return false;
    if (url === 'chrome://newtab/' || url === 'chrome://new-tab-page/') return true;
    if (chrome?.runtime?.getURL) {
      const dash = chrome.runtime.getURL('src/dashboard/index.html');
      if (url === dash || url.startsWith(dash)) return true;
    }
    return false;
  };

  // ── Embedding-cluster task-state ───────────────────────────────────
  // Cluster open tabs by skip-gram cosine similarity. The "active cluster"
  // is the one whose members have the most recent aggregate focus — tabs
  // in that cluster share task semantics with what the user's currently
  // engaged with, so the cleanup head should leave them alone. Tabs in
  // STALE clusters (no recent focus across the whole cluster) are stronger
  // cleanup candidates than their per-tab stats alone would suggest.
  const clusterableTabs = tabs.filter(
    (t) =>
      t.id !== undefined &&
      !t.pinned &&
      !t.audible &&
      !dashboardUrlMatch(t.url) &&
      extractDomain(t.url) &&
      embedding.has(extractDomain(t.url)),
  );
  const clusterMembers: ClusterMember<{ tabId: number; lastFocusMs: number }>[] =
    clusterableTabs.map((t) => {
      const st = stateMap[t.id!];
      // "Last focus" = focusedAt if currently focused, else
      // openedAt + focusMs (rough proxy for "recently engaged").
      const lastFocusMs = st?.focusedAt ?? (st ? st.openedAt + st.focusMs : 0);
      return {
        domain: extractDomain(t.url),
        payload: { tabId: t.id!, lastFocusMs },
      };
    });
  const clusters = clusterByEmbedding(clusterMembers, embedding, 0.35);

  // Pick the active cluster: highest max(lastFocusMs) across its members.
  let activeClusterIdx = -1;
  let activeClusterFocus = -1;
  for (let i = 0; i < clusters.length; i++) {
    let maxFocus = 0;
    for (const m of clusters[i].members) {
      if (m.payload.lastFocusMs > maxFocus) maxFocus = m.payload.lastFocusMs;
    }
    if (maxFocus > activeClusterFocus) {
      activeClusterFocus = maxFocus;
      activeClusterIdx = i;
    }
  }
  // Compute per-cluster staleness = (now - maxFocusInCluster) / 24h, clamped 0..1
  const STALENESS_HORIZON = 24 * 60 * 60 * 1000;
  const clusterStaleness: number[] = clusters.map((c) => {
    let maxF = 0;
    for (const m of c.members) {
      if (m.payload.lastFocusMs > maxF) maxF = m.payload.lastFocusMs;
    }
    if (maxF === 0) return 1;
    const dt = now - maxF;
    return Math.max(0, Math.min(1, dt / STALENESS_HORIZON));
  });
  // Reverse index: tabId → cluster idx
  const tabToCluster = new Map<number, number>();
  for (let i = 0; i < clusters.length; i++) {
    for (const m of clusters[i].members) {
      tabToCluster.set(m.payload.tabId, i);
    }
  }

  const candidates: CleanupCandidate[] = [];
  for (const tab of tabs) {
    if (tab.id === undefined) continue;
    if (tab.pinned) continue; // Never suggest closing pinned tabs.
    if (tab.active) continue; // Don't suggest closing the focused tab.
    if (tab.audible) continue; // Hard rule: never auto-flag a media-playing tab.
    if (dashboardUrlMatch(tab.url)) continue; // Never suggest closing the dashboard itself.
    const domain = extractDomain(tab.url);
    if (!domain) continue;
    // Right after Chrome starts, the new-tab page can ask before the worker
    // has adopted the restored tabs. Without a state they all counted as
    // "never viewed", which Declutter ticks for closing.
    const state = stateMap[tab.id] ?? adoptedState(tab, now);
    if (now - state.openedAt < MIN_TAB_AGE_FOR_SUGGEST_MS) continue;
    const stats = await getDomainStats(domain);
    const otherOpens = Array.from(engagedOpenDomains).filter((d) => d !== domain);
    const embedSim = embedding.meanCosine(domain, otherOpens);
    const winId = tab.windowId;
    const myClusterIdx = tabToCluster.get(tab.id) ?? -1;
    const inActive = myClusterIdx >= 0 && myClusterIdx === activeClusterIdx;
    const staleness =
      myClusterIdx >= 0 ? clusterStaleness[myClusterIdx] : 0;
    const features = buildCleanupFeatures({
      tab,
      state,
      stats,
      sameDomainOpenCount: domainCount.get(domain) ?? 1,
      embedSimToOpen: embedSim,
      now,
      windowTabCount: winId !== undefined ? windowTabCount.get(winId) : undefined,
      windowSameDomainCount:
        winId !== undefined ? windowDomainCount.get(`${winId}|${domain}`) : undefined,
      activeWindowId,
      groupTitleById,
      idleState,
      inActiveCluster: inActive,
      clusterStaleness: staleness,
    });
    const baseScore = model.predict(vectorFromCleanup(features));
    const reason = summarizeCleanupReason(features);
    const banditMul = bandit.sample(banditArmId(domain, reason));
    const score = clamp(baseScore * (0.5 + banditMul), 0, 1);
    const modelFlagged = score >= SCORE_THRESHOLD;
    const tier = classifyTier(features, modelFlagged);
    candidates.push({ tab, features, score, reason, tier: tier ?? undefined });
  }

  if (bulk) {
    // Review surface: everything that tripped a staleness rule (or the
    // model), most-obviously-a-zombie first. Within a tier, the longest-idle
    // tabs lead so a "select the top N" gesture closes the safest ones.
    return candidates
      .filter((c) => c.tier != null)
      .sort((a, b) => {
        const r = TIER_RANK[a.tier!] - TIER_RANK[b.tier!];
        if (r !== 0) return r;
        return b.features.timeSinceFocusMs - a.features.timeSinceFocusMs;
      })
      .slice(0, limit);
  }

  // Precise inline path — only what the model is confident about, by score.
  candidates.sort((a, b) => b.score - a.score);
  return candidates.filter((c) => c.score >= SCORE_THRESHOLD).slice(0, limit);
}

// Bulk declutter sweep — the full stale population (not the precise top-5),
// each tagged with a staleness tier, plus the totals the UI needs to say
// "N of M tabs are stale". This is what powers the dedicated declutter UI;
// the inline card keeps using the precise path.
export async function cleanupSweep(
  tabs: chrome.tabs.Tab[],
  now: number = Date.now(),
): Promise<CleanupSweep> {
  const candidates = await scoreCleanupCandidates(tabs, now, { bulk: true });
  return { candidates, totalTabs: tabs.length, staleTabs: candidates.length };
}

export async function recordCleanupImpressions(
  candidates: CleanupCandidate[],
): Promise<void> {
  const bandit = await getBandit();
  for (const c of candidates) {
    const domain = extractDomain(c.tab.url);
    bandit.recordImpression(banditArmId(domain, c.reason));
  }
  persistBandit(bandit);
}

export async function trainCleanupFeedback(
  features: CleanupFeatures,
  domain: string,
  reason: string,
  action: 'accepted' | 'dismissed' | 'snoozed' | 'dismissed-after-suggestion',
): Promise<void> {
  const model = await getModel();
  const bandit = await getBandit();
  const armId = banditArmId(domain, reason);

  // Label: accepted = positive (yes, this should have been closed); all
  // other actions are negatives. Weight conveys signal strength:
  //   - snoozed: 0.5 (soft "ask later")
  //   - dismissed-after-suggestion: 2.0 (high-value correction — model
  //     was confident enough to flag this in the smart-cleanup batch and
  //     the user explicitly toggled it off)
  //   - accepted / dismissed: 1.0
  const label = action === 'accepted' ? 1 : 0;
  const weight =
    action === 'snoozed'
      ? 0.5
      : action === 'dismissed-after-suggestion'
        ? 2.0
        : 1.0;
  model.update(vectorFromCleanup(features), label, weight);

  if (action === 'accepted') bandit.recordAccept(armId);
  else if (action === 'dismissed' || action === 'dismissed-after-suggestion') {
    bandit.recordDismiss(armId);
  } else bandit.recordIgnore(armId, 0.5);

  await db.feedback.add({
    ts: Date.now(),
    surface: 'cleanup',
    action,
    domain,
    features: features as unknown as Record<string, number>,
  });

  persistModel(model);
  persistBandit(bandit);
}

// ── Implicit labels from OUTCOMES, not rules ────────────────────────────
// The question the cleanup head answers: "this tab has been sitting in the
// background — will the user close it rather than come back to it?" The event
// log answers that for every backgrounded tab, eventually:
//   refocused → label 0 (the user still wanted it)
//   closed while still in the background → label 1 (a real zombie)
// Both are observed at the moment they happen, with features describing the
// tab's state just before — no heuristic in the loop.
//
// This replaces a rule (`focusRate < 5% || idle > 6h` ⇒ "stale") whose inputs
// were themselves model features, so the model could only re-learn the rule —
// and the rule was wrong for heavy users: in a 46-day trace, backgrounded tabs
// idle 2–6h were refocused 98% of the time.
//
// Only gaps ≥ OUTCOME_MIN_IDLE_MS count: shorter ones are ordinary tab
// toggling, and cleanup never considers tabs that fresh anyway.
export const OUTCOME_MIN_IDLE_MS = 30 * 60 * 1000;

// Feature snapshot for an outcome example. Shared by the live SW path and the
// replay trainer so the two can never build these examples differently.
export function outcomeFeatures(
  state: TabRuntimeState,
  stats: DomainStats | undefined,
  now: number,
): CleanupFeatures {
  return buildCleanupFeatures({
    tab: {
      id: state.tabId,
      url: state.url,
      title: state.title,
      pinned: state.pinned,
      active: false,
      groupId: state.groupId,
    } as chrome.tabs.Tab,
    state,
    stats,
    sameDomainOpenCount: 1,
    now,
  });
}

export async function trainCleanupOutcome(args: {
  features: CleanupFeatures;
  outcome: 'refocused' | 'closed';
}): Promise<boolean> {
  if (args.features.timeSinceFocusMs < OUTCOME_MIN_IDLE_MS) return false;
  const model = await getModel();
  model.update(vectorFromCleanup(args.features), args.outcome === 'closed' ? 1 : 0, 1);
  persistModel(model);
  return true;
}

export function clearCleanupCaches(): void {
  modelCache.reset();
  banditCache.reset();
}
