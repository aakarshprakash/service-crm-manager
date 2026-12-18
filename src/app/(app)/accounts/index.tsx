import { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, type Envelope, type Paginated } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useDebounced } from '@/lib/hooks';
import { date, money } from '@/lib/format';
import { change } from '@/lib/accounts';
import type { AccountsOverview, Invoice } from '@/lib/types';
import { Text } from '@/components/Text';
import { Button, Card, ErrorView, Icon, Input, ListRow, Loading, Muted, Screen, Sheet, type IconName } from '@/components/ui';
import { EntryRow, MoneyTile, ShareBar } from '@/components/accounts/parts';
import { ExpenseSheet, IncomeSheet } from '@/components/accounts/EntrySheets';
import { WalletSheet } from '@/components/accounts/TechnicianMoney';
import { colors, radius } from '@/components/theme';

/** Each place money sits keeps one colour, as on the web. */
const PLACE = { cash: '#047857', bank: '#2563EB', tech: '#B45309', wallet: '#7C3AED' };

/** Accounts home: where the money is, this month in and out, and who still owes. */
export default function Accounts() {
  const { can } = useAuth();
  const canView = can('accounts.view');
  const q = useQuery({ queryKey: ['books', 'overview'], queryFn: () => api.get<Envelope<AccountsOverview>>('/books/overview').then((r) => r.data), enabled: canView });
  const [adding, setAdding] = useState<'expense' | 'income' | 'payment' | 'wallet' | null>(null);
  const d = q.data;

  const actions = [
    can('payments.record') && { key: 'payment' as const, icon: 'cash-outline' as IconName, label: 'Record payment' },
    can('expenses.manage') && { key: 'expense' as const, icon: 'arrow-up-circle-outline' as IconName, label: 'Add expense' },
    can('expenses.manage') && { key: 'income' as const, icon: 'arrow-down-circle-outline' as IconName, label: 'Add income' },
    can('expenses.manage') && { key: 'wallet' as const, icon: 'wallet-outline' as IconName, label: 'Wallet money' },
  ].filter(Boolean) as { key: 'payment' | 'expense' | 'income' | 'wallet'; icon: IconName; label: string }[];

  const pages = [
    canView && { icon: 'book-outline' as IconName, title: 'Day book', detail: 'Every rupee in and out, day by day', to: '/accounts/day-book', tone: colors.navy },
    (can('payments.record') || can('expenses.manage')) && { icon: 'arrow-down-outline' as IconName, title: 'Money received', detail: 'Payments on bills and income without a bill', to: '/accounts/received', tone: colors.green },
    canView && { icon: 'people-outline' as IconName, title: 'Customer dues', detail: 'Who owes you, and for how long', to: '/accounts/dues', tone: colors.red },
    can('cash.verify') && { icon: 'wallet-outline' as IconName, title: 'Technician money', detail: 'Wallets, cash they hold, what you owe them', to: '/accounts/technicians', tone: colors.violet },
    can('expenses.manage') && { icon: 'arrow-up-outline' as IconName, title: 'Expenses', detail: 'What the business spent', to: '/accounts/expenses', tone: colors.amber },
    canView && { icon: 'trending-up-outline' as IconName, title: 'Profit & loss', detail: 'Did the business make money?', to: '/accounts/profit-loss', tone: colors.violet },
    canView && { icon: 'swap-horizontal-outline' as IconName, title: 'Cash and bank moves', detail: 'Cash put in the bank, or taken out', to: '/accounts/transfers', tone: colors.sky },
    canView && { icon: 'lock-closed-outline' as IconName, title: 'Close the office day', detail: 'Count the cash box and lock the day', to: '/accounts/day-close', tone: colors.navy },
  ].filter(Boolean) as { icon: IconName; title: string; detail: string; to: string; tone: string }[];

  return (
    <Screen refreshing={q.isRefetching} onRefresh={canView ? q.refetch : undefined}>
      {actions.length > 0 && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {actions.map((a) => (
            <Pressable
              key={a.key}
              accessibilityRole="button"
              onPress={() => setAdding(a.key)}
              style={({ pressed }) => [{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 12, borderRadius: radius.md, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border }, pressed && { backgroundColor: colors.bg }]}
            >
              <Icon name={a.icon} size={24} color={colors.brand} />
              <Text style={{ fontSize: 12, fontWeight: '600', color: colors.text, textAlign: 'center' }}>{a.label}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {canView && (q.isLoading ? <Loading /> : !d ? <ErrorView error={q.error} onRetry={q.refetch} /> : <Summary d={d} />)}

      <Card padded={false}>
        {pages.map((p, i) => (
          <ListRow key={p.to} first={i === 0} icon={p.icon} title={p.title} detail={p.detail} tone={p.tone} onPress={() => router.push(p.to as never)} />
        ))}
      </Card>
      <Muted style={{ fontSize: 12, textAlign: 'center' }}>Ledgers and the daily register are on the web, under Accounts.</Muted>

      {adding === 'expense' && <ExpenseSheet expense={null} onClose={() => setAdding(null)} />}
      {adding === 'income' && <IncomeSheet income={null} onClose={() => setAdding(null)} />}
      {adding === 'wallet' && <WalletSheet type="topup" onClose={() => setAdding(null)} />}
      {adding === 'payment' && <BillPicker onClose={() => setAdding(null)} />}
    </Screen>
  );
}

function Summary({ d }: { d: AccountsOverview }) {
  const techs = useAuth().can('cash.verify') ? '/accounts/technicians' : undefined;
  const { balances: b, receivables: owed } = d;
  const wallets = b.in_wallets ?? 0;
  const yours = b.cash + b.bank + b.with_technicians + wallets;
  const parts = [
    { key: 'cash', label: 'Office cash', value: b.cash, color: PLACE.cash, note: 'Notes and coins at the office' },
    { key: 'bank', label: 'Bank & UPI', value: b.bank, color: PLACE.bank, note: 'Bank account and UPI' },
    {
      key: 'tech',
      label: 'With technicians',
      value: b.with_technicians,
      color: PLACE.tech,
      note: d.pending_cash_closes ? `${d.pending_cash_closes} handover${d.pending_cash_closes > 1 ? 's' : ''} to check` : 'Collected, not handed over yet',
      to: d.pending_cash_closes ? '/approvals' : techs,
    },
    ...(wallets ? [{ key: 'wallet', label: 'Office wallets', value: wallets, color: PLACE.wallet, note: 'Given to technicians for expenses', to: techs }] : []),
  ];
  const scale = parts.reduce((a, p) => a + Math.max(0, p.value), 0) + Math.max(0, owed.total);
  const width = (v: number) => (v <= 0 || !scale ? 0 : Math.max(2.5, (v / scale) * 100));
  const profit = d.month.net >= 0;
  const buckets = [
    { label: '0–30 days', value: owed.buckets.d0_30, color: '#10B981' },
    { label: '31–60 days', value: owed.buckets.d31_60, color: '#F59E0B' },
    { label: '61–90 days', value: owed.buckets.d61_90, color: '#F97316' },
    { label: 'Over 90 days', value: owed.buckets.d90_plus, color: '#DC2626' },
  ];
  const spent = Object.entries(d.month.expense_by_category).slice(0, 5);

  return (
    <>
      {!d.opening.date && (
        <View style={{ padding: 12, borderRadius: radius.md, backgroundColor: colors.amberSoft, borderWidth: 1, borderColor: '#FDE68A' }}>
          <Text style={{ color: colors.amber, fontSize: 13 }}>Opening cash and bank balances aren’t set, so the balances below count only what’s been recorded. Set them on the web: Accounts → Ledger.</Text>
        </View>
      )}

      <Card>
        <Muted>Your money today</Muted>
        <Text style={{ fontSize: 30, fontWeight: '800', color: yours < 0 ? colors.red : colors.navy }}>{money(yours)}</Text>
        {owed.total > 0 && (
          <Pressable onPress={() => router.push('/accounts/dues')} accessibilityRole="link">
            <Text style={{ color: colors.muted, fontSize: 13 }}>
              and <Text style={{ color: colors.red, fontWeight: '700' }}>{money(owed.total)}</Text> still to collect from {owed.customers} customer{owed.customers === 1 ? '' : 's'}
            </Text>
          </Pressable>
        )}
        <View style={{ flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: '#EEF1F5', gap: 2, marginTop: 12 }}>
          {parts.map((p) => (width(p.value) > 0 ? <View key={p.key} style={{ width: `${width(p.value)}%`, backgroundColor: p.color }} /> : null))}
          {width(owed.total) > 0 && <View style={{ width: `${width(owed.total)}%`, backgroundColor: '#FECACA', borderWidth: 1, borderStyle: 'dashed', borderColor: '#F87171' }} />}
        </View>
        <View style={{ marginTop: 10, gap: 2 }}>
          {[...parts, { key: 'owed', label: 'Customers owe you', value: owed.total, color: '#FECACA', note: 'Not in hand yet', to: '/accounts/dues' as string | undefined }].map((p) => (
            <Pressable
              key={p.key}
              disabled={!p.to}
              onPress={() => p.to && router.push(p.to as never)}
              style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 }, pressed && { opacity: 0.7 }]}
            >
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.color }} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, color: colors.text }}>{p.label}</Text>
                <Text style={{ fontSize: 12, color: p.key === 'tech' && d.pending_cash_closes ? colors.amber : colors.muted }}>{p.note}</Text>
              </View>
              <Text style={{ fontSize: 15, fontWeight: '700', color: p.key === 'owed' ? (p.value ? colors.red : colors.text) : p.value < 0 ? colors.red : colors.text }}>{money(p.value)}</Text>
              {p.to ? <Icon name="chevron-forward" size={16} color={colors.faint} /> : <View style={{ width: 16 }} />}
            </Pressable>
          ))}
        </View>
      </Card>

      <Card title="This month" right={<LinkText text="Profit & loss" to="/accounts/profit-loss" />}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <MoneyTile label="Came in" value={d.month.income} tone={colors.green} hint={change(d.month.income, d.last_month.income)} onPress={() => router.push('/accounts/received')} />
          <MoneyTile label="Went out" value={d.month.expense} tone={colors.red} hint={change(d.month.expense, d.last_month.expense)} onPress={() => router.push('/accounts/expenses')} />
        </View>
        <View style={{ marginTop: 8, padding: 12, borderRadius: radius.sm, backgroundColor: profit ? colors.greenSoft : colors.redSoft }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Text style={{ fontWeight: '700', color: profit ? colors.green : colors.red }}>{profit ? 'Profit' : 'Loss'}</Text>
            <Text style={{ fontSize: 20, fontWeight: '800', color: profit ? colors.green : colors.red }}>{money(d.month.net)}</Text>
          </View>
          <Muted style={{ fontSize: 12 }}>
            {d.month.gst > 0 ? `After keeping aside ${money(d.month.gst)} GST. ` : ''}Last month {money(d.last_month.net)}.
          </Muted>
        </View>
      </Card>

      <Card title="How long customers have owed" right={<LinkText text="See who" to="/accounts/dues" />}>
        <View style={{ gap: 12 }}>
          {buckets.map((x) => (
            <ShareBar key={x.label} label={x.label} value={x.value} total={owed.total} color={x.color} />
          ))}
        </View>
      </Card>

      <Card title="Where this month’s money came from">
        <View style={{ gap: 12 }}>
          <ShareBar label="Service jobs" value={d.month.income_by_source.job} total={d.month.income} color="#059669" />
          <ShareBar label="Walk-in sales" value={d.month.income_by_source.walk_in} total={d.month.income} color="#059669" />
          <ShareBar label="Other income (no bill)" value={d.month.income_by_source.other ?? 0} total={d.month.income} color="#059669" />
        </View>
        <Text style={{ fontWeight: '700', color: colors.text, marginTop: 16, marginBottom: 10 }}>And where it went</Text>
        {spent.length ? (
          <View style={{ gap: 12 }}>
            {spent.map(([k, v]) => (
              <ShareBar key={k} label={k} value={v} total={d.month.expense} color="#DC2626" />
            ))}
          </View>
        ) : (
          <Muted>Nothing spent yet this month.</Muted>
        )}
      </Card>

      <Card title="Recent transactions" padded={false} right={<LinkText text="Day book" to="/accounts/day-book" />}>
        {d.recent.length ? d.recent.slice(0, 6).map((r, i) => <EntryRow key={i} row={r} first={i === 0} />) : <Muted style={{ padding: 16 }}>No money in or out in the last 30 days.</Muted>}
      </Card>
    </>
  );
}

