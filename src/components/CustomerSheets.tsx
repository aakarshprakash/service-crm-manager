import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api, type Envelope, type Paginated } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fieldError, useApiMutation, useDebounced, useLookups } from '@/lib/hooks';
import type { Customer } from '@/lib/types';
import { Text } from '@/components/Text';
import { Button, Field, Input, Muted, Sheet } from '@/components/ui';
import { PickerField, SelectSheet } from '@/components/pickers';
import { SearchBox } from '@/components/PagedList';
import { colors, radius } from '@/components/theme';

const phoneOnly = (v: string) => v.replace(/[^\d+]/g, '');

/** Add a customer, or change one's details. */
export function CustomerSheet({ customer, start, onSaved, onClose }: { customer?: Customer; /** What was typed in the search, to start from. */ start?: string; onSaved?: (c: Customer) => void; onClose: () => void }) {
  const { data: lookups } = useLookups();
  const branches = lookups?.branches ?? [];
  const typedPhone = start && /^[\d+ ]+$/.test(start);
  const [form, setForm] = useState({
    name: customer?.name ?? (typedPhone ? '' : start ?? ''),
    phone: customer?.phone ?? (typedPhone ? phoneOnly(start) : ''),
    alt_phone: customer?.alt_phone ?? '',
    email: customer?.email ?? '',
    address: customer?.address ?? '',
    city: customer?.city ?? '',
    pincode: customer?.pincode ?? '',
    gstin: customer?.gstin ?? '',
    branch_id: customer?.branch_id ?? null,
  });
  const [picking, setPicking] = useState(false);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const text = (v: string) => v.trim() || null;
  const body = { name: form.name.trim(), phone: form.phone, alt_phone: form.alt_phone || null, email: text(form.email), address: text(form.address), city: text(form.city), pincode: text(form.pincode), gstin: text(form.gstin.toUpperCase()), branch_id: form.branch_id };
  const m = useApiMutation(() => (customer ? api.patch<Envelope<Customer>>(`/customers/${customer.id}`, body) : api.post<Envelope<Customer>>('/customers', body)), {
    invalidate: [['customers'], ['customer'], ['customer-search'], ['job']],
    toastValidation: false,
    onSuccess: (r) => {
      onClose();
      onSaved?.(r.data);
    },
  });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Sheet open onClose={onClose} title={customer ? 'Edit customer' : 'New customer'} footer={<Button title="Save customer" loading={m.isPending} disabled={!form.name.trim() || !form.phone} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Field label="Name" required error={e('name')}>
        <Input value={form.name} onChangeText={(v) => set('name', v)} maxLength={150} />
      </Field>
      <Field label="Phone" required error={e('phone')}>
        <Input value={form.phone} onChangeText={(v) => set('phone', phoneOnly(v))} keyboardType="phone-pad" maxLength={16} placeholder="10-digit mobile" />
      </Field>
      <Field label="Alternate number" error={e('alt_phone')}>
        <Input value={form.alt_phone} onChangeText={(v) => set('alt_phone', phoneOnly(v))} keyboardType="phone-pad" maxLength={16} />
      </Field>
      <Field label="Address" error={e('address')}>
        <Input value={form.address} onChangeText={(v) => set('address', v)} multiline maxLength={500} />
      </Field>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1.4 }}>
          <Field label="City" error={e('city')}>
            <Input value={form.city} onChangeText={(v) => set('city', v)} maxLength={100} />
          </Field>
        </View>
        <View style={{ flex: 1 }}>
          <Field label="PIN code" error={e('pincode')}>
            <Input value={form.pincode} onChangeText={(v) => set('pincode', v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} />
          </Field>
        </View>
      </View>
      <Field label="Email" error={e('email')}>
        <Input value={form.email} onChangeText={(v) => set('email', v)} keyboardType="email-address" autoCapitalize="none" maxLength={150} />
      </Field>
      {(!!lookups?.billing?.gst_registered || !!form.gstin) && (
        <Field label="GSTIN" hint="Only for a business that wants a GST bill." error={e('gstin')}>
          <Input value={form.gstin} onChangeText={(v) => set('gstin', v.toUpperCase().replace(/[^0-9A-Z]/g, ''))} autoCapitalize="characters" maxLength={15} />
        </Field>
      )}
      {branches.length > 1 && <PickerField label="Branch" value={branches.find((b) => b.id === form.branch_id)?.name ?? 'No branch'} onPress={() => setPicking(true)} error={e('branch_id')} />}
      <SelectSheet open={picking} onClose={() => setPicking(false)} title="Branch" value={form.branch_id ?? 0} onSelect={(v) => set('branch_id', v || null)} options={[{ value: 0, label: 'No branch' }, ...branches.map((b) => ({ value: b.id, label: b.name }))]} />
    </Sheet>
  );
}

