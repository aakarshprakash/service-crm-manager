import { useState } from 'react';
import { Alert, View } from 'react-native';
import { api } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { date, money, qty, toMinor, today } from '@/lib/format';
import { PART_COVERAGE, PART_STATUS, isClosedPart } from '@/lib/jobs';
import type { Job, JobPart } from '@/lib/types';
import { Text } from '@/components/Text';
import { Badge, Button, Card, Field, Input, Muted, Segmented, Sheet } from '@/components/ui';
import { DateField } from '@/components/pickers';
import { colors } from '@/components/theme';

const isOverdue = (p: JobPart) => !!p.expected_on && p.status !== 'received' && !isClosedPart(p) && p.expected_on < today();

const asForm = (p?: JobPart) => ({
  part_name: p?.part_name ?? '',
  part_code: p?.part_code ?? '',
  status: p?.status ?? ('to_order' as JobPart['status']),
  coverage: (p?.coverage ?? '') as NonNullable<JobPart['coverage']> | '',
  cost: p?.cost != null ? String(p.cost / 100) : '',
  quantity_needed: p?.quantity_needed?.toString() ?? '',
  quantity_ordered: p?.quantity_ordered?.toString() ?? '',
  quantity_received: p?.quantity_received?.toString() ?? '',
  ordered_on: p?.ordered_on ?? '',
  expected_on: p?.expected_on ?? '',
  received_on: p?.received_on ?? '',
  supplier: p?.supplier ?? '',
  reference: p?.reference ?? '',
});
type PartForm = ReturnType<typeof asForm>;

/** Mark arrived: status Arrived and, if nothing is filled in yet, everything needed or ordered as received. */
const asArrived = (p: JobPart): PartForm => ({
  ...asForm(p),
  status: 'received',
  quantity_received: (p.quantity_received || p.quantity_needed || p.quantity_ordered)?.toString() ?? '',
  received_on: p.received_on ?? today(),
});

/** Everything the form sends, in the server's shape: blanks go as null. */
function body(f: PartForm) {
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  const text = (v: string) => v.trim() || null;
  return {
    part_name: f.part_name.trim(),
    part_code: text(f.part_code),
    status: f.status,
    coverage: f.coverage || null,
    cost: f.cost.trim() === '' ? null : toMinor(f.cost),
    quantity_needed: num(f.quantity_needed),
    quantity_ordered: num(f.quantity_ordered),
    quantity_received: num(f.quantity_received),
    ordered_on: text(f.ordered_on),
    expected_on: text(f.expected_on),
    received_on: text(f.received_on),
    supplier: text(f.supplier),
    reference: text(f.reference),
  };
}

type Editing = { part?: JobPart; arriving?: boolean };
const keys = (job: Job) => [['job', String(job.id)], ['jobs']];

