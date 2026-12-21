import { useQueries, useQuery } from '@tanstack/react-query';
import { api, type Paginated } from './api';
import { useAuth } from './auth';
import type { Job } from './types';

export type ApprovalKind = 'jobs' | 'claims' | 'leave' | 'advances' | 'cash';

/** Which approval queues this role works on (same abilities the API checks). */
export function useApprovalKinds(): ApprovalKind[] {
  const { can } = useAuth();
  return [
    (can('jobs.approve_cancel') || can('jobs.approve_resume')) && 'jobs',
    can('expenses.manage') && 'claims',
    can('leave.approve') && 'leave',
    can('payroll.manage') && 'advances',
    can('cash.verify') && 'cash',
  ].filter(Boolean) as ApprovalKind[];
}

export const JOB_REQUESTS_KEY = ['job-requests'];

/**
 * Jobs a technician is waiting on: cancel requests, and requests to go back to a job left pending.
 * `resume_requested=1` narrows the list on servers that support it; older servers ignore it,
 * so the requests are also picked out here.
 */
async function fetchJobRequests(): Promise<Job[]> {
  const [cancel, resume] = await Promise.all([
    api.get<Paginated<Job>>('/jobs', { status: 'cancel_requested', sort: 'oldest', per_page: 50 }),
    api.get<Paginated<Job>>('/jobs', { status: 'pending,part_pending', resume_requested: 1, per_page: 50 }),
  ]);
  return [...cancel.data, ...resume.data.filter((j) => j.resume_requested_at && j.needs_resume_approval)];
}

export function useJobRequests(enabled = true) {
  return useQuery({ queryKey: JOB_REQUESTS_KEY, queryFn: fetchJobRequests, refetchInterval: 120_000, enabled });
}

const COUNT: Record<ApprovalKind, { key: unknown[]; fetch: () => Promise<number> }> = {
  jobs: { key: JOB_REQUESTS_KEY, fetch: () => fetchJobRequests().then((r) => r.length) },
  claims: { key: ['expense-claims', 'count'], fetch: () => api.get<Paginated<unknown>>('/expense-claims', { status: 'pending', per_page: 1 }).then((r) => Number(r.meta.pending_count ?? r.meta.total ?? 0)) },
  leave: { key: ['hr-leave', 'count'], fetch: () => api.get<Paginated<unknown>>('/hr/leave-requests', { status: 'pending', per_page: 1 }).then((r) => Number(r.meta.pending ?? r.meta.total ?? 0)) },
  // A request to decide, or an approved one that still has to be paid out.
  advances: { key: ['salary-advances', 'count'], fetch: () => api.get<Paginated<unknown>>('/hr/salary-advances', { status: 'requested,approved', per_page: 1 }).then((r) => Number(r.meta.total ?? 0)) },
  cash: { key: ['cash-closes', 'count'], fetch: () => api.get<Paginated<unknown>>('/accounts/cash-close', { status: 'submitted', per_page: 1 }).then((r) => Number(r.meta.total ?? 0)) },
};

/** Waiting items per queue, for the tab badge and the segment counts. */
export function useApprovalCounts(): Partial<Record<ApprovalKind, number>> & { total: number } {
  const kinds = useApprovalKinds();
  const results = useQueries({
    queries: kinds.map((k) => ({
      // The jobs queue shares its cache with the list, so the count and the list always agree.
      queryKey: k === 'jobs' ? [...COUNT.jobs.key, 'count'] : COUNT[k].key,
      queryFn: COUNT[k].fetch,
      refetchInterval: 120_000,
    })),
  });
  const out: Partial<Record<ApprovalKind, number>> & { total: number } = { total: 0 };
  kinds.forEach((k, i) => {
    const n = results[i]?.data ?? 0;
    out[k] = n;
    out.total += n;
  });
  return out;
}
