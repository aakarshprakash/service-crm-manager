import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fieldError, useApiMutation, useDebounced, useStaffOptions } from '@/lib/hooks';
import { label } from '@/lib/format';
import type { Named } from '@/lib/types';
import { Text } from '@/components/Text';
import { Badge, Button, Card, Field, Input, Muted, Segmented, Sheet } from '@/components/ui';
import { Chip, PickerField, SelectSheet } from '@/components/pickers';
import { ListHead, PagedList, SearchBox, usePaged } from '@/components/PagedList';

type Status = 'available' | 'assigned' | 'under_repair' | 'lost' | 'retired';
type Condition = 'new' | 'good' | 'fair' | 'poor' | 'damaged';
type Category = 'tool' | 'vehicle' | 'device' | 'equipment' | 'other';
interface Asset {
  id: number;
  asset_code: string;
  name: string;
  category: Category;
  brand: string | null;
  model: string | null;
  serial_no: string | null;
  condition: Condition;
  status: Status;
  holder?: Named | null;
}

const STATUS: Record<Status, { text: string; tone: string }> = {
  available: { text: 'In the office', tone: 'green' },
  assigned: { text: 'With technician', tone: 'sky' },
  under_repair: { text: 'In repair', tone: 'amber' },
  lost: { text: 'Lost', tone: 'red' },
  retired: { text: 'Not used any more', tone: 'grey' },
};
const KEYS = [['assets'], ['employee']];
const CONDITIONS: Condition[] = ['new', 'good', 'fair', 'poor', 'damaged'];

/** Company tools, vehicles and devices, and which technician has each. */
export default function Assets() {
  const manages = useAuth().can('assets.manage');
  const [status, setStatus] = useState<Status | ''>('');
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim(), 350);
  const list = usePaged<Asset>(['assets'], '/assets', { status: status || undefined, search: term || undefined });
  const counts = (list.meta?.counts ?? {}) as Partial<Record<Status, number>>;
  const [sheet, setSheet] = useState<{ kind: 'new' } | { kind: 'issue' | 'return' | 'status'; asset: Asset } | null>(null);
  const close = () => setSheet(null);
  return (
    <View style={{ flex: 1 }}>
      <ListHead>
        {manages && <Button title="Add a tool or device" icon="add" onPress={() => setSheet({ kind: 'new' })} />}
        <SearchBox value={search} onChange={setSearch} placeholder="Name, code or serial number" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          <Chip label="All" on={!status} onPress={() => setStatus('')} />
          {(['assigned', 'available', 'under_repair', 'lost'] as const).map((s) => (
            <Chip key={s} label={STATUS[s].text} on={status === s} count={counts[s]} onPress={() => setStatus(s)} />
          ))}
        </ScrollView>
      </ListHead>
      <PagedList
        list={list}
        icon="hammer-outline"
        empty={term ? `Nothing matches “${term}”` : 'Nothing here'}
        render={(a) => (
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ flex: 1, fontWeight: '700' }}>{a.name}</Text>
              <Badge raw text={STATUS[a.status].text} tone={STATUS[a.status].tone} />
            </View>
            <Muted style={{ fontSize: 12 }}>{[a.asset_code, label(a.category), [a.brand, a.model].filter(Boolean).join(' '), a.serial_no && `SN ${a.serial_no}`].filter(Boolean).join(' · ')}</Muted>
            {!!a.holder && <Text style={{ marginTop: 4 }}>With {a.holder.name}</Text>}
            {manages && (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                {a.status === 'available' && <Button title="Give to a technician" size="sm" onPress={() => setSheet({ kind: 'issue', asset: a })} />}
                {a.status === 'assigned' && <Button title="Take back" size="sm" variant="secondary" onPress={() => setSheet({ kind: 'return', asset: a })} />}
                {a.status !== 'assigned' && <Button title="Change status" size="sm" variant="secondary" onPress={() => setSheet({ kind: 'status', asset: a })} />}
              </View>
            )}
          </Card>
        )}
      />
      {sheet?.kind === 'new' && <NewAsset onClose={close} />}
      {sheet?.kind === 'issue' && <IssueSheet asset={sheet.asset} onClose={close} />}
      {sheet?.kind === 'return' && <ReturnSheet asset={sheet.asset} onClose={close} />}
      {sheet?.kind === 'status' && <StatusSheet asset={sheet.asset} onClose={close} />}
    </View>
  );
}

function ConditionField({ value, onChange, error }: { value: Condition; onChange: (c: Condition) => void; error?: string }) {
  return (
    <Field label="Condition" error={error}>
      <Segmented columns={3} value={value} onChange={onChange} options={CONDITIONS.map((c) => ({ value: c, label: label(c) }))} />
    </Field>
  );
}

