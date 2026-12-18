import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import { date, today } from '@/lib/format';
import { addDays } from '@/lib/accounts';
import type { DayBookRow } from '@/lib/types';
import { Text } from '@/components/Text';
import { Card, Empty, ErrorView, Icon, Loading } from '@/components/ui';
import { DateField } from '@/components/pickers';
import { EntryRow, MoneyTile } from '@/components/accounts/parts';
import { colors } from '@/components/theme';
import { withAbility } from '@/components/NoAccess';

/** Every rupee that came in or went out on one day, newest first. */
function DayBook() {
  const now = today();
  const [day, setDay] = useState(now);
  const q = useQuery({
    queryKey: ['books', 'day-book', day],
    queryFn: () => api.get<Envelope<DayBookRow[]> & { meta: { in: number; out: number } }>('/books/day-book', { from: day, to: day }),
    placeholderData: keepPreviousData,
  });
  const rows = [...(q.data?.data ?? [])].reverse();
  const tIn = q.data?.meta.in ?? 0;
  const tOut = q.data?.meta.out ?? 0;
  const label = day === now ? 'Today' : day === addDays(now, -1) ? 'Yesterday' : date(day);

  return (
    <View style={{ flex: 1 }}>
      <View style={{ backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: colors.border, padding: 12, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Step icon="chevron-back" label="Day before" onPress={() => setDay(addDays(day, -1))} />
          <View style={{ alignItems: 'center' }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>{label}</Text>
            {label !== date(day) && <Text style={{ fontSize: 12, color: colors.muted }}>{date(day)}</Text>}
          </View>
          <Step icon="chevron-forward" label="Next day" disabled={day >= now} onPress={() => setDay(addDays(day, 1))} />
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <MoneyTile label="Money in" value={tIn} tone={colors.green} />
          <MoneyTile label="Money out" value={tOut} tone={colors.red} />
          <MoneyTile label="Net" value={tIn - tOut} tone={tIn - tOut >= 0 ? colors.navy : colors.red} />
        </View>
      </View>
      {q.isLoading ? (
        <Loading />
      ) : q.error && !q.data ? (
        <ErrorView error={q.error} onRetry={q.refetch} />
      ) : (
        <FlatList
          data={[0]}
          keyExtractor={() => 'book'}
          contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={q.refetch} colors={[colors.brand]} />}
          renderItem={() => (
            <View style={{ gap: 16 }}>
              <Card padded={false}>{rows.length ? rows.map((r, i) => <EntryRow key={i} row={r} first={i === 0} />) : <Empty icon="book-outline" title="No money in or out" message="Payments received, expenses and income recorded on this day show here." />}</Card>
              <View style={{ width: '100%' }}>
                <DateField label="Go to a day" value={day} max={now} onChange={(v) => v && setDay(v)} />
              </View>
            </View>
          )}
        />
      )}
    </View>
  );
}

function Step({ icon, label, onPress, disabled }: { icon: 'chevron-back' | 'chevron-forward'; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} hitSlop={8} style={({ pressed }) => ({ padding: 8, borderRadius: 20, opacity: disabled ? 0.3 : pressed ? 0.6 : 1 })}>
      <Icon name={icon} size={24} color={colors.brand} />
    </Pressable>
  );
}

export default withAbility('accounts.view', DayBook);
