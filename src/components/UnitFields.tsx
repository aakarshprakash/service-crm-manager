import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLookups } from '@/lib/hooks';
import type { CustomerProduct } from '@/lib/types';
import { Text } from '@/components/Text';
import { toast } from '@/components/toast';
import { Field, Input, Muted } from '@/components/ui';
import { DateField, PickerField, SelectSheet } from '@/components/pickers';
import { colors, radius } from '@/components/theme';

/** A customer's unit (the appliance), as the web's job card edits it. All optional; ids as strings ('' = none). */
export interface ProductDraft {
  model_no: string;
  brand_id: string;
  category_id: string;
  serial_no: string;
  outdoor_serial_no: string;
  purchase_date: string;
  warranty_type: string;
  warranty_expiry: string;
  dealer_id: string;
}

export const emptyProduct: ProductDraft = { model_no: '', brand_id: '', category_id: '', serial_no: '', outdoor_serial_no: '', purchase_date: '', warranty_type: '', warranty_expiry: '', dealer_id: '' };

/** A saved unit as an editable draft. */
export function unitDraft(unit?: CustomerProduct | null): ProductDraft {
  const s = (v: number | null | undefined) => (v == null ? '' : String(v));
  return {
    model_no: unit?.model_no ?? '',
    brand_id: s(unit?.brand_id ?? unit?.product?.brand?.id),
    category_id: s(unit?.category_id ?? unit?.product?.category?.id),
    serial_no: unit?.serial_no ?? '',
    outdoor_serial_no: unit?.outdoor_serial_no ?? '',
    purchase_date: unit?.purchase_date?.slice(0, 10) ?? '',
    warranty_type: unit?.warranty_type ?? '',
    warranty_expiry: unit?.warranty_expiry?.slice(0, 10) ?? '',
    dealer_id: s(unit?.dealer_id),
  };
}

/** What the API takes for a unit (POST /customers/{id}/products, or products[] on a new customer). */
export function productPayload(p: ProductDraft) {
  return {
    ...p,
    model_no: p.model_no.trim() || null,
    serial_no: p.serial_no.trim() || null,
    outdoor_serial_no: p.outdoor_serial_no.trim() || null,
    brand_id: p.brand_id ? Number(p.brand_id) : null,
    category_id: p.category_id ? Number(p.category_id) : null,
    dealer_id: p.dealer_id ? Number(p.dealer_id) : null,
    warranty_type: p.warranty_type || null,
    purchase_date: p.purchase_date || null,
    warranty_expiry: p.warranty_expiry || null,
  };
}

export const isFilled = (p: ProductDraft) => Object.values(p).some(Boolean);

/** How a saved unit is named in a list: brand, type and model, else its serial number. */
export function unitLabel(u: CustomerProduct): string {
  return [u.brand?.name ?? u.product?.brand?.name, u.category?.name ?? u.product?.category?.name, u.model_no ?? u.product?.model_name].filter(Boolean).join(' · ') || (u.serial_no ? `S/N ${u.serial_no}` : 'Unit');
}

const WARRANTY = [
  { value: 'in_warranty', label: 'In warranty' },
  { value: 'extended', label: 'Extended warranty' },
  { value: 'amc', label: 'AMC' },
  { value: 'out_of_warranty', label: 'Out of warranty' },
];

type Picking = 'brand' | 'category' | 'dealer' | 'warranty' | null;

/**
 * Brand, product type, model, serial numbers, warranty and dealer: the same fields as the web's job card.
 * `fieldError(name)` maps a server error to a field; `extra` goes after the model (the job's product category).
 */
