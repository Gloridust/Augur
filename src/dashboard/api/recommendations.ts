import type {
  CleanupCandidate,
  CleanupFeatures,
  CleanupSweep,
  DataSummary,
  Forget,
  OpenCandidate,
  RecommendFeatures,
  StashedTab,
  TabEvent,
  BrowsingStats,
  TodayRecap,
  Workspace,
  WorkspaceTab,
} from '../../shared/types';
import { callRpc } from '../../shared/rpc';
import type { InsightsBundle } from '../../ml/insights';
import type { ModelInspection } from '../../ml/data-ops';
import { CLEANUP_FEATURE_NAMES, RECOMMEND_FEATURE_NAMES } from '../../ml/features';
import {
  backupFilename,
  buildDebugBundle,
  encodeBackup,
  parseBackupFile,
  readAllTables,
  writeDumpToDb,
} from '../../shared/backup';
import type { StashInput } from '../../ml/stash';
import type { PinRerankInput, PinRerankRow } from '../../ml/pins';

export async function fetchOpenRecommendations(): Promise<OpenCandidate[]> {
  const r = await callRpc({ kind: 'recommend.open' });
  return r.ok && r.kind === 'recommend.open' ? r.data : [];
}

// How likely each known site is to be the next one opened. Empty when there
// is too little history for the model.
export async function fetchLikelySites(): Promise<Map<string, number>> {
  const r = await callRpc({ kind: 'sites.likely' });
  return new Map(r.ok && r.kind === 'sites.likely' ? r.data.map((s) => [s.domain, s.p]) : []);
}

export async function fetchCleanupRecommendations(): Promise<CleanupCandidate[]> {
  const r = await callRpc({ kind: 'recommend.cleanup' });
  return r.ok && r.kind === 'recommend.cleanup' ? r.data : [];
}

// Returns ALL cleanup candidates above the model's confidence threshold (no
// top-5 cap). Powers the TabWall "Smart cleanup" button.
export async function fetchAllCleanupCandidates(): Promise<CleanupCandidate[]> {
  const r = await callRpc({ kind: 'recommend.cleanup.all' });
  return r.ok && r.kind === 'recommend.cleanup.all' ? r.data : [];
}

// Full bulk-declutter sweep — the entire stale population (rule-based tiers,
// not just the model's confident few) plus totals. Powers the DeclutterDialog.
export async function fetchCleanupSweep(): Promise<CleanupSweep> {
  const r = await callRpc({ kind: 'cleanup.sweep' });
  return r.ok && r.kind === 'cleanup.sweep'
    ? r.data
    : { candidates: [], totalTabs: 0, staleTabs: 0 };
}

export async function fetchInsights(): Promise<InsightsBundle | null> {
  const r = await callRpc({ kind: 'insights.get' });
  return r.ok && r.kind === 'insights.get' ? r.data : null;
}

export async function reportCleanupFeedback(
  domain: string,
  reason: string,
  features: CleanupFeatures,
  action:
    | 'accepted'
    | 'dismissed'
    | 'snoozed'
    | 'dismissed-after-suggestion',
): Promise<void> {
  await callRpc({ kind: 'feedback.cleanup', domain, reason, features, action });
}

export async function reportOpenFeedback(
  domain: string,
  features: RecommendFeatures,
  action: 'accepted' | 'dismissed' | 'ignored',
): Promise<void> {
  await callRpc({ kind: 'feedback.open', domain, features, action });
}

export async function rebuildAggregates(): Promise<void> {
  await callRpc({ kind: 'aggregate.rebuild' });
}

export async function forgetHistory(what: Forget): Promise<void> {
  await callRpc({ kind: 'history.forget', what });
}

export async function openUrlViaSw(url: string): Promise<void> {
  await callRpc({ kind: 'openUrl', url });
}

export async function fetchSummary(): Promise<DataSummary | null> {
  const r = await callRpc({ kind: 'data.summary' });
  return r.ok && r.kind === 'data.summary' ? r.data : null;
}

export async function wipeAllData(): Promise<void> {
  await callRpc({ kind: 'data.wipe' });
}

export async function resetModelsOnly(): Promise<void> {
  await callRpc({ kind: 'data.resetModels' });
}

export interface HistoryBootstrapResult {
  events: number;
  domains: number;
  skipped: boolean;
  reason?: string;
}

export async function seedFromBrowserHistory(
  opts: { force?: boolean } = {},
): Promise<HistoryBootstrapResult | null> {
  const r = await callRpc({ kind: 'data.bootstrapHistory', force: opts.force });
  return r.ok && r.kind === 'data.bootstrapHistory' ? r.data : null;
}

// ── Backup / restore / debug bundle ──────────────────────────────────────
// The page does the table I/O itself (shared/backup.ts): a full dump can
// exceed the 64 MiB runtime-message cap. The SW only flushes pending model
// writes before a read and drops its caches around a write.

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  // Revoke later: some Chrome builds cancel a download whose object URL is
  // revoked synchronously after click(); large files need longer.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// Ask the SW to write pending model state before the page reads the tables.
