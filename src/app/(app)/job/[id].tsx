import { useState } from 'react';
import { Alert, Image, Linking, Pressable, Share, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api, openFile, openPdf, type Envelope } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fieldError, useApiMutation, useStaffOptions } from '@/lib/hooks';
import { date, dateTime, duration, label, METHOD_LABEL, money, qty, relative } from '@/lib/format';
import { CALL_TYPE, WARRANTY_TYPE, isClosed, isFeedbackCollected, warrantyText } from '@/lib/jobs';
import type { Job } from '@/lib/types';
import { Text } from '@/components/Text';
import { Badge, Button, Card, ErrorView, Field, Icon, Input, Loading, Muted, Row, Screen, Sheet, type IconName } from '@/components/ui';
import { DateTimeField, SelectSheet, PickerField } from '@/components/pickers';
import { JobDecision } from '@/components/JobDecision';
import { JobParts } from '@/components/job/JobParts';
import { JobEstimates } from '@/components/job/JobEstimates';
import { EditJobSheet, FeedbackSheet, LocationLinkSheet, PartPendingSheet, ReopenSheet, SetModelSheet } from '@/components/job/JobSheets';
import { PhotoGrid, VoiceNoteList } from '@/components/media';
import { toast } from '@/components/toast';
import { colors, radius } from '@/components/theme';

type Dialog = 'assign' | 'reschedule' | 'cancel' | 'followup' | 'part' | 'reopen' | 'edit' | 'feedback' | 'model' | 'location' | null;

