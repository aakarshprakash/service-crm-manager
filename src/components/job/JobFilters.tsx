import { useState } from 'react';
import { View } from 'react-native';
import { useLookups, useStaffOptions } from '@/lib/hooks';
import { Text } from '@/components/Text';
import { Button, Sheet } from '@/components/ui';
import { Chip, DateField, PickerField, SelectSheet, type Option } from '@/components/pickers';
import { colors } from '@/components/theme';

/** The Jobs list's filter panel, as on the web. Every value is a string; '' = any. */
export interface Filters {
  technician_id: string; // id or 'unassigned'
  priority: string;
  service_location_id: string; // id or 'none'
  complaint_type_id: string;
  brand_id: string;
  call_type: string;
  warranty: string; // under | out
  part_order: string; // not_ordered | ordered | arrived
  branch_id: string;
  from: string;
  to: string;
  sort: string; // '' newest | oldest | scheduled | priority
}

export const emptyFilters: Filters = { technician_id: '', priority: '', service_location_id: '', complaint_type_id: '', brand_id: '', call_type: '', warranty: '', part_order: '', branch_id: '', from: '', to: '', sort: '' };

/** The filters in use, as API query parameters (sort is applied separately). */
export function filterParams(f: Filters): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(f)) if (v && k !== 'sort') out[k] = v;
  return out;
}

export const activeFilterCount = (f: Filters) => Object.entries(f).filter(([k, v]) => v && k !== 'sort').length;

const ANY: Option<string> = { value: '', label: 'Any' };

type Picking = 'technician' | 'location' | 'type' | 'brand' | 'branch' | null;

const PRIORITY = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];
const CALL_TYPES = [
  { value: 'crm_call', label: 'CRM call' },
  { value: 'walk_in', label: 'Walk-in' },
  { value: 'referral', label: 'Referral' },
  { value: 'portal', label: 'Customer portal' },
];
const WARRANTY = [
  { value: 'under', label: 'Under warranty' },
  { value: 'out', label: 'Out of warranty' },
];
const PART_ORDER = [
  { value: 'not_ordered', label: 'Part not ordered' },
  { value: 'ordered', label: 'Part ordered' },
  { value: 'arrived', label: 'Parts arrived' },
];
const SORT = [
  { value: '', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'scheduled', label: 'Visit date' },
  { value: 'priority', label: 'Priority' },
];

export function JobFilters({ value, onApply, onClose, showSort }: { value: Filters; onApply: (f: Filters) => void; onClose: () => void; showSort: boolean }) {
  const lookups = useLookups();
  const techs = useStaffOptions('technician');
  const [f, setF] = useState<Filters>(value);
  const [picking, setPicking] = useState<Picking>(null);
  const set = (k: keyof Filters, v: string) => setF((x) => ({ ...x, [k]: v }));
  const l = lookups.data;
  const named = (list: { id: number; name: string }[] | undefined): Option<string>[] => (list ?? []).map((x) => ({ value: String(x.id), label: x.name }));
  const nameIn = (opts: Option<string>[], v: string) => opts.find((o) => o.value === v)?.label ?? null;

  const techOpts: Option<string>[] = [{ value: 'unassigned', label: 'Unassigned' }, ...named(techs.data)];
  const locationOpts: Option<string>[] = [{ value: 'none', label: 'No location set' }, ...(l?.service_locations ?? []).map((x) => ({ value: String(x.id), label: x.name, detail: x.city ?? undefined }))];
  const typeOpts = named(l?.complaint_types);
  const brandOpts = named(l?.brands);
  const branchOpts = named(l?.branches);

  const chips = (k: keyof Filters, options: { value: string; label: string }[]) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {options.map((o) => (
        <Chip key={o.value} label={o.label} on={f[k] === o.value} onPress={() => set(k, f[k] === o.value && k !== 'sort' ? '' : o.value)} />
      ))}
    </View>
  );
  const heading = (t: string) => <Text style={{ fontSize: 12, fontWeight: '700', color: colors.muted, letterSpacing: 0.5, marginTop: 4 }}>{t}</Text>;

  return (
    <Sheet
      open
      onClose={onClose}
      title="Filter jobs"
      footer={
        <>
          <Button title="Clear all" variant="secondary" onPress={() => setF(emptyFilters)} style={{ flex: 1 }} />
          <Button
            title="Show jobs"
            onPress={() => {
              onApply(f);
              onClose();
            }}
            style={{ flex: 1 }}
          />
        </>
      }
    >
      <PickerField label="Technician" value={nameIn(techOpts, f.technician_id)} placeholder="Anyone" onPress={() => setPicking('technician')} icon="person-outline" />
      {heading('PRIORITY')}
      {chips('priority', PRIORITY)}
      {(l?.service_locations?.length ?? 0) > 0 && <PickerField label="Service location" value={nameIn(locationOpts, f.service_location_id)} placeholder="Any" onPress={() => setPicking('location')} />}
      <PickerField label="Service type" value={nameIn(typeOpts, f.complaint_type_id)} placeholder="Any" onPress={() => setPicking('type')} />
      {brandOpts.length > 0 && <PickerField label="Brand" value={nameIn(brandOpts, f.brand_id)} placeholder="Any" onPress={() => setPicking('brand')} />}
      {branchOpts.length > 1 && <PickerField label="Branch" value={nameIn(branchOpts, f.branch_id)} placeholder="Any" onPress={() => setPicking('branch')} />}
      {heading('CALL TYPE')}
      {chips('call_type', CALL_TYPES)}
      {heading('WARRANTY')}
      {chips('warranty', WARRANTY)}
      {heading('PARTS (PART PENDING JOBS)')}
      {chips('part_order', PART_ORDER)}
      {heading('LOGGED BETWEEN')}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <DateField label="From" value={f.from} onChange={(v) => set('from', v)} allowClear />
        </View>
        <View style={{ flex: 1 }}>
          <DateField label="To" value={f.to} onChange={(v) => set('to', v)} min={f.from || undefined} allowClear />
        </View>
      </View>
      {showSort && (
        <>
          {heading('ORDER')}
          {chips('sort', SORT)}
        </>
      )}

      <SelectSheet open={picking === 'technician'} onClose={() => setPicking(null)} title="Technician" value={f.technician_id || undefined} onSelect={(v) => set('technician_id', v)} options={[ANY, ...techOpts]} />
      <SelectSheet open={picking === 'location'} onClose={() => setPicking(null)} title="Service location" value={f.service_location_id || undefined} onSelect={(v) => set('service_location_id', v)} options={[ANY, ...locationOpts]} />
      <SelectSheet open={picking === 'type'} onClose={() => setPicking(null)} title="Service type" value={f.complaint_type_id || undefined} onSelect={(v) => set('complaint_type_id', v)} options={[ANY, ...typeOpts]} />
      <SelectSheet open={picking === 'brand'} onClose={() => setPicking(null)} title="Brand" value={f.brand_id || undefined} onSelect={(v) => set('brand_id', v)} options={[ANY, ...brandOpts]} />
      <SelectSheet open={picking === 'branch'} onClose={() => setPicking(null)} title="Branch" value={f.branch_id || undefined} onSelect={(v) => set('branch_id', v)} options={[ANY, ...branchOpts]} />
    </Sheet>
  );
}
