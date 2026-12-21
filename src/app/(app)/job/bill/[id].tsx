import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import type { Job } from '@/lib/types';
import { ErrorView, Loading } from '@/components/ui';
import { BillForm } from '@/components/billing/BillForm';

/** Bill a job from the office (the technician closed it without charges, or forgot to record the bill). */
export default function JobBill() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({ queryKey: ['job', id], queryFn: () => api.get<Envelope<Job>>(`/jobs/${id}`).then((r) => r.data) });
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorView error={q.error} onRetry={q.refetch} />;
  return <BillForm job={q.data} />;
}
