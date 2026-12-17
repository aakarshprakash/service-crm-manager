import { useState } from 'react';
import { View } from 'react-native';
import { api } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { METHOD_LABEL, money, monthName, toMajor, toMinor, today } from '@/lib/format';
import type { SalaryAdvance } from '@/lib/types';
import { DateField, PickerField, SelectSheet } from '@/components/pickers';
import { Text } from '@/components/Text';
import { Button, Field, Input, Muted, Segmented, Sheet } from '@/components/ui';
import { colors } from '@/components/theme';

export type AdvanceStep = 'approve' | 'reject' | 'pay';
type Props = { advance: SalaryAdvance; onClose: () => void };

const REFRESH = [['salary-advances'], ['my-advances'], ['expenses'], ['books']];
const MONTHS = Array.from({ length: 24 }, (_, i) => i + 1);

/** This month and the ones after it, as 'YYYY-MM'. */
function nextMonths(count: number): string[] {
  const [y, m] = today().split('-').map(Number) as [number, number];
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(y, m - 1 + i, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
}

/** Approve a salary advance with its repayment plan, turn it down, or record that the money was given. */
export function AdvanceSheet({ step, ...props }: Props & { step: AdvanceStep }) {
  if (step === 'approve') return <Approve {...props} />;
  return step === 'reject' ? <Reject {...props} /> : <Pay {...props} />;
}

const firstName = (a: SalaryAdvance) => a.user?.name?.split(' ')[0] ?? 'this employee';

function Approve({ advance: a, onClose }: Props) {
  const [form, setForm] = useState({ amount: toMajor(a.requested_amount), months: a.months, from: today().slice(0, 7), note: '' });
  const [picking, setPicking] = useState<'months' | 'from' | null>(null);
  const amount = toMinor(form.amount);
  const each = Math.min(amount, Math.ceil(amount / form.months / 100) * 100);
  const m = useApiMutation(() => api.patch(`/hr/salary-advances/${a.id}`, { status: 'approved', amount, months: form.months, recover_from: form.from, note: form.note.trim() || null }), {
    invalidate: REFRESH,
    toastValidation: false,
    onSuccess: onClose,
  });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Sheet open onClose={onClose} title={`Approve ${firstName(a)}’s advance`} footer={<Button title="Approve" variant="success" loading={m.isPending} disabled={!amount} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Muted>
        Asked for {money(a.requested_amount)}
        {a.reason ? `: “${a.reason}”` : ''}
        {a.monthly_salary ? `. Monthly salary ${money(a.monthly_salary)}` : ''}
      </Muted>
      <Field label="Amount to give" required error={e('amount')}>
        <Input value={form.amount} keyboardType="decimal-pad" selectTextOnFocus invalid={!!e('amount')} accessibilityLabel="Amount to give" onChangeText={(v) => setForm({ ...form, amount: v.replace(/[^\d.]/g, '') })} />
      </Field>
      <PickerField label="Take it back over" required value={form.months === 1 ? '1 salary' : `${form.months} salaries`} onPress={() => setPicking('months')} error={e('months')} />
      <PickerField label="Starting with the salary for" required value={monthName(form.from)} onPress={() => setPicking('from')} error={e('recover_from')} icon="calendar-outline" />
      {amount > 0 && (
        <View style={{ backgroundColor: colors.bg, borderRadius: 10, padding: 12, gap: 2 }}>
          <Text style={{ color: colors.text }}>
            <Text style={{ fontWeight: '700' }}>{money(each)}</Text> comes off each salary.
          </Text>
          {!!a.monthly_salary && each > a.monthly_salary / 2 && <Text style={{ color: colors.amber, fontSize: 13, fontWeight: '600' }}>That is more than half of their salary.</Text>}
        </View>
      )}
      <Field label="Note to the employee" error={e('note') ?? e('status')}>
        <Input value={form.note} onChangeText={(v) => setForm({ ...form, note: v })} multiline maxLength={300} />
      </Field>
      <SelectSheet open={picking === 'months'} onClose={() => setPicking(null)} title="Take it back over" value={form.months} onSelect={(v) => { setForm({ ...form, months: v }); setPicking(null); }} options={MONTHS.map((n) => ({ value: n, label: n === 1 ? '1 salary' : `${n} salaries` }))} />
      <SelectSheet open={picking === 'from'} onClose={() => setPicking(null)} title="Starting with the salary for" value={form.from} onSelect={(v) => { setForm({ ...form, from: v }); setPicking(null); }} options={nextMonths(12).map((v) => ({ value: v, label: monthName(v) }))} />
    </Sheet>
  );
}

function Reject({ advance: a, onClose }: Props) {
  const [note, setNote] = useState('');
  const m = useApiMutation(() => api.patch(`/hr/salary-advances/${a.id}`, { status: 'rejected', note: note.trim() }), { invalidate: REFRESH, toastValidation: false, onSuccess: onClose });
  return (
    <Sheet open onClose={onClose} title={`Don’t give ${firstName(a)} this advance?`} footer={<Button title="Reject" variant="danger" loading={m.isPending} disabled={!note.trim()} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Field label="Reason" required hint="They see it in their app." error={fieldError(m.error, 'note') ?? fieldError(m.error, 'status')}>
        <Input value={note} onChangeText={setNote} multiline maxLength={300} />
      </Field>
    </Sheet>
  );
}

const METHODS = ['cash', 'upi', 'bank_transfer', 'cheque'] as const;

function Pay({ advance: a, onClose }: Props) {
  const [form, setForm] = useState<{ payment_method: (typeof METHODS)[number]; paid_on: string; reference_no: string }>({ payment_method: 'bank_transfer', paid_on: today(), reference_no: '' });
  const m = useApiMutation(() => api.post(`/hr/salary-advances/${a.id}/pay`, { ...form, reference_no: form.reference_no.trim() || null }), { invalidate: REFRESH, toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Sheet open onClose={onClose} title={`Pay ${money(a.amount)} to ${firstName(a)}`} footer={<Button title="Payment made" loading={m.isPending} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Muted>Save this after you have given the money. It is added to expenses as a salary advance.</Muted>
      <Field label="Paid by" required error={e('payment_method')}>
        <Segmented columns={2} value={form.payment_method} onChange={(v) => setForm({ ...form, payment_method: v })} options={METHODS.map((v) => ({ value: v, label: METHOD_LABEL[v] ?? v }))} />
      </Field>
      <DateField label="Paid on" required value={form.paid_on} max={today()} onChange={(v) => setForm({ ...form, paid_on: v })} error={e('paid_on')} />
      <Field label="Reference number" error={e('reference_no') ?? e('status')}>
        <Input value={form.reference_no} onChangeText={(v) => setForm({ ...form, reference_no: v })} maxLength={100} autoCapitalize="characters" />
      </Field>
    </Sheet>
  );
}
