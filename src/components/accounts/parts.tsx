import type { ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { METHOD_LABEL, money } from '@/lib/format';
import { localStamp, periodOptions, type PeriodKey } from '@/lib/accounts';
import { useBookYears } from '@/lib/hooks';
import type { DayBookRow } from '@/lib/types';
import { Text } from '@/components/Text';
import { Icon } from '@/components/ui';
import { Chip } from '@/components/pickers';
import { colors, radius } from '@/components/theme';

/** Period chips in a scrolling row. */
export function PeriodChips({ value, onChange, keys }: { value: PeriodKey; onChange: (k: PeriodKey) => void; keys?: PeriodKey[] }) {
  const years = useBookYears();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 16 }}>
      {periodOptions(years, keys).map((p) => (
        <Chip key={p.key} label={p.label} on={value === p.key} onPress={() => onChange(p.key)} />
      ))}
    </ScrollView>
  );
}

/** A small figure on a tinted tile: "Money in ₹12,400.00". */
export function MoneyTile({ label, value, tone = colors.text, hint, onPress, half }: { label: string; value: number; tone?: string; hint?: string; onPress?: () => void; /** Two to a row when wrapping (four tiles as 2×2). */ half?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [{ flex: 1, minWidth: half ? '45%' : '30%', padding: 10, borderRadius: radius.sm, backgroundColor: colors.bg }, pressed && { opacity: 0.8 }]}
    >
      <Text style={{ fontSize: 11, color: colors.muted }} numberOfLines={1}>
        {label}
      </Text>
      <Text style={{ fontSize: 15, fontWeight: '800', color: tone }} numberOfLines={1} adjustsFontSizeToFit>
        {money(value)}
      </Text>
      {hint ? (
        <Text style={{ fontSize: 11, color: colors.muted }} numberOfLines={2}>
          {hint}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** Label, amount and a thin bar for its share of the total. */
export function ShareBar({ label, value, total, color }: { label: ReactNode; value: number; total: number; color: string }) {
  const pct = total > 0 ? Math.max(value > 0 ? 2 : 0, (value / total) * 100) : 0;
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Text style={{ color: colors.text, fontSize: 14, flex: 1 }} numberOfLines={1}>
          {label}
        </Text>
        <Text style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}>{money(value)}</Text>
      </View>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: '#EEF1F5', overflow: 'hidden' }}>
        <View style={{ width: `${Math.min(100, pct)}%`, height: '100%', borderRadius: 3, backgroundColor: color }} />
      </View>
    </View>
  );
}

/** One line of the day book: money in (green, arrow in) or out (red, arrow out). */
export function EntryRow({ row, first }: { row: DayBookRow; first?: boolean }) {
  const isIn = row.in > 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11, borderTopWidth: first ? 0 : 1, borderTopColor: colors.border }}>
      <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: isIn ? colors.greenSoft : colors.redSoft }}>
        <Icon name={isIn ? 'arrow-down' : 'arrow-up'} size={16} color={isIn ? colors.green : colors.red} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text }} numberOfLines={1}>
          {row.party ?? row.kind}
        </Text>
        <Text style={{ fontSize: 12, color: colors.muted }} numberOfLines={2}>
          {[row.kind, row.ref, row.details, METHOD_LABEL[row.method] ?? row.method].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={{ fontSize: 14, fontWeight: '700', color: isIn ? colors.green : colors.red }}>{isIn ? `+${money(row.in)}` : `−${money(row.out)}`}</Text>
        <Text style={{ fontSize: 11, color: colors.faint }}>{localStamp(row.at, row.kind !== 'Expense')}</Text>
      </View>
    </View>
  );
}
