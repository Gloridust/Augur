// Everything the next-site model needs to know about the past, kept up to
// date one event at a time from the event log.
//
// The one implementation for live serving, evaluation and tests: step() every
// event in order, ask input() at any moment in between. input() reads the
// state as it stands, so it can only know what happened before.
//
// The numbers must be computed exactly as in training (feat.py / tf.py of the
// pretraining experiment), including what may look odd: at most 64
// candidates in first-seen order, "current site" = the last site opened or
// focused in any tab, a visit counted only when it changes the site.

import type { TabEvent } from '../../shared/types';
import { SwitchDetector } from '../walk';
import { CANDIDATE_FEATURES, HISTORY, MAX_CANDIDATES, VISIT_FEATURES, type NetInput } from './net';

const HOUR = 3600;
const SESSION_GAP = 1800; // s; also the longest a visit can last unseen
const RECENT = 120; // s
const TAU = [1, 6, 24, 72, 336, 1440].map((h) => h * HOUR);
const NEVER = -1e18;
const STOPS = new Set<TabEvent['type']>(['blur', 'window_focus_changed', 'idle_idle', 'idle_locked', 'close']);

// Per-site numbers, one row of STRIDE each.
const LAST = 0; // last seen
const LASTX = 1; // last arrived at
const START = 2; // start of the latest visit
const PREV = 3; // start of the one before
const FIRST = 4;
const DEC = 5; // decayed counts, one per TAU
const DEC_T = 11; // when those were last decayed
const COUNT = 12;
const DAYS = 13;
const LAST_DAY = 14;
const STAY = 15;
const SESSION_STARTS = 16;
const LAST_SWITCH = 17;
const OUT = 18; // visits that left from here
const HOURS = 19;
const WEEKEND = 43;
const STRIDE = 45;

interface Visit {
  d: number;
  t: number;
  end: number;
  hour: number;
  weekend: number;
}

export interface NextSiteInput extends NetInput {
  domains: string[]; // m names, in candidate order
}

const PAIR = 2 ** 24; // from · PAIR + to

function clock(ms: number): { hour: number; weekend: number; day: number } {
  const d = new Date(ms);
  const dow = d.getDay();
  return { hour: d.getHours(), weekend: dow === 0 || dow === 6 ? 1 : 0, day: Math.floor((ms - d.getTimezoneOffset() * 60_000) / 864e5) };
}

export class NextSiteState {
  private names: string[] = [];
  private index = new Map<string, number>();
  private site = new Float64Array(STRIDE * 64);
  private moves = new Map<number, number>();
  private visits: Visit[] = []; // newest last, consecutive pages of a site merged
  private open = false; // the newest visit has not ended yet
  private s = { t0: 0, last: 0, session: 0, cur: -1, prev: -1, day: -1, days: 0, switches: 0, points: 0, firsts: 0 };
  private detector = new SwitchDetector();

  // Share of past prediction points that went to a site never seen before.
  get newSiteRate(): number {
    return (this.s.firsts + 1) / (this.s.points + 5);
  }

  // Plain data for structured clone; load(dump()) continues where it was.
  dump() {
    return {
      v: 1,
      names: this.names,
      site: this.site.slice(0, this.names.length * STRIDE),
      moves: this.moves,
      visits: this.visits,
      open: this.open,
      s: this.s,
      detector: this.detector.dump(),
    };
  }

  static load(d: ReturnType<NextSiteState['dump']>): NextSiteState {
    const st = new NextSiteState();
    st.names = d.names;
    st.index = new Map(d.names.map((n, i) => [n, i]));
    st.site = d.site;
    st.moves = d.moves;
    st.visits = d.visits;
    st.open = d.open;
    st.s = d.s;
    st.detector = new SwitchDetector(d.detector);
    return st;
  }

  // `before` runs when the event is a prediction point, on the state before it.
  step(e: TabEvent, before?: (point: NonNullable<ReturnType<SwitchDetector['step']>>) => void): void {
    const point = this.detector.step(e);
    if (point) before?.(point);
    const arrives = (e.type === 'open' || e.type === 'navigate' || e.type === 'focus') && !!e.domain && !e.domain.startsWith('chrome');
    if (!arrives && !STOPS.has(e.type)) return;
    this.endVisit(e.ts / 1000 - this.s.t0);
    if (!arrives) return;
    if (point) {
      this.s.points += 1;
      if (!this.index.has(e.domain!)) this.s.firsts += 1;
    }
    this.arrive(e.domain!, e.ts);
  }

