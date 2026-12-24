// The model says WHICH period a question is about; code does the calendar.
import i18next from 'i18next';
import type { Args } from './tool';

const PERIODS = ['any', 'today', 'yesterday', 'day_before_yesterday', 'n_days_ago', 'this_week', 'last_week', 'this_month', 'last_month', 'last_n_days', 'last_n_hours', 'dates'] as const;

export const PERIOD_PROPERTIES = {
  period: { type: 'string', enum: PERIODS },
  n: { type: 'integer', minimum: 0, maximum: 400 },
  from: { type: 'string', maxLength: 10 },
  to: { type: 'string', maxLength: 10 },
};

export const PERIOD_GUIDE = `period: the time the message is about.
- any: it names no time
- today, yesterday (昨天), day_before_yesterday (前天)
- n_days_ago: one single day further back; needs n
- this_week (这周), last_week (上周), this_month (这个月), last_month (上个月)
- last_n_days: a stretch of days up to today (最近两周, past 10 days); needs n
- last_n_hours: the past hour or hours (过去一小时, last 3 hours); needs n
- dates: a named month, date or range (10 月, 3 May); needs from and to as YYYY-MM-DD, the most recent ones not in the future
n, from, to: leave them out unless the period needs them.`;

export interface Range {
  start: number;
  end: number;
}

const midnight = (y: number, m: number, d: number) => new Date(y, m, d).getTime();

function parseDay(s: unknown): Date | null {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s ?? ''));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

// null = no particular time. Weeks start on Monday. `end` is exclusive.
export function resolvePeriod(args: Args, now = Date.now()): Range | null {
  const d = new Date(now);
  const [y, m, day] = [d.getFullYear(), d.getMonth(), d.getDate()];
  const monday = day - ((d.getDay() + 6) % 7);
  const n = Math.max(1, Math.round(Number(args.n) || 1));
  switch (args.period) {
    case 'today':
      return { start: midnight(y, m, day), end: now };
    case 'yesterday':
      return { start: midnight(y, m, day - 1), end: midnight(y, m, day) };
    case 'day_before_yesterday':
      return { start: midnight(y, m, day - 2), end: midnight(y, m, day - 1) };
    case 'n_days_ago':
      return { start: midnight(y, m, day - n), end: midnight(y, m, day - n + 1) };
    case 'this_week':
      return { start: midnight(y, m, monday), end: now };
    case 'last_week':
      return { start: midnight(y, m, monday - 7), end: midnight(y, m, monday) };
    case 'this_month':
      return { start: midnight(y, m, 1), end: now };
    case 'last_month':
      return { start: midnight(y, m - 1, 1), end: midnight(y, m, 1) };
    case 'last_n_days':
      return { start: midnight(y, m, day - n + 1), end: now };
    case 'last_n_hours':
      return { start: now - n * 3_600_000, end: now };
    case 'dates': {
      const from = parseDay(args.from);
      const to = parseDay(args.to) ?? from;
      if (!from || !to || from.getTime() > now) return null;
      const end = midnight(to.getFullYear(), to.getMonth(), to.getDate() + 1);
      return end > from.getTime() ? { start: from.getTime(), end: Math.min(end, now) } : null;
    }
    default:
      return null;
  }
}

export const isoDay = (ts: number) => new Date(ts).toLocaleDateString('sv');

// What a period is fairly compared with: this week so far against the same
// days of last week, not against the five days before Monday.
export function periodBefore(args: Args, r: Range): Range & { name: string } {
  const start = new Date(r.start);
  switch (args.period) {
    case 'this_week':
    case 'last_week': {
      const back = (ts: number) => new Date(ts).setDate(new Date(ts).getDate() - 7);
      return { start: back(r.start), end: back(r.end), name: args.period === 'this_week' ? 'The same days of last week' : 'The week before' };
    }
    case 'this_month':
    case 'last_month': {
      const from = midnight(start.getFullYear(), start.getMonth() - 1, 1);
      const whole = args.period === 'last_month';
      return { start: from, end: whole ? r.start : Math.min(r.start, from + (r.end - r.start)), name: whole ? 'The month before' : 'The same days of last month' };
    }
    default:
      return { start: r.start - (r.end - r.start), end: r.start, name: 'The same length of time just before' };
  }
}

// In the user's language, so the model can copy them as they are.
const dates = () => new Intl.DateTimeFormat(i18next.language || 'en', { dateStyle: 'long' });
export const dayText = (ts: number) => dates().format(ts);
export const rangeText = (r: Range) => dates().formatRange(r.start, r.end - 1);
