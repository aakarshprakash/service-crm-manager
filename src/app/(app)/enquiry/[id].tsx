import { useState } from 'react';
import { Alert, Linking, Pressable, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { money, relative } from '@/lib/format';
import { callBackIn, ENQUIRY_STATUS, followUp, isOpenEnquiry, SOURCES, type Enquiry } from '@/lib/enquiries';
import { Text } from '@/components/Text';
import { Badge, Button, Card, ErrorView, Field, Input, Loading, Muted, Row, Screen, Sheet } from '@/components/ui';
import { Chip, DateTimeField } from '@/components/pickers';
import { EnquirySheet } from '@/components/EnquirySheet';
import { toast } from '@/components/toast';
import { colors, radius } from '@/components/theme';

/** One enquiry: who asked and what for, what was said so far, and turning it into a job or an estimate. */
export default function EnquiryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { can } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['enquiry', id], queryFn: () => api.get<Envelope<Enquiry>>(`/enquiries/${id}`).then((r) => r.data) });
  const [sheet, setSheet] = useState<'edit' | 'lost' | 'converted' | null>(null);
  const [opening, setOpening] = useState<'job' | 'estimate' | null>(null);
  const keys = [['enquiry', id], ['enquiries']];
  const reopen = useApiMutation(() => api.post(`/enquiries/${id}/status`, { status: 'reopen' }), { invalidate: keys });
  const del = useApiMutation(() => api.delete(`/enquiries/${id}`), {
    onSuccess: () => {
      router.back();
      qc.invalidateQueries({ queryKey: ['enquiries'] });
    },
  });
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorView error={q.error} onRetry={q.refetch} />;
  const e = q.data;
  const manage = can('enquiries.manage');
  const open = isOpenEnquiry(e);
  const next = followUp(e);

  // The job or estimate opens with the customer chosen: found by phone, or added from the enquiry.
  const goTo = async (kind: 'job' | 'estimate') => {
    setOpening(kind);
    try {
      const c = await api.post<Envelope<{ id: number }>>(`/enquiries/${e.id}/customer`);
      if (kind === 'job') router.push({ pathname: '/job/new', params: { customer_id: String(c.data.id), enquiry_id: String(e.id) } });
      else router.push({ pathname: '/estimate/form', params: { customer: String(c.data.id), enquiry: String(e.id) } });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setOpening(null);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: e.enquiry_number }} />
      <Screen refreshing={q.isRefetching} onRefresh={q.refetch}>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ flex: 1, fontSize: 18, fontWeight: '700', color: colors.text }}>{e.name}</Text>
            <Badge raw text={ENQUIRY_STATUS[e.status].text} tone={ENQUIRY_STATUS[e.status].tone} />
          </View>
          <Muted>
            {e.type === 'sales' ? 'Wants to buy' : 'Needs a service'} · {SOURCES.find((s) => s.value === e.source)?.label ?? e.source} · {relative(e.created_at)}
          </Muted>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Button title={e.phone} icon="call-outline" variant="secondary" size="sm" style={{ flex: 1 }} onPress={() => Linking.openURL(`tel:${e.phone}`)} />
            <Button title="WhatsApp" icon="logo-whatsapp" variant="secondary" size="sm" style={{ flex: 1 }} onPress={() => Linking.openURL(`https://wa.me/${e.phone.replace(/\D/g, '').replace(/^(\d{10})$/, '91$1')}`)} />
          </View>
          {next && (
            <View style={{ marginTop: 12, padding: 12, borderRadius: radius.sm, backgroundColor: next.late ? colors.redSoft : colors.amberSoft }}>
              <Text style={{ fontWeight: '700', color: next.late ? colors.red : colors.amber }}>{next.text}</Text>
            </View>
          )}
          {e.status === 'lost' && !!e.lost_reason && <Text style={{ marginTop: 10, color: colors.text }}>Lost: {e.lost_reason}</Text>}
          {!!e.job && <Button title={`Open job ${e.job.crm_call_id}`} icon="construct-outline" variant="secondary" size="sm" style={{ marginTop: 10 }} onPress={() => router.push(`/job/${e.job!.id}`)} />}
          {!!e.estimate && can('estimates.view') && <Button title={`Open estimate ${e.estimate.estimate_number}`} icon="document-text-outline" variant="secondary" size="sm" style={{ marginTop: 10 }} onPress={() => router.push(`/estimate/${e.estimate!.id}`)} />}
        </Card>

        {manage && open && (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {can('jobs.manage') && <Button title="Book a job" icon="construct-outline" variant={e.type === 'service' ? 'primary' : 'secondary'} loading={opening === 'job'} style={{ flex: 1 }} onPress={() => goTo('job')} />}
            {can('estimates.manage') && <Button title="Estimate" icon="document-text-outline" variant={e.type === 'sales' ? 'primary' : 'secondary'} loading={opening === 'estimate'} style={{ flex: 1 }} onPress={() => goTo('estimate')} />}
          </View>
        )}

        <Card title="What they asked about">
          {!!(e.brand || e.product) && <Row k="Product" v={[e.brand?.name, e.product].filter(Boolean).join(' ')} />}
          {!!e.expected_value && <Row k="Could be worth" v={money(e.expected_value)} />}
          <Row k="Following up" v={e.assignee?.name ?? 'Anyone'} />
          {!!(e.address || e.city) && <Row k="Address" v={[e.address, e.city, e.pincode].filter(Boolean).join(', ')} />}
          {!!e.details && <Text style={{ color: colors.text, marginTop: 8 }}>{e.details}</Text>}
          {!!e.customer && (
            <Pressable onPress={() => router.push(`/customer/${e.customer!.id}`)} hitSlop={6} accessibilityRole="link" style={{ marginTop: 8 }}>
              <Text style={{ color: colors.brand, fontWeight: '600' }}>Open customer {e.customer.name}</Text>
            </Pressable>
          )}
        </Card>

        {manage && open && <FollowUpForm e={e} />}

        <Card title="What was said so far" padded={false}>
          {e.notes?.length ? (
            e.notes.map((n, i) => (
              <View key={n.id} style={{ paddingHorizontal: 16, paddingVertical: 11, gap: 2, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                <Text style={{ color: n.kind === 'status' ? colors.muted : colors.text }}>{n.note}</Text>
                <Muted style={{ fontSize: 12 }}>
                  {n.user?.name ?? 'System'} · {relative(n.created_at)}
                </Muted>
              </View>
            ))
          ) : (
            <Muted style={{ padding: 16, paddingTop: 0 }}>Nothing yet.</Muted>
          )}
        </Card>

        {manage && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button title="Edit" icon="create-outline" variant="secondary" size="sm" onPress={() => setSheet('edit')} />
            {open ? (
              <>
                <Button title="Converted" icon="checkmark" variant="secondary" size="sm" onPress={() => setSheet('converted')} />
                <Button title="Lost" icon="close" variant="secondary" size="sm" onPress={() => setSheet('lost')} />
              </>
            ) : (
              <Button title="Open again" icon="refresh" variant="secondary" size="sm" loading={reopen.isPending} onPress={() => reopen.mutate(undefined)} />
            )}
            <Button
              title="Delete"
              icon="trash-outline"
              variant="secondary"
              size="sm"
              loading={del.isPending}
              onPress={() =>
                Alert.alert('Delete this enquiry?', 'What was said is deleted too. To keep it on record, mark it lost instead.', [
                  { text: 'Keep', style: 'cancel' },
                  { text: 'Delete', style: 'destructive', onPress: () => del.mutate(undefined) },
                ])
              }
            />
          </View>
        )}
      </Screen>
      {sheet === 'edit' && <EnquirySheet enquiry={e} onClose={() => setSheet(null)} />}
      {(sheet === 'lost' || sheet === 'converted') && <CloseSheet e={e} status={sheet} onClose={() => setSheet(null)} />}
    </>
  );
}

