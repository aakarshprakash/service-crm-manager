import { useState } from 'react';
import { View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, type Envelope } from '@/lib/api';
import { useLookups } from '@/lib/hooks';
import { money, today, toMajor, toMinor } from '@/lib/format';
import { lineTaxes } from '@/lib/gst';
import type { Customer, Estimate, Job } from '@/lib/types';
import type { Enquiry } from '@/lib/enquiries';
import { Text } from '@/components/Text';
import { Button, Card, ErrorView, Field, Input, Loading, Muted, Row, Screen, Segmented } from '@/components/ui';
import { Chip, DateField } from '@/components/pickers';
import { unitLabel } from '@/components/UnitFields';
import { LineEditor, blankLine, itemRate, lineTotal, newLineKey, type Line } from '@/components/billing/LineEditor';
import { toast } from '@/components/toast';
import { colors } from '@/components/theme';

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const GSTIN_PATTERN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** New estimate for a job (?job=ID) or a customer (?customer=ID, from an enquiry with &enquiry=ID), or edit one (?id=ID) while it is a draft or sent. Same fields and rules as the web. */
export default function EstimateFormScreen() {
  const { id, job: jobId, customer: customerId, enquiry } = useLocalSearchParams<{ id?: string; job?: string; customer?: string; enquiry?: string }>();
  const existing = useQuery({ queryKey: ['estimate', id], queryFn: () => api.get<Envelope<Estimate>>(`/estimates/${id}`).then((r) => r.data), enabled: !!id });
  const fromJob = useQuery({ queryKey: ['job', jobId], queryFn: () => api.get<Envelope<Job>>(`/jobs/${jobId}`).then((r) => r.data), enabled: !id && !!jobId });
  const fromCustomer = useQuery({ queryKey: ['customer', customerId], queryFn: () => api.get<Envelope<{ customer: Customer }>>(`/customers/${customerId}`).then((r) => r.data), enabled: !id && !jobId && !!customerId });
  const fromEnquiry = useQuery({ queryKey: ['enquiry', enquiry], queryFn: () => api.get<Envelope<Enquiry>>(`/enquiries/${enquiry}`).then((r) => r.data), enabled: !id && !!enquiry });
  const q = id ? existing : jobId ? fromJob : fromCustomer;
  if (q.isLoading || fromEnquiry.isLoading) return <Loading />;
  if (id && existing.data) return <Form key={existing.data.id} estimate={existing.data} />;
  if (!id && fromJob.data) return <Form job={fromJob.data} />;
  if (!id && !jobId && fromCustomer.data) return <Form customer={fromCustomer.data.customer} enquiry={fromEnquiry.data} />;
  return <ErrorView error={q.error ?? new Error('Open an estimate from its job or customer.')} onRetry={q.refetch} />;
}

