import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fieldError, useApiMutation, useDebounced, useLookups } from '@/lib/hooks';
import { money, qty } from '@/lib/format';
import type { Named, StockRow } from '@/lib/types';
import { Text } from '@/components/Text';
import { Button, Field, Icon, ListRow, Muted, Sheet, Stepper } from '@/components/ui';
import { Chip } from '@/components/pickers';
import { ListHead, PagedList, SearchBox, usePaged } from '@/components/PagedList';
import { GiveToTechnicianSheet, MoveStockSheet, PartSheet, STOCK_KEYS, StockCountSheet, StockInSheet } from '@/components/StockSheets';
import { colors, radius } from '@/components/theme';

type View_ = 'all' | 'low' | 'techs';
type Action = 'in' | 'count' | 'give' | 'move' | 'edit';

interface Held {
  id: number;
  technician_id: number;
  item_id: number;
  branch_id: number;
  quantity: number | string;
  technician?: Named;
  branch?: Named | null;
  item?: { id: number; code: string; name: string; unit_of_measure: string; unit_price: number };
}

/** Parts at the branches and with technicians, and what can be done with them. */
export default function Stock() {
  const p = useLocalSearchParams<{ low?: string }>();
  const manages = useAuth().can('inventory.manage');
  const [view, setView] = useState<View_>(p.low === '1' ? 'low' : 'all');
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim(), 350);
  const [sheet, setSheet] = useState<'in' | 'new' | null>(null);
  return (
    <View style={{ flex: 1 }}>
      <ListHead>
        {manages && (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Add stock" icon="add" style={{ flex: 1 }} onPress={() => setSheet('in')} />
            <Button title="New part" icon="pricetag-outline" variant="secondary" style={{ flex: 1 }} onPress={() => setSheet('new')} />
          </View>
        )}
        <SearchBox value={search} onChange={setSearch} placeholder="Part name or code" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          <Chip label="All parts" on={view === 'all'} onPress={() => setView('all')} />
          <Chip label="Low stock" on={view === 'low'} onPress={() => setView('low')} tone={colors.red} />
          {manages && <Chip label="With technicians" on={view === 'techs'} onPress={() => setView('techs')} />}
        </ScrollView>
      </ListHead>
      {view === 'techs' ? <WithTechnicians term={term} /> : <Shelf low={view === 'low'} term={term} manages={manages} />}
      {sheet === 'in' && <StockInSheet onClose={() => setSheet(null)} />}
      {sheet === 'new' && <PartSheet onClose={() => setSheet(null)} />}
    </View>
  );
}

function Shelf({ low, term, manages }: { low: boolean; term: string; manages: boolean }) {
  const list = usePaged<StockRow>(['stock'], '/inventory/stock', { low_stock: low ? 1 : undefined, search: term || undefined });
  const [open, setOpen] = useState<StockRow | null>(null);
  const [act, setAct] = useState<{ row: StockRow; action: Action } | null>(null);
  const done = () => setAct(null);
  return (
    <>
      <PagedList
        list={list}
        icon="cube-outline"
        empty={term ? `No part matches “${term}”` : low ? 'Nothing is running low' : 'No parts in stock yet'}
        render={(r) => {
          const n = Number(r.quantity_available);
          return (
            <Pressable
              disabled={!manages}
              onPress={() => setOpen(r)}
              accessibilityRole={manages ? 'button' : undefined}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.md, backgroundColor: pressed ? colors.bg : '#fff', borderWidth: 1, borderColor: colors.border })}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '600', color: colors.text }} numberOfLines={1}>
                  {r.name}
                </Text>
                <Muted style={{ fontSize: 12 }}>
                  {r.code} · {r.branch_name} · {money(r.unit_price)}
                </Muted>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontSize: 17, fontWeight: '800', color: n <= 0 ? colors.red : Number(r.is_low) ? colors.amber : colors.text }}>{qty(n)}</Text>
                <Muted style={{ fontSize: 11 }}>
                  {r.unit_of_measure}
                  {r.reorder_level > 0 ? ` · min ${qty(r.reorder_level)}` : ''}
                </Muted>
              </View>
              {manages && <Icon name="chevron-forward" size={16} color={colors.faint} />}
            </Pressable>
          );
        }}
      />
      {open && (
        <ActionsSheet
          row={open}
          onClose={() => setOpen(null)}
          onPick={(action) => {
            setAct({ row: open, action });
            setOpen(null);
          }}
        />
      )}
      {act?.action === 'in' && <StockInSheet row={act.row} onClose={done} />}
      {act?.action === 'count' && <StockCountSheet row={act.row} onClose={done} />}
      {act?.action === 'give' && <GiveToTechnicianSheet row={act.row} onClose={done} />}
      {act?.action === 'move' && <MoveStockSheet row={act.row} onClose={done} />}
      {act?.action === 'edit' && <PartSheet row={act.row} onClose={done} />}
    </>
  );
}

