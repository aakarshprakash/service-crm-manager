import { useState } from 'react';
import { View } from 'react-native';
import { api } from '@/lib/api';
import { fieldError, useApiMutation, useStaffOptions } from '@/lib/hooks';
import { money, monthName, toMajor, toMinor, today } from '@/lib/format';
import { months } from '@/lib/hr';
import type { Named, SalaryAdvance } from '@/lib/types';
import { PickerField, SelectSheet } from '@/components/pickers';
import { MoneyFields, moneyForm, type MoneyForm } from '@/components/MoneyFields';
import { Text } from '@/components/Text';
import { Button, Field, Input, Muted, Sheet } from '@/components/ui';
import { colors } from '@/components/theme';

export type AdvanceStep = 'approve' | 'reject' | 'pay' | 'repay' | 'plan';
type Props = { advance: SalaryAdvance; onClose: () => void };

export const ADVANCE_KEYS = [['salary-advances'], ['my-advances'], ['employee'], ['employees'], ['payroll'], ['expenses'], ['incomes'], ['books']];

/** What can be done to a salary advance: approve it, turn it down, pay it out, take money back, or change the plan. */
export function AdvanceSheet({ step, ...props }: Props & { step: AdvanceStep }) {
  if (step === 'approve') return <Approve {...props} />;
  if (step === 'reject') return <Reject {...props} />;
  if (step === 'repay') return <Repay {...props} />;
  return step === 'plan' ? <Replan {...props} /> : <Pay {...props} />;
}

const firstName = (a: SalaryAdvance) => a.user?.name?.split(' ')[0] ?? 'this employee';

/* ---------------- The repayment plan, when approving or adding ---------------- */

interface Plan {
  amount: string;
  months: number;
  from: string;
}

function PlanFields({ plan, onChange, salary, error }: { plan: Plan; onChange: (p: Plan) => void; salary?: number; error: (n: string) => string | undefined }) {
  const [picking, setPicking] = useState<'months' | 'from' | null>(null);
  const amount = toMinor(plan.amount);
  const each = Math.min(amount, Math.ceil(amount / plan.months / 100) * 100);
  return (
    <>
      <Field label="Amount to give" required error={error('amount')}>
        <Input value={plan.amount} keyboardType="decimal-pad" selectTextOnFocus placeholder="0" invalid={!!error('amount')} accessibilityLabel="Amount to give" onChangeText={(v) => onChange({ ...plan, amount: v.replace(/[^\d.]/g, '') })} />
      </Field>
      <PickerField label="Take it back over" required value={plan.months === 1 ? '1 salary' : `${plan.months} salaries`} onPress={() => setPicking('months')} error={error('months')} />
      <PickerField label="Starting with the salary for" required value={monthName(plan.from)} onPress={() => setPicking('from')} error={error('recover_from')} icon="calendar-outline" />
      {amount > 0 && (
        <View style={{ padding: 12, borderRadius: 10, backgroundColor: colors.bg }}>
          <Text style={{ color: colors.text }}>
            <Text style={{ fontWeight: '700' }}>{money(each)}</Text> comes off each salary.
          </Text>
          {!!salary && each > salary / 2 && <Text style={{ color: colors.amber, fontSize: 13, fontWeight: '600' }}>That is more than half of their salary.</Text>}
        </View>
      )}
      <SelectSheet open={picking === 'months'} onClose={() => setPicking(null)} title="Take it back over" value={plan.months} onSelect={(v) => onChange({ ...plan, months: v })} options={Array.from({ length: 24 }, (_, i) => i + 1).map((n) => ({ value: n, label: n === 1 ? '1 salary' : `${n} salaries` }))} />
      <SelectSheet open={picking === 'from'} onClose={() => setPicking(null)} title="Starting with the salary for" value={plan.from} onSelect={(v) => onChange({ ...plan, from: v })} options={months(0, 12).map((v) => ({ value: v, label: monthName(v) }))} />
    </>
  );
}

/** Approving (or adding) pays it out today: how it was paid, for the register. */
const paidToday = (f: MoneyForm) => ({ payment_method: f.method, reference_no: f.method === 'cash' ? null : f.reference.trim() || null });
const PAID_NOTE = 'It is paid out today and shows in today’s expenses.';