// Best effort: an export must never fail because of it — at most the last
// few seconds of model updates are missing. (When the SW is still an older
// build than this page — files replaced without reloading the extension —
// it doesn't know data.flush, and every export failed.)
async function flushSw(): Promise<{ swOutdated: boolean }> {
  try {
    const r = await Promise.race([
      callRpc({ kind: 'data.flush' }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('flush timeout')), 5000)),
    ]);
    return { swOutdated: !(r.ok && r.kind === 'data.flush') };
  } catch (err) {
    console.warn('[augur] data.flush failed; exporting what is on disk', err);
    // An older SW has no case for the request and answers nothing.
    return { swOutdated: /empty response|unknown request/i.test(String(err)) };
  }
}

export interface ExportOutcome {
  size: number;
  // The service worker didn't recognise the request: it is an older build
  // than this page (reload the extension).
  swOutdated: boolean;
}

export async function exportBackupFile(): Promise<ExportOutcome> {
  const { swOutdated } = await flushSw();
  const blob = await encodeBackup(await readAllTables());
  download(blob, backupFilename());
  return { size: blob.size, swOutdated };
}

export async function exportDebugBundleFile(): Promise<ExportOutcome> {
  const { swOutdated } = await flushSw();
  const { filename, blob } = await buildDebugBundle({
    cleanup: CLEANUP_FEATURE_NAMES,
    recommend: RECOMMEND_FEATURE_NAMES,
  });
  download(blob, filename);
  return { size: blob.size, swOutdated };
}

export type ImportOutcome =
  | { ok: true; merged: boolean; counts: Record<string, number> }
  | { ok: false; reason: 'bad-file' | 'not-augur-backup' | 'failed' };

// Backup (.json / .json.gz) → REPLACE; debug bundle (.zip) → MERGE, which
// recovers lost history without discarding what this install learned since.
export async function importBackupFile(file: File): Promise<ImportOutcome> {
  const parsed = await parseBackupFile(new Uint8Array(await file.arrayBuffer()));
  if (parsed.kind === 'invalid') return { ok: false, reason: 'bad-file' };
  const merge = parsed.kind === 'bundle';
  await callRpc({ kind: 'data.invalidate' });
  try {
    const r = await writeDumpToDb(parsed.dump, { merge });
    if (!r.ok) return { ok: false, reason: r.reason === 'not-augur-backup' ? 'not-augur-backup' : 'failed' };
    return { ok: true, merged: merge, counts: r.counts ?? {} };
  } catch {
    return { ok: false, reason: 'failed' };
  } finally {
    // Anything the SW cached or marked dirty while we wrote is stale.
    await callRpc({ kind: 'data.invalidate' }).catch(() => undefined);
  }
}

// Log a product-surface event from the dashboard. Used for telemetry the
// SW can't see directly (OracleHint accept/dismiss, smart-cleanup commit,
// search executed, etc). Fire-and-forget — failures don't break the
// originating action.
export function logUiEvent(
  partial: Omit<TabEvent, 'ts' | 'hourOfDay' | 'dayOfWeek' | 'id'>,
): void {
  void callRpc({ kind: 'event.log', partial }).catch(() => undefined);
}

export async function fetchModelInspection(): Promise<ModelInspection | null> {
  const r = await callRpc({ kind: 'model.inspect' });
  return r.ok && r.kind === 'model.inspect' ? r.data : null;
}

export async function retrainEmbedding(): Promise<{ steps: number; vocab: number } | null> {
  const r = await callRpc({ kind: 'embedding.retrain' });
  return r.ok && r.kind === 'embedding.retrain' ? r.data : null;
}

export async function retrainForest(): Promise<{
  trained: number;
  posSamples: number;
  negSamples: number;
} | null> {
  const r = await callRpc({ kind: 'forest.retrain' });
  return r.ok && r.kind === 'forest.retrain' ? r.data : null;
}

export async function rebuildSequenceMemory(): Promise<{
  observed: number;
  bigramKeys: number;
} | null> {
  const r = await callRpc({ kind: 'sequence.rebuild' });
  return r.ok && r.kind === 'sequence.rebuild' ? r.data : null;
}

export async function replayImplicitTraining(): Promise<{
  openSamples: number;
  cleanupSamples: number;
} | null> {
  const r = await callRpc({ kind: 'lr.replay' });
  return r.ok && r.kind === 'lr.replay' ? r.data : null;
}

