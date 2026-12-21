import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { date, money, toMinor, today } from '@/lib/format';
import type { Named } from '@/lib/types';
import { Text } from '@/components/Text';
import { Button, Card, Field, Icon, Input, Muted, Sheet } from '@/components/ui';
import { DateField } from '@/components/pickers';
import { ListHead, PagedList, usePaged } from '@/components/PagedList';
import { colors } from '@/components/theme';
import { withAbility } from '@/components/NoAccess';

type Direction = 'cash_to_bank' | 'bank_to_cash';
interface Transfer {
  id: number;
  transfer_date: string;
  direction: Direction;
  amount: number;
  reference_no: string | null;
  notes: string | null;
  creator?: Named | null;
}
const KEYS = [['transfers'], ['books'], ['office-close']];

/** Cash put in the bank, and cash taken out of it. Neither is money earned or spent. */
function Transfers() {
  const manages = useAuth().can('expenses.manage');
  const list = usePaged<Transfer>(['transfers'], '/books/transfers');
  const [adding, setAdding] = useState<Direction | null>(null);
  const del = useApiMutation((id: number) => api.delete(`/books/transfers/${id}`), { invalidate: KEYS });
  const confirmDelete = (t: Transfer) =>
    Alert.alert('Delete this entry?', `${money(t.amount)} on ${date(t.transfer_date.slice(0, 10))}. Both balances go back to what they were.`, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => del.mutate(t.id) },
    ]);
  return (
    <View style={{ flex: 1 }}>
      {manages && (
        <ListHead>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Cash to bank" icon="arrow-up" style={{ flex: 1 }} onPress={() => setAdding('cash_to_bank')} />
            <Button title="Bank to cash" icon="arrow-down" variant="secondary" style={{ flex: 1 }} onPress={() => setAdding('bank_to_cash')} />
          </View>
        </ListHead>
      )}
      <PagedList
        list={list}
        icon="swap-horizontal-outline"
        empty="No deposits or withdrawals yet"
        message="When you put office cash in the bank, or take some out, record it here so both balances stay right."
        render={(t) => (
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Icon name={t.direction === 'cash_to_bank' ? 'arrow-up-circle-outline' : 'arrow-down-circle-outline'} size={26} color={t.direction === 'cash_to_bank' ? colors.brand : colors.green} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: colors.text }}>{t.direction === 'cash_to_bank' ? 'Cash put in the bank' : 'Cash taken from the bank'}</Text>
                <Muted style={{ fontSize: 12 }}>{[date(t.transfer_date.slice(0, 10)), t.reference_no, t.creator?.name].filter(Boolean).join(' · ')}</Muted>
                {!!t.notes && <Muted style={{ fontSize: 12 }}>{t.notes}</Muted>}
              </View>
              <Text style={{ fontWeight: '800', color: colors.text }}>{money(t.amount)}</Text>
              {manages && (
                <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel={`Delete the ${money(t.amount)} entry`} onPress={() => confirmDelete(t)}>
                  <Icon name="trash-outline" size={18} color={colors.red} />
                </Pressable>
              )}
            </View>
          </Card>
        )}
      />
      {adding && <TransferSheet direction={adding} onClose={() => setAdding(null)} />}
    </View>
  );
}

function TransferSheet({ direction, onClose }: { direction: Direction; onClose: () => void }) {
  const [form, setForm] = useState({ amount: '', day: today(), reference: '', notes: '' });
  const amount = toMinor(form.amount);
  const m = useApiMutation(() => api.post('/books/transfers', { direction, amount, transfer_date: form.day, reference_no: form.reference.trim() || null, notes: form.notes.trim() || null }), {
    invalidate: KEYS,
    toastValidation: false,
    onSuccess: onClose,
  });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Sheet
      open
      onClose={onClose}
      title={direction === 'cash_to_bank' ? 'Cash put in the bank' : 'Cash taken from the bank'}
      footer={<Button title={amount ? `Save ${money(amount)}` : 'Save'} loading={m.isPending} disabled={!amount} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}
    >
      <Field label="Amount (₹)" required error={e('amount') ?? e('direction')}>
        <Input value={form.amount} onChangeText={(v) => setForm({ ...form, amount: v.replace(/[^\d.]/g, '') })} keyboardType="decimal-pad" placeholder="0" accessibilityLabel="Amount" style={{ fontSize: 20, height: 54 }} />
      </Field>
      <DateField label="Date" required value={form.day} max={today()} onChange={(day) => setForm({ ...form, day })} error={e('transfer_date')} />
      <Field label="Slip or reference number" error={e('reference_no')}>
        <Input value={form.reference} onChangeText={(reference) => setForm({ ...form, reference })} maxLength={100} autoCapitalize="characters" />
      </Field>
      <Field label="Note" error={e('notes')}>
        <Input value={form.notes} onChangeText={(notes) => setForm({ ...form, notes })} maxLength={500} />
      </Field>
    </Sheet>
  );
}

export default withAbility('accounts.view', Transfers);
