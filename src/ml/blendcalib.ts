import { db } from '../shared/db';
import { sigmoid } from './math';
import { RECOMMEND_MODEL_VERSION } from './persistence';

// Final-score calibration (Phase 4.2). The blended LR+RF score is roughly a
// probability (the LR is Platt-calibrated, the forest outputs leaf rates),
// but the blend + the new banditLogit feature can drift it. This learns a
// 2-parameter Platt layer over the blended score against REALIZED outcomes:
// for each `oracle_shown` impression, did the user open the top-ranked
// domain within 5 minutes? Joinable directly from the event log — the
// impression's top score is stored in `meta.scores[0]`, so no recomputation
// is needed.
//
// OracleHint then thresholds on a genuinely calibrated probability. The
// transform must be INCREASING so ranking is untouched — only the absolute
// number the threshold compares against is corrected. A fit whose slope isn't
// positive says "higher score, less likely", which is noise at this sample
// size; applying it reverses every recommendation (v1 did exactly that from
// its 30th impression on, and could not recover: a reversed ranking never
// clears the OracleHint threshold, so no new impressions arrive to refit on).

const KV_KEY = 'blendCalib:v2'; // v2: slope must be positive, current-model impressions only
const OPEN_WINDOW_MS = 5 * 60 * 1000;
const MIN_SAMPLES = 30;

export interface BlendCalibState {
  a: number;
  b: number;
  n: number;
  updatedAt: number;
}

let cache: BlendCalibState | null = null;

function identity(): BlendCalibState {
  return { a: 1, b: 0, n: 0, updatedAt: 0 };
}

export async function loadBlendCalib(): Promise<BlendCalibState> {
  if (cache) return cache;
  const row = await db.kv.get(KV_KEY);
  const raw = row?.value as BlendCalibState | undefined;
  cache = raw && isUsable(raw) ? raw : identity();
  return cache;
}

function isUsable(s: BlendCalibState): boolean {
  return Number.isFinite(s.a) && Number.isFinite(s.b) && s.a > 0;
}

function logit(p: number): number {
  const c = Math.min(0.999, Math.max(0.001, p));
  return Math.log(c / (1 - c));
}

// Apply the calibrator to a blended score (synchronous against a loaded
// snapshot). Identity until enough outcomes have been observed.
export function calibrateFrom(state: BlendCalibState, score: number): number {
  if (state.n < MIN_SAMPLES || !isUsable(state)) return score;
  return sigmoid(state.a * logit(score) + state.b);
}

// Retrain from the event log. Scans oracle_shown impressions, labels each by
// whether the top domain was opened within 5 min, and fits (a, b) by a few
// epochs of 1-D logistic regression on (logit(topScore) → label).
export async function trainBlendCalib(now = Date.now()): Promise<{ samples: number }> {
  // Index-driven: fetch only the impressions, then for each one only the
  // 5-minute window after it. (Previously a full scan of the events table
  // every 6 hours.)
  const shown = await db.events
    .where('[type+ts]')
    .between(['oracle_shown', 0], ['oracle_shown', now], true, true)
    .toArray();
  const samples: Array<{ x: number; y: number }> = [];

  for (const e of shown) {
    const meta = e.meta as { scores?: number[]; model?: string } | undefined;
    // Scores from an older model say nothing about the current one's scale.
    if (meta?.model !== RECOMMEND_MODEL_VERSION) continue;
    const topScore = meta?.scores?.[0];
    const topDomain = e.domains?.[0];
    if (topScore === undefined || !topDomain) continue;
    // Label: opened topDomain within the window after the impression.
    const after = await db.events
      .where('ts')
      .between(e.ts, e.ts + OPEN_WINDOW_MS, false, true)
      .toArray();
    const opened = after.some(
      (f) =>
        (f.type === 'open' || f.type === 'navigate' || f.type === 'oracle_accepted') &&
        f.domain === topDomain,
    )
      ? 1
      : 0;
    samples.push({ x: logit(topScore), y: opened });
  }

  if (samples.length < MIN_SAMPLES) {
    return { samples: samples.length };
  }

  // Fit a, b by gradient descent on log-loss.
  let a = 1;
  let b = 0;
  const lr = 0.05;
  for (let epoch = 0; epoch < 200; epoch++) {
    let ga = 0;
    let gb = 0;
    for (const { x, y } of samples) {
      const p = sigmoid(a * x + b);
      const err = p - y;
      ga += err * x;
      gb += err;
    }
    a -= (lr * ga) / samples.length;
    b -= (lr * gb) / samples.length;
  }

  const fit: BlendCalibState = { a, b, n: samples.length, updatedAt: now };
  const state = isUsable(fit) ? fit : identity();
  cache = state;
  await db.kv.put({ key: KV_KEY, value: state, updatedAt: now });
  return { samples: samples.length };
}

export function clearBlendCalibCache(): void {
  cache = null;
}
