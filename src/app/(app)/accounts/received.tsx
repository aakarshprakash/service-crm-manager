import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { api, type Paginated } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useBookYears, useDebounced } from '@/lib/hooks';
import { date, dateTime, METHOD_LABEL, money } from '@/lib/format';
import { periodRange, rangeText, type PeriodKey } from '@/lib/accounts';
import type { Income, Receipt } from '@/lib/types';
import { Text } from '@/components/Text';
import { Badge, Button, Empty, ErrorView, Input, Loading, Muted, Segmented } from '@/components/ui';
import { Chip } from '@/components/pickers';
import { MoneyTile, PeriodChips } from '@/components/accounts/parts';
import { IncomeSheet } from '@/components/accounts/EntrySheets';
import { colors, radius, shadow } from '@/components/theme';
import { withAbility } from '@/components/NoAccess';

const METHODS = [
  { value: '', label: 'Any method' },
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'bank_transfer', label: 'Bank' },
  { value: 'online', label: 'Online' },
];

/** Money received: payments against bills (any method, office or on site), and income without a bill. */
function Received() {
  const { can } = useAuth();
  const tabs = [can('payments.record') && { value: 'bills' as const, label: 'On bills' }, can('expenses.manage') && { value: 'other' as const, label: 'Without a bill' }].filter(Boolean) as {
    value: 'bills' | 'other';
    label: string;
  }[];
  const [tab, setTab] = useState(tabs[0]?.value ?? 'bills');
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [method, setMethod] = useState('');
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim(), 350);
  const range = periodRange(period, useBookYears());

  return (
    <View style={{ flex: 1 }}>
      <View style={{ backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: colors.border, paddingTop: 12, gap: 10 }}>
        {tabs.length > 1 && (
          <View style={{ paddingHorizontal: 16 }}>
            <Segmented value={tab} onChange={setTab} options={tabs} />
          </View>
        )}
        <PeriodChips value={period} onChange={setPeriod} />
        <View style={{ paddingHorizontal: 16 }}>
          <Input value={search} onChangeText={setSearch} placeholder={tab === 'bills' ? 'Receipt, bill, reference or customer' : 'Received from, phone or description'} autoCorrect={false} style={{ height: 44 }} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 16, paddingBottom: 12 }}>
          {METHODS.filter((m) => tab === 'bills' || m.value !== 'online').map((m) => (
            <Chip key={m.value} label={m.label} on={method === m.value} onPress={() => setMethod(m.value)} />
          ))}
        </ScrollView>
      </View>
      {tab === 'bills' ? <BillPayments range={range} method={method} search={term} /> : <OtherIncome range={range} method={method} search={term} />}
    </View>
  );
}

type ListProps = { range: { from: string; to: string }; method: string; search: string };

function useList<T>(key: string, path: string, params: Record<string, string>) {
  return useInfiniteQuery({
    queryKey: [key, params],
    queryFn: ({ pageParam }) => api.get<Paginated<T>>(path, { ...params, page: pageParam, per_page: 25 }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined),
    placeholderData: keepPreviousData,
  });
}

