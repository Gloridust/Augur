# Privacy · 隐私

What Augur observes, where it stores it, and what (if anything) leaves the browser. · Augur 看到了什么、存哪、什么会出浏览器（基本没有）。

---

## 1. The promise

> **Local-first.** Every event, every feature vector, every model weight, every bandit posterior, every embedding, every logged error lives on the user's device. No telemetry, no analytics, no error reporting, no cloud sync. Augur itself makes three kinds of request: site icons, search suggestions while you type, and a Wikipedia lookup when you click for one (see §3).

This is not just a marketing claim — it's a constraint that shaped every architectural decision:

- The ML pipeline runs in the service worker, not on a server. The pretrained ranking model ships inside the extension: it is never downloaded or updated on its own, and nothing about your browsing goes back into it.
- The chat assistant uses Chrome's on-device Gemini Nano, not a hosted API.
- The history bootstrap reads from `chrome.history` (local), not from any sync service.
- The manifest declares no `host_permissions` — the extension cannot, by design, reach out to arbitrary websites.

## 2. What Augur observes

The service worker listens to these `chrome.*` events:

| Event | Why |
|---|---|
| `chrome.tabs.onCreated` | Track tab opens for frequency / temporal patterns |
| `chrome.tabs.onUpdated` | Catch URL navigations + flag/title changes |
| `chrome.tabs.onRemoved` | Train cleanup head with implicit close labels |
| `chrome.tabs.onActivated` | Focus-segment accounting (which tab the user is actually looking at) |
| `chrome.windows.onFocusChanged` | Pause focus accounting when the browser loses focus |
| `chrome.idle.onStateChanged` | Pause focus accounting when the user goes idle |
| `chrome.alarms.onAlarm` | Periodic decay, embedding retraining |
| `chrome.history.search` (one-time) | First-install bootstrap |

Each event becomes a row in `db.events` with fields like `ts`, `type`, `tabId`, `windowId`, `url`, `domain`, `title`, `focusMs`, `focusCount`. Full type in [`shared/types.ts`](../src/shared/types.ts).

**Filtered out** before logging (in [`isTrackable()`](../src/background/index.ts)):
- `chrome://*` URLs
- `chrome-extension://*` URLs (including the dashboard itself)
- `edge://`, `about:` URLs
- `file://` URLs
- `javascript:` URLs

So Augur sees: every regular http(s) tab you open. It doesn't see: settings pages, other extensions, local files, javascript bookmarks.

## 3. What leaves the browser

**Without a click from you, two request types leave the browser:** favicon URLs, and what you type in the search box, which goes to Google's suggestion service (`suggestqueries.google.com`) for completions. **Only when you click "Summarize from Wikipedia"** in Augur AI does a third: see below.

When a suggestion, pin, search result, workspace, or stashed or stale tab comes without its own icon, Augur falls back to `https://www.google.com/s2/favicons?sz=64&domain=<hostname>` to render an icon. The browser issues a GET to Google's favicon service with just the hostname.

The open-tab list and Augur AI's cards never do this: they show the tab's own icon or a generic one. To stop it everywhere, make `faviconFor()` in [`ui.tsx`](../src/dashboard/components/ui.tsx) return only its second argument, and do the same for the `favicon` helpers in [`NavSearchBar.tsx`](../src/dashboard/components/NavSearchBar.tsx) and [`OracleHint.tsx`](../src/dashboard/components/OracleHint.tsx).

### A second exception: Chrome's built-in Gemini Nano

When the user opens **Augur AI** (the wand button in the nav) and sends their first prompt:

