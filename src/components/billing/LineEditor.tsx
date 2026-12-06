import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api, type Paginated } from '@/lib/api';
import { useDebounced } from '@/lib/hooks';
import { money, qty, toMajor, toMinor } from '@/lib/format';
import { GST_RATES, hsnDigits } from '@/lib/gst';
import type { InventoryItem } from '@/lib/types';
import { Text } from '@/components/Text';
import { Button, Field, Icon, Input, Muted, Segmented, Sheet } from '@/components/ui';
import { Chip } from '@/components/pickers';
import { colors, radius } from '@/components/theme';

/** One line of a bill or estimate as it is typed: money and quantities stay text until saved. */
export interface Line {
  key: number;
  type: 'service' | 'part';
  /** A part from the price list (on a bill: sold from branch stock). */
  item: Pick<InventoryItem, 'id' | 'code' | 'name' | 'unit_of_measure'> & { gst_rate?: number | string | null; stock_total?: number | string | null } | null;
  description: string;
  /** Estimates only: longer text printed under the name. */
  details: string;
  /** Estimates only: Nos, Mtr, Set… */
  unit: string;
  hsn: string;
  quantity: string;
  unit_price: string;
  /** null: the part's own rate, else Settings → GST. */
  gst_rate: number | null;
}

let nextKey = 1;
export const newLineKey = () => nextKey++;
export const blankLine = (type: Line['type'] = 'service'): Line => ({ key: newLineKey(), type, item: null, description: '', details: '', unit: type === 'part' ? 'Nos' : '', hsn: '', quantity: '1', unit_price: '', gst_rate: null });
export const lineTotal = (l: Line) => Math.round((parseFloat(l.quantity) || 0) * toMinor(l.unit_price));

/** The item's own GST rate, if the price list has one. */
export const itemRate = (item: Line['item']) => (item?.gst_rate !== null && item?.gst_rate !== undefined && item.gst_rate !== '' ? Number(item.gst_rate) : null);

/** A part from the price list as a new line. */
export function partLine(item: InventoryItem, estimate: boolean): Line {
  return {
    ...blankLine('part'),
    item,
    description: estimate ? item.name : '',
    unit: item.unit_of_measure,
    hsn: item.hsn_code ?? '',
    unit_price: toMajor(item.unit_price) || '0',
  };
}

const num = (v: string) => v.replace(/[^\d.]/g, '');

interface Props {
  lines: Line[];
  onChange: (lines: Line[]) => void;
  /** GST bill or estimate: each line shows its rate and the part's HSN code. */
  isGst: boolean;
  rateOf: (l: Line) => number;
  /** Estimates: details and unit on each line, and parts are never limited to what is in stock. */
  estimate?: boolean;
  /** Bills: parts come out of this branch's stock. */
  branchId?: number | null;
  errorOf: (i: number) => string | undefined;
  /** Each line's amount as it adds up to the total (after GST on a GST bill). */
  amountOf: (l: Line, i: number) => number;
}