function BillPayments({ range, method, search }: ListProps) {
  const params = useMemo(() => ({ from: range.from, to: range.to, method, search }), [range.from, range.to, method, search]);
  const list = useList<Receipt>('receipts', '/payments', params);
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];
  const meta = list.data?.pages[0]?.meta;
  const byMethod = (meta?.by_method as Record<string, number> | undefined) ?? {};

  if (list.isLoading) return <Loading />;
  if (list.error && !rows.length) return <ErrorView error={list.error} onRetry={list.refetch} />;
  return (
    <FlatList
      data={rows}
      keyExtractor={(p) => String(p.id)}
      contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}
      onEndReachedThreshold={0.4}
      onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && list.fetchNextPage()}
      refreshControl={<RefreshControl refreshing={list.isRefetching && !list.isFetchingNextPage} onRefresh={list.refetch} colors={[colors.brand]} />}
      ListHeaderComponent={
        <View style={{ gap: 8, marginBottom: 2 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Muted>{rangeText(range)}</Muted>
            <Text style={{ fontSize: 20, fontWeight: '800', color: colors.green }}>{money((meta?.total_amount as number | undefined) ?? 0)}</Text>
          </View>
          {!method && Object.keys(byMethod).length > 1 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {Object.entries(byMethod).map(([m, v]) => (
                <MoneyTile key={m} label={METHOD_LABEL[m] ?? m} value={v} />
              ))}
            </View>
          )}
        </View>
      }
      ListFooterComponent={list.isFetchingNextPage ? <ActivityIndicator color={colors.brand} style={{ padding: 16 }} /> : null}
      ListEmptyComponent={<Empty icon="receipt-outline" title="No payments received" message="Payments recorded on bills in this period show here." />}
      renderItem={({ item: p }) => (
        <Pressable
          disabled={!p.invoice}
          onPress={() => p.invoice && router.push(`/invoice/${p.invoice.id}`)}
          style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 3, ...shadow }, pressed && { opacity: 0.85 }]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontWeight: '700', color: colors.text, flex: 1 }} numberOfLines={1}>
              {p.invoice?.customer?.name ?? 'Customer'}
            </Text>
            {p.status !== 'success' && <Badge text={p.status} tone={p.status === 'failed' ? 'red' : 'amber'} />}
            <Text style={{ fontWeight: '800', color: colors.green }}>{money(p.amount)}</Text>
          </View>
          <Muted style={{ fontSize: 12 }} >
            {[p.receipt_number, p.invoice?.invoice_number].filter(Boolean).join(' · ')}
          </Muted>
          <Muted style={{ fontSize: 12 }}>
            {dateTime(p.paid_at)} · {METHOD_LABEL[p.method] ?? p.method}
            {p.reference_no ? ` ${p.reference_no}` : ''} · {p.collector?.name ? `by ${p.collector.name}` : 'Office / online'}
          </Muted>
        </Pressable>
      )}
    />
  );
}

function OtherIncome({ range, method, search }: ListProps) {
  const params = useMemo(() => ({ from: range.from, to: range.to, payment_method: method, search }), [range.from, range.to, method, search]);
  const list = useList<Income>('incomes', '/incomes', params);
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];
  const meta = list.data?.pages[0]?.meta;
  const byCategory = Object.entries((meta?.by_category as Record<string, number> | undefined) ?? {});
  const [editing, setEditing] = useState<Income | 'new' | null>(null);

  return (
    <>
      {list.isLoading ? (
        <Loading />
      ) : list.error && !rows.length ? (
        <ErrorView error={list.error} onRetry={list.refetch} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(i) => String(i.id)}
          contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}
          onEndReachedThreshold={0.4}
          onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && list.fetchNextPage()}
          refreshControl={<RefreshControl refreshing={list.isRefetching && !list.isFetchingNextPage} onRefresh={list.refetch} colors={[colors.brand]} />}
          ListHeaderComponent={
            <View style={{ gap: 8, marginBottom: 2 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Muted>{rangeText(range)}</Muted>
                  <Text style={{ fontSize: 20, fontWeight: '800', color: colors.green }}>{money((meta?.total_amount as number | undefined) ?? 0)}</Text>
                </View>
                <Button title="Add income" icon="add" size="sm" onPress={() => setEditing('new')} />
              </View>
              {byCategory.length > 1 && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {byCategory.slice(0, 3).map(([k, v]) => (
                    <MoneyTile key={k} label={k} value={v} />
                  ))}
                </View>
              )}
            </View>
          }
          ListFooterComponent={list.isFetchingNextPage ? <ActivityIndicator color={colors.brand} style={{ padding: 16 }} /> : null}
          ListEmptyComponent={<Empty icon="wallet-outline" title="No income without a bill" message="Add money received without a bill, so the cash book matches what you took in." />}
          renderItem={({ item: i }) => (
            <Pressable
              onPress={() => setEditing(i)}
              style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 3, ...shadow }, pressed && { opacity: 0.85 }]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ fontWeight: '700', color: colors.text, flex: 1 }} numberOfLines={1}>
                  {i.received_from ?? i.category?.name ?? 'Income'}
                </Text>
                <Text style={{ fontWeight: '800', color: colors.green }}>{money(i.amount)}</Text>
              </View>
              <Muted style={{ fontSize: 12 }} >
                {[i.category?.name, i.description].filter(Boolean).join(' · ') || 'No category'}
              </Muted>
              <Muted style={{ fontSize: 12 }}>
                {date(i.income_date)} · {METHOD_LABEL[i.payment_method] ?? i.payment_method}
                {i.reference_no ? ` ${i.reference_no}` : ''} · {i.user?.name ? `by ${i.user.name}` : 'Office'}
              </Muted>
            </Pressable>
          )}
        />
      )}
      {editing && <IncomeSheet income={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

export default withAbility(['payments.record', 'expenses.manage'], Received);
