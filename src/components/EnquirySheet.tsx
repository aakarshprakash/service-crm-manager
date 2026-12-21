import { useState } from 'react';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import { api, type Envelope, type Paginated } from '@/lib/api';
import { fieldError, useApiMutation, useDebounced, useLookups, useStaffOptions } from '@/lib/hooks';
import { toMajor, toMinor } from '@/lib/format';
import { callBackIn, SOURCES, type Enquiry } from '@/lib/enquiries';
import type { Customer } from '@/lib/types';
import { Text } from '@/components/Text';
import { Button, Field, Input, Segmented, Sheet } from '@/components/ui';
import { DateTimeField, PickerField, SelectSheet } from '@/components/pickers';
import { colors, radius } from '@/components/theme';

/** Note an enquiry while on the call, or change one. Only the name and phone number are needed. */
export function EnquirySheet({ enquiry, onClose }: { enquiry?: Enquiry; onClose: () => void }) {
  const { data: lookups } = useLookups();
  const { data: staff } = useStaffOptions();
  const [form, setForm] = useState({
    type: enquiry?.type ?? ('service' as Enquiry['type']),
    name: enquiry?.name ?? '',
    phone: enquiry?.phone ?? '',
    source: enquiry?.source ?? 'phone',
    brand_id: enquiry?.brand_id ?? null,
    product: enquiry?.product ?? '',
    details: enquiry?.details ?? '',
    expected: toMajor(enquiry?.expected_value),
    address: enquiry?.address ?? '',
    city: enquiry?.city ?? '',
    assigned_to: enquiry?.assigned_to ?? null,
  });
  const [callAt, setCallAt] = useState<Date | null>(enquiry ? (enquiry.follow_up_at ? new Date(enquiry.follow_up_at) : null) : callBackIn(1));
  const [picking, setPicking] = useState<'source' | 'brand' | 'staff' | null>(null);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const sales = form.type === 'sales';

  // Say so when the number is already a customer, so nobody is added twice. The API links them when it is saved.
  const digits = useDebounced(form.phone.replace(/\D/g, ''), 300);
  const known = useQuery({ queryKey: ['customer-search', digits], queryFn: () => api.get<Paginated<Customer>>('/customers', { search: digits, per_page: 1 }), enabled: !enquiry && digits.length >= 10 });
  const match = known.data?.data.find((c) => c.phone?.replace(/\D/g, '').endsWith(digits.slice(-10)));

  const body = {
    type: form.type,
    name: form.name.trim(),
    phone: form.phone.replace(/[^\d+]/g, ''),
    source: form.source,
    brand_id: form.brand_id,
    product: form.product.trim() || null,
    details: form.details.trim() || null,
    expected_value: sales && form.expected ? toMinor(form.expected) : null,
    address: form.address.trim() || null,
    city: form.city.trim() || null,
    assigned_to: form.assigned_to,
    follow_up_at: callAt?.toISOString() ?? null,
  };
  const m = useApiMutation(() => (enquiry ? api.patch<Envelope<Enquiry>>(`/enquiries/${enquiry.id}`, body) : api.post<Envelope<Enquiry>>('/enquiries', body)), {
    invalidate: [['enquiries'], ['enquiry']],
    toastValidation: false,
    onSuccess: (r) => {
      onClose();
      if (!enquiry) router.push({ pathname: '/enquiry/[id]', params: { id: String(r.data.id) } });
    },
  });
  const e = (n: string) => fieldError(m.error, n);
  const office = (staff ?? []).filter((s) => s.role !== 'technician');

  return (
    <Sheet open onClose={onClose} title={enquiry ? 'Edit enquiry' : 'New enquiry'} footer={<Button title="Save enquiry" loading={m.isPending} disabled={!form.name.trim() || !form.phone} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Segmented value={form.type} onChange={(v) => set('type', v)} options={[{ value: 'service', label: 'Needs a service', icon: 'construct-outline' }, { value: 'sales', label: 'Wants to buy', icon: 'cart-outline' }]} />
      <Field label="Name" required error={e('name')}>
        <Input value={form.name} onChangeText={(v) => set('name', v)} maxLength={150} />
      </Field>
      <Field label="Phone" required error={e('phone')}>
        <Input value={form.phone} onChangeText={(v) => set('phone', v.replace(/[^\d+ ]/g, ''))} keyboardType="phone-pad" maxLength={16} placeholder="10-digit mobile" />
      </Field>
      {!!match && (
        <View style={{ padding: 10, borderRadius: radius.sm, backgroundColor: colors.greenSoft }}>
          <Text style={{ color: colors.green, fontSize: 13 }}>
            Already a customer: <Text style={{ fontWeight: '700' }}>{match.name}</Text>. The enquiry will be linked to them.
          </Text>
        </View>
      )}
      <Field label={sales ? 'Product they want' : 'Product'} error={e('product')}>
        <Input value={form.product} onChangeText={(v) => set('product', v)} maxLength={150} placeholder={sales ? 'e.g. 1.5 ton split AC' : 'e.g. Split AC, washing machine'} />
      </Field>
      <Field label={sales ? 'What they asked for' : 'The problem, in their words'} error={e('details')}>
        <Input value={form.details} onChangeText={(v) => set('details', v)} multiline maxLength={2000} />
      </Field>
      {sales && (
        <Field label="What the sale could be worth (₹)" error={e('expected_value')}>
          <Input value={form.expected} onChangeText={(v) => set('expected', v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0" />
        </Field>
      )}
      <DateTimeField label="Call back on" value={callAt} onChange={setCallAt} allowClear error={e('follow_up_at')} />
      <PickerField label="Who follows it up" value={office.find((s) => s.id === form.assigned_to)?.name ?? enquiry?.assignee?.name ?? 'Anyone'} onPress={() => setPicking('staff')} error={e('assigned_to')} />
      <PickerField label="How did they reach you?" value={SOURCES.find((s) => s.value === form.source)?.label} onPress={() => setPicking('source')} error={e('source')} />
      <PickerField label="Brand" value={lookups?.brands?.find((b) => b.id === form.brand_id)?.name ?? enquiry?.brand?.name ?? 'Not known'} onPress={() => setPicking('brand')} error={e('brand_id')} />
      <Field label="Address" error={e('address')}>
        <Input value={form.address} onChangeText={(v) => set('address', v)} maxLength={500} />
      </Field>
      <Field label="City" error={e('city')}>
        <Input value={form.city} onChangeText={(v) => set('city', v)} maxLength={100} />
      </Field>
      <SelectSheet open={picking === 'source'} onClose={() => setPicking(null)} title="How did they reach you?" value={form.source} onSelect={(v) => set('source', v)} options={SOURCES} />
      <SelectSheet open={picking === 'brand'} onClose={() => setPicking(null)} title="Brand" value={form.brand_id ?? 0} onSelect={(v) => set('brand_id', v || null)} options={[{ value: 0, label: 'Not known' }, ...(lookups?.brands ?? []).map((b) => ({ value: b.id, label: b.name }))]} />
      <SelectSheet open={picking === 'staff'} onClose={() => setPicking(null)} title="Who follows it up" value={form.assigned_to ?? 0} onSelect={(v) => set('assigned_to', v || null)} options={[{ value: 0, label: 'Anyone' }, ...office.map((s) => ({ value: s.id, label: s.name }))]} />
    </Sheet>
  );
}
