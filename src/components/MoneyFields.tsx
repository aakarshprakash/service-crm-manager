import { Field, Input, Segmented } from '@/components/ui';
import { DateField } from '@/components/pickers';
import { METHOD_LABEL, today } from '@/lib/format';
import type { BookMethod } from '@/lib/types';

export interface MoneyForm {
  amount: string;
  day: string;
  method: BookMethod;
  reference: string;
}
export const moneyForm = (over: Partial<MoneyForm> = {}): MoneyForm => ({ amount: '', day: today(), method: 'cash', reference: '', ...over });

const METHODS: BookMethod[] = ['cash', 'upi', 'bank_transfer', 'cheque'];

/** How much, how and when: the same questions whenever money is given or taken back. `amount` off when it is fixed. */
export function MoneyFields({ form, onChange, errors, amount = true, day = true, dayLabel = 'Date', methodLabel = 'Paid by', reference = true }: {
  form: MoneyForm;
  onChange: (f: MoneyForm) => void;
  errors: { amount?: string; day?: string; method?: string; reference?: string };
  amount?: boolean;
  /** Off when it is always today. */
  day?: boolean;
  dayLabel?: string;
  methodLabel?: string;
  /** Off where the API keeps no reference number. */
  reference?: boolean;
}) {
  return (
    <>
      {amount && (
        <Field label="Amount (₹)" required error={errors.amount}>
          <Input value={form.amount} onChangeText={(v) => onChange({ ...form, amount: v.replace(/[^\d.]/g, '') })} keyboardType="decimal-pad" placeholder="0" accessibilityLabel="Amount" invalid={!!errors.amount} style={{ fontSize: 20, height: 54 }} />
        </Field>
      )}
      <Field label={methodLabel} required error={errors.method}>
        <Segmented columns={2} value={form.method} onChange={(method) => onChange({ ...form, method })} options={METHODS.map((v) => ({ value: v, label: METHOD_LABEL[v] ?? v }))} />
      </Field>
      {day && <DateField label={dayLabel} required value={form.day} max={today()} onChange={(day) => onChange({ ...form, day })} error={errors.day} />}
      {reference && form.method !== 'cash' && (
        <Field label={form.method === 'cheque' ? 'Cheque number' : 'Reference number'} error={errors.reference}>
          <Input value={form.reference} onChangeText={(reference) => onChange({ ...form, reference })} maxLength={100} autoCapitalize="characters" />
        </Field>
      )}
    </>
  );
}
