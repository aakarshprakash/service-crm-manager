import { useState } from 'react';
import { Alert, View } from 'react-native';
import { api } from '@/lib/api';
import { fieldError, useApiMutation, useLookups, useStaffOptions } from '@/lib/hooks';
import { money, toMajor, toMinor, today } from '@/lib/format';
import { BOOK_METHODS } from '@/lib/accounts';
import type { BookMethod, Expense, Income, Named } from '@/lib/types';
import { Button, Field, Input, Muted, Segmented, Sheet } from '@/components/ui';
import { DateField, PickerField, SelectSheet } from '@/components/pickers';

/** Everything an expense or income shows up in. */
const BOOK_KEYS = [['expenses'], ['incomes'], ['books'], ['dashboard'], ['tech-money']];

/** Not a real category: it puts the money in a technician's office wallet. The day book pays it now; expense reports count what they spend. */
const WALLET_ADVANCE = -1;

/** Category list, keeping a switched-off category selectable on an old entry. */
function categoryOptions(list: Named[] | undefined, current?: Named | null) {
  const all = list ?? [];
  const options = all.map((c) => ({ value: c.id, label: c.name }));
  if (current && !all.some((c) => c.id === current.id)) options.unshift({ value: current.id, label: current.name });
  return options;
}

function BranchField({ value, onChange, error }: { value: number | null; onChange: (v: number | null) => void; error?: string }) {
  const { data: lookups } = useLookups();
  const [open, setOpen] = useState(false);
  const branches = lookups?.branches ?? [];
  if (branches.length < 2) return null;
  return (
    <>
      <PickerField label="Branch" value={branches.find((b) => b.id === value)?.name} placeholder="No branch" onPress={() => setOpen(true)} error={error} />
      <SelectSheet
        open={open}
        title="Branch"
        options={[{ value: 0, label: 'No branch' }, ...branches.map((b) => ({ value: b.id, label: b.name }))]}
        value={value ?? 0}
        onSelect={(v) => onChange(v || null)}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

function confirmDelete(title: string, message: string, onYes: () => void) {
  Alert.alert(title, message, [
    { text: 'Keep', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onYes },
  ]);
}

/** Add or change an office expense: fuel, rent, a purchase. Claims from staff are approved under Approvals. */
export function ExpenseSheet({ expense, onClose }: { expense: Expense | null; onClose: () => void }) {
  const { data: lookups } = useLookups();
  const { data: techs } = useStaffOptions('technician');
  const [picking, setPicking] = useState(false);
  const [pickingTech, setPickingTech] = useState(false);
  const [techId, setTechId] = useState<number | null>(null);
  const [form, setForm] = useState({
    expense_date: expense?.expense_date?.slice(0, 10) ?? today(),
    expense_category_id: expense?.expense_category_id ?? null,
    amount: toMajor(expense?.amount),
    payment_method: (expense?.payment_method ?? 'cash') as BookMethod,
    paid_to: expense?.paid_to ?? '',
    reference_no: expense?.reference_no ?? '',
    description: expense?.description ?? '',
    branch_id: expense?.branch_id ?? null,
  });
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((s) => ({ ...s, [k]: v }));
  // The staff member an expense is for (a technician's claim) is kept as it is: this form doesn't change it.
  const body = () => ({
    expense_date: form.expense_date,
    expense_category_id: form.expense_category_id,
    amount: toMinor(form.amount),
    payment_method: form.payment_method,
    paid_to: form.paid_to.trim() || null,
    reference_no: form.reference_no.trim() || null,
    description: form.description.trim() || null,
    branch_id: form.branch_id,
  });
  const toWallet = form.expense_category_id === WALLET_ADVANCE;
  const walletBody = () => ({
    technician_id: techId,
    type: 'topup',
    amount: toMinor(form.amount),
    entry_date: form.expense_date,
    method: form.payment_method,
    reference_no: form.reference_no.trim() || null,
    note: form.description.trim() || null,
  });
  const save = useApiMutation(() => (expense ? api.patch(`/expenses/${expense.id}`, body()) : toWallet ? api.post('/accounts/wallet', walletBody()) : api.post('/expenses', body())), { invalidate: BOOK_KEYS, toastValidation: false, onSuccess: onClose });
  const del = useApiMutation(() => api.delete(`/expenses/${expense!.id}`), { invalidate: BOOK_KEYS, onSuccess: onClose });
  const e = (n: string) => fieldError(save.error, n);
  const categories = categoryOptions(lookups?.expense_categories, expense?.category);
  const options = expense ? categories : [{ value: WALLET_ADVANCE, label: 'Wallet advance (to a technician)' }, ...categories];

  return (
    <Sheet
      open
      onClose={onClose}
      title={expense ? 'Edit expense' : toWallet ? 'Add wallet money' : 'Add expense'}
      footer={
        <>
          {expense && (
            <Button
              title="Delete"
              icon="trash-outline"
              variant="secondary"
              loading={del.isPending}
              onPress={() => confirmDelete('Delete this expense?', `${expense.category?.name ?? 'Expense'} of ${money(expense.amount)} will be removed from your books.`, () => del.mutate(undefined))}
            />
          )}
          <Button title={expense ? 'Save changes' : toWallet ? 'Add to wallet' : 'Add expense'} loading={save.isPending} disabled={toWallet && (!techId || !toMinor(form.amount))} onPress={() => save.mutate(undefined)} style={{ flex: 1 }} />
        </>
      }
    >
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <DateField label="Date" required value={form.expense_date} max={today()} onChange={(v) => set('expense_date', v)} error={e('expense_date') ?? e('entry_date')} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Amount (₹)" required error={e('amount')}>
            <Input value={form.amount} onChangeText={(v) => set('amount', v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0" />
          </Field>
        </View>
      </View>
      <PickerField
        label="Category"
        required
        value={options.find((o) => o.value === form.expense_category_id)?.label}
        onPress={() => setPicking(true)}
        error={e('expense_category_id')}
        hint={
          toWallet
            ? 'Shows as paid in the day book today. Their expenses are paid from it first and are not paid again. Not part of what they hand over.'
            : categories.length
              ? undefined
              : 'No expense categories yet. Add them on the web: Settings → Master data.'
        }
      />
      {toWallet && <PickerField label="Technician" required value={techs?.find((t) => t.id === techId)?.name} onPress={() => setPickingTech(true)} error={e('technician_id')} />}
      <Field label="Paid by" required error={e('payment_method') ?? e('method')}>
        <Segmented value={form.payment_method} onChange={(v) => set('payment_method', v)} options={BOOK_METHODS.map((m) => ({ ...m }))} />
      </Field>
      {!toWallet && (
        <Field label="Paid to" error={e('paid_to')}>
          <Input value={form.paid_to} onChangeText={(v) => set('paid_to', v)} placeholder="e.g. HP petrol pump" maxLength={150} />
        </Field>
      )}
      <Field label="Reference / bill no." error={e('reference_no')}>
        <Input value={form.reference_no} onChangeText={(v) => set('reference_no', v)} maxLength={100} autoCapitalize="characters" />
      </Field>
      {!toWallet && <BranchField value={form.branch_id} onChange={(v) => set('branch_id', v)} error={e('branch_id')} />}
      <Field label="Description" error={e('description') ?? e('note')}>
        <Input value={form.description} onChangeText={(v) => set('description', v)} maxLength={toWallet ? 300 : 500} multiline />
      </Field>
      <SelectSheet open={pickingTech} title="Technician" options={(techs ?? []).map((t) => ({ value: t.id, label: t.name }))} value={techId} onSelect={setTechId} onClose={() => setPickingTech(false)} />
      <SelectSheet open={picking} title="Expense category" options={options} value={form.expense_category_id} onSelect={(v) => set('expense_category_id', v)} onClose={() => setPicking(false)} />
    </Sheet>
  );
}

/** Add or change money received without a bill: a charge taken on the spot, scrap, commission. */
export function IncomeSheet({ income, onClose }: { income: Income | null; onClose: () => void }) {
  const { data: lookups } = useLookups();
  const [picking, setPicking] = useState(false);
  const [form, setForm] = useState({
    income_date: income?.income_date?.slice(0, 10) ?? today(),
    income_category_id: income?.income_category_id ?? null,
    amount: toMajor(income?.amount),
    payment_method: (income?.payment_method ?? 'cash') as BookMethod,
    received_from: income?.received_from ?? '',
    phone: income?.phone ?? '',
    reference_no: income?.reference_no ?? '',
    description: income?.description ?? '',
    branch_id: income?.branch_id ?? null,
  });
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((s) => ({ ...s, [k]: v }));
  // Who brought it in is kept as it is: this form doesn't change it.
  const body = () => ({
    income_date: form.income_date,
    income_category_id: form.income_category_id,
    amount: toMinor(form.amount),
    payment_method: form.payment_method,
    received_from: form.received_from.trim() || null,
    phone: form.phone.trim() || null,
    reference_no: form.reference_no.trim() || null,
    description: form.description.trim() || null,
    branch_id: form.branch_id,
  });
  const save = useApiMutation(() => (income ? api.patch(`/incomes/${income.id}`, body()) : api.post('/incomes', body())), { invalidate: BOOK_KEYS, toastValidation: false, onSuccess: onClose });
  const del = useApiMutation(() => api.delete(`/incomes/${income!.id}`), { invalidate: BOOK_KEYS, onSuccess: onClose });
  const e = (n: string) => fieldError(save.error, n);
  const options = categoryOptions(lookups?.income_categories, income?.category);
  const needsRef = form.payment_method === 'cheque' || form.payment_method === 'bank_transfer';

  return (
    <Sheet
      open
      onClose={onClose}
      title={income ? 'Edit income' : 'Add income'}
      footer={
        <>
          {income && (
            <Button
              title="Delete"
              icon="trash-outline"
              variant="secondary"
              loading={del.isPending}
              onPress={() => confirmDelete('Delete this income?', `${money(income.amount)} from ${income.received_from ?? income.category?.name ?? 'income'} will be removed from your books.`, () => del.mutate(undefined))}
            />
          )}
          <Button title={income ? 'Save changes' : 'Add income'} loading={save.isPending} onPress={() => save.mutate(undefined)} style={{ flex: 1 }} />
        </>
      }
    >
      <Muted>For money received without a bill. A payment on a bill is recorded on the bill.</Muted>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <DateField label="Date" required value={form.income_date} max={today()} onChange={(v) => set('income_date', v)} error={e('income_date')} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Amount (₹)" required error={e('amount')}>
            <Input value={form.amount} onChangeText={(v) => set('amount', v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0" />
          </Field>
        </View>
      </View>
      <PickerField
        label="Category"
        required
        value={options.find((o) => o.value === form.income_category_id)?.label}
        onPress={() => setPicking(true)}
        error={e('income_category_id')}
        hint={options.length ? undefined : 'No income categories yet. Add them on the web: Settings → Master data.'}
      />
      <Field label="Received by" required error={e('payment_method')} hint={form.payment_method === 'cash' ? 'Goes into the cash book.' : 'Goes into the bank book.'}>
        <Segmented value={form.payment_method} onChange={(v) => set('payment_method', v)} options={BOOK_METHODS.map((m) => ({ ...m }))} />
      </Field>
      {needsRef || form.payment_method === 'upi' ? (
        <Field label={form.payment_method === 'cheque' ? 'Cheque number' : 'Reference / UTR'} required={needsRef} error={e('reference_no')}>
          <Input value={form.reference_no} onChangeText={(v) => set('reference_no', v)} maxLength={100} autoCapitalize="characters" />
        </Field>
      ) : null}
      <Field label="Received from" error={e('received_from')}>
        <Input value={form.received_from} onChangeText={(v) => set('received_from', v)} placeholder="Customer or party who paid" maxLength={150} />
      </Field>
      <Field label="Phone" error={e('phone')}>
        <Input value={form.phone} onChangeText={(v) => set('phone', v.replace(/[^\d+ ]/g, ''))} keyboardType="phone-pad" maxLength={20} />
      </Field>
      <BranchField value={form.branch_id} onChange={(v) => set('branch_id', v)} error={e('branch_id')} />
      <Field label="Description" error={e('description')}>
        <Input value={form.description} onChangeText={(v) => set('description', v)} maxLength={500} multiline />
      </Field>
      <SelectSheet open={picking} title="Income category" options={options} value={form.income_category_id} onSelect={(v) => set('income_category_id', v)} onClose={() => setPicking(false)} />
    </Sheet>
  );
}
