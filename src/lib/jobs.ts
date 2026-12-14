import type { CustomerProduct, Job, JobPart } from './types';

export const CALL_TYPE: Record<string, string> = { crm_call: 'CRM call', walk_in: 'Walk-in', referral: 'Referral', portal: 'Customer portal' };

export const isClosed = (job: Pick<Job, 'status'>) => job.status === 'completed' || job.status === 'cancelled';

/** Brand and model of the job's unit, e.g. "Lloyd GLS18I5FWBEV" (blank when neither is on record). */
export function brandModel(unit: CustomerProduct | null | undefined): string {
  if (!unit) return '';
  return [unit.brand?.name ?? unit.product?.brand?.name, unit.model_no ?? unit.product?.model_name].filter(Boolean).join(' ');
}

export type AgeBand = { from: number; label: string; color: string; tone: string };

/** How old an unfinished job is getting, oldest first, from the days set in Settings (as on the web). */
export function ageBands(days: { warning: number; old: number; critical: number } = { warning: 3, old: 7, critical: 14 }): AgeBand[] {
  const range = (from: number, next: number) => (next - 1 === from ? `${from} days` : `${from}–${next - 1} days`);
  return [
    { from: days.critical, label: `${days.critical}+ days`, color: '#EF4444', tone: 'red' },
    { from: days.old, label: range(days.old, days.critical), color: '#F97316', tone: 'orange' },
    { from: days.warning, label: range(days.warning, days.old), color: '#F59E0B', tone: 'amber' },
  ];
}

/** Closed jobs' clocks have stopped, so they're never highlighted. */
export function ageBand(job: Pick<Job, 'status' | 'call_age_days'>, bands: AgeBand[]): AgeBand | undefined {
  if (isClosed(job)) return undefined;
  return bands.find((b) => (job.call_age_days ?? 0) >= b.from);
}

/**
 * A completed job's feedback is collected once a staff member has marked it or the customer rated it on the portal.
 * A code the technician typed on site isn't enough. Matches the server's "Feedback pending" filter.
 */
export const isFeedbackCollected = (job: Pick<Job, 'feedback_taken_by' | 'review'>) => !!job.feedback_taken_by || !!job.review;

/** Where the parts of a part-pending job stand, from the list's counts. */
export function partOrderState(job: Job): { label: string; tone: string } | null {
  if (job.status !== 'part_pending' || job.parts_count === undefined) return null;
  if (!job.parts_count || job.parts_to_order_count) return { label: 'Part not ordered', tone: 'red' };
  if (job.parts_waiting_count) return { label: 'Part ordered', tone: 'amber' };
  return { label: 'Parts arrived', tone: 'green' };
}

export const PART_STATUS: Record<JobPart['status'], { label: string; tone: string }> = {
  to_order: { label: 'To order', tone: 'red' },
  ordered: { label: 'Ordered', tone: 'amber' },
  reordered: { label: 'Re-ordered', tone: 'orange' },
  partly_received: { label: 'Partly arrived', tone: 'sky' },
  received: { label: 'Arrived', tone: 'green' },
  returned: { label: 'Returned', tone: 'grey' },
  cancelled: { label: 'Cancelled', tone: 'violet' },
};

/** Returned and cancelled parts aren't coming: the job doesn't wait for them. Same rule as the server. */
export const isClosedPart = (p: JobPart) => p.status === 'returned' || p.status === 'cancelled';

export const PART_COVERAGE: Record<NonNullable<JobPart['coverage']>, string> = { warranty: 'Warranty', non_warranty: 'Not warranty' };

export const WARRANTY_TYPE: Record<string, string> = { in_warranty: 'In warranty', extended: 'Extended warranty', amc: 'AMC', out_of_warranty: 'Out of warranty' };

/** "Under warranty till 12 Mar 2027", "AMC", or null for a unit out of cover. */
export function warrantyText(unit: CustomerProduct | null | undefined, fmt: (d: string) => string): string | null {
  if (!unit?.under_warranty) return null;
  const kind = unit.warranty_type === 'amc' ? 'AMC' : unit.warranty_type === 'extended' ? 'Extended warranty' : 'Under warranty';
  return unit.warranty_expiry ? `${kind} till ${fmt(unit.warranty_expiry)}` : kind;
}
