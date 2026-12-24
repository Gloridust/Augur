// Chrome's built-in Prompt API (`window.LanguageModel`): Gemini Nano, on
// device. One module owns the page's sessions so the model is loaded once,
// at the right moment, and let go when nobody is using it.
//
// The slow part is loading, not answering: `create()` on a cold model reads
// ~4 GB of weights into memory (16 s measured on an M3 with memory already
// tight; 0.1–0.6 s once warm, first token ~0.2 s). Chrome unloads the model
// a few minutes after its last session is destroyed. So: load when the chat
// opens rather than on the first message, keep the sessions while it is in
// use, and drop them RELEASE_MS after it closes — holding 4 GB for a chat
// nobody is looking at would be worse than the wait.
import { useSyncExternalStore } from 'react';

export type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available';
export interface LMMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}
export interface LMPromptOptions {
  signal?: AbortSignal;
  responseConstraint?: object;
  omitResponseConstraintInput?: boolean;
}
export interface LMSession {
  prompt(input: string, opts?: LMPromptOptions): Promise<string>;
  promptStreaming(input: string, opts?: LMPromptOptions): ReadableStream<string>;
  append?(input: LMMessage[]): Promise<void>;
  clone(opts?: { signal?: AbortSignal }): Promise<LMSession>;
  destroy(): void;
}
interface LMConstructor {
  // No language hints: Chinese is not on Chrome's supported list, and asking
  // for it reports the whole model as unavailable. Undeclared, it works.
  availability(opts?: unknown): Promise<Availability>;
  create(opts?: {
    initialPrompts?: LMMessage[];
    monitor?: (m: EventTarget) => void;
    signal?: AbortSignal;
    temperature?: number;
    topK?: number;
  }): Promise<LMSession>;
}
declare global {
  interface Window {
    LanguageModel?: LMConstructor;
  }
}

// 'loading' = weights going from disk to memory; 'downloading' = Chrome is
// fetching them, once per machine.
export type ModelPhase =
  | 'checking'
  | 'unsupported'
  | 'unavailable'
  | 'downloadable'
  | 'downloading'
  | 'idle'
  | 'loading'
  | 'ready';

export interface ModelState {
  phase: ModelPhase;
  downloadPct: number;
  loadStartedAt: number;
  expectedLoadMs: number;
  error: string | null;
}

const LOAD_MS_KEY = 'augur:ai:loadMs';
const DEFAULT_LOAD_MS = 16_000;
const COLD_LOAD_FLOOR_MS = 2_500; // faster than this, the model was already in memory
const RELEASE_MS = 5 * 60 * 1000;

let state: ModelState = {
  phase: 'checking',
  downloadPct: 0,
  loadStartedAt: 0,
  expectedLoadMs: DEFAULT_LOAD_MS,
  error: null,
};
const subscribers = new Set<() => void>();
function set(patch: Partial<ModelState>): void {
  state = { ...state, ...patch };
  subscribers.forEach((fn) => fn());
}

