import { date, today } from './format';

/** Periods the Accounts screens offer, as the web's period filter does. */
export type PeriodKey = 'today' | 'month' | 'last_month' | 'days30' | 'fy';

export const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'month', label: 'This month' },
  { key: 'last_month', label: 'Last month' },
  { key: 'days30', label: 'Last 30 days' },
  { key: 'fy', label: 'This financial year' },
];

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/** "2026-12-05" moved by `days`, without the phone's timezone getting in the way. */
export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  return iso(new Date(Date.UTC(y, m - 1, d + days)));
}

/** From and to (YYYY-MM-DD, the company's days) for a period, ending today. */
export function periodRange(key: PeriodKey, base = today()): { from: string; to: string } {
  const [y, m] = base.split('-').map(Number) as [number, number];
  switch (key) {
    case 'today':
      return { from: base, to: base };
    case 'month':
      return { from: `${y}-${pad(m)}-01`, to: base };
    case 'last_month':
      return { from: iso(new Date(Date.UTC(y, m - 2, 1))), to: iso(new Date(Date.UTC(y, m - 1, 0))) };
    case 'days30':
      return { from: addDays(base, -29), to: base };
    case 'fy': {
      // Indian financial year: 1 April to 31 March.
      const start = m >= 4 ? y : y - 1;
      return { from: `${start}-04-01`, to: base };
    }
  }
}

/** "01 Dec 2026 – 05 Dec 2026", or one date. */
export function rangeText(r: { from: string; to: string }): string {
  return r.from === r.to ? date(r.from) : `${date(r.from)} – ${date(r.to)}`;
}

/** Day-book stamps come already in the company's timezone ("2026-10-01 14:05"): format them without converting. */
export function localStamp(at: string, withTime = true): string {
  const [d, t] = at.split(' ');
  const day = date(d);
  if (!withTime || !t) return day;
  const [h, min] = t.split(':').map(Number) as [number, number];
  // Expenses and other income carry a date only; the books send those as midnight.
  if (h === 0 && min === 0) return day;
  return `${day}, ${((h + 11) % 12) + 1}:${pad(min)} ${h < 12 ? 'am' : 'pm'}`;
}

/** "12% more than last month", or nothing when last month had nothing to compare with. */
export function change(cur: number, prev: number): string | undefined {
  if (!prev) return undefined;
  const pct = Math.round(((cur - prev) / Math.abs(prev)) * 100);
  return pct === 0 ? 'Same as last month' : `${Math.abs(pct)}% ${pct > 0 ? 'more' : 'less'} than last month`;
}

export const BOOK_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'bank_transfer', label: 'Bank' },
] as const;