function Form({ estimate, job, customer, enquiry }: { estimate?: Estimate; job?: Job; customer?: Customer; enquiry?: Enquiry }) {
  const qc = useQueryClient();
  const lookups = useLookups();
  const billing = lookups.data?.billing;
  const signature = lookups.data?.signature;
  const gstRegistered = !!billing?.gst_registered;
  const customerId = estimate?.customer_id ?? job?.customer_id ?? customer!.id;

  const [estimateDate, setEstimateDate] = useState(estimate?.estimate_date ?? today());
  const [validUntil, setValidUntil] = useState(estimate ? estimate.valid_until ?? '' : addDays(today(), 15));
  const [subject, setSubject] = useState(
    estimate?.subject ?? enquiry?.product ?? (job?.complaint_type?.name ? `${job.complaint_type.name}${job.customer_product ? ` – ${unitLabel(job.customer_product)}` : ''}` : ''),
  );
  const [notes, setNotes] = useState(estimate?.notes ?? '');
  const [showSignature, setShowSignature] = useState(estimate ? estimate.show_signature : signature?.on_estimates ?? true);
  const [terms, setTerms] = useState<string | null>(estimate ? estimate.terms ?? '' : null); // null: the company's standard terms
  const [discount, setDiscount] = useState(estimate?.discount_amount ? toMajor(estimate.discount_amount) : '');
  const [gstChoice, setGstChoice] = useState<boolean | null>(estimate ? estimate.is_gst : null);
  const [inclusiveChoice, setInclusiveChoice] = useState<boolean | null>(estimate?.is_gst ? estimate.prices_include_gst : null);
  const [gstin, setGstin] = useState(estimate?.customer_gstin ?? job?.customer?.gstin ?? customer?.gstin ?? '');
  const [lines, setLines] = useState<Line[]>(() =>
    estimate?.items?.length
      ? estimate.items.map((i) => ({
          key: newLineKey(),
          type: i.type,
          item: i.item_id && i.item ? { ...i.item, gst_rate: null } : null,
          description: i.description,
          details: i.details ?? '',
          unit: i.unit ?? i.item?.unit_of_measure ?? (i.type === 'part' ? 'Nos' : ''),
          hsn: i.hsn_code ?? i.item?.hsn_code ?? '',
          quantity: String(Number(i.quantity)),
          unit_price: toMajor(i.unit_price),
          gst_rate: i.gst_rate == null ? null : Number(i.gst_rate),
        }))
      : [blankLine('part')],
  );
  const [error, setError] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);

  const isGst = gstRegistered && (gstChoice ?? billing?.estimates !== 'non_gst');
  const inclusive = inclusiveChoice ?? billing?.estimate_prices === 'include_gst';
  const rateOf = (l: Line) => l.gst_rate ?? (l.type === 'part' ? itemRate(l.item) ?? Number(billing?.part_rate ?? 18) : Number(billing?.service_rate ?? 18));
  const subtotal = lines.reduce((a, l) => a + lineTotal(l), 0);
  const discountMinor = toMinor(discount);
  const discountTooBig = discountMinor > subtotal;
  const taxes = lineTaxes(lines.map((l) => ({ gross: lineTotal(l), rate: rateOf(l) })), Math.min(discountMinor, subtotal), { on: isGst, inclusive });
  const tax = taxes.reduce((a, t) => a + t.tax, 0);
  const total = taxes.reduce((a, t) => a + t.taxable + t.tax, 0);
  const cleanGstin = gstin.trim().toUpperCase();
  const f = (n: string) => error?.field(n);
  const lineError = (i: number) => ['description', 'hsn_code', 'item_id', 'quantity', 'unit_price', 'gst_rate', 'unit', 'details'].map((k) => f(`items.${i}.${k}`)).find(Boolean);

  const submit = async () => {
    if (!lines.length) {
      toast.error('Add at least one line.');
      return;
    }
    setSaving(true);
    setError(null);
    const body = {
      customer_id: customerId,
      job_id: estimate ? estimate.job_id : job?.id ?? null,
      customer_product_id: estimate ? estimate.customer_product_id : job?.customer_product_id ?? job?.customer_product?.id ?? null,
      ...(enquiry ? { enquiry_id: enquiry.id } : {}),
      estimate_date: estimateDate,
      valid_until: validUntil || null,
      subject: subject.trim() || null,
      notes: notes.trim() || null,
      ...(terms === null ? {} : { terms: terms.trim() || null }),
      ...(gstRegistered ? { is_gst: isGst, prices_include_gst: inclusive } : {}),
      ...(isGst ? { customer_gstin: cleanGstin || null } : {}),
      show_signature: showSignature,
      discount: discountMinor || 0,
      items: lines.map((l) => ({
        type: l.type,
        item_id: l.item?.id ?? null,
        description: l.description.trim() || null,
        hsn_code: l.type === 'part' ? l.hsn || null : null,
        details: l.details.trim() || null,
        unit: l.unit.trim() || null,
        quantity: parseFloat(l.quantity) || 0,
        unit_price: l.unit_price === '' ? null : toMinor(l.unit_price),
        gst_rate: isGst ? rateOf(l) : l.gst_rate,
      })),
    };
    try {
      const res = estimate
        ? await api.patch<Envelope<Estimate> & { message?: string }>(`/estimates/${estimate.id}`, body)
        : await api.post<Envelope<Estimate> & { message?: string }>('/estimates', body);
      toast.success(res.message ?? 'Estimate saved.');
      qc.invalidateQueries({ queryKey: ['estimates'] });
      if (enquiry) [['enquiries'], ['enquiry']].forEach((queryKey) => qc.invalidateQueries({ queryKey }));
      qc.invalidateQueries({ queryKey: ['estimate', String(res.data.id)] });
      router.replace(`/estimate/${res.data.id}`);
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, (e as Error).message);
      setError(err);
      toast.error(Object.keys(err.errors).length ? Object.values(err.errors)[0]![0]! : err.message);
    } finally {
      setSaving(false);
    }
  };

  const customerName = estimate?.customer?.name ?? job?.customer?.name ?? customer?.name;
  const unit = estimate?.customer_product ?? job?.customer_product;

  return (
    <>
      <Stack.Screen options={{ title: estimate ? `Edit ${estimate.estimate_number}` : 'New estimate' }} />
      <Screen>
        <Card>
          <Text style={{ fontWeight: '700', color: colors.text }}>{customerName}</Text>
          <Muted>
            {[job ? `Job ${job.crm_call_id}` : estimate?.job ? `Job ${estimate.job.crm_call_id}` : null, unit ? unitLabel(unit) : null].filter(Boolean).join(' · ') || 'No job'}
          </Muted>
          <Muted style={{ fontSize: 12, marginTop: 6 }}>An estimate is a quote: it never moves stock or money. It is numbered when saved.</Muted>
        </Card>

        <Card title="Details">
          <View style={{ gap: 12 }}>
            <DateField label="Estimate date" value={estimateDate} onChange={setEstimateDate} error={f('estimate_date')} />
            <DateField label="Valid until" value={validUntil} onChange={setValidUntil} min={estimateDate} error={f('valid_until')} allowClear />
            <View style={{ flexDirection: 'row', gap: 6, marginTop: -4 }}>
              {[7, 15, 30].map((d) => (
                <Chip key={d} label={`${d} days`} on={validUntil === addDays(estimateDate, d)} onPress={() => setValidUntil(addDays(estimateDate, d))} />
              ))}
            </View>
            <Field label="Subject" hint="One line on what the estimate is for, printed above the items." error={f('subject')}>
              <Input value={subject} onChangeText={setSubject} maxLength={200} placeholder="e.g. Compressor replacement" />
            </Field>
            {gstRegistered && (
              <Field label="GST" error={f('is_gst')}>
                <Segmented value={isGst ? 'gst' : 'plain'} onChange={(v) => setGstChoice(v === 'gst')} options={[{ value: 'gst', label: 'With GST' }, { value: 'plain', label: 'No GST' }]} />
              </Field>
            )}
            {isGst && (
              <>
                <Field label="Rates typed">
                  <Segmented value={inclusive ? 'in' : 'out'} onChange={(v) => setInclusiveChoice(v === 'in')} options={[{ value: 'out', label: 'Before GST' }, { value: 'in', label: 'Include GST' }]} />
                </Field>
                <Field
                  label="Customer GSTIN"
                  hint="Optional, for a registered business. Another state's GSTIN makes it IGST."
                  error={f('customer_gstin') ?? (cleanGstin.length === 15 && !GSTIN_PATTERN.test(cleanGstin) ? 'This doesn’t look like a GSTIN.' : undefined)}
                >
                  <Input value={gstin} onChangeText={(v) => setGstin(v.toUpperCase())} maxLength={15} autoCapitalize="characters" autoCorrect={false} />
                </Field>
              </>
            )}
          </View>
        </Card>

        <Card title="Items">
          <LineEditor
            lines={lines}
            onChange={setLines}
            isGst={isGst}
            rateOf={rateOf}
            estimate
            errorOf={lineError}
            amountOf={(l, i) => (isGst && taxes[i] ? taxes[i].taxable + taxes[i].tax : lineTotal(l))}
          />
          {!!f('items') && <Text style={{ color: colors.red, fontSize: 12, marginTop: 8 }}>{f('items')}</Text>}
        </Card>

        <Card title="Total">
          <View style={{ gap: 10 }}>
            <Field label="Discount (₹)" error={f('discount') ?? (discountTooBig ? 'Discount can’t be more than the estimate total.' : undefined)}>
              <Input value={discount} onChangeText={(v) => setDiscount(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0" />
            </Field>
            <Row k="Items" v={money(subtotal)} />
            {discountMinor > 0 && <Row k="Discount" v={`− ${money(Math.min(discountMinor, subtotal))}`} />}
            {isGst && <Row k={inclusive ? 'GST included' : 'GST added'} v={money(tax)} />}
            <Row k={isGst ? 'Total incl. GST' : 'Total'} v={money(total)} strong />
          </View>
        </Card>

        <Card title="Notes & terms">
          <View style={{ gap: 12 }}>
            <Field label="Notes" hint="Printed under the items." error={f('notes')}>
              <Input value={notes} onChangeText={setNotes} multiline maxLength={2000} />
            </Field>
            {terms === null ? (
              <View style={{ gap: 6 }}>
                <Muted>Your standard terms are printed at the bottom.</Muted>
                <Button title="Write different terms" variant="ghost" size="sm" style={{ alignSelf: 'flex-start' }} onPress={() => setTerms('')} />
              </View>
            ) : (
              <Field label="Terms" hint="Printed at the bottom. One per line." error={f('terms')}>
                <Input value={terms} onChangeText={setTerms} multiline maxLength={3000} />
              </Field>
            )}
            {(signature?.has_signature || signature?.has_stamp) && (
              <Field label="Signature and stamp">
                <Segmented value={showSignature ? 'yes' : 'no'} onChange={(v) => setShowSignature(v === 'yes')} options={[{ value: 'yes', label: 'Print them' }, { value: 'no', label: 'Leave off' }]} />
              </Field>
            )}
          </View>
        </Card>

        <Button title={estimate ? 'Save estimate' : `Create estimate · ${money(total)}`} size="lg" icon="checkmark" loading={saving} disabled={!lines.length || discountTooBig} onPress={submit} />
      </Screen>
    </>
  );
}
