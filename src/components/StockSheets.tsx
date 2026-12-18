import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api, type Paginated } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fieldError, useApiMutation, useDebounced, useLookups, useStaffOptions } from '@/lib/hooks';
import { money, qty, toMajor, toMinor } from '@/lib/format';
import type { InventoryItem, StockRow } from '@/lib/types';
import { Text } from '@/components/Text';
import { Button, Field, Input, Muted, Segmented, Sheet, Stepper } from '@/components/ui';
import { PickerField, SelectSheet } from '@/components/pickers';
import { SearchBox } from '@/components/PagedList';
import { colors, radius } from '@/components/theme';

export const STOCK_KEYS = [['stock'], ['tech-stock'], ['line-items'], ['stock-items'], ['dashboard']];
type Item = { item_id: number; name: string; unit_of_measure: string; unit_price: number };
const isWhole = (unit: string) => unit === 'nos';

function BranchPicker({ label = 'Branch', value, onChange, error, not }: { label?: string; value: number | null; onChange: (v: number) => void; error?: string; not?: number }) {
  const { data } = useLookups();
  const [open, setOpen] = useState(false);
  const branches = (data?.branches ?? []).filter((b) => b.id !== not);
  return (
    <>
      <PickerField label={label} required value={branches.find((b) => b.id === value)?.name} onPress={() => setOpen(true)} error={error} />
      <SelectSheet open={open} onClose={() => setOpen(false)} title={label} value={value} onSelect={onChange} options={branches.map((b) => ({ value: b.id, label: b.name }))} />
    </>
  );
}

/** The branch stock goes to when nobody chose one: the user's own, else the only or first one. */
function useHomeBranch(): number | null {
  const { user } = useAuth();
  const { data } = useLookups();
  return user?.branch_id ?? data?.branches[0]?.id ?? null;
}

/** Choose a part from the list, to add stock of it. */
function ItemPicker({ onPick, onClose }: { onPick: (i: Item) => void; onClose: () => void }) {
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim(), 250);
  const q = useQuery({ queryKey: ['stock-items', term], queryFn: () => api.get<Paginated<InventoryItem>>('/inventory/items', { search: term || undefined, active: 1, per_page: 25 }) });
  const rows = q.data?.data ?? [];
  return (
    <Sheet open onClose={onClose} title="Which part?">
      <SearchBox value={search} onChange={setSearch} placeholder="Part name or code" />
      {rows.length ? (
        <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, overflow: 'hidden' }}>
          {rows.map((i, n) => (
            <Pressable key={i.id} accessibilityRole="button" onPress={() => onPick({ item_id: i.id, name: i.name, unit_of_measure: i.unit_of_measure, unit_price: i.unit_price })} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderTopWidth: n ? 1 : 0, borderTopColor: colors.border, backgroundColor: pressed ? colors.bg : '#fff' })}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '600', color: colors.text }}>{i.name}</Text>
                <Muted style={{ fontSize: 12 }}>{i.code}</Muted>
              </View>
              <Muted>
                {qty(i.stock_total ?? 0)} {i.unit_of_measure}
              </Muted>
            </Pressable>
          ))}
        </View>
      ) : (
        <Muted style={{ textAlign: 'center', padding: 12 }}>{q.isLoading ? 'Searching…' : 'No part matches. Add it first with “New part”.'}</Muted>
      )}
    </Sheet>
  );
}