export function UnitFields({ value, onChange, fieldError, extra }: { value: ProductDraft; onChange: (v: ProductDraft) => void; fieldError: (name: string) => string | undefined; extra?: React.ReactNode }) {
  const lookups = useLookups();
  const { can } = useAuth();
  const qc = useQueryClient();
  const [picking, setPicking] = useState<Picking>(null);
  const set = (k: keyof ProductDraft, v: string) => onChange({ ...value, [k]: v });
  const l = lookups.data;
  const nameOf = (list: { id: number; name: string }[] | undefined, id: string) => list?.find((x) => String(x.id) === id)?.name ?? null;

  // Instant add, as on the web: create the brand / type, refresh the lists and select it.
  const quickAdd = can('master.quick_add');
  const add = (type: 'brands' | 'categories', key: 'brand_id' | 'category_id') => async (name: string) => {
    try {
      const res = await api.post<Envelope<{ id: number }> & { message?: string }>(`/master/quick/${type}`, { name });
      await qc.invalidateQueries({ queryKey: ['lookups'] });
      onChange({ ...value, [key]: String(res.data.id) });
      toast.success(res.message ?? 'Added.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not add it.');
    }
  };

  // Models typed before: this brand's first, then the rest, matching what is being typed.
  const suggestions = useMemo(() => {
    const all = l?.model_suggestions ?? [];
    const typed = value.model_no.trim().toLowerCase();
    const ordered = [...all.filter((m) => value.brand_id && String(m.brand_id) === value.brand_id), ...all].map((m) => m.model_no);
    return [...new Set(ordered)].filter((m) => (!typed || m.toLowerCase().includes(typed)) && m.toLowerCase() !== typed).slice(0, 6);
  }, [l?.model_suggestions, value.brand_id, value.model_no]);

  return (
    <View style={{ gap: 12 }}>
      <Text style={{ fontSize: 12, fontWeight: '700', color: colors.muted, letterSpacing: 0.5 }}>UNIT</Text>
      <PickerField label="Brand" value={nameOf(l?.brands, value.brand_id)} onPress={() => setPicking('brand')} error={fieldError('brand_id')} />
      <PickerField label="Product type" value={nameOf(l?.categories, value.category_id)} onPress={() => setPicking('category')} error={fieldError('category_id')} />
      <Field label="Model" error={fieldError('model_no')} hint="Type it as shown on the unit.">
        <Input value={value.model_no} onChangeText={(v) => set('model_no', v)} autoCapitalize="characters" autoCorrect={false} maxLength={150} placeholder="e.g. GLS18I5FWBEV" />
      </Field>
      {suggestions.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: -4 }}>
          {suggestions.map((m) => (
            <Pressable key={m} onPress={() => set('model_no', m)} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.sm, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border }}>
              <Text style={{ fontSize: 12, color: colors.text }}>{m}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {extra}

      <Text style={{ fontSize: 12, fontWeight: '700', color: colors.muted, letterSpacing: 0.5, marginTop: 4 }}>SERIAL NUMBERS</Text>
      <Field label="Serial no." error={fieldError('serial_no')}>
        <Input value={value.serial_no} onChangeText={(v) => set('serial_no', v)} autoCapitalize="characters" autoCorrect={false} />
      </Field>
      <Field label="Outdoor serial no." error={fieldError('outdoor_serial_no')} hint="Split ACs only">
        <Input value={value.outdoor_serial_no} onChangeText={(v) => set('outdoor_serial_no', v)} autoCapitalize="characters" autoCorrect={false} />
      </Field>

      <Text style={{ fontSize: 12, fontWeight: '700', color: colors.muted, letterSpacing: 0.5, marginTop: 4 }}>PURCHASE & WARRANTY</Text>
      <PickerField label="Warranty" value={WARRANTY.find((w) => w.value === value.warranty_type)?.label ?? null} onPress={() => setPicking('warranty')} error={fieldError('warranty_type')} />
      <DateField label="Warranty expiry" value={value.warranty_expiry} onChange={(v) => set('warranty_expiry', v)} error={fieldError('warranty_expiry')} />
      <DateField label="Purchase date" value={value.purchase_date} onChange={(v) => set('purchase_date', v)} error={fieldError('purchase_date')} />
      {(l?.dealers?.length ?? 0) > 0 && <PickerField label="Dealer" value={nameOf(l?.dealers, value.dealer_id)} onPress={() => setPicking('dealer')} error={fieldError('dealer_id')} />}
      {(value.warranty_expiry || value.purchase_date) && (
        <Pressable onPress={() => onChange({ ...value, warranty_expiry: '', purchase_date: '' })} hitSlop={6}>
          <Muted style={{ fontSize: 12 }}>Clear the dates</Muted>
        </Pressable>
      )}

      <SelectSheet
        open={picking === 'brand'}
        onClose={() => setPicking(null)}
        title="Brand"
        value={value.brand_id ? Number(value.brand_id) : undefined}
        onSelect={(v) => set('brand_id', String(v))}
        options={(l?.brands ?? []).map((b) => ({ value: b.id, label: b.name }))}
        onCreate={quickAdd ? add('brands', 'brand_id') : undefined}
        createLabel={(t) => `Add brand “${t}”`}
      />
      <SelectSheet
        open={picking === 'category'}
        onClose={() => setPicking(null)}
        title="Product type"
        value={value.category_id ? Number(value.category_id) : undefined}
        onSelect={(v) => set('category_id', String(v))}
        options={(l?.categories ?? []).map((c) => ({ value: c.id, label: c.name }))}
        onCreate={quickAdd ? add('categories', 'category_id') : undefined}
        createLabel={(t) => `Add type “${t}”`}
      />
      <SelectSheet open={picking === 'dealer'} onClose={() => setPicking(null)} title="Dealer" value={value.dealer_id ? Number(value.dealer_id) : undefined} onSelect={(v) => set('dealer_id', String(v))} options={(l?.dealers ?? []).map((d) => ({ value: d.id, label: d.name }))} />
      <SelectSheet open={picking === 'warranty'} onClose={() => setPicking(null)} title="Warranty" value={value.warranty_type || undefined} onSelect={(v) => set('warranty_type', v)} options={WARRANTY} />
    </View>
  );
}
