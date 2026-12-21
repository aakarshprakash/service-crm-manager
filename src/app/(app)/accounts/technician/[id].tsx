import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApiMutation, useStaffOptions } from '@/lib/hooks';
import { date, METHOD_LABEL, money } from '@/lib/format';
import type { Named, WalletBalance, WalletRow } from '@/lib/types';
import { Text } from '@/components/Text';
import { Badge, Button, Card, Empty, ErrorView, Icon, Loading, Muted, Screen, Segmented, type IconName } from '@/components/ui';
import { PayTechnicianSheet, TECH_MONEY_KEYS, WalletSheet } from '@/components/accounts/TechnicianMoney';
import { colors } from '@/components/theme';
import { withAbility } from '@/components/NoAccess';

type Entry = WalletRow & { id: number; by: string | null; balance: number };
interface Statement {
  technician: Named;
  wallet: WalletBalance;
  entries: Entry[];
}
interface CashLedger {
  technician: Named;
  cash_in_hand: number;
  entries: { date: string; type: string; description: string; amount: number; balance: number }[];
}

/** Newest entries are shown first, the rest on request: a long-serving technician has hundreds. */
const FIRST = 30;

/** One technician's wallet and cash balance, with every entry and what the office can do about it. */
function TechnicianAccount() {
  const p = useLocalSearchParams<{ id: string; name?: string; tab?: string }>();
  const id = Number(p.id);
  const [tab, setTab] = useState<'wallet' | 'cash'>(p.tab === 'cash' ? 'cash' : 'wallet');
  // Opened from a link or a notification: the name comes from the staff list.
  const staff = useStaffOptions('technician');
  const name = p.name ?? staff.data?.find((s) => s.id === id)?.name;
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: name ?? 'Technician' }} />
      <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: colors.border }}>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'wallet', label: 'Wallet', icon: 'wallet-outline' },
            { value: 'cash', label: 'Cash balance', icon: 'cash-outline' },
          ]}
        />
      </View>
      {tab === 'wallet' ? <Wallet id={id} /> : <Cash id={id} />}
    </View>
  );
}

const KIND: Record<Entry['type'], { label: string; icon: IconName; fg: string; bg: string }> = {
  topup: { label: 'Added by the office', icon: 'arrow-down', fg: colors.green, bg: colors.greenSoft },
  return: { label: 'Given back', icon: 'arrow-undo', fg: colors.muted, bg: '#F1F5F9' },
  expense: { label: 'Expense', icon: 'receipt-outline', fg: colors.amber, bg: colors.amberSoft },
};