/** What was said on the call, and when to call again. */
function FollowUpForm({ e }: { e: Enquiry }) {
  const [note, setNote] = useState('');
  const [next, setNext] = useState<Date | null>(() => callBackIn(1));
  const m = useApiMutation(() => api.post(`/enquiries/${e.id}/notes`, { note: note.trim(), follow_up_at: next?.toISOString() ?? null }), {
    invalidate: [['enquiry', String(e.id)], ['enquiries']],
    toastValidation: false,
    onSuccess: () => setNote(''),
  });
  return (
    <Card title="Called them?">
      <View style={{ gap: 12 }}>
        <Field label="What was said" required error={fieldError(m.error, 'note')}>
          <Input value={note} onChangeText={setNote} multiline maxLength={1000} placeholder="e.g. Wants a visit on Saturday morning" />
        </Field>
        <DateTimeField label="Call again on" value={next} onChange={setNext} allowClear error={fieldError(m.error, 'follow_up_at')} />
        <Button title="Save" loading={m.isPending} disabled={!note.trim()} onPress={() => m.mutate(undefined)} />
      </View>
    </Card>
  );
}

const REASONS = ['Price too high', 'Bought elsewhere', 'Not reachable', 'No longer needed'];

function CloseSheet({ e, status, onClose }: { e: Enquiry; status: 'lost' | 'converted'; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const lost = status === 'lost';
  const m = useApiMutation(() => api.post(`/enquiries/${e.id}/status`, { status, reason: reason.trim() || null }), { invalidate: [['enquiry', String(e.id)], ['enquiries']], toastValidation: false, onSuccess: onClose });
  return (
    <Sheet open onClose={onClose} title={lost ? 'Mark as lost?' : 'Mark as converted?'} footer={<Button title={lost ? 'Mark lost' : 'Mark converted'} variant={lost ? 'danger' : 'success'} loading={m.isPending} disabled={lost && !reason.trim()} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Muted>{lost ? 'Say why, so you can see later why customers went elsewhere.' : 'Use this when it became business some other way, e.g. a sale at the counter. Booking a job converts it by itself.'}</Muted>
      {lost && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {REASONS.map((r) => (
            <Chip key={r} label={r} on={reason === r} onPress={() => setReason(r)} />
          ))}
        </View>
      )}
      <Field label={lost ? 'Reason' : 'Note'} required={lost} error={fieldError(m.error, 'reason') ?? fieldError(m.error, 'status')}>
        <Input value={reason} onChangeText={setReason} multiline maxLength={300} />
      </Field>
    </Sheet>
  );
}
