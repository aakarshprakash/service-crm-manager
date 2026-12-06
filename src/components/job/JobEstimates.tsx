import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api, type Paginated } from '@/lib/api';
import { date, money } from '@/lib/format';
import type { Estimate, Job } from '@/lib/types';
import { Text } from '@/components/Text';
import { Badge, Button, Card, Muted } from '@/components/ui';
import { colors } from '@/components/theme';

/** What the office sees: an open estimate past its last valid day reads as expired. */
export const estimateState = (e: Pick<Estimate, 'status' | 'is_expired'>) => (e.is_expired ? 'expired' : e.status);

/** The job's estimates, and New estimate while the job is open. */
export function JobEstimates({ job, canCreate }: { job: Job; canCreate: boolean }) {
  const q = useQuery({
    queryKey: ['estimates', { job: job.id }],
    queryFn: () => api.get<Paginated<Estimate>>('/estimates', { job_id: job.id, per_page: 50 }),
  });
  const list = q.data?.data ?? [];
  if (!list.length && !canCreate) return null;
  return (
    <Card title={`Estimates${list.length ? ` (${list.length})` : ''}`} right={canCreate ? <Button title="New estimate" icon="add" size="sm" variant="ghost" onPress={() => router.push({ pathname: '/estimate/form', params: { job: String(job.id) } })} /> : undefined}>
      {q.isLoading ? (
        <Muted>Loading…</Muted>
      ) : !list.length ? (
        <Muted>No estimates yet. Make one to quote the customer for a repair or a part, and share it as a PDF.</Muted>
      ) : (
        <View style={{ gap: 12 }}>
          {list.map((e, i) => (
            <Pressable key={e.id} onPress={() => router.push(`/estimate/${e.id}`)} style={{ gap: 2, paddingTop: i ? 12 : 0, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ fontWeight: '700', color: colors.brand, flex: 1 }}>{e.estimate_number} ›</Text>
                <Badge text={estimateState(e)} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Muted style={{ fontSize: 12, flex: 1 }} >
                  {date(e.estimate_date)}
                  {e.subject ? ` · ${e.subject}` : ''}
                </Muted>
                <Text style={{ fontWeight: '600', color: colors.text }}>{money(e.total_amount)}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </Card>
  );
}