export type PickedCustomer = { id?: number; name: string; phone: string };

/**
 * Choose who a bill or estimate is for. `typed`: someone new needs only a name and phone, and is saved with the bill;
 * otherwise they are added as a customer first, by staff who may do that.
 */
export function CustomerPicker({ title, typed, onPick, onClose }: { title: string; typed?: boolean; onPick: (c: PickedCustomer) => void; onClose: () => void }) {
  const { can } = useAuth();
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [fresh, setFresh] = useState<{ name: string; phone: string } | null>(null);
  const term = useDebounced(search.trim(), 300);
  const q = useQuery({ queryKey: ['customer-search', term, 'picker'], queryFn: () => api.get<Paginated<Customer>>('/customers', { search: term || undefined, per_page: 15 }) });
  if (adding) return <CustomerSheet start={search.trim()} onSaved={onPick} onClose={() => setAdding(false)} />;

  if (fresh) {
    const ok = !!fresh.name.trim() && /^\+?\d{10,15}$/.test(fresh.phone);
    return (
      <Sheet open onClose={onClose} title="New customer" footer={<><Button title="Back" variant="secondary" onPress={() => setFresh(null)} /><Button title="Next" style={{ flex: 1 }} disabled={!ok} onPress={() => onPick({ name: fresh.name.trim(), phone: fresh.phone })} /></>}>
        <Field label="Name" required>
          <Input value={fresh.name} onChangeText={(name) => setFresh({ ...fresh, name })} maxLength={150} />
        </Field>
        <Field label="Phone" required>
          <Input value={fresh.phone} onChangeText={(v) => setFresh({ ...fresh, phone: phoneOnly(v) })} keyboardType="phone-pad" maxLength={16} placeholder="10-digit mobile" />
        </Field>
      </Sheet>
    );
  }

  const rows = q.data?.data ?? [];
  const start = () => {
    const s = search.trim();
    if (typed) setFresh(/^[\d+ ]+$/.test(s) ? { name: '', phone: phoneOnly(s) } : { name: s, phone: '' });
    else setAdding(true);
  };
  return (
    <Sheet open onClose={onClose} title={title} footer={typed || can('customers.manage') ? <Button title="New customer" icon="person-add-outline" variant="secondary" style={{ flex: 1 }} onPress={start} /> : undefined}>
      <SearchBox value={search} onChange={setSearch} placeholder="Name or phone" />
      {rows.length ? (
        <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, overflow: 'hidden' }}>
          {rows.map((c, i) => (
            <Pressable key={c.id} accessibilityRole="button" onPress={() => onPick({ id: c.id, name: c.name, phone: c.phone })} style={({ pressed }) => ({ padding: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, backgroundColor: pressed ? colors.bg : '#fff' })}>
              <Text style={{ fontWeight: '600', color: colors.text }}>{c.name}</Text>
              <Muted style={{ fontSize: 12 }}>{[c.phone, c.city].filter(Boolean).join(' · ')}</Muted>
            </Pressable>
          ))}
        </View>
      ) : (
        <Muted style={{ textAlign: 'center', padding: 12 }}>{q.isLoading ? 'Searching…' : `No customer matches “${term}”.`}</Muted>
      )}
    </Sheet>
  );
}
