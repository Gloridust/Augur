// Deleting browsing history the user asked to be rid of.
//
// Chrome's history is one copy. Augur keeps its own: the event log has every
// URL and title, and what was learned from it has site names and addresses
// all through it (suggestions show them again). A page deleted from Chrome
// only would keep turning up here, so both go together, Chrome first: if
// that fails, nothing has changed anywhere.
//
// Saved things (pins, stash, workspaces) are not history and stay.
import { invalidateAfterExternalWrite } from '../ml/data-ops';
import { rebuildFromEvents } from '../ml/aggregate';
import { relearnDomainText } from '../ml/domaintext';
import { flushAll } from '../ml/flush';
import { loadBandit, loadEmbedding, loadTransition, saveBandit, saveEmbedding, saveTransition } from '../ml/persistence';
import { rebuildSequenceMemory } from '../ml/rf-train';
import { relearnUrlPrefixes } from '../ml/urlprefix';
import { db, extractDomain, pageKey } from '../shared/db';
import { FORGOTTEN_KEY, type Forget } from '../shared/types';
import { dropFromFocusHistory } from './focushistory';
import { getStateMap, setTabState } from './state';

const ALL = 100_000;

export async function forget(what: Forget): Promise<{ pages: number; events: number }> {
  const pages = await forgetInChrome(what);
  const events = await forgetInAugur(what);
  // Every open dashboard may be showing some of it.
  await chrome.storage.session.set({ [FORGOTTEN_KEY]: Date.now() });
  return { pages, events };
}

async function forgetInChrome({ pages, sites, start, end }: Forget): Promise<number> {
  if (pages) {
    await Promise.all(pages.map(({ url }) => chrome.history.deleteUrl({ url })));
    return pages.length;
  }
  const items = await chrome.history.search({ text: '', startTime: start ?? 0, ...(end !== undefined && { endTime: end }), maxResults: ALL });
  if (!sites) {
    await chrome.history.deleteRange({ startTime: start ?? 0, endTime: end ?? Date.now() });
    return items.length;
  }
  const urls = items.map((h) => h.url!).filter((url) => sites.includes(extractDomain(url)));
  await Promise.all(
    urls.map(async (url) => {
      if (start === undefined && end === undefined) return chrome.history.deleteUrl({ url });
      // Only the visits inside the period. Chrome deletes by page or by
      // time, so each visit goes as the microsecond it happened in: any wider
      // takes other sites' visits along when tabs load together. Times are
      // rounded on the way, so look again, and widen a little if it is there.
      for (const width of [0.001, 0.003, 0.01]) {
        const inside = (await chrome.history.getVisits({ url })).filter((v) => v.visitTime !== undefined && within(v.visitTime, start, end));
        if (inside.length === 0) return;
        for (const { visitTime } of inside) {
          await chrome.history.deleteRange({ startTime: visitTime! - (width - 0.001) / 2, endTime: visitTime! + (width + 0.001) / 2 });
        }
      }
    }),
  );
  return urls.length;
}

const within = (ts: number, start = 0, end = Infinity) => ts >= start && ts < end;

async function forgetInAugur({ pages, sites, start, end }: Forget): Promise<number> {
  await flushAll(); // so that what is pending is in the tables, and goes too
  const urls = new Set(pages?.map((p) => p.url));
  // A page is logged under addresses Chrome never kept, and just after a
  // jump under the next page's address, still with its own title.
  const keys = new Set(pages?.map((p) => pageKey(p.url, p.title)).filter(Boolean));
  const hit = (x: { ts: number; url?: string; domain?: string; title?: string }): boolean =>
    pages
      ? urls.has(x.url ?? '') || keys.has(pageKey(x.domain, x.title))
      : within(x.ts, start, end) && (!sites || sites.includes(x.domain ?? ''));

  const events = await db.events.orderBy('ts').toArray();
  const left = events.filter((e) => !hit(e));
  const gone = events.filter(hit);
  const known = new Set(left.map((e) => e.domain));
  const touched = new Set([...gone.map((e) => e.domain ?? ''), ...(sites ?? []), ...(pages ?? []).map((p) => extractDomain(p.url))]);
  touched.delete('');
  // Sites nothing is left of. The rest keep what was learned about the site
  // and lose the page.
  const strangers = new Set([...touched].filter((d) => !known.has(d)));

  await db.events.bulkDelete(gone.map((e) => e.id!));
  for (const e of left) {
    if (e.domains?.some((d) => strangers.has(d))) {
      await db.events.update(e.id!, { domains: e.domains.filter((d) => !strangers.has(d)) });
    }
  }
  await db.feedback.filter((f) => hit(f) || strangers.has(f.domain ?? '')).delete();

  await rebuildFromEvents();
  await relearnUrlPrefixes(touched, left);
  await relearnDomainText(touched, left);
  if (strangers.size > 0) {
    const [embedding, transition] = [await loadEmbedding(), await loadTransition()];
    embedding.forget(strangers);
    transition.forget(strangers);
    await saveEmbedding(embedding);
    await saveTransition(transition);
    for (const kind of ['cleanup', 'recommend'] as const) {
      const bandit = await loadBandit(kind);
      bandit.forget(strangers);
      await saveBandit(kind, bandit);
    }
    await rebuildSequenceMemory();
    await dropFromFocusHistory(strangers);
  }
  invalidateAfterExternalWrite();

  // A tab still showing the page would log it once more on closing. Without
  // an address it logs nothing until it goes somewhere new.
  for (const s of Object.values(await getStateMap())) {
    if (hit({ ...s, ts: s.lastFocusedAt ?? s.openedAt })) await setTabState({ ...s, url: '', domain: '', title: undefined });
  }
  return gone.length;
}
