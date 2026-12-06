import { useState } from 'react';
import { Alert, Linking, Share, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, openPdf, type Envelope } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { date, dateTime, money, qty } from '@/lib/format';
import type { Estimate, EstimateStatus } from '@/lib/types';
import { Text } from '@/components/Text';
import { Badge, Button, Card, ErrorView, Field, Input, Loading, Muted, Row, Screen, Sheet } from '@/components/ui';
import { estimateState } from '@/components/job/JobEstimates';
import { toast } from '@/components/toast';
import { colors, radius } from '@/components/theme';

/** India numbers get the country code; anything else is passed through as typed. */
const waNumber = (phone?: string | null) => {
  const d = (phone ?? '').replace(/\D/g, '');
  return d.length === 10 ? `91${d}` : d;
};

/** The message sent with the estimate: its summary and the link to its PDF. */
function shareText(e: Estimate, company?: string) {
  return [
    `Hello ${e.customer?.name ?? ''},`.replace(' ,', ','),
    `Here is your estimate ${e.estimate_number}${e.subject ? ` for ${e.subject}` : ''}${company ? ` from ${company}` : ''}.`,
    `Total: ${money(e.total_amount)}${e.is_gst && !e.prices_include_gst ? ' including GST' : ''}${e.valid_until ? ` (valid until ${date(e.valid_until)})` : ''}`,
    e.share_url ? `View or download: ${e.share_url}` : null,
    'Please reply to approve it or if you have any questions.',
  ]
    .filter(Boolean)
    .join('\n');
}

const gstLabel = (e: Estimate) => (!e.is_gst ? 'No GST' : e.prices_include_gst ? 'GST inclusive' : 'GST exclusive');