export interface EvalMetrics {
  hit1: number;
  hit3: number;
  hit5: number;
  mrr: number;
}
export interface EvalReportData {
  mode: 'replay' | 'backtest';
  evaluated: number;
  skipped: number;
  model: EvalMetrics & { recallAtPool: number };
  baseline: EvalMetrics;
  // Wilson 95% intervals for the model's hit rates.
  ci: { hit1: [number, number]; hit3: [number, number]; hit5: [number, number] };
  // Ensemble members scored (backtest: split-trained ones), e.g. "lr+forest".
  ensemble: string;
  // Per kind of open: typed (the new-tab moment), link (new tab from a
  // link), inTab (link followed in the same tab).
  byKind: Record<'typed' | 'link' | 'inTab', { n: number; hit1: number; hit3: number; baselineHit3: number }>;
  // Targets never visited before — unreachable for any ranker.
  novel: number;
  // Hit rates on targets visited before (the ones any ranker could get).
  reachable: { n: number; hit1: number; hit3: number; baselineHit3: number };
  // Paired comparison with the baseline + exact McNemar p-value.
  vsBaseline: Record<'hit1' | 'hit3', { modelOnly: number; baselineOnly: number; p: number }>;
  tookMs: number;
}
export async function evaluateModel(
  opts: { sample?: number; mode?: 'replay' | 'backtest'; splitDays?: number; ranker?: 'pretrained' | 'personal' } = {},
): Promise<EvalReportData | null> {
  const r = await callRpc({
    kind: 'model.evaluate',
    sample: opts.sample ?? 250,
    mode: opts.mode ?? 'replay',
    splitDays: opts.splitDays,
    ranker: opts.ranker,
  });
  return r.ok && r.kind === 'model.evaluate' ? r.data : null;
}

export interface EvalHistoryRow {
  ts: number;
  mode: 'replay' | 'backtest';
  sample: number;
  modelVersion: string;
  note?: string;
  model: EvalMetrics & { recallAtPool: number };
  baseline: EvalMetrics;
}
export async function fetchEvalHistory(): Promise<EvalHistoryRow[]> {
  const r = await callRpc({ kind: 'model.evalHistory' });
  return r.ok && r.kind === 'model.evalHistory' ? r.data : [];
}

export async function fetchMlpStatus(): Promise<{ enabled: boolean; ready: boolean; trainedGroups: number } | null> {
  const r = await callRpc({ kind: 'model.mlpStatus' });
  return r.ok && r.kind === 'model.mlpStatus' ? r.data : null;
}
export async function setMlpEnabled(enabled: boolean): Promise<boolean> {
  const r = await callRpc({ kind: 'model.setMlp', enabled });
  return r.ok && r.kind === 'model.setMlp' ? r.data.enabled : false;
}

export async function stashItems(items: StashInput[]): Promise<number[]> {
  const r = await callRpc({ kind: 'stash.add', items });
  return r.ok && r.kind === 'stash.add' ? r.data : [];
}

export async function listStashedItems(): Promise<StashedTab[]> {
  const r = await callRpc({ kind: 'stash.list' });
  return r.ok && r.kind === 'stash.list' ? r.data : [];
}

export async function unstashItem(id: number): Promise<void> {
  await callRpc({ kind: 'stash.unstash', id });
}

export async function deleteStashedItems(ids: number[]): Promise<void> {
  await callRpc({ kind: 'stash.delete', ids });
}

export async function listWorkspaces(): Promise<Workspace[]> {
  const r = await callRpc({ kind: 'workspace.list' });
  return r.ok && r.kind === 'workspace.list' ? r.data : [];
}

export async function saveWorkspace(name: string, tabs: WorkspaceTab[]): Promise<number | null> {
  const r = await callRpc({ kind: 'workspace.save', name, tabs });
  return r.ok && r.kind === 'workspace.save' ? r.data : null;
}

export async function renameWorkspace(id: number, name: string): Promise<void> {
  await callRpc({ kind: 'workspace.update', id, name });
}

export async function updateWorkspaceTabs(id: number, tabs: WorkspaceTab[]): Promise<void> {
  await callRpc({ kind: 'workspace.update', id, tabs });
}

export async function deleteWorkspaceById(id: number): Promise<void> {
  await callRpc({ kind: 'workspace.delete', id });
}

export async function restoreWorkspace(
  id: number,
  mode: 'newWindow' | 'currentWindow',
): Promise<void> {
  await callRpc({ kind: 'workspace.restore', id, mode });
}

export async function fetchTodayRecap(): Promise<TodayRecap | null> {
  const r = await callRpc({ kind: 'insights.today' });
  return r.ok && r.kind === 'insights.today' ? r.data : null;
}

export async function fetchBrowsingStats(start: number, end: number, domains?: string[]): Promise<BrowsingStats> {
  const r = await callRpc({ kind: 'insights.period', start, end, domains });
  if (!r.ok || r.kind !== 'insights.period') throw new Error('insights.period failed');
  return r.data;
}

export async function rerankPinsViaModel(pins: PinRerankInput[]): Promise<PinRerankRow[]> {
  if (pins.length === 0) return [];
  const r = await callRpc({ kind: 'pins.rerank', pins });
  return r.ok && r.kind === 'pins.rerank' ? r.data : [];
}