function ActionsSheet({ row, onPick, onClose }: { row: StockRow; onPick: (a: Action) => void; onClose: () => void }) {
  const several = (useLookups().data?.branches.length ?? 0) > 1;
  const some = Number(row.quantity_available) > 0;
  return (
    <Sheet open onClose={onClose} title={row.name}>
      <Muted>
        {qty(row.quantity_available)} {row.unit_of_measure} at {row.branch_name} · sells at {money(row.unit_price)}
      </Muted>
      <View style={{ marginHorizontal: -16 }}>
        <ListRow first icon="add-circle-outline" tone={colors.green} title="Add stock" detail="More came in from a supplier" onPress={() => onPick('in')} />
        {some && <ListRow icon="person-add-outline" title="Give to a technician" detail="For them to carry and use on jobs" onPress={() => onPick('give')} />}
        {some && several && <ListRow icon="swap-horizontal-outline" tone={colors.sky} title="Move to another branch" onPress={() => onPick('move')} />}
        <ListRow icon="checkbox-outline" tone={colors.amber} title="Correct the count" detail="What is on the shelf is different" onPress={() => onPick('count')} />
        <ListRow icon="create-outline" tone={colors.violet} title="Edit part" detail="Name, selling price, low-stock warning" onPress={() => onPick('edit')} />
      </View>
    </Sheet>
  );
}

function WithTechnicians({ term }: { term: string }) {
  const list = usePaged<Held>(['tech-stock'], '/inventory/technician-stock', { search: term || undefined });
  const [back, setBack] = useState<Held | null>(null);
  return (
    <>
      <PagedList
        list={list}
        icon="briefcase-outline"
        empty={term ? `No part matches “${term}”` : 'No technician is carrying parts'}
        message={term ? undefined : 'Open a part under “All parts” to give it to a technician.'}
        render={(h) => (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.md, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontWeight: '700', color: colors.text }}>{h.technician?.name}</Text>
              <Text style={{ color: colors.text }}>
                {qty(h.quantity)} {h.item?.unit_of_measure} · {h.item?.name}
              </Text>
              <Muted style={{ fontSize: 12 }}>{[h.item?.code, h.branch?.name].filter(Boolean).join(' · ')}</Muted>
            </View>
            <Button title="Take back" size="sm" variant="secondary" onPress={() => setBack(h)} />
          </View>
        )}
      />
      {back && <TakeBackSheet held={back} onClose={() => setBack(null)} />}
    </>
  );
}

function TakeBackSheet({ held: h, onClose }: { held: Held; onClose: () => void }) {
  const has = Number(h.quantity);
  const whole = h.item?.unit_of_measure === 'nos';
  const [count, setCount] = useState(qty(has));
  const m = useApiMutation(() => api.post('/inventory/technician-stock/return', { technician_id: h.technician_id, item_id: h.item_id, branch_id: h.branch_id, quantity: Number(count) }), { invalidate: STOCK_KEYS, toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Sheet open onClose={onClose} title={`Take back from ${h.technician?.name.split(' ')[0]}`} footer={<Button title="Put back in stock" loading={m.isPending} disabled={!Number(count) || Number(count) > has} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Text style={{ fontWeight: '700', color: colors.text }}>{h.item?.name}</Text>
      <Field label={`How many (${h.item?.unit_of_measure})`} required hint={`They have ${qty(has)}.`} error={e('quantity') ?? e('item_id')}>
        <Stepper value={count} onChange={setCount} max={has} min={whole ? 1 : 0.1} step={1} decimals={whole ? 0 : 3} />
      </Field>
    </Sheet>
  );
}
