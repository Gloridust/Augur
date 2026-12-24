// Rolling buffer of the last K focused domains, oldest → newest. Stored
// in chrome.storage.session so it survives across SW sleep cycles within
// a browser session. Used by:
//   - DomainSequenceMemory: trained on each focus transition (history → next)
//   - recommendOpen: passed as `focusHistory` so the three sequence-memory
//     predictors (short / long / time) can score candidates with context
//   - trainImplicitOpen: ditto, but for online training on each open event
const FOCUS_HISTORY_KEY = 'augur:focusHistory';
const FOCUS_HISTORY_MAX = 8;

// In memory for this SW lifetime, written through to storage.session (the
// dashboard RPC context builder reads it from there).
let cache: string[] | null = null;

export async function getFocusHistory(): Promise<string[]> {
  if (!cache) {
    const out = await chrome.storage.session.get(FOCUS_HISTORY_KEY);
    const v = out[FOCUS_HISTORY_KEY];
    cache = Array.isArray(v) ? (v as string[]) : [];
  }
  return cache;
}

async function save(next: string[]): Promise<void> {
  cache = next;
  await chrome.storage.session.set({ [FOCUS_HISTORY_KEY]: next });
}

export async function pushFocusHistory(domain: string): Promise<void> {
  if (!domain) return;
  const seq = await getFocusHistory();
  // Dedupe consecutive identical focuses — toggling away and back to
  // the same tab shouldn't fill the buffer with one repeated domain.
  if (seq.length > 0 && seq[seq.length - 1] === domain) return;
  await save([...seq, domain].slice(-FOCUS_HISTORY_MAX));
}

export async function dropFromFocusHistory(domains: Set<string>): Promise<void> {
  await save((await getFocusHistory()).filter((d) => !domains.has(d)));
}