export function useModelState(): ModelState {
  return useSyncExternalStore(
    (fn) => {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
    () => state,
  );
}

function readExpectedLoadMs(): number {
  try {
    const v = Number(localStorage.getItem(LOAD_MS_KEY));
    return v >= COLD_LOAD_FLOOR_MS ? v : DEFAULT_LOAD_MS;
  } catch {
    return DEFAULT_LOAD_MS;
  }
}

function rememberLoadMs(ms: number): void {
  if (ms < COLD_LOAD_FLOOR_MS) return;
  try {
    localStorage.setItem(LOAD_MS_KEY, String(Math.round(readExpectedLoadMs() * 0.5 + ms * 0.5)));
  } catch {
    // ignore
  }
}

// create() reports nothing while it loads, so the bar is an estimate from
// this machine's previous loads: ~90% at the usual time, then it creeps and
// never claims to be done.
export function loadProgress(elapsedMs: number, expectedMs: number): number {
  return 0.97 * (1 - Math.exp((-2.6 * Math.max(0, elapsedMs)) / expectedMs));
}

export async function probeModel(): Promise<void> {
  if (state.phase !== 'checking') return;
  if (typeof window === 'undefined' || !window.LanguageModel) return set({ phase: 'unsupported' });
  try {
    const a = await window.LanguageModel.availability();
    set({ phase: a === 'available' ? 'idle' : a });
  } catch {
    set({ phase: 'unsupported' });
  }
}

// ── Sessions ─────────────────────────────────────────────────────────────
// Named base sessions. Creating the first one loads the model; the others
// are cheap. `clone()` gives a throwaway copy with the prompt already read.
const sessions = new Map<string, Promise<LMSession>>();
let releaseTimer: number | null = null;

export async function baseSession(
  name: string,
  initialPrompts: LMMessage[],
  sampling?: { temperature: number; topK: number },
): Promise<LMSession> {
  let p = sessions.get(name);
  if (!p) {
    p = create(initialPrompts, sampling);
    sessions.set(name, p);
    p.catch(() => sessions.delete(name));
  }
  return p;
}

export function dropSession(name: string): void {
  const p = sessions.get(name);
  sessions.delete(name);
  void p?.then((s) => s.destroy()).catch(() => undefined);
}

async function create(
  initialPrompts: LMMessage[],
  sampling?: { temperature: number; topK: number },
): Promise<LMSession> {
  const LM = window.LanguageModel;
  if (!LM) {
    set({ phase: 'unsupported' });
    throw new Error('unsupported');
  }
  const first = state.phase !== 'ready';
  const t0 = Date.now();
  if (first && state.phase !== 'loading' && state.phase !== 'downloading') {
    const downloaded = (await LM.availability()) === 'available';
    set({
      phase: downloaded ? 'loading' : 'downloading',
      downloadPct: 0,
      loadStartedAt: t0,
      expectedLoadMs: readExpectedLoadMs(),
      error: null,
    });
  }
  const monitor = (m: EventTarget) =>
    m.addEventListener('downloadprogress', (e) => {
      if (state.phase !== 'downloading') return;
      const loaded = (e as ProgressEvent).loaded ?? 0;
      const pct = Math.min(100, Math.round(loaded > 1 ? loaded : loaded * 100));
      // Downloaded; what's left is the load into memory.
      if (pct >= 100) set({ phase: 'loading', loadStartedAt: Date.now() });
      else set({ downloadPct: pct });
    });
  try {
    // Sampling controls exist for extensions only; elsewhere they are
    // refused or ignored.
    const s = await LM.create({ initialPrompts, monitor, ...sampling }).catch((err) => {
      if (!sampling) throw err;
      return LM.create({ initialPrompts, monitor });
    });
    if (state.phase === 'loading') rememberLoadMs(Date.now() - state.loadStartedAt);
    set({ phase: 'ready' });
    return s;
  } catch (err) {
    // Usually transient (memory pressure): leave it retryable.
    set({ phase: 'idle', error: err instanceof Error ? err.message : String(err) });
    throw err;
  }
}

export function keepModel(): void {
  if (releaseTimer !== null) window.clearTimeout(releaseTimer);
  releaseTimer = null;
}

export function releaseModelLater(): void {
  keepModel();
  releaseTimer = window.setTimeout(() => {
    for (const name of [...sessions.keys()]) dropSession(name);
    if (state.phase === 'ready') set({ phase: 'idle' });
  }, RELEASE_MS);
}

// A one-off constrained question. The session is neutral, so each task can
// bring its own instructions.
export const taskSession = () =>
  baseSession('task', [{ role: 'system', content: 'Follow the instructions exactly. Output JSON only.' }]);

export const ask = async <R>(instructions: string, input: string, schema: object, signal: AbortSignal): Promise<R> =>
  decide<R>(await taskSession(), `${instructions}\n\n${input}`, schema, signal);

// One question to a fresh copy of the session, answered in the schema's shape.
export async function decide<R>(session: LMSession, input: string, schema: object, signal?: AbortSignal): Promise<R> {
  const s = await session.clone();
  try {
    return JSON.parse(await s.prompt(input, { signal, responseConstraint: schema, omitResponseConstraintInput: true })) as R;
  } finally {
    s.destroy();
  }
}