  private endVisit(t: number): void {
    if (!this.open) return;
    this.open = false;
    const v = this.visits[this.visits.length - 1];
    const o = v.d * STRIDE;
    const since = this.site[o + LASTX]; // the page, not the merged visit
    const end = Math.min(Math.max(t, since), since + SESSION_GAP);
    this.site[o + STAY] += end - since;
    this.site[o + LAST] = Math.max(this.site[o + LAST], end);
    v.end = Math.max(v.end, end);
  }

  private arrive(domain: string, ms: number): void {
    const { hour, weekend, day } = clock(ms);
    const s = this.s;
    if (this.names.length === 0) {
      s.t0 = ms / 1000;
      s.last = s.session = 0;
    }
    const t = Math.max(ms / 1000 - s.t0, s.last);
    let d = this.index.get(domain);
    if (d === undefined) d = this.addSite(domain, t);
    const S = this.site;
    const o = d * STRIDE;
    const newSession = t - s.last > SESSION_GAP;
    if (newSession) s.session = t;
    if (day !== s.day) {
      s.day = day;
      s.days += 1;
    }
    const newest = this.visits[this.visits.length - 1];
    if (!newest || newest.d !== d || newSession) {
      this.visits.push({ d, t, end: t, hour, weekend });
      if (this.visits.length > HISTORY) this.visits.shift();
    }
    if (d !== s.cur) {
      if (s.cur >= 0) {
        const k = s.cur * PAIR + d;
        this.moves.set(k, (this.moves.get(k) ?? 0) + 1);
        S[s.cur * STRIDE + OUT] += 1;
      }
      s.prev = s.cur;
      s.cur = d;
      s.switches += 1;
      S[o + PREV] = S[o + START];
      S[o + START] = t;
      S[o + COUNT] += 1;
      S[o + LAST_SWITCH] = s.switches;
      for (let q = 0; q < TAU.length; q++) S[o + DEC + q] = S[o + DEC + q] * Math.exp((S[o + DEC_T] - t) / TAU[q]) + 1;
      S[o + DEC_T] = t;
      S[o + HOURS + hour] += 1;
      S[o + WEEKEND + weekend] += 1;
      if (newSession) S[o + SESSION_STARTS] += 1;
      if (S[o + LAST_DAY] !== day) {
        S[o + LAST_DAY] = day;
        S[o + DAYS] += 1;
      }
    }
    S[o + LAST] = Math.max(S[o + LAST], t);
    S[o + LASTX] = Math.max(S[o + LASTX], t);
    s.last = t;
    this.open = true;
  }

  private addSite(domain: string, t: number): number {
    const d = this.names.length;
    this.names.push(domain);
    this.index.set(domain, d);
    if ((d + 1) * STRIDE > this.site.length) {
      const grown = new Float64Array(Math.max(this.site.length * 2, (d + 1) * STRIDE));
      grown.set(this.site);
      this.site = grown;
    }
    const o = d * STRIDE;
    this.site[o + LAST] = this.site[o + LASTX] = this.site[o + START] = this.site[o + PREV] = NEVER;
    this.site[o + FIRST] = this.site[o + DEC_T] = t;
    this.site[o + LAST_DAY] = -1;
    return d;
  }