export default function EstimateView() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { can, user } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['estimate', id], queryFn: () => api.get<Envelope<Estimate>>(`/estimates/${id}`).then((r) => r.data) });
  const [deciding, setDeciding] = useState<EstimateStatus | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const e = q.data;
  const keys = [['estimate', id], ['estimates']];
  const sent = useApiMutation(() => api.post(`/estimates/${id}/status`, { status: 'sent' }), { invalidate: keys });
  const copy = useApiMutation(() => api.post<Envelope<Estimate> & { message?: string }>(`/estimates/${id}/duplicate`), {
    invalidate: [['estimates']],
    onSuccess: (r) => router.replace(`/estimate/${r.data.id}`),
  });
  const remove = useApiMutation(() => api.delete(`/estimates/${id}`), {
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['estimates'] });
      router.back();
    },
  });

  if (q.isLoading) return <Loading />;
  if (!e) return <ErrorView error={q.error} onRetry={q.refetch} />;

  const manage = can('estimates.manage');
  const open = e.status === 'draft' || e.status === 'sent';
  const company = user?.tenant?.name;
  const pdf = async () => {
    setPdfBusy(true);
    try {
      await openPdf(`/estimates/${e.id}/pdf`, `${e.estimate_number}.pdf`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setPdfBusy(false);
    }
  };
  // Sharing the link counts as sending it: a draft is marked sent, as the web does from WhatsApp.
  const markSent = () => manage && e.status === 'draft' && sent.mutate(undefined);
  const whatsApp = () => {
    Linking.openURL(`https://wa.me/${waNumber(e.customer?.phone)}?text=${encodeURIComponent(shareText(e, company))}`).catch(() => toast.error('WhatsApp could not be opened.'));
    markSent();
  };
  const share = async () => {
    const r = await Share.share({ message: shareText(e, company) });
    if (r.action === Share.sharedAction) markSent();
  };

  return (
    <>
      <Stack.Screen options={{ title: e.estimate_number }} />
      <Screen refreshing={q.isRefetching} onRefresh={q.refetch}>
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            <Badge text={estimateState(e)} />
            <Badge text={gstLabel(e)} tone="grey" raw />
          </View>
          <Muted>
            {date(e.estimate_date)}
            {e.valid_until ? ` · valid until ${date(e.valid_until)}` : ''}
            {e.creator ? ` · by ${e.creator.name}` : ''}
          </Muted>
          {e.decided_at && (
            <Muted>
              {e.status === 'approved' ? 'Approved' : e.status === 'rejected' ? 'Rejected' : 'Decided'} {dateTime(e.decided_at)}
              {e.decider ? ` by ${e.decider.name}` : ''}
              {e.decision_note ? `: ${e.decision_note}` : ''}
            </Muted>
          )}
        </View>

        <Card title="Customer">
          <Text style={{ fontWeight: '700', color: colors.text }}>{e.customer?.name}</Text>
          <Muted>{e.customer?.phone}</Muted>
          {e.job && (
            <Button title={`Job ${e.job.crm_call_id}`} icon="briefcase-outline" variant="ghost" size="sm" style={{ alignSelf: 'flex-start', marginTop: 4 }} onPress={() => router.push(`/job/${e.job!.id}`)} />
          )}
          {e.subject ? <Text style={{ color: colors.text, marginTop: 6 }}>{e.subject}</Text> : null}
        </Card>

        <Card title={`Items (${e.items?.length ?? 0})`}>
          <View style={{ gap: 10 }}>
            {e.items?.map((it, i) => (
              <View key={it.id} style={{ gap: 2, paddingTop: i ? 10 : 0, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Text style={{ flex: 1, color: colors.text, fontWeight: '600' }}>{it.description}</Text>
                  <Text style={{ color: colors.text }}>{money(it.total)}</Text>
                </View>
                {it.details ? <Muted style={{ fontSize: 12 }}>{it.details}</Muted> : null}
                <Muted style={{ fontSize: 12 }}>
                  {qty(it.quantity)} {it.unit ?? ''} × {money(it.unit_price)}
                  {e.is_gst && it.gst_rate != null ? ` · GST ${Number(it.gst_rate)}%` : ''}
                </Muted>
              </View>
            ))}
          </View>
          <View style={{ marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border, gap: 2 }}>
            <Row k="Services" v={money(e.total_service_charge)} />
            <Row k="Parts" v={money(e.total_spare_charge)} />
            {e.discount_amount > 0 && <Row k="Discount" v={`− ${money(e.discount_amount)}`} />}
            {e.is_gst && <Row k="Total GST" v={money(e.cgst_amount + e.sgst_amount + e.igst_amount)} />}
            <Row k={e.is_gst ? 'Total incl. GST' : 'Total'} v={money(e.total_amount)} strong />
          </View>
        </Card>

        {(e.notes || e.terms) && (
          <Card title="Notes & terms">
            {e.notes ? <Text style={{ color: colors.text }}>{e.notes}</Text> : null}
            {e.terms ? <Muted style={{ marginTop: e.notes ? 8 : 0, fontSize: 12 }}>{e.terms}</Muted> : null}
          </Card>
        )}

        <Card title="Send to the customer">
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title="WhatsApp" icon="logo-whatsapp" variant="success" style={{ flex: 1 }} onPress={whatsApp} />
              <Button title="Share link" icon="share-social-outline" variant="secondary" style={{ flex: 1 }} onPress={share} />
            </View>
            <Button title="Open PDF" icon="document-text-outline" variant="secondary" loading={pdfBusy} onPress={pdf} />
            <Muted style={{ fontSize: 12 }}>The link opens the PDF without signing in. Sharing a draft marks it sent.</Muted>
          </View>
        </Card>

        {manage && (
          <View style={{ gap: 8 }}>
            {open && (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button title="Approved" icon="checkmark-circle-outline" variant="success" style={{ flex: 1 }} onPress={() => setDeciding('approved')} />
                <Button title="Rejected" icon="close-circle-outline" variant="secondary" style={{ flex: 1 }} onPress={() => setDeciding('rejected')} />
              </View>
            )}
            {e.status === 'draft' && <Button title="Mark as sent" icon="paper-plane-outline" variant="secondary" loading={sent.isPending} onPress={() => sent.mutate(undefined)} />}
            {open ? (
              <Button title="Edit estimate" icon="create-outline" variant="secondary" onPress={() => router.push({ pathname: '/estimate/form', params: { id: String(e.id) } })} />
            ) : (
              <Button title="Reopen as draft" icon="arrow-undo-outline" variant="secondary" onPress={() => setDeciding('draft')} />
            )}
            <Button title="Make a copy" icon="copy-outline" variant="ghost" loading={copy.isPending} onPress={() => copy.mutate(undefined)} />
            {e.status !== 'approved' && (
              <Button
                title="Delete estimate"
                icon="trash-outline"
                variant="ghost"
                loading={remove.isPending}
                onPress={() =>
                  Alert.alert(`Delete ${e.estimate_number}?`, 'The estimate and its link are removed. This can’t be undone.', [
                    { text: 'Go back', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: () => remove.mutate(undefined) },
                  ])
                }
              />
            )}
          </View>
        )}
      </Screen>
      {deciding && <StatusSheet estimate={e} status={deciding} onClose={() => setDeciding(null)} />}
    </>
  );
}

const TITLE: Record<EstimateStatus, string> = { approved: 'Customer approved', rejected: 'Customer rejected', draft: 'Reopen as draft', sent: 'Mark as sent' };

function StatusSheet({ estimate, status, onClose }: { estimate: Estimate; status: EstimateStatus; onClose: () => void }) {
  const [note, setNote] = useState('');
  const m = useApiMutation(() => api.post(`/estimates/${estimate.id}/status`, { status, note: note.trim() || null }), {
    invalidate: [['estimate', String(estimate.id)], ['estimates']],
    toastValidation: false,
    onSuccess: onClose,
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={TITLE[status]}
      footer={<Button title={status === 'draft' ? 'Reopen' : 'Save'} variant={status === 'approved' ? 'success' : status === 'rejected' ? 'danger' : 'primary'} loading={m.isPending} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}
    >
      <Muted>
        {status === 'draft'
          ? 'Back to a draft so it can be changed. The customer’s answer is cleared.'
          : `${estimate.estimate_number} for ${money(estimate.total_amount)}. An estimate never moves stock or money.`}
      </Muted>
      <Field label="Note (optional)" error={fieldError(m.error, 'note') ?? fieldError(m.error, 'status')}>
        <Input value={note} onChangeText={setNote} multiline maxLength={500} placeholder={status === 'rejected' ? 'e.g. Too costly, will decide later' : undefined} />
      </Field>
      <View style={{ padding: 10, borderRadius: radius.sm, backgroundColor: colors.bg }}>
        <Muted style={{ fontSize: 12 }}>Customer: {estimate.customer?.name}</Muted>
      </View>
    </Sheet>
  );
}