/** The lines of a bill or estimate, one card each, with Add service / Add part below. */
export function LineEditor({ lines, onChange, isGst, rateOf, estimate, branchId, errorOf, amountOf }: Props) {
  const [picking, setPicking] = useState(false);
  const update = (key: number, patch: Partial<Line>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const remove = (key: number) => onChange(lines.filter((l) => l.key !== key));

  return (
    <View style={{ gap: 12 }}>
      {lines.map((l, i) => {
        const stock = Number(l.item?.stock_total ?? 0);
        const short = !estimate && !!l.item && l.item.stock_total !== undefined && (parseFloat(l.quantity) || 0) > stock;
        return (
          <View key={l.key} style={{ gap: 10, padding: 12, borderRadius: radius.sm, borderWidth: 1, borderColor: errorOf(i) ? colors.red : colors.border, backgroundColor: '#fff' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.muted, flex: 1 }}>
                ITEM {i + 1} · {l.type === 'part' ? (l.item ? `PART · ${l.item.code}` : 'PART (TYPED IN)') : 'SERVICE'}
              </Text>
              <Pressable onPress={() => remove(l.key)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove item ${i + 1}`}>
                <Icon name="trash-outline" size={18} color={colors.red} />
              </Pressable>
            </View>
            {l.item && !estimate ? (
              <View>
                <Text style={{ fontWeight: '600', color: colors.text }}>{l.item.name}</Text>
                {l.item.stock_total !== undefined && (
                  <Text style={{ fontSize: 12, color: short ? colors.red : colors.muted, fontWeight: short ? '600' : '400' }}>
                    {short ? `Only ${qty(stock)} ${l.item.unit_of_measure} in stock` : `${qty(stock)} ${l.item.unit_of_measure} in stock`}
                  </Text>
                )}
              </View>
            ) : (
              <>
                {!l.item && (
                  <Segmented value={l.type} onChange={(type) => update(l.key, { type, unit: l.unit || (type === 'part' ? 'Nos' : '') })} options={[{ value: 'service', label: 'Service' }, { value: 'part', label: 'Part' }]} />
                )}
                <Input
                  value={l.description}
                  onChangeText={(v) => update(l.key, { description: v })}
                  placeholder={l.type === 'part' ? 'Part name' : 'Describe the service'}
                  maxLength={200}
                  accessibilityLabel={`Item ${i + 1} name`}
                />
              </>
            )}
            {estimate && (
              <Input value={l.details} onChangeText={(v) => update(l.key, { details: v })} placeholder="Details (optional), printed under the name" multiline maxLength={2000} />
            )}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ width: 80 }}>
                <Field label="Qty">
                  <Input value={l.quantity} onChangeText={(v) => update(l.key, { quantity: num(v) })} keyboardType="decimal-pad" />
                </Field>
              </View>
              {estimate && (
                <View style={{ width: 80 }}>
                  <Field label="Unit">
                    <Input value={l.unit} onChangeText={(v) => update(l.key, { unit: v })} maxLength={20} placeholder="Nos" />
                  </Field>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Field label="Rate (₹)">
                  <Input value={l.unit_price} onChangeText={(v) => update(l.key, { unit_price: num(v) })} keyboardType="decimal-pad" placeholder="0" />
                </Field>
              </View>
            </View>
            {isGst && (
              <View style={{ gap: 6 }}>
                <Text style={{ fontSize: 12, color: colors.muted }}>GST rate</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {GST_RATES.map((r) => (
                    <Chip key={r} label={`${r}%`} on={rateOf(l) === r} onPress={() => update(l.key, { gst_rate: r })} />
                  ))}
                </View>
                {l.type === 'part' && (
                  <Field label="HSN code">
                    <Input value={l.hsn} onChangeText={(v) => update(l.key, { hsn: hsnDigits(v) })} keyboardType="number-pad" placeholder="4 to 8 digits" />
                  </Field>
                )}
              </View>
            )}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Muted style={{ fontSize: 12 }}>Amount</Muted>
              <Text style={{ fontWeight: '700', color: colors.text }}>{money(amountOf(l, i))}</Text>
            </View>
            {!!errorOf(i) && <Text style={{ color: colors.red, fontSize: 12 }}>{errorOf(i)}</Text>}
          </View>
        );
      })}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Add service" icon="construct-outline" variant="secondary" size="sm" style={{ flex: 1 }} onPress={() => onChange([...lines, blankLine('service')])} />
        <Button title="Add part" icon="cube-outline" variant="secondary" size="sm" style={{ flex: 1 }} onPress={() => setPicking(true)} />
      </View>
      {picking && (
        <PartPicker
          estimate={estimate}
          branchId={branchId}
          onClose={() => setPicking(false)}
          onPick={(item) => {
            onChange([...lines, partLine(item, !!estimate)]);
            setPicking(false);
          }}
          onType={(name) => {
            onChange([...lines, { ...blankLine('part'), description: name }]);
            setPicking(false);
          }}
        />
      )}
    </View>
  );
}

/**
 * Search the parts list and add one. On a bill, parts out of stock at the branch can't be picked.
 * A part not in the list can be typed in instead, with what was searched as its name.
 */
function PartPicker({ estimate, branchId, onPick, onType, onClose }: { estimate?: boolean; branchId?: number | null; onPick: (item: InventoryItem) => void; onType: (name: string) => void; onClose: () => void }) {
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 250);
  const items = useQuery({
    queryKey: ['line-items', q, estimate ? 'all' : branchId ?? ''],
    queryFn: () => api.get<Paginated<InventoryItem>>('/inventory/items', { search: q || undefined, active: 1, per_page: 20, branch_id: estimate ? undefined : branchId ?? undefined }),
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title="Add part"
      footer={<Button title={search.trim() ? `Type in “${search.trim()}”` : 'Type the part in'} icon="create-outline" variant="secondary" onPress={() => onType(search.trim())} style={{ flex: 1 }} />}
    >
      <Input value={search} onChangeText={setSearch} placeholder="Search part by code or name" autoCorrect={false} autoFocus />
      <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm }}>
        {items.data?.data.map((it, i) => {
          const stock = Number(it.stock_total ?? 0);
          const out = !estimate && stock <= 0;
          return (
            <Pressable
              key={it.id}
              disabled={out}
              onPress={() => onPick(it)}
              style={({ pressed }) => ({ padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, backgroundColor: pressed ? colors.bg : '#fff', opacity: out ? 0.5 : 1 })}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '600', color: colors.text }} numberOfLines={1}>
                  {it.name}
                </Text>
                <Muted style={{ fontSize: 12 }}>
                  {it.code} · {money(it.unit_price)}
                </Muted>
              </View>
              {!estimate && <Text style={{ fontSize: 12, color: stock > 0 ? colors.muted : colors.red }}>{stock > 0 ? `${qty(stock)} ${it.unit_of_measure}` : 'Out of stock'}</Text>}
            </Pressable>
          );
        })}
        {items.data && !items.data.data.length && <Muted style={{ padding: 12, textAlign: 'center' }}>{q ? `No part matches “${q}”.` : 'No parts in the list yet.'}</Muted>}
        {items.isLoading && <Muted style={{ padding: 12, textAlign: 'center' }}>Searching…</Muted>}
      </View>
      <Muted style={{ fontSize: 12 }}>Part not in the list? Type it in with its name and price.</Muted>
    </Sheet>
  );
}
