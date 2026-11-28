import { useQuery, type QueryClient } from '@tanstack/react-query';
import { api, ApiError, type Envelope } from './api';
import { getPosition, tryPosition, type Position } from './location';
import type { PunchRules, PunchState } from './types';

export const PUNCH_KEY = ['my-punch'];

/** On duty or not, since when, and where this user may punch in. */
export function usePunchState(enabled: boolean) {
  return useQuery({
    queryKey: PUNCH_KEY,
    queryFn: () => api.get<Envelope<PunchState>>('/my/punch').then((r) => r.data),
    refetchInterval: 120_000,
    enabled,
  });
}

/** Location is only needed when the company checks where people punch from. */
function locationNeeded(rules: PunchRules | undefined): boolean {
  return !!rules && ((rules.geofence !== 'off' && !!rules.branch) || rules.require_location);
}

/**
 * Punch in or out (same endpoint as the web and the Technician app). The server decides whether
 * the punch is inside the branch geofence and refuses it when the company blocks punches from outside.
 * Returns the server's message ("Punched in.", late by…, or how far from the office it was).
 */
export async function punch(type: 'in' | 'out', rules: PunchRules | undefined, qc: QueryClient, refreshUser: () => Promise<unknown>): Promise<{ message: string; outside: boolean }> {
  let pos: Position | null = null;
  let noFix: string | null = null;
  if (locationNeeded(rules)) {
    // A cold GPS fix can take 15-20 s when the phone has no recent location and no Wi-Fi / network fix.
    pos = await getPosition(20000).catch((e: Error) => {
      noFix = e.message;
      return null;
    });
  } else {
    // Saved with the punch when the phone has it quickly; never holds the punch up.
    pos = await tryPosition(3000);
  }
  const res = await api
    .post<Envelope<{ within_fence: boolean | null }> & { message?: string }>('/punch', { type, source: 'mobile', ...(pos ?? {}) })
    .catch((e) => {
      // The server can only say "turn on GPS". The phone knows why: permission, switched off, or no fix yet.
      if (noFix && e instanceof ApiError && e.field('location')) throw new ApiError(e.status, noFix, { location: [noFix] });
      throw e;
    });
  qc.invalidateQueries({ queryKey: PUNCH_KEY });
  qc.invalidateQueries({ queryKey: ['dashboard'] });
  void refreshUser().catch(() => {});
  const outside = res.data.within_fence === false;
  return { message: res.message ?? (outside ? 'Punch recorded outside the office area.' : type === 'in' ? 'Punched in.' : 'Punched out.'), outside };
}

/** One sentence telling the user where they can punch in, plus their shift when they have one. */
export function punchRuleText(rules: PunchRules | undefined): string {
  const shift = rules?.shift ? ` Shift ${rules.shift.start.slice(0, 5)}–${rules.shift.end.slice(0, 5)}.` : '';
  if (!rules || rules.geofence === 'off' || !rules.branch) return `You can punch in from anywhere.${shift}`;
  const where = `within ${rules.branch.radius} m of ${rules.branch.name}`;
  return rules.geofence === 'enforce'
    ? `Punch in ${where}. Punches from anywhere else are refused.${shift}`
    : `Punch in ${where}. Punches from elsewhere still count but are flagged.${shift}`;
}