export default function JobDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { can } = useAuth();
  const q = useQuery({ queryKey: ['job', id], queryFn: () => api.get<Envelope<Job>>(`/jobs/${id}`).then((r) => r.data) });
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState<'card' | 'zip' | 'bills' | null>(null);
  const job = q.data;
  const received = useApiMutation(() => api.post(`/jobs/${id}/part-received`), { invalidate: [['job', id], ['jobs'], ['dashboard']] });

  if (q.isLoading) return <Loading />;
  if (!job) return <ErrorView error={q.error} onRetry={q.refetch} />;

  const final = isClosed(job);
  // While a cancel request waits for a decision the job is frozen, as on the web.
  const manage = can('jobs.manage') && !final && job.status !== 'cancel_requested';
  const running = job.status === 'in_progress';
  const c = job.customer;
  const unit = job.customer_product;
  const photos = job.images?.filter((i) => i.type !== 'signature') ?? [];
  const mapQuery = c?.lat && c?.lng ? `${c.lat},${c.lng}` : [c?.address, c?.city, c?.pincode].filter(Boolean).join(', ');
  const warranty = warrantyText(unit, date);
  const showFeedback = job.status === 'completed' || !!job.review || !!job.feedback_taken_at;
  const canBill = can('invoices.create_for_job') && !job.invoice;
  const bills: NonNullable<typeof job.invoices> = job.invoices ?? (job.invoice ? [job.invoice] : []);
  const issued = bills.filter((i) => !i.is_prebill && i.total_amount > 0);

  const download = async (kind: 'card' | 'zip' | 'bills') => {
    setBusy(kind);
    try {
      if (kind === 'card') await openPdf(`/jobs/${job.id}/job-card`, `job-card-${job.crm_call_id}.pdf`);
      else if (kind === 'bills') await openPdf(`/jobs/${job.id}/invoices/pdf`, `invoices-${job.crm_call_id}.pdf`);
      else await openFile(`/jobs/${job.id}/photos.zip`, `photos-${job.crm_call_id}.zip`, { mimeType: 'application/zip', UTI: 'public.zip-archive' }, 'This job has no photos to download.');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: job.crm_call_id }} />
      <Screen refreshing={q.isRefetching} onRefresh={q.refetch}>
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            <Badge text={job.status} />
            <Badge text={job.priority} />
            {job.call_type === 'portal' && <Badge text="Customer portal" tone="verified" raw />}
            {job.status === 'completed' && (isFeedbackCollected(job) ? <Badge text="Feedback collected" tone="green" raw /> : <Badge text="Feedback pending" tone="amber" raw />)}
            {warranty && <Badge text={warranty} tone="green" raw />}
          </View>
          {!!job.external_call_id && <Text style={{ color: colors.text, fontWeight: '600' }}>External CRM call ID: {job.external_call_id}</Text>}
          <Muted>
            Logged {relative(job.created_at)} by {job.creator?.name ?? 'customer portal'} · {job.call_age_days ?? 0} day(s) old
          </Muted>
        </View>

        <JobDecision job={job} />

        {job.status === 'part_pending' && (
          <View style={{ padding: 12, borderRadius: radius.md, backgroundColor: colors.redSoft, gap: 4 }}>
            <Text style={{ fontWeight: '700', color: colors.red }}>Waiting for a part</Text>
            {!!job.part_pending_note && <Text style={{ color: colors.text }}>{job.part_pending_note}</Text>}
            {!!job.part_pending_at && <Muted style={{ fontSize: 12 }}>Since {dateTime(job.part_pending_at)}</Muted>}
          </View>
        )}

        {manage && (
          <View style={{ gap: 8 }}>
            {job.status === 'part_pending' ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button title="Part received" icon="checkmark-done" variant="success" style={{ flex: 1 }} loading={received.isPending} onPress={() => received.mutate(undefined)} />
                <Button title="Change note" icon="create-outline" variant="secondary" style={{ flex: 1 }} onPress={() => setDialog('part')} />
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {/* Not while a visit runs: the server refuses to move a job mid-visit. */}
              {!running && <Button title={job.technician ? 'Reassign' : 'Assign'} icon="person-add-outline" style={{ flex: 1 }} onPress={() => setDialog('assign')} />}
              <Button title={job.scheduled_at ? 'Reschedule' : 'Set visit date'} icon="calendar-outline" variant="secondary" style={{ flex: 1 }} onPress={() => setDialog('reschedule')} />
            </View>
            {(job.status === 'open' || job.status === 'pending') && <Button title="Part pending" icon="cube-outline" variant="secondary" onPress={() => setDialog('part')} />}
            {running && <Muted style={{ fontSize: 12 }}>A visit is running: the technician can’t be changed until it ends.</Muted>}
          </View>
        )}

        <Card title="Customer">
          <View style={{ gap: 4 }}>
            <Pressable onPress={() => router.push(`/customer/${job.customer_id}`)}>
              <Text style={{ fontSize: 17, fontWeight: '700', color: colors.brand }}>{c?.name}</Text>
            </Pressable>
            {!!c?.crm_id && <Muted style={{ fontSize: 12 }}>Customer ID {c.crm_id}</Muted>}
            <Text style={{ color: colors.text }}>{c?.phone}</Text>
            {!!c?.alt_phone && (
              <Pressable onPress={() => Linking.openURL(`tel:${c.alt_phone}`)} hitSlop={6} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ color: colors.text }}>{c.alt_phone}</Text>
                <Icon name="call-outline" size={15} color={colors.brand} />
                <Text style={{ color: colors.brand, fontSize: 13, fontWeight: '600' }}>Call other number</Text>
              </Pressable>
            )}
            {!!(c?.address || c?.city) && <Muted>{[c?.address, c?.city, c?.pincode].filter(Boolean).join(', ')}</Muted>}
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Action icon="call" label="Call" onPress={() => Linking.openURL(`tel:${c?.phone}`)} />
            <Action icon="logo-whatsapp" label="WhatsApp" onPress={() => Linking.openURL(`https://wa.me/${whatsappNumber(c?.phone)}`)} />
            <Action icon="navigate" label="Map" disabled={!mapQuery} onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`)} />
            {manage && <LocationRequest jobId={job.id} hasLocation={!!(c?.lat && c?.lng)} onPasteLink={() => setDialog('location')} />}
          </View>
        </Card>

        {(unit || job.product_category) && (
          <Card title="Product">
            {unit && (
              <>
                <Row k="Brand" v={unit.brand?.name ?? unit.product?.brand?.name ?? '–'} />
                <Row k="Type" v={unit.category?.name ?? unit.product?.category?.name ?? '–'} />
                <Row
                  k="Model"
                  v={
                    unit.model_no ?? unit.product?.model_name ? (
                      (unit.model_no ?? unit.product?.model_name)!
                    ) : can('jobs.manage') ? (
                      <Pressable onPress={() => setDialog('model')} hitSlop={8}>
                        <Text style={{ color: colors.brand, fontWeight: '600' }}>Set model</Text>
                      </Pressable>
                    ) : (
                      '–'
                    )
                  }
                />
              </>
            )}
            {!!job.product_category && <Row k="Category" v={job.product_category} />}
            {unit && (
              <>
                {!!unit.serial_no && <Row k="Serial no." v={unit.serial_no} />}
                {!!unit.outdoor_serial_no && <Row k="Outdoor serial" v={unit.outdoor_serial_no} />}
                <Row
                  k="Warranty"
                  v={warranty ?? (unit.warranty_type ? `${WARRANTY_TYPE[unit.warranty_type] ?? label(unit.warranty_type)}${unit.warranty_expiry ? ` · ended ${date(unit.warranty_expiry)}` : ''}` : '–')}
                  vStyle={warranty ? { color: colors.green, fontWeight: '600' } : undefined}
                />
                {!!unit.purchase_date && <Row k="Purchase date" v={date(unit.purchase_date)} />}
                {!!unit.dealer && <Row k="Dealer" v={unit.dealer.name} />}
              </>
            )}
          </Card>
        )}

        <Card title="Complaint">
          {!!job.external_call_id && <Row k="External CRM call ID" v={job.external_call_id} strong />}
          <Row k="Type" v={job.complaint_type?.name ?? '–'} />
          {job.complaint_summary && <Row k="Summary" v={job.complaint_summary.name} />}
          <Row k="Call type" v={CALL_TYPE[job.call_type] ?? label(job.call_type)} />
          {job.service_location && <Row k="Location" v={job.service_location.name} />}
          {job.branch && <Row k="Branch" v={job.branch.name} />}
          {job.complaint_details ? <Text style={{ marginTop: 8, padding: 10, borderRadius: radius.sm, backgroundColor: colors.bg, color: colors.text }}>{job.complaint_details}</Text> : null}
          {job.cancel_reason ? <Text style={{ marginTop: 8, color: colors.red }}>Cancelled: {job.cancel_reason}</Text> : null}
          {manage && <Button title="Edit job" icon="create-outline" variant="ghost" size="sm" style={{ alignSelf: 'flex-start', marginTop: 6 }} onPress={() => setDialog('edit')} />}
          {job.status === 'completed' && can('jobs.manage') && (
            <Button title="Reopen to change" icon="lock-open-outline" variant="ghost" size="sm" style={{ alignSelf: 'flex-start', marginTop: 6 }} onPress={() => setDialog('reopen')} />
          )}
        </Card>

        <Card title="Assignment">
          <Row k="Technician" v={job.technician?.name ?? 'Not assigned'} vStyle={!job.technician ? { color: colors.amber, fontWeight: '600' } : undefined} />
          <Row k="Visit" v={dateTime(job.scheduled_at)} />
          {job.technician?.phone && (
            <Button title={`Call ${job.technician.name.split(' ')[0]}`} icon="call-outline" variant="ghost" size="sm" style={{ alignSelf: 'flex-start', marginTop: 4 }} onPress={() => Linking.openURL(`tel:${job.technician?.phone}`)} />
          )}
          {job.parent && (
            <Pressable onPress={() => router.push(`/job/${job.parent!.id}`)} style={{ marginTop: 6 }}>
              <Text style={{ color: colors.brand }}>Follow-up of {job.parent.crm_call_id} ›</Text>
            </Pressable>
          )}
          {job.follow_ups?.map((f) => (
            <Pressable key={f.id} onPress={() => router.push(`/job/${f.id}`)} style={{ marginTop: 6, flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: colors.brand }}>Follow-up {f.crm_call_id} ›</Text>
              <Badge text={f.status} />
            </Pressable>
          ))}
        </Card>

        <JobParts job={job} canManage={can('jobs.parts') && !final} />

        <Card title={`Visits (${job.visits?.length ?? 0})`}>
          {!job.visits?.length ? (
            <Muted>No visits yet. The technician starts the service from their app.</Muted>
          ) : (
            <View style={{ gap: 16 }}>
              {job.visits.map((v, i) => {
                const notes = job.voice_notes?.filter((n) => n.job_visit_id === v.id) ?? [];
                const sig = job.images?.find((im) => im.type === 'signature' && im.job_visit_id === v.id);
                return (
                  <View key={v.id} style={{ gap: 6, paddingTop: i ? 16 : 0, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ fontWeight: '600', color: colors.text }}>{dateTime(v.start_time)}</Text>
                      <Badge text={v.status} />
                    </View>
                    <Muted>
                      {v.technician?.name} · {label(v.service_type)} · {duration(v.duration_seconds)}
                    </Muted>
                    {v.assisted_staff && <Text style={{ color: colors.violet, fontSize: 13 }}>Assisted by {v.assisted_staff.name}</Text>}
                    {v.action_taken && <Text style={{ color: colors.text }}>Action: {v.action_taken.name}</Text>}
                    {v.service_summary ? <Text style={{ color: '#334155' }}>{v.service_summary}</Text> : null}
                    {!!v.inventory_usage?.length && (
                      <View style={{ backgroundColor: colors.bg, borderRadius: radius.sm, padding: 10, gap: 4 }}>
                        {v.inventory_usage.map((u) => (
                          <View key={u.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                            <Text style={{ fontSize: 13, color: colors.text, flex: 1 }}>
                              {u.item?.name} × {qty(u.quantity)} {u.item?.unit_of_measure}
                              {u.from_technician_stock ? <Text style={{ color: colors.muted }}>, from technician’s parts</Text> : null}
                            </Text>
                            <Text style={{ fontSize: 13, color: colors.text }}>{money(u.total_price)}</Text>
                          </View>
                        ))}
                      </View>
                    )}
                    {notes.length > 0 && <VoiceNoteList notes={notes} />}
                    {sig && (
                      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
                        <Image source={{ uri: sig.url }} style={{ width: 140, height: 56, borderRadius: 6, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff' }} resizeMode="contain" />
                        <Muted style={{ fontSize: 12 }}>Signed by {v.signer_name ?? 'customer'}{v.signed_at ? ` · ${dateTime(v.signed_at)}` : ''}</Muted>
                      </View>
                    )}
                    {v.status !== 'in_progress' && (
                      <Text style={{ fontSize: 12, color: colors.muted }}>
                        Labour {money(v.labour_charge)} · Spares {money(v.spare_charge)} · <Text style={{ fontWeight: '700', color: colors.text }}>Total {money(v.total_charge)}</Text>
                        {v.payment_method ? ` · ${METHOD_LABEL[v.payment_method] ?? v.payment_method}` : ''}
                        {v.amount_collected > 0 ? ` ${money(v.amount_collected)}` : ''}
                      </Text>
                    )}
                  </View>
                );
              })}
            </View>
          )}
        </Card>

        {photos.length > 0 && (
          <Card title={`Photos (${photos.length})`} right={<Button title="Download all" icon="download-outline" size="sm" variant="ghost" loading={busy === 'zip'} onPress={() => download('zip')} />}>
            <PhotoGrid images={photos} />
          </Card>
        )}

        {bills.length ? (
          <Card title={bills.length > 1 ? `Invoices (${bills.length})` : 'Invoice'}>
            {bills.map((inv, i) => (
              <Pressable key={inv.id} onPress={() => router.push(`/invoice/${inv.id}`)} style={{ gap: 4, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, paddingTop: i ? 12 : 0, marginTop: i ? 12 : 0 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontWeight: '700', color: colors.brand }}>{inv.invoice_number} ›</Text>
                  <Badge text={inv.payment_status} />
                </View>
                {inv.is_prebill && <Muted style={{ fontSize: 12 }}>Made before the visit</Muted>}
                <Row k="Total" v={money(inv.total_amount)} strong />
                <Row k="Balance" v={money(inv.balance_amount)} vStyle={inv.balance_amount > 0 ? { color: colors.red, fontWeight: '700' } : undefined} />
              </Pressable>
            ))}
            {issued.length > 1 && <Button title="All invoices in one PDF" icon="documents-outline" variant="secondary" size="sm" style={{ marginTop: 14 }} loading={busy === 'bills'} onPress={() => download('bills')} />}
          </Card>
        ) : (
          canBill && (
            <Card title="Invoice">
              <Muted>No bill on this job yet. Bill it from here when the technician closed it without charges or forgot to record the bill.</Muted>
              <Button title="Add invoice" icon="receipt-outline" variant="secondary" size="sm" style={{ alignSelf: 'flex-start', marginTop: 10 }} onPress={() => router.push(`/job/bill/${job.id}`)} />
            </Card>
          )
        )}

        {can('estimates.view') && <JobEstimates job={job} canCreate={can('estimates.manage') && !final} />}

        {showFeedback && (
          <Card
            title="Customer feedback"
            right={
              can('jobs.manage') && job.status === 'completed' ? (
                <Button title={job.feedback_taken_by ? 'Update' : 'Mark collected'} icon="chatbox-ellipses-outline" size="sm" variant="ghost" onPress={() => setDialog('feedback')} />
              ) : undefined
            }
          >
            <View style={{ gap: 4 }}>
              <Row k="Satisfaction code" v={job.customer_satisfaction_code || '–'} />
              <Row k="Remarks" v={job.feedback_note || '–'} />
              {job.feedback_taken_by ? (
                <Muted style={{ fontSize: 12 }}>
                  Collected{job.feedback_taker ? ` by ${job.feedback_taker.name}` : ''}
                  {job.feedback_taken_at ? ` · ${dateTime(job.feedback_taken_at)}` : ''}
                </Muted>
              ) : (
                job.status === 'completed' && !job.review && <Text style={{ color: colors.amber, fontSize: 12, fontWeight: '600' }}>Feedback pending: the job stays in the technician’s app until it is collected.</Text>
              )}
              {job.review && (
                <View style={{ marginTop: 6 }}>
                  <Text style={{ fontSize: 18, color: colors.amber }}>
                    {'★'.repeat(job.review.rating)}
                    {'☆'.repeat(5 - job.review.rating)}
                  </Text>
                  {job.review.comment ? <Text style={{ color: colors.text, marginTop: 4 }}>“{job.review.comment}”</Text> : null}
                  <Muted style={{ fontSize: 12 }}>Rated by the customer on the portal</Muted>
                </View>
              )}
            </View>
          </Card>
        )}

        {!!job.status_history?.length && (
          <Card title="History">
            <View style={{ gap: 12 }}>
              {job.status_history.map((h) => (
                <View key={h.id} style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brand, marginTop: 6 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text }}>{h.remarks ?? label(h.status)}</Text>
                    <Muted style={{ fontSize: 12 }}>
                      {dateTime(h.changed_at)}
                      {h.user ? ` · ${h.user.name}` : ''}
                    </Muted>
                  </View>
                </View>
              ))}
            </View>
          </Card>
        )}

        <View style={{ gap: 8 }}>
          <Button title="Print job card" icon="print-outline" variant="secondary" loading={busy === 'card'} onPress={() => download('card')} />
          {can('jobs.manage') && <Button title="Create follow-up call" icon="repeat-outline" variant="secondary" onPress={() => setDialog('followup')} />}
          {manage && <Button title="Cancel job" icon="close-circle-outline" variant="ghost" onPress={() => setDialog('cancel')} style={{ borderColor: 'transparent' }} />}
        </View>
      </Screen>

      {dialog === 'assign' && <AssignSheet job={job} onClose={() => setDialog(null)} />}
      {dialog === 'reschedule' && <RescheduleSheet job={job} onClose={() => setDialog(null)} />}
      {dialog === 'cancel' && <CancelSheet job={job} onClose={() => setDialog(null)} />}
      {dialog === 'followup' && <FollowUpSheet job={job} onClose={() => setDialog(null)} />}
      {dialog === 'part' && <PartPendingSheet job={job} onClose={() => setDialog(null)} />}
      {dialog === 'reopen' && <ReopenSheet job={job} onClose={() => setDialog(null)} />}
      {dialog === 'edit' && <EditJobSheet job={job} onClose={() => setDialog(null)} />}
      {dialog === 'feedback' && <FeedbackSheet job={job} onClose={() => setDialog(null)} />}
      {dialog === 'model' && <SetModelSheet job={job} onClose={() => setDialog(null)} />}
      {dialog === 'location' && <LocationLinkSheet job={job} onClose={() => setDialog(null)} />}
    </>
  );
}

/** Indian 10-digit numbers get the country code WhatsApp needs. */
function whatsappNumber(phone?: string | null) {
  const d = (phone ?? '').replace(/\D/g, '');
  return d.length === 10 ? `91${d}` : d;
}

function Action({ icon, label: l, onPress, disabled }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 10, borderRadius: radius.sm, backgroundColor: pressed ? colors.border : colors.bg, opacity: disabled ? 0.4 : 1 })}
    >
      <Icon name={icon} size={20} color={colors.brand} />
      <Text style={{ fontSize: 12, fontWeight: '600', color: colors.text }}>{l}</Text>
    </Pressable>
  );
}

/** Ask the customer to drop a pin (link by SMS / WhatsApp or shared from the phone), or paste a map link they sent. */
function LocationRequest({ jobId, hasLocation, onPasteLink }: { jobId: number; hasLocation: boolean; onPasteLink: () => void }) {
  const [busy, setBusy] = useState(false);
  const run = async (send: boolean) => {
    setBusy(true);
    try {
      const r = await api.post<Envelope<{ link: string; message: string }> & { message?: string }>(`/jobs/${jobId}/location-request`, { send });
      if (send) toast.success(r.message || 'Location request sent to the customer.');
      else await Share.share({ message: r.data.message });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Action
      icon={hasLocation ? 'location' : 'location-outline'}
      label={busy ? '…' : hasLocation ? 'Update pin' : 'Ask pin'}
      disabled={busy}
      onPress={() =>
        Alert.alert('Customer location', 'Ask the customer to share where they are, or paste a location they already sent.', [
          { text: 'Send SMS / WhatsApp', onPress: () => run(true) },
          { text: 'Share link myself', onPress: () => run(false) },
          { text: 'Paste a map link', onPress: onPasteLink },
        ], { cancelable: true })
      }
    />
  );
}

const invalidate = (job: Job) => [['job', String(job.id)], ['jobs'], ['dashboard']];

function AssignSheet({ job, onClose }: { job: Job; onClose: () => void }) {
  const techs = useStaffOptions('technician');
  const [tech, setTech] = useState<number | null>(job.assigned_technician_id);
  const [when, setWhen] = useState<Date | null>(job.scheduled_at ? new Date(job.scheduled_at) : null);
  const [picking, setPicking] = useState(false);
  const m = useApiMutation((body: object) => api.patch(`/jobs/${job.id}/assign`, body), { invalidate: invalidate(job), toastValidation: false, onSuccess: onClose });
  const auto = useApiMutation(() => api.post(`/jobs/${job.id}/auto-assign`), { invalidate: invalidate(job), toastValidation: false, onSuccess: onClose });
  const unassign = useApiMutation(() => api.post(`/jobs/${job.id}/unassign`), { invalidate: invalidate(job), onSuccess: onClose });
  const chosen = techs.data?.find((t) => t.id === tech);
  return (
    <Sheet
      open
      onClose={onClose}
      title={job.technician ? 'Reassign technician' : 'Assign technician'}
      footer={
        <>
          <Button title="Auto-assign" variant="secondary" loading={auto.isPending} onPress={() => auto.mutate(undefined)} style={{ flex: 1 }} />
          <Button title="Assign" loading={m.isPending} disabled={!tech} onPress={() => m.mutate({ technician_id: tech, scheduled_at: when?.toISOString() ?? null })} style={{ flex: 1 }} />
        </>
      }
    >
      <Muted>The technician gets a push notification and the customer an SMS / WhatsApp update.</Muted>
      <PickerField label="Technician" required value={chosen ? `${chosen.name}${chosen.punch_status === 'in' ? ' · on duty' : ''}` : null} onPress={() => setPicking(true)} error={fieldError(m.error, 'technician_id') ?? fieldError(auto.error, 'technician')} icon="person-outline" />
      <DateTimeField label="Visit date & time" value={when} onChange={setWhen} allowClear />
      {job.technician && job.status !== 'in_progress' && (
        <Button
          title={`Unassign ${job.technician.name.split(' ')[0]}`}
          icon="person-remove-outline"
          variant="ghost"
          loading={unassign.isPending}
          style={{ alignSelf: 'flex-start' }}
          onPress={() =>
            Alert.alert('Unassign the technician?', `${job.technician!.name} is taken off this job and told. The job waits for someone to be assigned.`, [
              { text: 'Go back', style: 'cancel' },
              { text: 'Unassign', style: 'destructive', onPress: () => unassign.mutate(undefined) },
            ])
          }
        />
      )}
      <SelectSheet
        open={picking}
        onClose={() => setPicking(false)}
        title="Choose technician"
        value={tech ?? undefined}
        onSelect={setTech}
        options={(techs.data ?? [])
          .slice()
          .sort((a, b) => Number(b.punch_status === 'in') - Number(a.punch_status === 'in'))
          .map((t) => ({ value: t.id, label: t.name, detail: t.punch_status === 'in' ? 'On duty now' : 'Off duty', tone: t.punch_status === 'in' ? colors.green : undefined }))}
      />
    </Sheet>
  );
}

function RescheduleSheet({ job, onClose }: { job: Job; onClose: () => void }) {
  const [when, setWhen] = useState<Date | null>(job.scheduled_at ? new Date(job.scheduled_at) : null);
  const [reason, setReason] = useState('');
  const m = useApiMutation(() => api.patch(`/jobs/${job.id}/reschedule`, { scheduled_at: when?.toISOString(), reason: reason || null }), { invalidate: invalidate(job), toastValidation: false, onSuccess: onClose });
  return (
    <Sheet open onClose={onClose} title={job.scheduled_at ? 'Reschedule visit' : 'Set visit date'} footer={<Button title="Save" loading={m.isPending} disabled={!when} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <DateTimeField label="New date & time" required value={when} onChange={setWhen} error={fieldError(m.error, 'scheduled_at')} />
      <Field label="Reason">
        <Input value={reason} onChangeText={setReason} placeholder="e.g. Customer asked for an evening slot" maxLength={300} />
      </Field>
    </Sheet>
  );
}

function CancelSheet({ job, onClose }: { job: Job; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const m = useApiMutation(() => api.post(`/jobs/${job.id}/cancel`, { reason }), { invalidate: invalidate(job), toastValidation: false, onSuccess: onClose });
  return (
    <Sheet open onClose={onClose} title="Cancel this job?" footer={<Button title="Cancel job" variant="danger" loading={m.isPending} disabled={!reason.trim()} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Muted>The job is closed as cancelled and any running visit is stopped. This can’t be undone.</Muted>
      <Field label="Reason" required error={fieldError(m.error, 'reason')}>
        <Input value={reason} onChangeText={setReason} multiline maxLength={300} />
      </Field>
    </Sheet>
  );
}

function FollowUpSheet({ job, onClose }: { job: Job; onClose: () => void }) {
  const techs = useStaffOptions('technician');
  const [tech, setTech] = useState<number | null>(job.assigned_technician_id);
  const [when, setWhen] = useState<Date | null>(null);
  const [notes, setNotes] = useState('');
  const [picking, setPicking] = useState(false);
  const m = useApiMutation(
    () => api.post<Envelope<Job>>(`/jobs/${job.id}/follow-up`, { scheduled_at: when?.toISOString() ?? null, assigned_technician_id: tech, complaint_details: notes || null }),
    {
      invalidate: invalidate(job),
      toastValidation: false,
      onSuccess: (r) => {
        onClose();
        router.push(`/job/${r.data.id}`);
      },
    },
  );
  return (
    <Sheet open onClose={onClose} title="Follow-up call" footer={<Button title="Create follow-up" loading={m.isPending} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Muted>A revisit or repeat complaint, linked to {job.crm_call_id} with the same customer and product.</Muted>
      <DateTimeField label="Visit date & time" value={when} onChange={setWhen} allowClear error={fieldError(m.error, 'scheduled_at')} />
      <PickerField label="Technician" value={techs.data?.find((t) => t.id === tech)?.name ?? null} placeholder="Assign later" onPress={() => setPicking(true)} icon="person-outline" />
      <Field label="Notes">
        <Input value={notes} onChangeText={setNotes} multiline placeholder="e.g. Check gas pressure again" maxLength={2000} />
      </Field>
      <SelectSheet open={picking} onClose={() => setPicking(false)} title="Technician" value={tech ?? undefined} onSelect={setTech} options={(techs.data ?? []).map((t) => ({ value: t.id, label: t.name, detail: t.punch_status === 'in' ? 'On duty' : undefined }))} />
    </Sheet>
  );
}
