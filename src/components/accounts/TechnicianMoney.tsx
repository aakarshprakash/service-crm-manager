import { useState } from 'react';
import { api } from '@/lib/api';
import { fieldError, useApiMutation, useStaffOptions } from '@/lib/hooks';
import { money, toMajor, toMinor } from '@/lib/format';
import type { Named } from '@/lib/types';
import { Button, Field, Input, Muted, Sheet } from '@/components/ui';
import { PickerField, SelectSheet } from '@/components/pickers';
import { MoneyFields, moneyForm } from '@/components/MoneyFields';

/** Money given to a technician moves the office cash or the bank, and shows with their day. */
export const TECH_MONEY_KEYS = [['tech-money'], ['cash-summary'], ['cash-close'], ['cash-closes'], ['books'], ['office-close'], ['expenses'], ['dashboard']];

function TechnicianField({ value, onChange, error }: { value: Named | null; onChange: (t: Named) => void; error?: string }) {
  const { data } = useStaffOptions('technician');
  const [open, setOpen] = useState(false);
  const pick = (id: number) => {
    const t = data?.find((x) => x.id === id);
    if (t) onChange(t);
  };
  return (
    <>
      <PickerField label="Technician" required value={value?.name} placeholder="Choose a technician" onPress={() => setOpen(true)} error={error} />
      <SelectSheet open={open} title="Technician" options={(data ?? []).map((t) => ({ value: t.id, label: t.name }))} value={value?.id} onSelect={pick} onClose={() => setOpen(false)} />
    </>
  );
}

/** Put money in a technician's wallet, or record what they gave back. What they hand over each day doesn't change. */
export function WalletSheet({ type, technician, available, onClose }: { type: 'topup' | 'return'; technician?: Named; available?: number; onClose: () => void }) {
  const adding = type === 'topup';
  const [who, setWho] = useState<Named | null>(technician ?? null);
  const [form, setForm] = useState(moneyForm({ amount: adding ? '' : toMajor(available) }));
  const [note, setNote] = useState('');
  const amount = toMinor(form.amount);
  const m = useApiMutation(
    () =>
      api.post('/accounts/wallet', {
        technician_id: who?.id,
        type,
        amount,
        entry_date: form.day,
        method: form.method,
        reference_no: form.method === 'cash' ? null : form.reference.trim() || null,
        note: note.trim() || null,
      }),
    { invalidate: TECH_MONEY_KEYS, toastValidation: false, onSuccess: onClose },
  );
  const e = (n: string) => fieldError(m.error, n);
  const first = who?.name.split(' ')[0];
  return (
    <Sheet
      open
      onClose={onClose}
      title={adding ? (first ? `Add money to ${first}’s wallet` : 'Add wallet money') : `${first} gave money back`}
      footer={<Button title={`${adding ? 'Add' : 'Take back'} ${amount ? money(amount) : 'money'}`} loading={m.isPending} disabled={!who || !amount} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}
    >
      <Muted>{adding ? 'Only for job expenses. Their expenses are paid from it first, and it is not part of the cash they hand over.' : `${money(available ?? 0)} is free to give back.`}</Muted>
      {!technician && <TechnicianField value={who} onChange={setWho} error={e('technician_id')} />}
      <MoneyFields form={form} onChange={setForm} methodLabel={adding ? 'Given by' : 'Given back by'} errors={{ amount: e('amount'), day: e('entry_date'), method: e('method'), reference: e('reference_no') }} />
      <Field label="Note" error={e('note')}>
        <Input value={note} onChangeText={setNote} maxLength={300} placeholder={adding ? 'e.g. Petrol and parking this week' : undefined} />
      </Field>
    </Sheet>
  );
}

/** Pay a technician from the office: for job expenses, or to settle what the office owes them (`owed`). */
export function PayTechnicianSheet({ technician, owed, onClose }: { technician?: Named; owed?: number; onClose: () => void }) {
  const [who, setWho] = useState<Named | null>(technician ?? null);
  const [form, setForm] = useState(moneyForm({ amount: owed ? toMajor(owed) : '' }));
  const [note, setNote] = useState(owed ? 'Settled what the office owed' : '');
  const amount = toMinor(form.amount);
  const m = useApiMutation(
    () =>
      api.post('/accounts/advances', {
        technician_id: who?.id,
        amount,
        given_on: form.day,
        method: form.method,
        reference_no: form.method === 'cash' ? null : form.reference.trim() || null,
        note: note.trim() || null,
      }),
    { invalidate: TECH_MONEY_KEYS, toastValidation: false, onSuccess: onClose },
  );
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Sheet
      open
      onClose={onClose}
      title={who ? `Pay ${who.name}` : 'Pay a technician'}
      footer={<Button title={amount ? `Pay ${money(amount)}` : 'Pay'} loading={m.isPending} disabled={!who || !amount} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}
    >
      <Muted>{owed ? `The office owes ${who?.name} ${money(owed)}.` : 'This goes on their cash balance: what they don’t spend is handed back. For money only for expenses, use the wallet.'}</Muted>
      {!technician && <TechnicianField value={who} onChange={setWho} error={e('technician_id')} />}
      <MoneyFields form={form} onChange={setForm} errors={{ amount: e('amount'), day: e('given_on'), method: e('method'), reference: e('reference_no') }} />
      <Field label="Note" error={e('note')}>
        <Input value={note} onChangeText={setNote} maxLength={300} placeholder="e.g. Gas and parts for the Kochi jobs" />
      </Field>
    </Sheet>
  );
}
