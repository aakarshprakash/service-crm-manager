import { useState } from 'react';
import { View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, type Envelope } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLookups } from '@/lib/hooks';
import { money, toMinor } from '@/lib/format';
import { lineTaxes } from '@/lib/gst';
import type { Invoice, Job } from '@/lib/types';
import { Text } from '@/components/Text';
import { Button, Card, ErrorView, Field, Input, Loading, Muted, Row, Screen, Segmented } from '@/components/ui';
import { PickerField, SelectSheet } from '@/components/pickers';
import { LineEditor, blankLine, itemRate, lineTotal, type Line } from '@/components/billing/LineEditor';
import { toast } from '@/components/toast';
import { colors } from '@/components/theme';

const METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'bank_transfer', label: 'Bank' },
  { value: 'credit', label: 'Credit' },
] as const;
type Method = (typeof METHODS)[number]['value'];

/** Bill a job from the office (the technician closed it without charges, or forgot to record the bill). Same rules as the web. */
export default function JobBill() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({ queryKey: ['job', id], queryFn: () => api.get<Envelope<Job>>(`/jobs/${id}`).then((r) => r.data) });
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorView error={q.error} onRetry={q.refetch} />;
  return <BillForm job={q.data} />;
}

function BillForm({ job }: { job: Job }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const lookups = useLookups();
  const billing = lookups.data?.billing;
  const branches = lookups.data?.branches ?? [];
  const [branchId, setBranchId] = useState<number | null>(job.branch_id ?? job.branch?.id ?? user?.branch_id ?? null);
  const [lines, setLines] = useState<Line[]>([blankLine('service')]);
  const [discount, setDiscount] = useState('');
  const [notes, setNotes] = useState('');
  // Null: follow Settings → GST until someone chooses.
  const [gstChoice, setGstChoice] = useState<boolean | null>(null);
  const [inclusiveChoice, setInclusiveChoice] = useState<boolean | null>(null);
  // The technician made the bill and took the money but forgot to record it: the bill goes in under their name.
  const technician = job.technician ?? null;
  const [forTechnician, setForTechnician] = useState(!!technician);
  // Made after the visit, usually nobody has paid the office yet; one the technician made, they were paid.
  const [method, setMethod] = useState<Method>(technician ? 'cash' : 'credit');
  const [paid, setPaid] = useState<string | null>(null); // null = follow the bill total
  const [reference, setReference] = useState('');
  const [pickBranch, setPickBranch] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);

  const gstRegistered = !!billing?.gst_registered;
  const isGst = gstChoice ?? billing?.job_bills !== 'non_gst';
  const inclusive = inclusiveChoice ?? billing?.job_prices !== 'before_gst';
  const gstOn = gstRegistered && isGst;
  const rateOf = (l: Line) => l.gst_rate ?? (l.type === 'part' ? itemRate(l.item) ?? Number(billing?.part_rate ?? 18) : Number(billing?.service_rate ?? 18));
  const discountMinor = toMinor(discount);
  const taxes = lineTaxes(lines.map((l) => ({ gross: lineTotal(l), rate: rateOf(l) })), discountMinor, { on: gstOn, inclusive });
  const gross = lines.reduce((a, l) => a + lineTotal(l), 0);
  const tax = taxes.reduce((a, t) => a + t.tax, 0);
  const total = Math.max(0, taxes.reduce((a, t) => a + t.taxable + t.tax, 0));
  const paidMinor = method === 'credit' ? 0 : paid === null ? total : toMinor(paid);
  const f = (n: string) => error?.field(n);
  const lineError = (i: number) => ['description', 'hsn_code', 'item_id', 'quantity', 'unit_price', 'gst_rate'].map((k) => f(`items.${i}.${k}`)).find(Boolean);

  const submit = async () => {
    if (!lines.length) {
      toast.error('Add at least one line.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await api.post<Envelope<Invoice> & { message?: string }>(`/jobs/${job.id}/invoice`, {
        for_technician: !!technician && forTechnician,
        branch_id: branchId,
        items: lines.map((l) => ({
          type: l.type,
          item_id: l.item?.id ?? null,
          description: l.description.trim() || null,
          hsn_code: l.type === 'part' ? l.hsn || null : null,
          quantity: parseFloat(l.quantity) || 0,
          unit_price: l.unit_price === '' ? null : toMinor(l.unit_price),
          gst_rate: gstOn ? l.gst_rate : null,
        })),
        discount: discountMinor || null,
        notes: notes.trim() || null,
        is_gst: gstRegistered ? isGst : null,
        prices_include_gst: gstOn ? inclusive : null,
        payment_method: method,
        amount_paid: method === 'credit' ? null : paidMinor,
        reference_no: reference.trim() || null,
      });
      toast.success(res.message ?? 'Bill created.');
      [['job', String(job.id)], ['jobs'], ['invoices'], ['dashboard']].forEach((k) => qc.invalidateQueries({ queryKey: k }));
      router.replace(`/invoice/${res.data.id}`);
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, (e as Error).message);
      setError(err);
      toast.error(Object.keys(err.errors).length ? Object.values(err.errors)[0]![0]! : err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: `Bill ${job.crm_call_id}` }} />
      <Screen>
        <Card>
          <Text style={{ fontWeight: '700', color: colors.text }}>{job.customer?.name}</Text>
          <Muted>
            {job.customer?.phone} · Job {job.crm_call_id}
          </Muted>
          <Muted style={{ marginTop: 6, fontSize: 12 }}>The bill is for the job’s customer and stays linked to the job. A job has one bill.</Muted>
        </Card>

        {(gstRegistered || branches.length > 1) && (
          <Card title="Bill settings">
            <View style={{ gap: 12 }}>
              {gstRegistered && (
                <Field label="Bill type" error={f('is_gst')}>
                  <Segmented value={isGst ? 'gst' : 'plain'} onChange={(v) => setGstChoice(v === 'gst')} options={[{ value: 'gst', label: 'GST invoice' }, { value: 'plain', label: 'Without GST' }]} />
                </Field>
              )}
              {gstOn && (
                <Field label="Rates typed" error={f('prices_include_gst')}>
                  <Segmented value={inclusive ? 'in' : 'out'} onChange={(v) => setInclusiveChoice(v === 'in')} options={[{ value: 'in', label: 'Include GST' }, { value: 'out', label: 'Before GST' }]} />
                </Field>
              )}
              {branches.length > 1 && (
                <PickerField label="Branch" value={branches.find((b) => b.id === branchId)?.name ?? null} onPress={() => setPickBranch(true)} error={f('branch_id')} hint="Parts are taken out of this branch's stock." />
              )}
            </View>
          </Card>
        )}

        <Card title="Items">
          <LineEditor
            lines={lines}
            onChange={setLines}
            isGst={gstOn}
            rateOf={rateOf}
            branchId={branchId}
            errorOf={lineError}
            amountOf={(l, i) => (gstOn && taxes[i] ? taxes[i].taxable + taxes[i].tax : lineTotal(l))}
          />
          {!!f('items') && <Text style={{ color: colors.red, fontSize: 12, marginTop: 8 }}>{f('items')}</Text>}
        </Card>

        <Card title="Total">
          <View style={{ gap: 10 }}>
            <Field label="Discount (₹)" error={f('discount')}>
              <Input value={discount} onChangeText={(v) => setDiscount(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0" />
            </Field>
            <Row k="Items" v={money(gross)} />
            {discountMinor > 0 && <Row k="Discount" v={`− ${money(discountMinor)}`} />}
            {gstOn && <Row k={inclusive ? 'GST included' : 'GST added'} v={money(tax)} />}
            <Row k="Bill total" v={money(total)} strong />
            <Field label="Note on the bill" error={f('notes')}>
              <Input value={notes} onChangeText={setNotes} multiline maxLength={500} />
            </Field>
          </View>
        </Card>

        <Card title="Payment">
          <View style={{ gap: 12 }}>
            {technician && (
              <Field label="Who made this bill?" error={f('for_technician')} hint={forTechnician ? `Goes in under ${technician.name}. Money they took is cash they hold, counted in their next cash close.` : 'Goes in as an office bill.'}>
                <Segmented value={forTechnician ? 'tech' : 'office'} onChange={(v) => setForTechnician(v === 'tech')} options={[{ value: 'tech', label: technician.name.split(' ')[0] ?? 'Technician' }, { value: 'office', label: 'The office' }]} />
              </Field>
            )}
            <Field label="Paid by" error={f('payment_method')}>
              <Segmented value={method} onChange={setMethod} columns={3} options={METHODS.map((x) => ({ ...x }))} />
            </Field>
            {method === 'credit' ? (
              <Muted>Nothing paid now: the whole bill is due. Record payments on the bill later.</Muted>
            ) : (
              <>
                <Field label="Amount paid (₹)" error={f('amount_paid')} hint={paidMinor < total ? `Balance due ${money(total - paidMinor)}` : undefined}>
                  <Input value={paid ?? (total ? String(total / 100) : '')} onChangeText={(v) => setPaid(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" />
                </Field>
                {method !== 'cash' && (
                  <Field
                    label={method === 'cheque' ? 'Cheque number' : method === 'upi' ? 'UPI transaction ref. (optional)' : 'Bank reference / UTR'}
                    required={method !== 'upi' && paidMinor > 0}
                    error={f('reference_no')}
                  >
                    <Input value={reference} onChangeText={setReference} autoCapitalize="characters" maxLength={100} />
                  </Field>
                )}
              </>
            )}
          </View>
        </Card>

        <Button title={`Create bill · ${money(total)}`} size="lg" icon="checkmark" loading={saving} disabled={!lines.length} onPress={submit} />
      </Screen>
      <SelectSheet open={pickBranch} onClose={() => setPickBranch(false)} title="Branch" value={branchId ?? undefined} onSelect={setBranchId} options={branches.map((b) => ({ value: b.id, label: b.name }))} />
    </>
  );
}
