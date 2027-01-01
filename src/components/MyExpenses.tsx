import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api, type Paginated } from '@/lib/api';
import { fieldError, useApiMutation, useLookups } from '@/lib/hooks';
import { date, money, toMinor, today } from '@/lib/format';
import type { ExpenseClaim } from '@/lib/types';
import { DateField, PickerField, SelectSheet } from '@/components/pickers';
import { Text } from '@/components/Text';
import { Badge, Button, Card, ErrorView, Field, Input, Loading, Muted, Sheet } from '@/components/ui';
import { colors } from '@/components/theme';

const KEYS = [['my-expenses']];
const STATUS: Record<ExpenseClaim['status'], string> = { pending: 'Waiting', approved: 'Approved', rejected: 'Rejected' };

/** Money someone spent for the business, sent for approval. Every role can claim, as in the technician app. */
export function MyExpenses() {
  const q = useQuery({ queryKey: ['my-expenses'], queryFn: () => api.get<Paginated<ExpenseClaim>>('/my/expenses', { per_page: 10 }) });
  const [adding, setAdding] = useState(false);
  const remove = useApiMutation((id: number) => api.delete(`/my/expenses/${id}`), { invalidate: KEYS, success: 'Expense removed.' });
  const confirmRemove = (c: ExpenseClaim) =>
    Alert.alert('Remove this expense?', `${money(c.amount)}${c.category ? ` for ${c.category.name}` : ''}.`, [{ text: 'Keep it', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => remove.mutate(c.id) }]);
  const d = q.data;
  const pending = Number(d?.meta.pending_amount ?? 0);
  return (
    <Card title="My expenses" right={<Button title="Add expense" size="sm" icon="add" onPress={() => setAdding(true)} />}>
      {!d ? (
        q.error ? <ErrorView error={q.error} onRetry={q.refetch} /> : <Loading />
      ) : (
        <View style={{ gap: 12 }}>
          {pending > 0 && <Muted>{money(pending)} waiting for approval.</Muted>}
          {!d.data.length ? (
            <Muted>Spent your own money for work (petrol, parts, courier)? Add it here and the office pays you back once it is approved.</Muted>
          ) : (
            d.data.map((c, i) => (
              <View key={c.id} style={{ flexDirection: 'row', gap: 10, paddingTop: i ? 12 : 0, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontWeight: '600', color: colors.text }}>{c.category?.name ?? 'Expense'}</Text>
                  <Muted style={{ fontSize: 13 }}>
                    {date(c.claim_date)}
                    {c.description ? ` · ${c.description}` : ''}
                  </Muted>
                  {!!c.decision_note && <Muted style={{ fontSize: 13 }}>“{c.decision_note}”</Muted>}
                </View>
                <View style={{ alignItems: 'flex-end', gap: 6 }}>
                  <Text style={{ fontWeight: '700', color: colors.text }}>{money(c.amount)}</Text>
                  <Badge text={STATUS[c.status]} tone={c.status} />
                  {c.status === 'pending' && !c.cash_close_id && (
                    <Pressable onPress={() => confirmRemove(c)} disabled={remove.isPending} hitSlop={8}>
                      <Text style={{ color: colors.red, fontSize: 13, fontWeight: '600' }}>Remove</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            ))
          )}
        </View>
      )}
      {adding && <AddExpense onClose={() => setAdding(false)} />}
    </Card>
  );
}

function AddExpense({ onClose }: { onClose: () => void }) {
  const lookups = useLookups();
  const [form, setForm] = useState({ expense_category_id: null as number | null, amount: '', claim_date: today(), description: '' });
  const [picking, setPicking] = useState(false);
  const amount = toMinor(form.amount);
  const m = useApiMutation(
    () => api.post('/my/expenses', { ...form, amount, description: form.description.trim() || null }),
    { invalidate: KEYS, toastValidation: false, success: 'Sent for approval.', onSuccess: onClose },
  );
  const e = (n: string) => fieldError(m.error, n);
  const categories = lookups.data?.expense_categories ?? [];
  const chosen = categories.find((c) => c.id === form.expense_category_id);
  // Claims older than 60 days go through the office, as the server says.
  const oldest = (() => {
    const t = new Date(`${today()}T00:00:00`);
    t.setDate(t.getDate() - 60);
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  })();

  return (
    <Sheet open onClose={onClose} title="Add an expense" footer={<Button title="Send for approval" loading={m.isPending} disabled={!form.expense_category_id || amount <= 0} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Field label="Amount" required error={e('amount')}>
        <Input value={form.amount} keyboardType="decimal-pad" placeholder="0" onChangeText={(v) => setForm({ ...form, amount: v.replace(/[^\d.]/g, '') })} accessibilityLabel="Amount" />
      </Field>
      <PickerField label="What for?" required value={chosen?.name} placeholder="Choose a category" onPress={() => setPicking(true)} error={e('expense_category_id')} icon="pricetag-outline" />
      <DateField label="Date" required value={form.claim_date} min={oldest} max={today()} onChange={(v) => setForm({ ...form, claim_date: v })} error={e('claim_date')} />
      <Field label="Note (optional)" error={e('description')}>
        <Input value={form.description} onChangeText={(v) => setForm({ ...form, description: v })} placeholder="e.g. Courier to the service centre" maxLength={500} />
      </Field>
      <Muted style={{ fontSize: 12 }}>The office approves it and pays you back.</Muted>
      <SelectSheet
        open={picking}
        onClose={() => setPicking(false)}
        title="What was it for?"
        value={form.expense_category_id ?? undefined}
        onSelect={(v) => setForm({ ...form, expense_category_id: v })}
        emptyText="The office hasn’t added expense categories yet."
        options={categories.map((c) => ({ value: c.id, label: c.name }))}
      />
    </Sheet>
  );
}