function Approve({ advance: a, onClose }: Props) {
  const [plan, setPlan] = useState<Plan>({ amount: toMajor(a.requested_amount), months: a.months, from: today().slice(0, 7) });
  const [note, setNote] = useState('');
  const [pay, setPay] = useState(moneyForm());
  const amount = toMinor(plan.amount);
  const m = useApiMutation(() => api.patch(`/hr/salary-advances/${a.id}`, { status: 'approved', amount, months: plan.months, recover_from: plan.from, note: note.trim() || null, ...paidToday(pay) }), {
    invalidate: ADVANCE_KEYS,
    toastValidation: false,
    onSuccess: onClose,
  });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Sheet open onClose={onClose} title={`Approve ${firstName(a)}’s advance`} footer={<Button title="Approve and pay" variant="success" loading={m.isPending} disabled={!amount} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Muted>
        Asked for {money(a.requested_amount)}
        {a.reason ? `: “${a.reason}”` : ''}
        {a.monthly_salary ? `. Monthly salary ${money(a.monthly_salary)}` : ''}
      </Muted>
      <PlanFields plan={plan} onChange={setPlan} salary={a.monthly_salary} error={e} />
      <MoneyFields form={pay} onChange={setPay} amount={false} day={false} errors={{ method: e('payment_method'), reference: e('reference_no') }} />
      <Muted style={{ fontSize: 12 }}>{PAID_NOTE}</Muted>
      <Field label="Note to the employee" error={e('note') ?? e('status')}>
        <Input value={note} onChangeText={setNote} multiline maxLength={300} />
      </Field>
    </Sheet>
  );
}

/** An advance the office gives without a request: agreed and paid out at once. */
export function NewAdvanceSheet({ employee, salary, onClose }: { employee?: Named; salary?: number; onClose: () => void }) {
  const staff = useStaffOptions();
  const [who, setWho] = useState<Named | null>(employee ?? null);
  const [picking, setPicking] = useState(false);
  const [plan, setPlan] = useState<Plan>({ amount: '', months: 1, from: today().slice(0, 7) });
  const [reason, setReason] = useState('');
  const [pay, setPay] = useState(moneyForm());
  const amount = toMinor(plan.amount);
  const m = useApiMutation(() => api.post('/hr/salary-advances', { user_id: who?.id, amount, months: plan.months, recover_from: plan.from, reason: reason.trim() || null, ...paidToday(pay) }), {
    invalidate: ADVANCE_KEYS,
    toastValidation: false,
    onSuccess: onClose,
  });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Sheet open onClose={onClose} title={employee ? `Advance for ${employee.name}` : 'New salary advance'} footer={<Button title="Add and pay" loading={m.isPending} disabled={!who || !amount} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Muted>Salary given before payday. {PAID_NOTE} It comes off the next salaries by itself.</Muted>
      {!employee && <PickerField label="Employee" required value={who?.name} placeholder="Choose" onPress={() => setPicking(true)} error={e('user_id')} />}
      {!!employee && !!e('user_id') && <Text style={{ color: colors.red, fontSize: 13 }}>{e('user_id')}</Text>}
      <PlanFields plan={plan} onChange={setPlan} salary={salary} error={e} />
      <MoneyFields form={pay} onChange={setPay} amount={false} day={false} errors={{ method: e('payment_method') ?? e('status'), reference: e('reference_no') }} />
      <Field label="What it is for" error={e('reason')}>
        <Input value={reason} onChangeText={setReason} maxLength={300} placeholder="e.g. School fees" />
      </Field>
      <SelectSheet open={picking} onClose={() => setPicking(false)} title="Employee" value={who?.id} onSelect={(id) => setWho(staff.data?.find((s) => s.id === id) ?? null)} options={(staff.data ?? []).map((s) => ({ value: s.id, label: s.name }))} />
    </Sheet>
  );
}