function Wallet({ id }: { id: number }) {
  const manages = useAuth().can('expenses.manage');
  const q = useQuery({ queryKey: ['tech-money', 'wallet', id], queryFn: () => api.get<Envelope<Statement>>('/accounts/wallet', { technician_id: id }).then((r) => r.data) });
  const [sheet, setSheet] = useState<'topup' | 'return' | null>(null);
  const [shown, setShown] = useState(FIRST);
  const remove = useApiMutation((entry: number) => api.delete(`/accounts/wallet/${entry}`), { invalidate: TECH_MONEY_KEYS });
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorView error={q.error} onRetry={q.refetch} />;
  const { wallet: w, technician, entries } = q.data;

  const confirmRemove = (r: Entry) =>
    Alert.alert('Remove this entry?', `${money(r.amount)} ${r.type === 'topup' ? 'added to' : 'given back from'} the wallet on ${date(r.date)}. Do this only if it was entered by mistake.`, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => remove.mutate(r.id) },
    ]);

  return (
    <Screen refreshing={q.isRefetching} onRefresh={q.refetch}>
      <Card>
        <Muted>In the wallet now</Muted>
        <Text style={{ fontSize: 30, fontWeight: '800', color: w.balance ? colors.violet : colors.faint }}>{money(w.balance)}</Text>
        {!!w.held && (
          <Text style={{ color: colors.amber, fontSize: 13, fontWeight: '600' }}>
            {money(w.held)} is kept for expenses waiting for approval. {money(w.available)} is free.
          </Text>
        )}
        {manages && (
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Button title="Add money" icon="add" onPress={() => setSheet('topup')} style={{ flex: 1 }} />
            {w.available > 0 && <Button title="Gave back" icon="arrow-undo" variant="secondary" onPress={() => setSheet('return')} style={{ flex: 1 }} />}
          </View>
        )}
      </Card>
      <Card title="History" padded={false}>
        {entries.length ? (
          entries.slice(0, shown).map((r, i) => {
            const k = KIND[r.type];
            const partOf = r.claim_amount !== null && r.claim_amount !== r.amount ? `part of a ${money(r.claim_amount)} bill` : null;
            return (
              <View key={r.key} style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: k.bg }}>
                  <Icon name={k.icon} size={16} color={k.fg} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text }}>{r.category ?? k.label}</Text>
                  <Muted style={{ fontSize: 12 }}>{[date(r.date), r.method && (METHOD_LABEL[r.method] ?? r.method), r.reference_no, r.call_id, partOf, r.by && `by ${r.by}`].filter(Boolean).join(' · ')}</Muted>
                  {!!r.note && <Muted style={{ fontSize: 12 }}>{r.note}</Muted>}
                  {r.status === 'pending' && <Badge raw text="Waiting for approval" tone="amber" />}
                  {manages && r.type !== 'expense' && (
                    <Pressable onPress={() => confirmRemove(r)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Remove the ${money(r.amount)} entry`} style={{ alignSelf: 'flex-start', paddingTop: 2 }}>
                      <Text style={{ fontSize: 12, color: colors.red, fontWeight: '600' }}>Remove</Text>
                    </Pressable>
                  )}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: r.status === 'pending' ? colors.amber : r.type === 'topup' ? colors.green : colors.text }}>
                    {r.type === 'topup' ? '+' : '−'}
                    {money(r.amount)}
                  </Text>
                  <Muted style={{ fontSize: 11 }}>left {money(r.balance)}</Muted>
                </View>
              </View>
            );
          })
        ) : (
          <Empty icon="wallet-outline" title="Nothing in this wallet yet" message="Add money for petrol, parking or parts. Their expenses are then paid from it." />
        )}
        <ShowMore total={entries.length} shown={shown} onPress={() => setShown(shown + FIRST)} />
      </Card>
      {sheet && <WalletSheet type={sheet} technician={technician} available={w.available} onClose={() => setSheet(null)} />}
    </Screen>
  );
}

function Cash({ id }: { id: number }) {
  const manages = useAuth().can('expenses.manage');
  const q = useQuery({ queryKey: ['tech-money', 'cash', id], queryFn: () => api.get<Envelope<CashLedger>>('/accounts/ledger', { technician_id: id }).then((r) => r.data) });
  const [paying, setPaying] = useState(false);
  const [shown, setShown] = useState(FIRST);
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorView error={q.error} onRetry={q.refetch} />;
  const { cash_in_hand: cash, technician, entries } = q.data;
  const owed = Math.max(0, -cash);
  return (
    <Screen refreshing={q.isRefetching} onRefresh={q.refetch}>
      <Card>
        <Muted>{owed ? `The office owes ${technician.name}` : 'Cash to hand over'}</Muted>
        <Text style={{ fontSize: 30, fontWeight: '800', color: owed ? colors.red : cash ? colors.amber : colors.faint }}>{money(Math.abs(cash))}</Text>
        {manages && <Button title={owed ? `Pay ${money(owed)}` : `Pay ${technician.name.split(' ')[0]}`} icon="cash-outline" variant={owed ? 'primary' : 'secondary'} onPress={() => setPaying(true)} style={{ marginTop: 12 }} />}
      </Card>
      <Card title="History" padded={false}>
        {entries.length ? (
          entries.slice(0, shown).map((r, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 11, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontSize: 14, color: colors.text }}>{r.description}</Text>
                <Muted style={{ fontSize: 12 }}>{date(r.date)}</Muted>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: r.amount >= 0 ? colors.green : colors.red }}>
                  {r.amount >= 0 ? '+' : '−'}
                  {money(Math.abs(r.amount))}
                </Text>
                <Muted style={{ fontSize: 11 }}>{r.balance < 0 ? `owed ${money(-r.balance)}` : `left ${money(r.balance)}`}</Muted>
              </View>
            </View>
          ))
        ) : (
          <Empty icon="cash-outline" title="No cash collected yet" />
        )}
        <ShowMore total={entries.length} shown={shown} onPress={() => setShown(shown + FIRST)} />
      </Card>
      {paying && <PayTechnicianSheet technician={technician} owed={owed || undefined} onClose={() => setPaying(false)} />}
    </Screen>
  );
}

function ShowMore({ total, shown, onPress }: { total: number; shown: number; onPress: () => void }) {
  return total > shown ? <Button title={`Show more (${total - shown} left)`} variant="ghost" onPress={onPress} /> : null;
}

export default withAbility('cash.verify', TechnicianAccount);