function LinkText({ text, to }: { text: string; to: string }) {
  return (
    <Pressable onPress={() => router.push(to as never)} hitSlop={8} accessibilityRole="link">
      <Text style={{ color: colors.brand, fontWeight: '600', fontSize: 13 }}>{text}</Text>
    </Pressable>
  );
}

/** Record payment: pick the unpaid bill the customer is paying; its page opens with the payment form. */
function BillPicker({ onClose }: { onClose: () => void }) {
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim(), 300);
  const bills = useQuery({
    queryKey: ['invoices', 'unpaid-picker', term],
    queryFn: () => api.get<Paginated<Invoice>>('/invoices', { payment_status: 'unpaid,partial', search: term || undefined, per_page: 15 }),
    placeholderData: keepPreviousData,
  });
  const rows = bills.data?.data ?? [];
  return (
    <Sheet open onClose={onClose} title="Record a payment">
      <Muted>Pick the bill the customer is paying. For money with no bill, use Add income.</Muted>
      <Input value={search} onChangeText={setSearch} placeholder="Customer, phone or bill number" autoCorrect={false} />
      {bills.isLoading ? (
        <Loading />
      ) : (
        <FlatList
          scrollEnabled={false}
          data={rows}
          keyExtractor={(i) => String(i.id)}
          ListEmptyComponent={<Muted style={{ textAlign: 'center', padding: 16 }}>{term ? `No unpaid bill matches “${term}”.` : 'No unpaid bills. Everyone has paid.'}</Muted>}
          renderItem={({ item: inv }) => (
            <Pressable
              onPress={() => {
                onClose();
                router.push({ pathname: '/invoice/[id]', params: { id: String(inv.id), pay: '1' } });
              }}
              style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border }, pressed && { backgroundColor: colors.bg }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '600', color: colors.text }} numberOfLines={1}>
                  {inv.customer?.name ?? 'Customer'}
                </Text>
                <Muted style={{ fontSize: 12 }}>
                  {inv.invoice_number} · {date(inv.generated_at)}
                </Muted>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontWeight: '700', color: colors.red }}>{money(inv.balance_amount)}</Text>
                <Muted style={{ fontSize: 11 }}>still to pay</Muted>
              </View>
            </Pressable>
          )}
        />
      )}
      <Button title="Cancel" variant="secondary" onPress={onClose} />
    </Sheet>
  );
}