function Reject({ advance: a, onClose }: Props) {
  const [note, setNote] = useState('');
  const m = useApiMutation(() => api.patch(`/hr/salary-advances/${a.id}`, { status: 'rejected', note: note.trim() }), { invalidate: ADVANCE_KEYS, toastValidation: false, onSuccess: onClose });
  return (
    <Sheet open onClose={onClose} title={`Don’t give ${firstName(a)} this advance?`} footer={<Button title="Reject" variant="danger" loading={m.isPending} disabled={!note.trim()} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Field label="Reason" required hint="They see it in their app." error={fieldError(m.error, 'note') ?? fieldError(m.error, 'status')}>
        <Input value={note} onChangeText={setNote} multiline maxLength={300} />
      </Field>
    </Sheet>
  );
}

function Pay({ advance: a, onClose }: Props) {
  const [form, setForm] = useState(moneyForm({ method: 'bank_transfer' }));
  const m = useApiMutation(() => api.post(`/hr/salary-advances/${a.id}/pay`, { payment_method: form.method, paid_on: form.day, reference_no: form.reference.trim() || null }), { invalidate: ADVANCE_KEYS, toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Sheet open onClose={onClose} title={`Pay ${money(a.amount)} to ${firstName(a)}`} footer={<Button title="Payment made" loading={m.isPending} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Muted>Save this after you have given the money. It is added to expenses as a salary advance.</Muted>
      <MoneyFields form={form} onChange={setForm} amount={false} dayLabel="Paid on" errors={{ day: e('paid_on') ?? e('status'), method: e('payment_method'), reference: e('reference_no') }} />
    </Sheet>
  );
}

function Repay({ advance: a, onClose }: Props) {
  const [form, setForm] = useState(moneyForm({ amount: toMajor(a.outstanding) }));
  const amount = toMinor(form.amount);
  const m = useApiMutation(() => api.post(`/hr/salary-advances/${a.id}/repay`, { amount, payment_method: form.method, paid_on: form.day, reference_no: form.reference.trim() || null }), { invalidate: ADVANCE_KEYS, toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  const over = amount > a.outstanding ? `Only ${money(a.outstanding)} is left.` : undefined;
  return (
    <Sheet open onClose={onClose} title={`${firstName(a)} paid back`} footer={<Button title={`Save ${money(amount)}`} loading={m.isPending} disabled={!amount || !!over} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Muted>{money(a.outstanding)} is left. What they pay back is added to income.</Muted>
      <MoneyFields form={form} onChange={setForm} dayLabel="Paid back on" errors={{ amount: over ?? e('amount'), day: e('paid_on') ?? e('status'), method: e('payment_method'), reference: e('reference_no') }} />
    </Sheet>
  );
}

function Replan({ advance: a, onClose }: Props) {
  const now = today().slice(0, 7);
  const [each, setEach] = useState(toMajor(a.monthly_amount));
  const [from, setFrom] = useState(a.recover_from && a.recover_from > now ? a.recover_from : now);
  const [picking, setPicking] = useState(false);
  const monthly = toMinor(each);
  const m = useApiMutation(() => api.put(`/hr/salary-advances/${a.id}/plan`, { monthly_amount: monthly, recover_from: from }), { invalidate: ADVANCE_KEYS, toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  const left = monthly ? Math.ceil(a.outstanding / monthly) : 0;
  return (
    <Sheet open onClose={onClose} title="Change the repayment plan" footer={<Button title="Save" loading={m.isPending} disabled={!monthly} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Muted>{money(a.outstanding)} is left to take back.</Muted>
      <Field label="Comes off each salary (₹)" required error={e('monthly_amount') ?? e('status')} hint={left ? `Settled in ${left === 1 ? '1 salary' : `${left} salaries`}.` : undefined}>
        <Input value={each} onChangeText={(v) => setEach(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" />
      </Field>
      <PickerField label="Starting with the salary for" required value={monthName(from)} hint="Choose a later month to skip some." onPress={() => setPicking(true)} error={e('recover_from')} icon="calendar-outline" />
      <SelectSheet open={picking} onClose={() => setPicking(false)} title="Starting with the salary for" value={from} onSelect={setFrom} options={months(0, 12).map((v) => ({ value: v, label: monthName(v) }))} />
    </Sheet>
  );
}
