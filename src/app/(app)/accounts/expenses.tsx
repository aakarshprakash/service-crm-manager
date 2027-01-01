import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { api, type Paginated } from '@/lib/api';
import { useBookYears, useDebounced, useLookups } from '@/lib/hooks';
import { date, METHOD_LABEL, money } from '@/lib/format';
import { periodRange, rangeText, type PeriodKey } from '@/lib/accounts';
import type { Expense } from '@/lib/types';
import { Text } from '@/components/Text';
import { Button, Empty, ErrorView, Input, Loading, Muted } from '@/components/ui';
import { Chip } from '@/components/pickers';
import { PeriodChips, ShareBar } from '@/components/accounts/parts';
import { ExpenseSheet } from '@/components/accounts/EntrySheets';
import { colors, radius, shadow } from '@/components/theme';
import { withAbility } from '@/components/NoAccess';

/** What the business spent: fuel, rent, purchases, approved claims. Tap one to change or delete it. */
function Expenses() {
  const { data: lookups } = useLookups();
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [category, setCategory] = useState(0);
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim(), 350);
  const [editing, setEditing] = useState<Expense | 'new' | null>(null);
  const range = periodRange(period, useBookYears());
  const params = useMemo(() => ({ from: range.from, to: range.to, category_id: category ? String(category) : '', search: term }), [range.from, range.to, category, term]);

  const list = useInfiniteQuery({
    queryKey: ['expenses', params],
    queryFn: ({ pageParam }) => api.get<Paginated<Expense>>('/expenses', { ...params, page: pageParam, per_page: 25 }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined),
    placeholderData: keepPreviousData,
  });
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];
  const meta = list.data?.pages[0]?.meta;
  const total = (meta?.total_amount as number | undefined) ?? 0;
  const byCategory = Object.entries((meta?.by_category as Record<string, number> | undefined) ?? {});
  const categories = lookups?.expense_categories ?? [];

  return (
    <View style={{ flex: 1 }}>
      <View style={{ backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: colors.border, paddingTop: 12, gap: 10 }}>
        <PeriodChips value={period} onChange={setPeriod} />
        <View style={{ paddingHorizontal: 16 }}>
          <Input value={search} onChangeText={setSearch} placeholder="Paid to, description or reference" autoCorrect={false} style={{ height: 44 }} />
        </View>
        {categories.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 16, paddingBottom: 12 }}>
            <Chip label="All categories" on={!category} onPress={() => setCategory(0)} />
            {categories.map((c) => (
              <Chip key={c.id} label={c.name} on={category === c.id} onPress={() => setCategory(c.id)} />
            ))}
          </ScrollView>
        )}
      </View>
      {list.isLoading ? (
        <Loading />
      ) : list.error && !rows.length ? (
        <ErrorView error={list.error} onRetry={list.refetch} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(e) => String(e.id)}
          contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}
          onEndReachedThreshold={0.4}
          onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && list.fetchNextPage()}
          refreshControl={<RefreshControl refreshing={list.isRefetching && !list.isFetchingNextPage} onRefresh={list.refetch} colors={[colors.brand]} />}
          ListHeaderComponent={
            <View style={{ gap: 10, marginBottom: 2 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Muted>{rangeText(range)}</Muted>
                  <Text style={{ fontSize: 20, fontWeight: '800', color: colors.red }}>{money(total)}</Text>
                </View>
                <Button title="Add expense" icon="add" size="sm" onPress={() => setEditing('new')} />
              </View>
              {!category && byCategory.length > 1 && (
                <View style={{ gap: 10, backgroundColor: '#fff', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 14 }}>
                  {byCategory.slice(0, 5).map(([k, v]) => (
                    <ShareBar key={k} label={k} value={v} total={total} color="#DC2626" />
                  ))}
                </View>
              )}
            </View>
          }
          ListFooterComponent={list.isFetchingNextPage ? <ActivityIndicator color={colors.brand} style={{ padding: 16 }} /> : null}
          ListEmptyComponent={<Empty icon="receipt-outline" title="No expenses" message="Record what the business spends so Accounts can show your profit." />}
          renderItem={({ item: e }) => (
            <Pressable
              onPress={() => setEditing(e)}
              style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 3, ...shadow }, pressed && { opacity: 0.85 }]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ fontWeight: '700', color: colors.text, flex: 1 }} numberOfLines={1}>
                  {e.category?.name ?? 'Uncategorised'}
                </Text>
                <Text style={{ fontWeight: '800', color: colors.red }}>{money(e.amount)}</Text>
              </View>
              {(e.paid_to || e.description) && (
                <Muted style={{ fontSize: 12 }} >
                  {[e.paid_to, e.description].filter(Boolean).join(' · ')}
                </Muted>
              )}
              <Muted style={{ fontSize: 12 }}>
                {date(e.expense_date)} · {METHOD_LABEL[e.payment_method] ?? e.payment_method}
                {e.reference_no ? ` ${e.reference_no}` : ''}
                {e.user?.name ? ` · for ${e.user.name}` : ''}
                {e.branch?.name ? ` · ${e.branch.name}` : ''}
              </Muted>
            </Pressable>
          )}
        />
      )}
      {editing && <ExpenseSheet expense={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </View>
  );
}

export default withAbility('expenses.manage', Expenses);