  // What the model reads at `ms`: the recent visits and the candidates — known
  // sites that are not open, not the current one, not seen in the last 2 min.
  input(ms: number, openDomains: Iterable<string>): NextSiteInput {
    const S = this.site;
    const s = this.s;
    const t = Math.max(ms / 1000 - s.t0, s.last);
    const { hour, weekend } = clock(ms);
    const since = t - s.last;
    const newSession = since > SESSION_GAP;
    const { cur, prev } = s;
    const moved = (a: number, b: number) => this.moves.get(a * PAIR + b) ?? 0;
    const skip = new Set<number>([cur]);
    for (const d of openDomains) {
      const i = this.index.get(d);
      if (i !== undefined) skip.add(i);
    }

    const eligible: number[] = [];
    for (let j = 0; j < this.names.length; j++) if (!skip.has(j) && t - S[j * STRIDE + LASTX] > RECENT) eligible.push(j);
    const decayed = (j: number, q: number) => S[j * STRIDE + DEC + q] * Math.exp((S[j * STRIDE + DEC_T] - t) / TAU[q]);
    const rankBy = (value: (j: number) => number) => {
      const v = new Map(eligible.map((j) => [j, value(j)]));
      return new Map([...eligible].sort((a, b) => v.get(b)! - v.get(a)!).map((j, r) => [j, r]));
    };
    const byRecent = rankBy((j) => S[j * STRIDE + LAST]);
    const byOften = rankBy((j) => decayed(j, 4));
    const chosen = eligible
      .filter((j) => byOften.get(j)! < MAX_CANDIDATES * 0.5 || byRecent.get(j)! < MAX_CANDIDATES * 0.35 || (cur >= 0 && moved(cur, j) > 0))
      .slice(0, MAX_CANDIDATES);

    const candidate = new Float32Array(chosen.length * CANDIDATE_FEATURES);
    chosen.forEach((j, c) => {
      const o = j * STRIDE;
      const count = S[o + COUNT];
      const dec = TAU.map((_, q) => decayed(j, q));
      const gap = count > 1 ? (S[o + START] - S[o + FIRST]) / Math.max(1, count - 1) : 30 * 86400;
      const hours = S[o + HOURS + hour] + 0.6 * S[o + HOURS + ((hour + 1) % 24)] + 0.6 * S[o + HOURS + ((hour + 23) % 24)];
      candidate.set(
        [
          Math.log1p((t - S[o + LAST]) / HOUR),
          S[o + PREV] > 0 ? Math.log1p((t - S[o + PREV]) / HOUR) : 9,
          ...dec.map(Math.log1p),
          Math.log1p(count),
          Math.log1p(S[o + DAYS]),
          S[o + DAYS] / Math.max(1, s.days),
          Math.log1p(byRecent.get(j)!),
          Math.log1p(byOften.get(j)!),
          (hours + 0.25) / (count + 2),
          (S[o + WEEKEND + weekend] + 0.5) / (count + 1),
          cur >= 0 ? moved(cur, j) / (S[cur * STRIDE + OUT] + 2) : 0,
          cur >= 0 ? Math.log1p(moved(cur, j)) : 0,
          prev >= 0 ? moved(prev, j) / (S[prev * STRIDE + OUT] + 2) : 0,
          cur >= 0 ? moved(j, cur) / (S[o + OUT] + 2) : 0,
          Math.log((t - S[o + LAST] + 600) / (gap + 600)),
          (S[o + SESSION_STARTS] + 0.1) / (count + 1),
          Math.log1p(S[o + STAY] / Math.max(1, count)),
          Math.log1p(s.switches - S[o + LAST_SWITCH]),
          Math.log1p(dec[0]) - Math.log1p(dec[4]),
          Math.log1p(since),
          Math.log1p(newSession ? 0 : (t - s.session) / 60),
          Math.sin((hour * Math.PI) / 12),
          Math.cos((hour * Math.PI) / 12),
          weekend,
          Math.log1p(this.names.length),
          this.newSiteRate,
          newSession ? 1 : 0,
          cur >= 0 ? Math.log1p(S[cur * STRIDE + OUT]) : 0,
        ],
        c * CANDIDATE_FEATURES,
      );
    });

    const n = this.visits.length;
    const visit = new Float32Array(n * VISIT_FEATURES);
    this.visits.forEach((v, i) => {
      const next = i + 1 < n ? this.visits[i + 1].t : t;
      // The visit still going on ends now, or half an hour after its last page.
      const page = S[v.d * STRIDE + LASTX];
      const end = i + 1 === n && this.open ? Math.max(v.end, Math.min(t, page + SESSION_GAP)) : v.end;
      const apart = Math.abs(((hour - v.hour + 36) % 24) - 12);
      visit.set(
        [
          Math.log1p(Math.max(t - v.t, 0) / 60) / 4,
          Math.log1p(Math.max(next - end, 0) / 60) / 4,
          Math.log1p(Math.max(end - v.t, 0) / 10) / 4,
          Math.sin((v.hour * Math.PI) / 12),
          Math.cos((v.hour * Math.PI) / 12),
          v.weekend,
          apart <= 1 ? 1 : 0,
          next - v.t > SESSION_GAP ? 1 : 0,
          1,
        ],
        i * VISIT_FEATURES,
      );
    });
    return {
      n,
      visitDomain: Int32Array.from(this.visits, (v) => v.d),
      visit,
      m: chosen.length,
      candidateDomain: Int32Array.from(chosen),
      candidate,
      domains: chosen.map((j) => this.names[j]),
    };
  }
}
