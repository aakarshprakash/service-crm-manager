import { useState } from 'react';
import { View } from 'react-native';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import { money } from '@/lib/format';
import { periodRange, rangeText, type PeriodKey } from '@/lib/accounts';
import { useBookYears } from '@/lib/hooks';
import type { PlLine, ProfitLoss as Statement } from '@/lib/types';
import { Text } from '@/components/Text';
import { Card, ErrorView, Loading, Muted, Screen } from '@/components/ui';
import { PeriodChips } from '@/components/accounts/parts';
import { colors } from '@/components/theme';
import { withAbility } from '@/components/NoAccess';

/** Everything received against everything spent, beside the period just before. */
function ProfitLoss() {
  const [period, setPeriod] = useState<PeriodKey>('month');
  const range = periodRange(period, useBookYears());
  const q = useQuery({
    queryKey: ['books', 'pl', range.from, range.to],
    queryFn: () => api.get<Envelope<Statement>>('/books/profit-loss', range).then((r) => r.data),
    placeholderData: keepPreviousData,
  });
  const s = q.data;

  return (
    <View style={{ flex: 1 }}>
      <View style={{ backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: 12 }}>
        <PeriodChips value={period} onChange={setPeriod} keys={['month', 'last_month', 'days30', 'fy']} />
      </View>
      {q.isLoading ? (
        <Loading />
      ) : !s ? (
        <ErrorView error={q.error} onRetry={q.refetch} />
      ) : (
        <Screen refreshing={q.isRefetching} onRefresh={q.refetch}>
          <View style={{ padding: 14, borderRadius: 14, backgroundColor: s.net.current >= 0 ? colors.greenSoft : colors.redSoft }}>
            <Muted>{rangeText(s.period)}</Muted>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Text style={{ fontSize: 16, fontWeight: '700', color: s.net.current >= 0 ? colors.green : colors.red }}>{s.net.current >= 0 ? 'Net profit' : 'Net loss'}</Text>
              <Text style={{ fontSize: 26, fontWeight: '800', color: s.net.current >= 0 ? colors.green : colors.red }}>{money(s.net.current)}</Text>
            </View>
            <Muted style={{ fontSize: 12 }}>
              {s.margin.current === null ? '' : `Margin ${s.margin.current}% · `}Before: {money(s.net.previous)} ({rangeText(s.previous_period)})
            </Muted>
          </View>

          <Card title="Income">
            {s.income.length ? s.income.map((l) => <Line key={l.label} line={l} />) : <Muted>Nothing received</Muted>}
            <Total label="Total received" cur={s.total_income.current} prev={s.total_income.previous} />
            {(s.gst.current !== 0 || s.gst.previous !== 0) && (
              <>
                <Line line={{ label: 'Less: GST collected (payable to government)', current: -s.gst.current, previous: -s.gst.previous }} />
                <Total label="Net income" cur={s.net_income.current} prev={s.net_income.previous} />
              </>
            )}
          </Card>

          <Card title="Expenses">
            {s.expenses.length ? s.expenses.map((l) => <Line key={l.label} line={l} />) : <Muted>No expenses</Muted>}
            <Total label="Total expenses" cur={s.total_expense.current} prev={s.total_expense.previous} />
          </Card>

          <Muted style={{ fontSize: 12 }}>
            Cash basis: income counts when payment is received; unpaid bills are under Customer dues. Salaries appear once a payroll is marked paid. GST inside each payment is kept out of profit. The grey figure is the period before.
          </Muted>
        </Screen>
      )}
    </View>
  );
}

function Line({ line }: { line: PlLine }) {
  // Compare sizes, so a deduction shown as a negative (GST) that shrank reads as a fall, not a rise.
  const diff = line.previous ? Math.round(((Math.abs(line.current) - Math.abs(line.previous)) / Math.abs(line.previous)) * 100) : null;
  return (
    <View style={{ flexDirection: 'row', gap: 10, paddingVertical: 6 }}>
      <Text style={{ flex: 1, color: colors.text, fontSize: 14 }}>{line.label}</Text>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={{ color: colors.text, fontSize: 14 }}>{money(line.current)}</Text>
        <Text style={{ color: colors.faint, fontSize: 11 }}>
          {money(line.previous)}
          {diff !== null && diff !== 0 ? ` (${diff > 0 ? '+' : ''}${diff}%)` : ''}
        </Text>
      </View>
    </View>
  );
}

function Total({ label, cur, prev }: { label: string; cur: number; prev: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10, paddingTop: 8, marginTop: 4, borderTopWidth: 1, borderTopColor: colors.border }}>
      <Text style={{ flex: 1, color: colors.text, fontWeight: '700' }}>{label}</Text>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={{ color: colors.text, fontWeight: '700' }}>{money(cur)}</Text>
        <Text style={{ color: colors.faint, fontSize: 11 }}>{money(prev)}</Text>
      </View>
    </View>
  );
}

export default withAbility('accounts.view', ProfitLoss);