function NewAsset({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState({ name: '', category: 'tool' as Category, brand: '', serial: '', condition: 'good' as Condition });
  const m = useApiMutation(() => api.post('/assets', { name: form.name.trim(), category: form.category, brand: form.brand.trim() || null, serial_no: form.serial.trim() || null, condition: form.condition }), { invalidate: KEYS, toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Sheet open onClose={onClose} title="Add a tool or device" footer={<Button title="Save" loading={m.isPending} disabled={!form.name.trim()} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Field label="Name" required error={e('name')}>
        <Input value={form.name} onChangeText={(name) => setForm({ ...form, name })} maxLength={150} placeholder="e.g. Vacuum pump" />
      </Field>
      <Field label="Kind" error={e('category')}>
        <Segmented columns={3} value={form.category} onChange={(category) => setForm({ ...form, category })} options={(['tool', 'vehicle', 'device', 'equipment', 'other'] as const).map((c) => ({ value: c, label: label(c) }))} />
      </Field>
      <Field label="Brand" error={e('brand')}>
        <Input value={form.brand} onChangeText={(brand) => setForm({ ...form, brand })} maxLength={100} />
      </Field>
      <Field label="Serial or number plate" error={e('serial_no')}>
        <Input value={form.serial} onChangeText={(serial) => setForm({ ...form, serial })} maxLength={100} autoCapitalize="characters" />
      </Field>
      <ConditionField value={form.condition} onChange={(condition) => setForm({ ...form, condition })} error={e('condition')} />
    </Sheet>
  );
}

function IssueSheet({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const { data: techs } = useStaffOptions('technician');
  const [who, setWho] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [condition, setCondition] = useState(asset.condition);
  const [notes, setNotes] = useState('');
  const m = useApiMutation(() => api.post(`/assets/${asset.id}/issue`, { user_id: who, condition, notes: notes.trim() || null }), { invalidate: KEYS, toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Sheet open onClose={onClose} title={`Give ${asset.name}`} footer={<Button title="Give" loading={m.isPending} disabled={!who} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <PickerField label="Technician" required value={techs?.find((t) => t.id === who)?.name} onPress={() => setPicking(true)} error={e('user_id') ?? e('status')} />
      <ConditionField value={condition} onChange={setCondition} error={e('condition')} />
      <Field label="Note" error={e('notes')}>
        <Input value={notes} onChangeText={setNotes} maxLength={500} />
      </Field>
      <SelectSheet open={picking} onClose={() => setPicking(false)} title="Technician" value={who} onSelect={setWho} options={(techs ?? []).map((t) => ({ value: t.id, label: t.name }))} />
    </Sheet>
  );
}

function ReturnSheet({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const [condition, setCondition] = useState(asset.condition);
  const [status, setStatus] = useState<'available' | 'under_repair' | 'lost'>('available');
  const [notes, setNotes] = useState('');
  const lost = status === 'lost';
  const m = useApiMutation(() => api.post(`/assets/${asset.id}/return`, { condition, status, notes: notes.trim() || null }), { invalidate: KEYS, toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Sheet open onClose={onClose} title={`Take back ${asset.name}`} footer={<Button title={lost ? 'Mark as lost' : 'Take back'} variant={lost ? 'danger' : 'primary'} loading={m.isPending} disabled={lost && !notes.trim()} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Muted>{asset.holder?.name} has it now.</Muted>
      <Field label="Where it goes" error={e('status')}>
        <Segmented value={status} onChange={setStatus} options={[{ value: 'available', label: 'Office' }, { value: 'under_repair', label: 'Repair' }, { value: 'lost', label: 'It is lost' }]} />
      </Field>
      <ConditionField value={condition} onChange={setCondition} error={e('condition')} />
      <Field label={lost ? 'What happened' : 'Note'} required={lost} error={e('notes')}>
        <Input value={notes} onChangeText={setNotes} multiline maxLength={500} />
      </Field>
    </Sheet>
  );
}

function StatusSheet({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const options = (['available', 'under_repair', 'lost', 'retired'] as const).filter((s) => s !== asset.status);
  const [status, setStatus] = useState<(typeof options)[number]>(options[0]!);
  const [notes, setNotes] = useState('');
  const m = useApiMutation(() => api.patch(`/assets/${asset.id}/status`, { status, notes: notes.trim() || null }), { invalidate: KEYS, toastValidation: false, onSuccess: onClose });
  return (
    <Sheet open onClose={onClose} title={asset.name} footer={<Button title="Save" loading={m.isPending} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Field label="Change to" error={fieldError(m.error, 'status')}>
        <Segmented columns={2} value={status} onChange={setStatus} options={options.map((s) => ({ value: s, label: STATUS[s].text }))} />
      </Field>
      <Field label="Note" error={fieldError(m.error, 'notes')}>
        <Input value={notes} onChangeText={setNotes} multiline maxLength={500} />
      </Field>
    </Sheet>
  );
}
