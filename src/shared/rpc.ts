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
} from './types';
import type { InsightsBundle } from '../ml/insights';
import type { ModelInspection } from '../ml/data-ops';
import type { LikelySite } from '../ml/nextsite';
import type { StashInput } from '../ml/stash';
import type { PinRerankInput, PinRerankRow } from '../ml/pins';

export type RpcRequest =
  | { kind: 'recommend.open' }
  | { kind: 'sites.likely' }
  | { kind: 'recommend.cleanup' }
  | { kind: 'recommend.cleanup.all'; limit?: number }
  | { kind: 'cleanup.sweep' }
  | {
      kind: 'feedback.cleanup';
      domain: string;
      reason: string;
      features: CleanupFeatures;
      // 'dismissed-after-suggestion' was sent when the user unticked a tab
      // the batch had pre-ticked (no longer produced) — trained at 2x
      // weight in cleanup.trainCleanupFeedback.
      action:
        | 'accepted'
        | 'dismissed'
        | 'snoozed'
        | 'dismissed-after-suggestion';
    }
  | {
      kind: 'feedback.open';
      domain: string;
      features: RecommendFeatures;
      action: 'accepted' | 'dismissed' | 'ignored';
    }
  | { kind: 'aggregate.rebuild' }
  | { kind: 'embedding.retrain' }
  | { kind: 'forest.retrain' }
  | { kind: 'sequence.rebuild' }
  | { kind: 'lr.replay' }
  | { kind: 'model.evaluate'; sample?: number; mode?: 'replay' | 'backtest'; splitDays?: number; note?: string; ranker?: 'pretrained' | 'personal' }
  | { kind: 'model.evalHistory' }
  | { kind: 'model.mlpStatus' }
  | { kind: 'model.setMlp'; enabled: boolean }
  | { kind: 'insights.get' }
  | { kind: 'data.summary' }
  | { kind: 'data.flush' }
  | { kind: 'data.invalidate' }
  | { kind: 'data.wipe' }
  | { kind: 'data.resetModels' }
  | { kind: 'data.bootstrapHistory'; force?: boolean }
  | {
      // Dashboard-initiated event log entry. `partial` is a TabEvent without
      // ts/hour/dow (SW stamps those). Used for product-surface events like
      // OracleHint accept, smart-cleanup commit, search execute, etc.
      kind: 'event.log';
      partial: Omit<TabEvent, 'ts' | 'hourOfDay' | 'dayOfWeek' | 'id'>;
    }
  | { kind: 'model.inspect' }
  | { kind: 'stash.add'; items: StashInput[] }
  | { kind: 'stash.list' }
  | { kind: 'stash.unstash'; id: number }
  | { kind: 'stash.delete'; ids: number[] }
  | { kind: 'workspace.list' }
  | { kind: 'workspace.save'; name: string; tabs: WorkspaceTab[] }
  | { kind: 'workspace.update'; id: number; name?: string; tabs?: WorkspaceTab[] }
  | { kind: 'workspace.delete'; id: number }
  | { kind: 'workspace.restore'; id: number; mode: 'newWindow' | 'currentWindow' }
  | { kind: 'insights.today' }
  | { kind: 'insights.period'; start: number; end: number; domains?: string[] }
  | { kind: 'history.forget'; what: Forget }
  | { kind: 'pins.rerank'; pins: PinRerankInput[] }
  | { kind: 'closeTabs'; tabIds: number[] }
  | { kind: 'openUrl'; url: string };

export type RpcResponse =
  | { ok: true; kind: 'recommend.open'; data: OpenCandidate[] }
  | { ok: true; kind: 'sites.likely'; data: LikelySite[] }
  | { ok: true; kind: 'recommend.cleanup'; data: CleanupCandidate[] }
  | { ok: true; kind: 'recommend.cleanup.all'; data: CleanupCandidate[] }
  | { ok: true; kind: 'cleanup.sweep'; data: CleanupSweep }
  | { ok: true; kind: 'insights.get'; data: InsightsBundle }
  | { ok: true; kind: 'data.summary'; data: DataSummary }
  | {
      ok: true;
      kind: 'data.flush';
      data: { featureNames: { cleanup: readonly string[]; recommend: readonly string[] } };
    }
  | { ok: true; kind: 'model.inspect'; data: ModelInspection }
  | { ok: true; kind: 'stash.list'; data: StashedTab[] }
  | { ok: true; kind: 'stash.add'; data: number[] }
  | { ok: true; kind: 'embedding.retrain'; data: { steps: number; vocab: number } }
  | {
      ok: true;
      kind: 'forest.retrain';
      data: { trained: number; posSamples: number; negSamples: number };
    }
  | {
      ok: true;
      kind: 'sequence.rebuild';
      data: { observed: number; bigramKeys: number };
    }
  | {
      ok: true;
      kind: 'lr.replay';
      data: { openSamples: number; cleanupSamples: number };
    }
  | {
      ok: true;
      kind: 'model.evaluate';
      data: {
        mode: 'replay' | 'backtest';
        evaluated: number;
        skipped: number;
        model: { hit1: number; hit3: number; hit5: number; mrr: number; recallAtPool: number };
        baseline: { hit1: number; hit3: number; hit5: number; mrr: number };
        ci: { hit1: [number, number]; hit3: [number, number]; hit5: [number, number] };
        ensemble: string;
        byKind: Record<'typed' | 'link' | 'inTab', { n: number; hit1: number; hit3: number; baselineHit3: number }>;
        novel: number;
        reachable: { n: number; hit1: number; hit3: number; baselineHit3: number };
        vsBaseline: Record<'hit1' | 'hit3', { modelOnly: number; baselineOnly: number; p: number }>;
        tookMs: number;
      };
    }
  | { ok: true; kind: 'model.mlpStatus'; data: { enabled: boolean; ready: boolean; trainedGroups: number } }
  | { ok: true; kind: 'model.setMlp'; data: { enabled: boolean } }
  | {
      ok: true;
      kind: 'model.evalHistory';
      data: Array<{
        ts: number;
        mode: 'replay' | 'backtest';
        sample: number;
        modelVersion: string;
        note?: string;
        model: { hit1: number; hit3: number; hit5: number; mrr: number; recallAtPool: number };
        baseline: { hit1: number; hit3: number; hit5: number; mrr: number };
      }>;
    }
  | { ok: true; kind: 'workspace.list'; data: Workspace[] }
  | { ok: true; kind: 'workspace.save'; data: number }
  | { ok: true; kind: 'insights.today'; data: TodayRecap }
  | { ok: true; kind: 'insights.period'; data: BrowsingStats }
  | { ok: true; kind: 'history.forget'; data: { pages: number; events: number } }
  | { ok: true; kind: 'pins.rerank'; data: PinRerankRow[] }
  | {
      ok: true;
      kind: 'data.bootstrapHistory';
      data: { events: number; domains: number; skipped: boolean; reason?: string };
    }
  | { ok: true; kind: 'ack' }
  | { ok: false; error: string };

export async function callRpc<R extends RpcResponse>(req: RpcRequest): Promise<R> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(req, (response) => {
      const err = chrome.runtime.lastError;
      if (err) return reject(new Error(err.message));
      if (!response) return reject(new Error('empty response'));
      if (response && response.ok === false) {
        return reject(new Error(response.error || 'rpc failed'));
      }
      resolve(response as R);
    });
  });
}