/** Parts ordered for the job: what, how many, from whom, when expected and what has arrived (as on the web). */
export function JobParts({ job, canManage }: { job: Job; canManage: boolean }) {
  const parts = job.parts ?? [];
  const [editing, setEditing] = useState<Editing | null>(null);
  const remove = useApiMutation((p: JobPart) => api.delete(`/jobs/${job.id}/parts/${p.id}`), { invalidate: keys(job) });

  if (!parts.length && !canManage) return null;
  const live = parts.filter((p) => !isClosedPart(p));
  const allArrived = job.status === 'part_pending' && live.length > 0 && live.every((p) => p.status === 'received');
  const totalCost = live.reduce((sum, p) => sum + (p.cost ?? 0), 0);
  const confirmRemove = (p: JobPart) =>
    Alert.alert('Remove this part?', `${p.part_name} is taken off this job. This is noted in the job's activity.`, [
      { text: 'Go back', style: 'cancel' },
      { text: 'Remove part', style: 'destructive', onPress: () => remove.mutate(p) },
    ]);

  return (
    <Card title={`Parts ordered${parts.length ? ` (${parts.length})` : ''}`} right={canManage ? <Button title="Order part" icon="add" size="sm" variant="ghost" onPress={() => setEditing({})} /> : undefined}>
      {!parts.length ? (
        <Muted>No parts ordered for this job. Use Order part to note a part the job needs, and update it when it arrives.</Muted>
      ) : (
        <View style={{ gap: 14 }}>
          {parts.map((p, i) => (
            <View key={p.id} style={{ gap: 4, paddingTop: i ? 14 : 0, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                <Text style={[{ fontWeight: '600', color: colors.text, flexShrink: 1 }, isClosedPart(p) && { color: colors.muted, textDecorationLine: 'line-through' }]}>{p.part_name}</Text>
                {!!p.part_code && <Text style={{ fontSize: 12, color: colors.muted, fontFamily: 'monospace' }}>{p.part_code}</Text>}
                <Badge text={PART_STATUS[p.status]?.label ?? p.status} tone={PART_STATUS[p.status]?.tone ?? 'grey'} raw />
                {!!p.coverage && <Badge text={PART_COVERAGE[p.coverage]} tone={p.coverage === 'warranty' ? 'green' : 'amber'} raw />}
                {isOverdue(p) && <Badge text="Overdue" tone="red" raw />}
              </View>
              <Muted style={{ fontSize: 12 }}>
                {[
                  p.quantity_needed != null && `Needed ${qty(p.quantity_needed)}`,
                  p.quantity_ordered != null && `Ordered ${qty(p.quantity_ordered)}`,
                  p.quantity_received != null && `Arrived ${qty(p.quantity_received)}`,
                  p.ordered_on && `Ordered on ${date(p.ordered_on)}`,
                  p.expected_on && `Expected ${date(p.expected_on)}`,
                  p.received_on && `Arrived on ${date(p.received_on)}`,
                  p.cost != null && `Cost ${money(p.cost)}`,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'No quantity or dates yet'}
              </Muted>
              {(p.supplier || p.reference) && <Muted style={{ fontSize: 12 }}>{[p.supplier && `Supplier: ${p.supplier}`, p.reference && `Ref: ${p.reference}`].filter(Boolean).join(' · ')}</Muted>}
              {canManage && (
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                  {p.status !== 'received' && !isClosedPart(p) && <Button title="Mark arrived" icon="checkmark-done" size="sm" variant="success" onPress={() => setEditing({ part: p, arriving: true })} />}
                  <Button title="Edit" icon="create-outline" size="sm" variant="secondary" onPress={() => setEditing({ part: p })} />
                  <Button title="Remove" icon="trash-outline" size="sm" variant="ghost" onPress={() => confirmRemove(p)} />
                </View>
              )}
            </View>
          ))}
        </View>
      )}
      {totalCost > 0 && (
        <Text style={{ marginTop: 12, textAlign: 'right', color: colors.muted, fontSize: 13 }}>
          Parts cost <Text style={{ fontWeight: '700', color: colors.text }}>{money(totalCost)}</Text>
        </Text>
      )}
      {allArrived && (
        <Text style={{ marginTop: 12, padding: 10, borderRadius: 8, backgroundColor: colors.greenSoft, color: colors.green, fontWeight: '600', fontSize: 13 }}>
          All parts have arrived. Press Part received when the job can go ahead.
        </Text>
      )}
      {editing && <PartSheet job={job} part={editing.part} arriving={editing.arriving} onClose={() => setEditing(null)} />}
    </Card>
  );
}

function PartSheet({ job, part, arriving, onClose }: { job: Job; part?: JobPart; arriving?: boolean; onClose: () => void }) {
  const [form, setForm] = useState(() => (part && arriving ? asArrived(part) : asForm(part)));
  const set = <K extends keyof PartForm>(k: K, v: PartForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const m = useApiMutation((b: object) => (part ? api.patch(`/jobs/${job.id}/parts/${part.id}`, b) : api.post(`/jobs/${job.id}/parts`, b)), {
    toastValidation: false,
    invalidate: keys(job),
    onSuccess: onClose,
  });
  const err = (k: string) => fieldError(m.error, k);
  const number = (k: 'quantity_needed' | 'quantity_ordered' | 'quantity_received', l: string) => (
    <View style={{ flex: 1 }}>
      <Field label={l} error={err(k)}>
        <Input value={form[k]} onChangeText={(v) => set(k, v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" invalid={!!err(k)} />
      </Field>
    </View>
  );

  return (
    <Sheet
      open
      onClose={onClose}
      title={arriving ? 'Mark part arrived' : part ? 'Edit part' : 'Order part'}
      footer={<Button title={arriving ? 'Mark arrived' : part ? 'Save' : 'Add part'} variant={arriving ? 'success' : 'primary'} loading={m.isPending} disabled={!form.part_name.trim()} onPress={() => m.mutate(body(form))} style={{ flex: 1 }} />}
    >
      <Muted>
        {arriving
          ? 'Check how many arrived. If only some came, set the status to Partly arrived. The technician is told.'
          : 'Only the part name is needed now. Fill in the rest and change the status as the order goes ahead. The technician is told when it is ordered and when it arrives.'}
      </Muted>
      <Field label="Part name" required error={err('part_name')}>
        <Input value={form.part_name} onChangeText={(v) => set('part_name', v)} maxLength={150} placeholder="e.g. PCB, fan motor, compressor 1.5 ton" autoFocus={!arriving && !part} invalid={!!err('part_name')} />
      </Field>
      <Field label="Part code (optional)" error={err('part_code')} hint="The job can be found by it in Jobs search.">
        <Input value={form.part_code} onChangeText={(v) => set('part_code', v)} maxLength={60} placeholder="e.g. LW-PCB-1200" autoCapitalize="characters" autoCorrect={false} invalid={!!err('part_code')} />
      </Field>
      <Field label="Status" error={err('status')}>
        <Segmented
          value={form.status}
          onChange={(v) => set('status', v)}
          columns={2}
          options={(Object.keys(PART_STATUS) as JobPart['status'][]).map((s) => ({ value: s, label: PART_STATUS[s].label }))}
        />
      </Field>
      <Field label="Warranty" error={err('coverage')}>
        <Segmented
          value={form.coverage}
          onChange={(v) => set('coverage', v)}
          columns={3}
          options={[
            { value: '', label: 'Not set' },
            { value: 'warranty', label: 'Warranty' },
            { value: 'non_warranty', label: 'Not warranty' },
          ]}
        />
      </Field>
      <Field label="Cost" error={err('cost')} hint="What this part order cost.">
        <Input value={form.cost} onChangeText={(v) => set('cost', v.replace(/[^d.]/g, ''))} keyboardType="decimal-pad" placeholder="0.00" invalid={!!err('cost')} />
      </Field>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {number('quantity_needed', 'Needed')}
        {number('quantity_ordered', 'Ordered')}
        {number('quantity_received', 'Received')}
      </View>
      <DateField label="Order date" value={form.ordered_on} onChange={(v) => set('ordered_on', v)} error={err('ordered_on')} allowClear />
      <DateField label="Expected date" value={form.expected_on} onChange={(v) => set('expected_on', v)} error={err('expected_on')} allowClear />
      <DateField label="Arrived on" value={form.received_on} onChange={(v) => set('received_on', v)} max={today()} error={err('received_on')} hint="Filled in with today when marked arrived." allowClear />
      <Field label="Supplier" error={err('supplier')}>
        <Input value={form.supplier} onChangeText={(v) => set('supplier', v)} maxLength={150} placeholder="e.g. Lloyd depot" />
      </Field>
      <Field label="Reference" error={err('reference')} hint="PO, order or docket number.">
        <Input value={form.reference} onChangeText={(v) => set('reference', v)} maxLength={100} autoCorrect={false} />
      </Field>
    </Sheet>
  );
}
