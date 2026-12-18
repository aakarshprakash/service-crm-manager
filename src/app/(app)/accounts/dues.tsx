import { useState } from 'react';
import { FlatList, Linking, Pressable, RefreshControl, View } from 'react-native';
import { router } from 'expo-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, type Envelope, type Paginated } from '@/lib/api';
import { useDebounced } from '@/lib/hooks';
import { date, money } from '@/lib/format';
import type { DueBuckets, DueRow, Invoice } from '@/lib/types';
import { Text } from '@/components/Text';
import { Badge, Empty, ErrorView, Icon, Input, Loading, Muted, Sheet } from '@/components/ui';
import { MoneyTile } from '@/components/accounts/parts';
import { colors, radius, shadow } from '@/components/theme';
import { withAbility } from '@/components/NoAccess';

/** Customers who still owe money, and for how long (by bill date). */
function Dues() {
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim(), 350);
  const [open, setOpen] = useState<DueRow | null>(null);
  const q = useQuery({
    queryKey: ['books', 'receivables', term],
    queryFn: () => api.get<Envelope<{ rows: DueRow[]; totals: DueBuckets; customers: number }>>('/books/receivables', { search: term || undefined }).then((r) => r.data),
    placeholderData: keepPreviousData,
  });
  const t = q.data?.totals;

  return (
    <View style={{ flex: 1 }}>
      <View style={{ backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: colors.border, padding: 16, paddingBottom: 12, gap: 10 }}>
        {t && (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
              <Muted>Total outstanding</Muted>
              <Text style={{ fontSize: 22, fontWeight: '800', color: t.total ? colors.red : colors.text }}>{money(t.total)}</Text>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <MoneyTile half label="0–30 days" value={t.d0_30} tone={colors.green} />
              <MoneyTile half label="31–60 days" value={t.d31_60} tone={colors.amber} />
              <MoneyTile half label="61–90 days" value={t.d61_90} tone="#C2410C" />
              <MoneyTile half label="Over 90 days" value={t.d90_plus} tone={colors.red} />
            </View>
          </>
        )}
        <Input value={search} onChangeText={setSearch} placeholder="Customer name or phone" autoCorrect={false} style={{ height: 44 }} />
      </View>
      {q.isLoading ? (
        <Loading />
      ) : q.error && !q.data ? (
        <ErrorView error={q.error} onRetry={q.refetch} />
      ) : (
        <FlatList
          data={q.data?.rows ?? []}
          keyExtractor={(r, i) => `${r.customer.id ?? 'x'}-${i}`}
          contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={q.refetch} colors={[colors.brand]} />}
          ListEmptyComponent={<Empty icon="checkmark-done-outline" title={term ? `Nobody matches “${term}”` : 'Nothing outstanding'} message={term ? undefined : 'Every bill is fully paid.'} />}
          renderItem={({ item: r }) => (
            <Pressable
              disabled={!r.customer.id}
              onPress={() => setOpen(r)}
              style={({ pressed }) => [
                { backgroundColor: '#fff', borderRadius: radius.md, borderWidth: 1, borderColor: r.oldest_days > 90 ? '#FECACA' : colors.border, padding: 14, gap: 4, ...shadow },
                pressed && { opacity: 0.85 },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ fontWeight: '700', color: colors.text, flex: 1 }} numberOfLines={1}>
                  {r.customer.name}
                </Text>
                {r.credit && <Badge text="Credit" tone="violet" raw />}
                <Text style={{ fontWeight: '800', color: colors.red }}>{money(r.total)}</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Muted style={{ flex: 1, fontSize: 12 }}>
                  {r.invoices} bill{r.invoices === 1 ? '' : 's'} · oldest {r.oldest_days} day{r.oldest_days === 1 ? '' : 's'}
                  {r.d90_plus ? ` · ${money(r.d90_plus)} over 90 days` : ''}
                </Muted>
                {r.customer.phone && (
                  <Pressable onPress={() => Linking.openURL(`tel:${r.customer.phone}`)} hitSlop={10} accessibilityLabel={`Call ${r.customer.name}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Icon name="call-outline" size={16} color={colors.brand} />
                    <Text style={{ color: colors.brand, fontSize: 13, fontWeight: '600' }}>{r.customer.phone}</Text>
                  </Pressable>
                )}
              </View>
            </Pressable>
          )}
        />
      )}
      {open && <CustomerBills row={open} onClose={() => setOpen(null)} />}
    </View>
  );
}

/** The customer's unpaid bills; open one to record a payment or send a reminder. */
function CustomerBills({ row, onClose }: { row: DueRow; onClose: () => void }) {
  const q = useQuery({
    queryKey: ['invoices', 'due', row.customer.id],
    queryFn: () => api.get<Paginated<Invoice>>('/invoices', { customer_id: row.customer.id, payment_status: 'unpaid,partial', per_page: 50 }),
  });
  return (
    <Sheet open onClose={onClose} title={`${row.customer.name} owes ${money(row.total)}`}>
      <Muted>Open a bill to record a payment, send a reminder or share the payment link.</Muted>
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorView error={q.error} onRetry={q.refetch} />
      ) : (
        (q.data?.data ?? []).map((i) => (
          <Pressable
            key={i.id}
            onPress={() => {
              onClose();
              router.push(`/invoice/${i.id}`);
            }}
            style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border }, pressed && { backgroundColor: colors.bg }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '600', color: colors.brand }}>{i.invoice_number}</Text>
              <Muted style={{ fontSize: 12 }}>
                {date(i.generated_at)} · {i.source === 'walk_in' ? 'Walk-in' : i.job?.crm_call_id} · total {money(i.total_amount)}
              </Muted>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 2 }}>
              <Text style={{ fontWeight: '700', color: colors.red }}>{money(i.balance_amount)}</Text>
              <Badge text={i.payment_status} />
            </View>
          </Pressable>
        ))
      )}
    </Sheet>
  );
}

export default withAbility('accounts.view', Dues);