/** Parts that came in from a supplier. */
export function StockInSheet({ row, onClose }: { row?: StockRow; onClose: () => void }) {
  const home = useHomeBranch();
  const several = (useLookups().data?.branches.length ?? 0) > 1;
  const [item, setItem] = useState<Item | null>(row ?? null);
  const [picking, setPicking] = useState(!row);
  const [branch, setBranch] = useState<number | null>(row?.branch_id ?? null);
  const [count, setCount] = useState('1');
  const [cost, setCost] = useState('');
  const [bill, setBill] = useState('');
  const branchId = branch ?? home;
  const m = useApiMutation(() => api.post('/inventory/stock-in', { branch_id: branchId, invoice_ref: bill.trim() || null, lines: [{ item_id: item?.item_id, quantity: Number(count), unit_cost: toMinor(cost) }] }), { invalidate: STOCK_KEYS, toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  if (picking) return <ItemPicker onClose={() => (item ? setPicking(false) : onClose())} onPick={(i) => { setItem(i); setPicking(false); }} />;
  return (
    <Sheet open onClose={onClose} title="Add stock" footer={<Button title="Add to stock" loading={m.isPending} disabled={!item || !branchId || !Number(count) || cost === ''} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <PickerField label="Part" required value={item?.name} onPress={() => setPicking(true)} error={e('lines.0.item_id')} />
      {several && <BranchPicker value={branchId} onChange={setBranch} error={e('branch_id')} />}
      <Field label={`How many came in (${item?.unit_of_measure})`} required error={e('lines.0.quantity')}>
        <Stepper value={count} onChange={setCount} min={isWhole(item?.unit_of_measure ?? 'nos') ? 1 : 0.1} step={1} decimals={isWhole(item?.unit_of_measure ?? 'nos') ? 0 : 3} />
      </Field>
      <Field label="Price you paid for one (₹)" required hint={item ? `You sell it at ${money(item.unit_price)}.` : undefined} error={e('lines.0.unit_cost')}>
        <Input value={cost} onChangeText={(v) => setCost(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0" />
      </Field>
      <Field label="Supplier’s bill number" error={e('invoice_ref')}>
        <Input value={bill} onChangeText={setBill} maxLength={100} autoCapitalize="characters" />
      </Field>
    </Sheet>
  );
}

/** Put the count right after looking at the shelf. The API takes the change, so this works it out from the real count. */
export function StockCountSheet({ row, onClose }: { row: StockRow; onClose: () => void }) {
  const now = Number(row.quantity_available);
  const [real, setReal] = useState(String(now));
  const [reason, setReason] = useState('');
  const change = Math.round((Number(real || 0) - now) * 1000) / 1000;
  const m = useApiMutation(() => api.post('/inventory/adjust', { branch_id: row.branch_id, item_id: row.item_id, quantity: change, reason: reason.trim() }), { invalidate: STOCK_KEYS, toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Sheet open onClose={onClose} title="Correct the count" footer={<Button title="Save" loading={m.isPending} disabled={!change || real === '' || reason.trim().length < 3} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Text style={{ fontWeight: '700', color: colors.text }}>{row.name}</Text>
      <Muted>
        The app says {qty(now)} {row.unit_of_measure} at {row.branch_name}.
      </Muted>
      <Field label={`How many are really there (${row.unit_of_measure})`} required error={e('quantity')} hint={change ? `${change > 0 ? 'Adds' : 'Takes off'} ${qty(Math.abs(change))}.` : undefined}>
        <Input value={real} onChangeText={(v) => setReal(v.replace(isWhole(row.unit_of_measure) ? /\D/g : /[^\d.]/g, ''))} keyboardType="decimal-pad" selectTextOnFocus style={{ fontSize: 20, height: 54 }} />
      </Field>
      <Field label="Why it is different" required error={e('reason')}>
        <Input value={reason} onChangeText={setReason} maxLength={500} placeholder="e.g. Damaged, counted again" />
      </Field>
    </Sheet>
  );
}

/** Parts handed to a technician to carry. They leave the branch's stock. */
export function GiveToTechnicianSheet({ row, onClose }: { row: StockRow; onClose: () => void }) {
  const { data: techs } = useStaffOptions('technician');
  const [who, setWho] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [count, setCount] = useState('1');
  const [note, setNote] = useState('');
  const left = Number(row.quantity_available);
  const whole = isWhole(row.unit_of_measure);
  const m = useApiMutation(() => api.post('/inventory/technician-stock/allocate', { technician_id: who, item_id: row.item_id, branch_id: row.branch_id, quantity: Number(count), remarks: note.trim() || null }), { invalidate: STOCK_KEYS, toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Sheet open onClose={onClose} title="Give to a technician" footer={<Button title="Give" loading={m.isPending} disabled={!who || !Number(count) || Number(count) > left} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Text style={{ fontWeight: '700', color: colors.text }}>{row.name}</Text>
      <Muted>
        {qty(left)} {row.unit_of_measure} at {row.branch_name}
      </Muted>
      <PickerField label="Technician" required value={techs?.find((t) => t.id === who)?.name} onPress={() => setPicking(true)} error={e('technician_id')} />
      <Field label={`How many (${row.unit_of_measure})`} required error={e('quantity') ?? e('item_id') ?? e('branch_id')}>
        <Stepper value={count} onChange={setCount} max={left} min={whole ? 1 : 0.1} step={1} decimals={whole ? 0 : 3} />
      </Field>
      <Field label="Note" error={e('remarks')}>
        <Input value={note} onChangeText={setNote} maxLength={500} />
      </Field>
      <SelectSheet open={picking} onClose={() => setPicking(false)} title="Technician" value={who} onSelect={setWho} options={(techs ?? []).map((t) => ({ value: t.id, label: t.name }))} />
    </Sheet>
  );
}

/** Parts sent from one branch to another. */
export function MoveStockSheet({ row, onClose }: { row: StockRow; onClose: () => void }) {
  const [to, setTo] = useState<number | null>(null);
  const [count, setCount] = useState('1');
  const left = Number(row.quantity_available);
  const whole = isWhole(row.unit_of_measure);
  const m = useApiMutation(() => api.post('/inventory/transfer', { from_branch_id: row.branch_id, to_branch_id: to, item_id: row.item_id, quantity: Number(count) }), { invalidate: STOCK_KEYS, toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Sheet open onClose={onClose} title="Move to another branch" footer={<Button title="Move" loading={m.isPending} disabled={!to || !Number(count) || Number(count) > left} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Text style={{ fontWeight: '700', color: colors.text }}>{row.name}</Text>
      <Muted>
        {qty(left)} {row.unit_of_measure} at {row.branch_name}
      </Muted>
      <BranchPicker label="Move to" value={to} onChange={setTo} not={row.branch_id} error={e('to_branch_id')} />
      <Field label={`How many (${row.unit_of_measure})`} required error={e('quantity')}>
        <Stepper value={count} onChange={setCount} max={left} min={whole ? 1 : 0.1} step={1} decimals={whole ? 0 : 3} />
      </Field>
    </Sheet>
  );
}

const UNITS = ['nos', 'ml', 'ltr', 'gram', 'kg', 'metre'];
type Kind = 'spare' | 'consumable' | 'common';

/** A new part in the price list, or a change to one: its name, selling price and when to warn. */
export function PartSheet({ row, onClose }: { row?: StockRow; onClose: () => void }) {
  const [form, setForm] = useState({ name: row?.name ?? '', code: row?.code ?? '', type: (row?.type ?? 'spare') as Kind, unit: row?.unit_of_measure ?? 'nos', price: toMajor(row?.unit_price), min: row && Number(row.reorder_level) ? qty(row.reorder_level) : '' });
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const body = { name: form.name.trim(), code: form.code.trim(), type: form.type, unit_of_measure: form.unit, unit_price: toMinor(form.price), reorder_level: form.min ? Number(form.min) : 0 };
  const m = useApiMutation(() => (row ? api.patch(`/inventory/items/${row.item_id}`, body) : api.post('/inventory/items', body)), { invalidate: STOCK_KEYS, toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Sheet open onClose={onClose} title={row ? 'Edit part' : 'New part'} footer={<Button title="Save part" loading={m.isPending} disabled={!form.name.trim() || !form.code.trim()} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Field label="Part name" required error={e('name')}>
        <Input value={form.name} onChangeText={(v) => set('name', v)} maxLength={150} />
      </Field>
      <Field label="Part code" required error={e('code')}>
        <Input value={form.code} onChangeText={(v) => set('code', v.replace(/[^A-Za-z0-9._\-/]/g, ''))} maxLength={50} autoCapitalize="characters" />
      </Field>
      <Field label="Selling price of one (₹)" required error={e('unit_price')}>
        <Input value={form.price} onChangeText={(v) => set('price', v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0" />
      </Field>
      <Field label="Kind" error={e('type')} hint={form.type === 'common' ? 'Not counted in stock, e.g. screws.' : undefined}>
        <Segmented value={form.type} onChange={(v) => set('type', v)} options={[{ value: 'spare', label: 'Spare part' }, { value: 'consumable', label: 'Used up' }, { value: 'common', label: 'Not counted' }]} />
      </Field>
      <Field label="Counted in" error={e('unit_of_measure')}>
        <Segmented columns={3} value={form.unit} onChange={(v) => set('unit', v)} options={UNITS.map((u) => ({ value: u, label: u }))} />
      </Field>
      <Field label="Warn me when only this many are left" error={e('reorder_level')}>
        <Input value={form.min} onChangeText={(v) => set('min', v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="No warning" />
      </Field>
    </Sheet>
  );
}
