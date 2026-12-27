// Global test setup: a real (in-memory) IndexedDB for Dexie and a fresh
// chrome.* mock. Tests that need a pristine world call `freshWorld()` from
// ./harness, which swaps both and re-imports the modules under test.
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { createChromeMock } from './chrome-mock';

(globalThis as { chrome?: unknown }).chrome = createChromeMock().chrome;

// The extension's own files (model weights), from public/.
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const file = /^chrome-extension:\/\/[^/]+\/(.*)$/.exec(String(input))?.[1];
  return file ? new Response(new Uint8Array(readFileSync(`public/${file}`))) : realFetch(input, init);
};

// The service worker registers global error handlers on `self`.
(globalThis as { self?: unknown }).self ??= {
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
};
