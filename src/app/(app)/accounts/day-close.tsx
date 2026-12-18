import { useState } from 'react';
import { Alert, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { date, dateTime, money, toMajor, toMinor, today } from '@/lib/format';
import { Text } from '@/components/Text';
import { Button, Card, ErrorView, Field, Input, Loading, Muted, Row, Screen } from '@/components/ui';
import { DateField } from '@/components/pickers';
import { CountCash } from '@/components/CountCash';
import { colors, radius } from '@/components/theme';
import { withAbility } from '@/components/NoAccess';

interface Flows {
  counter_receipts: number;
  other_income: number;
  from_technicians: number;
  from_bank: number;
  cash_expenses: number;
  to_bank: number;
  advances?: number;
}
interface Close extends Flows {
  id: number;
  close_date: string;
  opening_cash: number;
  expected_cash: number;
  counted_cash: number;
  difference: number;
  remarks: string | null;
  closed_by: string | null;
  closed_at: string | null;
  reopenable: boolean;
}
interface Preview {
  date: string;
  closed_through: string | null;
  close: Close | null;
  with_technicians: number;
  can_close: boolean;
  period_from: string | null;
  needs_opening: boolean;
  opening_cash: number | null;
  flows: Flows | null;
}

const KEYS = [['books'], ['office-close']];
const STEPS: { key: keyof Flows; label: string; sign: '+' | '−' }[] = [
  { key: 'counter_receipts', label: 'Customers paid at the office', sign: '+' },
  { key: 'from_technicians', label: 'Technicians handed over', sign: '+' },
  { key: 'other_income', label: 'Other money received in cash', sign: '+' },
  { key: 'from_bank', label: 'Taken out of the bank', sign: '+' },
  { key: 'cash_expenses', label: 'Paid out in cash', sign: '−' },
  { key: 'to_bank', label: 'Put in the bank', sign: '−' },
  { key: 'advances', label: 'Paid to technicians', sign: '−' },
];

/** End of the office day: count the cash, see if it matches, and lock the day's entries. */
function DayClose() {
  const [day, setDay] = useState(today());
  const q = useQuery({ queryKey: ['office-close', day], queryFn: () => api.get<Envelope<Preview>>('/books/day-close', { date: day }).then((r) => r.data) });
  const p = q.data;
  return (
    <Screen refreshing={q.isRefetching} onRefresh={q.refetch}>
      <DateField label="Day" value={day} max={today()} onChange={setDay} />
      {q.isLoading ? (
        <Loading />
      ) : !p ? (
        <ErrorView error={q.error} onRetry={q.refetch} />
      ) : p.close ? (
        <Closed close={p.close} />
      ) : p.can_close && p.flows ? (
        <CountForm key={p.date} p={p} flows={p.flows} />
      ) : (
        <Card>
          <Text style={{ color: colors.text }}>{p.closed_through ? `Days up to ${date(p.closed_through)} are already closed.` : 'This day can’t be closed yet.'}</Text>
        </Card>
      )}
    </Screen>
  );
}

function Steps({ flows, opening }: { flows: Flows; opening: number | null }) {
  return (
    <>
      {opening !== null && <Row k="Cash at the last count" v={money(opening)} />}
      {STEPS.filter((s) => flows[s.key]).map((s) => (
        <Row key={s.key} k={s.label} v={`${s.sign} ${money(flows[s.key])}`} />
      ))}
    </>
  );
}

function Difference({ amount }: { amount: number }) {
  const tone = amount === 0 ? { fg: colors.green, bg: colors.greenSoft } : amount < 0 ? { fg: colors.red, bg: colors.redSoft } : { fg: colors.amber, bg: colors.amberSoft };
  return (
    <View style={{ padding: 12, borderRadius: radius.sm, backgroundColor: tone.bg }}>
      <Text style={{ color: tone.fg, fontWeight: '700' }}>{amount === 0 ? 'The cash matches' : `${money(Math.abs(amount))} ${amount < 0 ? 'short' : 'extra'}`}</Text>
    </View>
  );
}

function CountForm({ p, flows: f }: { p: Preview; flows: Flows }) {
  const closes = useAuth().can('books.close');
  const [opening, setOpening] = useState('');
  const [counted, setCounted] = useState('');
  const [remarks, setRemarks] = useState('');
  const [counting, setCounting] = useState(false);
  const start = p.needs_opening ? (opening === '' ? null : toMinor(opening)) : p.opening_cash;
  const expected = start === null ? null : start + f.counter_receipts + f.other_income + f.from_technicians + f.from_bank - f.cash_expenses - f.to_bank - (f.advances ?? 0);
  const m = useApiMutation(() => api.post('/books/day-close', { date: p.date, counted_cash: toMinor(counted), opening_cash: p.needs_opening ? toMinor(opening) : null, remarks: remarks.trim() || null }), { invalidate: KEYS, toastValidation: false });
  const e = (n: string) => fieldError(m.error, n);
  const ask = () =>
    Alert.alert('Close this day?', 'After this, the office entries up to this day can’t be changed.', [
      { text: 'Not yet', style: 'cancel' },
      { text: 'Close the day', onPress: () => m.mutate(undefined) },
    ]);
  return (
    <>
      {p.needs_opening && (
        <Card>
          <Field label="Cash in the office at the start of this day" required hint="Asked only the first time. After this, each day starts from your last count." error={e('opening_cash')}>
            <Input value={opening} onChangeText={(v) => setOpening(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0" />
          </Field>
        </Card>
      )}
      <Card title="Cash that should be in the office">
        <Text style={{ fontSize: 28, fontWeight: '800', color: colors.navy }}>{expected === null ? '–' : money(expected)}</Text>
        {p.period_from && p.period_from !== p.date && <Muted>Counts everything since {date(p.period_from)}.</Muted>}
        <View style={{ marginTop: 8 }}>
          <Steps flows={f} opening={p.needs_opening ? null : p.opening_cash} />
        </View>
        {p.with_technicians !== 0 && <Muted style={{ marginTop: 6, fontSize: 12 }}>{money(p.with_technicians)} more is still with technicians. It is not part of this count.</Muted>}
      </Card>
      {closes ? (
        <Card title="Count the cash">
          <View style={{ gap: 12 }}>
            <Button title="Count the notes" icon="calculator-outline" variant="secondary" onPress={() => setCounting(true)} />
            <Field label="Cash counted (₹)" required error={e('counted_cash')}>
              <Input value={counted} onChangeText={(v) => setCounted(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0" style={{ fontSize: 20, height: 54 }} />
            </Field>
            {counted !== '' && expected !== null && <Difference amount={toMinor(counted) - expected} />}
            <Field label="Note" error={e('remarks')}>
              <Input value={remarks} onChangeText={setRemarks} maxLength={500} placeholder="e.g. why it doesn’t match" />
            </Field>
            {!!e('date') && <Text style={{ color: colors.red, fontSize: 13 }}>{e('date')}</Text>}
            <Button title="Close the day" icon="lock-closed-outline" loading={m.isPending} disabled={counted === '' || (p.needs_opening && opening === '')} onPress={ask} />
          </View>
        </Card>
      ) : (
        <Muted>Only an admin or accountant can close the day.</Muted>
      )}
      <CountCash open={counting} onClose={() => setCounting(false)} cheques={0} onUse={(total) => setCounted(toMajor(total))} />
    </>
  );
}

function Closed({ close: c }: { close: Close }) {
  const reopens = useAuth().can('books.reopen');
  const m = useApiMutation(() => api.delete(`/books/day-close/${c.id}`), { invalidate: KEYS });
  const ask = () =>
    Alert.alert('Reopen this day?', 'Its entries can be changed again. Count the cash and close it again when you are done.', [
      { text: 'Keep closed', style: 'cancel' },
      { text: 'Reopen', onPress: () => m.mutate(undefined) },
    ]);
  return (
    <Card title="This day is closed">
      <Muted>Cash in the office</Muted>
      <Text style={{ fontSize: 28, fontWeight: '800', color: colors.navy, marginBottom: 8 }}>{money(c.counted_cash)}</Text>
      <Difference amount={c.difference} />
      <View style={{ marginVertical: 8 }}>
        <Steps flows={c} opening={c.opening_cash} />
        <Row k="Should have been" v={money(c.expected_cash)} strong />
      </View>
      {!!c.remarks && <Text style={{ color: colors.text }}>“{c.remarks}”</Text>}
      <Muted style={{ fontSize: 12 }}>
        Counted by {c.closed_by ?? 'a staff member'}, {dateTime(c.closed_at)}
      </Muted>
      {c.reopenable && reopens && <Button title="Reopen this day" icon="lock-open-outline" variant="secondary" loading={m.isPending} style={{ marginTop: 12 }} onPress={ask} />}
    </Card>
  );
}

export default withAbility('accounts.view', DayClose);