- Chrome may download the Gemini Nano model (~4 GB, one time, by Chrome — not by Augur).
- All subsequent prompts and responses run **on-device** via the [Prompt API](https://developer.chrome.com/docs/ai/prompt-api). No prompt or response leaves the browser.

**Looking things up.** When a question needs the web, the assistant shows a card and does nothing until you click:

- *Search* opens your search engine in a new tab with the words on the card.
- *Summarize from Wikipedia* sends the search terms to Wikipedia's public API, then the on-device model summarizes the articles. Wikipedia sees the terms and your IP address, as with any visit. No host permission is involved: that API allows reads from any page.

**Acting on tabs.** The on-device model picks a tool and fills in its arguments; Augur's own code runs it on this computer and hands the result back to the model, which writes the answer. That result can hold tab titles, sites you visited and how long you spent on them. It goes to the on-device model only. Nothing is closed, grouped or saved until you click on the card.

**Deleting history.** Asked to, the assistant lists the pages or sites it found. Nothing is ticked for you, and deleting takes a second click. It is permanent, and covers:

- Chrome's own history. With Chrome Sync on, Chrome removes the pages from your other devices too.
- Augur's copies ([`forget.ts`](../src/background/forget.ts)): the event log, feedback, site statistics, address and topic memory, and the assistant's own conversation. A site with nothing left in the log is also taken out of the trained models.

It does not touch pins, stash and workspaces, which you saved yourself, backups you exported earlier, or cookies and cache. Pages you delete in Chrome's own history page stay in Augur's log.

"Anything private" is judged by the on-device model from page titles. It misses some and flags some wrongly, so check the list.

The Prompt API is exposed as `window.LanguageModel`. Augur calls `LanguageModel.create()` and `session.promptStreaming()` — both of which route to Chrome's own on-device runtime. Augur does not (and cannot) route prompts to any cloud service.

If the user's device cannot run Gemini Nano (insufficient disk, unsupported GPU), the assistant gracefully degrades and shows an explanation pointing at `chrome://on-device-internals`.

## 4. Where it's stored

See [STORAGE.md](./STORAGE.md) for the full schema. Summary:

- **IndexedDB** (`augur` database) — all events, feedback, domains, cooccurrence, model weights, bandit state, embeddings, stash, workspaces, pins.
- **`chrome.storage.session`** — runtime tab cache, focused tab id, idle state, AI chat history (current session).
- **`localStorage`** — UI prefs (user name, theme, search engine, etc.).

All three live in the user's local browser profile. None of them sync to any cloud.

## 5. Manifest permissions

Declared in [`src/manifest.ts`](../src/manifest.ts):

| Permission | What it grants | How Augur uses it |
|---|---|---|
| `tabs` | Read tab URL/title, query, create, update, remove | Tab wall, focus tracking, newtab redirect |
| `tabGroups` | Read tab group titles + colors | Cleanup feature `isInNamedGroup`, optional grouping in workspaces |
| `history` | Read browser history | One-time bootstrap on install (`chrome.history.search` + `getVisits`); search; Augur AI's answers about your browsing; deleting what you tick (`deleteUrl`, `deleteRange`) |
| `topSites` | Read top sites list | Cold-start fallback in suggestions |
| `sessions` | Read recently closed sessions | Reserved for future "restore recent" UX (not yet wired up) |
| `storage` | Use `chrome.storage.session` / `local` | Runtime state, AI chat sync |
| `alarms` | Schedule periodic tasks | Heartbeat, decay, embedding retrain |
| `idle` | Detect idle state | Pause focus accounting; `isIdle` cleanup feature |
| `unlimitedStorage` | Exempt the extension's IndexedDB from Chrome's disk-pressure eviction and lift the quota cap | Protect the event log + trained model weights from best-effort eviction (a known data-loss vector) |

Also set: a stable `key` field (RSA-2048 public key) in the manifest. It pins the extension ID independent of the install path — without it, Chrome derives the ID from the directory, so loading the unpacked build from a different path spins up a *fresh, empty* IndexedDB (this wiped ~27k events of training history on 2026-07-05). The private key was generated once and discarded — it is stored nowhere. Together with `unlimitedStorage`, this closes both known data-loss vectors. No privacy surface: the key is a public key, grants nothing, and reaches no network.

**No `host_permissions`** — Augur literally cannot inject scripts into your tabs or read their content. It only sees what the `tabs` API exposes (URL, title, favicon URL, pinned state, group id).

## 6. AI assistant — separate trust boundary

Augur AI is built on Chrome's built-in Gemini Nano (Prompt API), not on Augur's own infrastructure. Privacy properties:

- **Model runs on-device.** Prompts and answers stay in Chrome. The exception is a lookup you click for: *Search* and *Summarize from Wikipedia* send the words shown on the card (§3).
- **Model is downloaded by Chrome, not Augur.** First use triggers a ~4 GB download from Google's servers (the same way Chrome's Translation API downloads language packs). After that the model needs no network.
- **Chat history is local.** Stored in `chrome.storage.session` (browser-session lifetime). Auto-cleared after 30 minutes of inactivity, or via the manual refresh button in the panel header.
- **Cross-tab sync is local.** Multiple dashboard tabs share the conversation via `chrome.storage.session.onChanged`, no network involved.

There is no API key and no cloud model behind the assistant. If you'd rather not have it, turn it off in Settings → AI.

## 7. Browser history bootstrap

On first install, Augur reads up to 5000 history entries from the last 30 days via `chrome.history.search` (and per-URL `chrome.history.getVisits` for the top 200) and writes them into `db.events` as synthetic `'navigate'` rows. This is what lets the cleanup and recommendation models be useful on day one instead of after a week of accumulated live events.

The history data:
- Is read from Chrome's local history database
- Is written into Augur's local IndexedDB
- Never crosses the network
- Is tagged in `db.events` with `meta.source = 'history-bootstrap'` for traceability and re-seed cleanup

## 8. Wipe procedure

**Settings → Data → "Wipe all data"** is destructive and irreversible. It:

1. Clears every Dexie table — events, feedback, domains, cooccurrence, kv (including all model weights and embeddings), stash, workspaces, pins.
2. Clears `chrome.storage.session`.
3. Removes `localStorage['augur:onboarded']` so the welcome dialog reappears.
4. Reloads the dashboard.

After wiping, the model is back to cold-start. Re-seed from history via the same Settings tab if desired.

## 9. Export

**Settings → Data → "Export JSON"** downloads every Dexie table as a single JSON file. Useful for:
- Auditing what Augur has on you
- Migrating to another browser profile
- Backing up before a clean OS reinstall

The export is plain JSON — readable in any text editor.

### Error log

Augur keeps a persistent error ring-buffer (the last 200 entries, each `{ts, context, message, stack}`) in the `kv` table under key `errorLog:v1`. Global service-worker `error` / `unhandledrejection` handlers plus previously-swallowed catch sites feed it. It is **100% local — no network, no reporting**, consistent with the local-first stance above. It only ever leaves the device if the user manually exports **and shares** a debug bundle: the exported bundle includes an `errors.json` file (and an `errors` count in `MANIFEST.json`). Nothing is sent anywhere automatically.

## 10. What Augur is not

- Not an analytics tool. Nothing is reported to anyone.
- Not a sync service. Augur on machine A and Augur on machine B share nothing.
- Not a behavioral fingerprinting tool. The data lives only on the device that generated it.
- Not a sales channel for ad networks. There is no business model, no third-party integration, no monetization.

## See also

- [STORAGE.md](./STORAGE.md) — exact list of stored fields and where each lives
- [ML.md](./ML.md) — what's done with the data once it's stored
- [LICENSE](../LICENSE) — MIT
