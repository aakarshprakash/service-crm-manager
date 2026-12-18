import { useState } from 'react';
import { Alert, View } from 'react-native';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApiMutation } from '@/lib/hooks';
import { date, money, monthName, relative } from '@/lib/format';
import { ADVANCE_STATUS } from '@/lib/hr';
import type { SalaryAdvance } from '@/lib/types';
import { Text } from '@/components/Text';
import { Badge, Button, Card, Muted } from '@/components/ui';
import { ADVANCE_KEYS, AdvanceSheet, type AdvanceStep } from '@/components/AdvanceSheet';
import { colors } from '@/components/theme';

/** One salary advance with what can be done to it next. `name`: whose it is, when the API doesn't say. */
export function AdvanceCard({ advance, name }: { advance: SalaryAdvance; name?: string }) {
  const { user } = useAuth();
  const a = advance.user || !name ? advance : { ...advance, user: { id: advance.user_id, name } };
  const [step, setStep] = useState<AdvanceStep | null>(null);
  const undo = useApiMutation(() => api.delete(`/hr/salary-advances/${a.id}/pay`), { invalidate: ADVANCE_KEYS });
  const own = a.user_id === user?.id && user?.role !== 'admin';
  const open = a.status === 'requested' || a.status === 'approved';
  const given = a.status === 'paid' || a.status === 'closed';
  const share = a.amount ? Math.round((a.recovered / a.amount) * 100) : 0;
  const confirmUndo = () =>
    Alert.alert('Undo this payment?', 'The expense is removed from the books and the advance waits to be paid again.', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Undo payment', style: 'destructive', onPress: () => undo.mutate(undefined) },
    ]);
  return (
    <Card>
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <Text style={{ fontWeight: '700', color: colors.text, flex: 1 }}>{name ? 'Salary advance' : a.user?.name}</Text>
          <Text style={{ fontWeight: '800', color: colors.text }}>{money(a.amount || a.requested_amount)}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Muted style={{ fontSize: 12, flex: 1 }}>
            {relative(a.created_at)}
            {a.paid_on ? ` · paid ${date(a.paid_on.slice(0, 10))}` : ''}
            {open && a.monthly_salary ? ` · salary ${money(a.monthly_salary)}` : ''}
          </Muted>
          <Badge raw text={ADVANCE_STATUS[a.status].text} tone={ADVANCE_STATUS[a.status].tone} />
        </View>
        {!!a.reason && <Text style={{ color: '#334155' }}>“{a.reason}”</Text>}
        {a.amount > 0 && a.amount !== a.requested_amount && <Muted>Asked for {money(a.requested_amount)}</Muted>}
        {a.status === 'requested' && <Muted>Wants to pay it back over {a.months === 1 ? '1 salary' : `${a.months} salaries`}</Muted>}
        {(a.status === 'approved' || a.status === 'paid') && !!a.recover_from && (
          <Muted>
            {money(a.monthly_amount)} a month from {monthName(a.recover_from)}
          </Muted>
        )}
        {given && (
          <>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: '#EEF1F5', overflow: 'hidden' }}>
              <View style={{ width: `${Math.min(100, share)}%`, height: '100%', backgroundColor: colors.accent }} />
            </View>
            <Muted style={{ fontSize: 12 }}>
              {money(a.recovered)} taken back
              {a.status === 'paid' ? `, ${money(a.outstanding)} left` : ''}
            </Muted>
          </>
        )}
        {!!a.decision_note && <Muted>Note: {a.decision_note}</Muted>}
        {open && own && <Muted style={{ fontSize: 12 }}>This is your own – someone else decides it.</Muted>}
        {open && !own && (
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
            <Button title={a.status === 'approved' ? 'Cancel advance' : 'Reject'} variant="secondary" size="sm" icon="close" style={{ flex: 1 }} onPress={() => setStep('reject')} />
            {a.status === 'requested' ? (
              <Button title="Approve" variant="success" size="sm" icon="checkmark" style={{ flex: 1 }} onPress={() => setStep('approve')} />
            ) : (
              <Button title="Record payment" size="sm" icon="cash-outline" style={{ flex: 1 }} onPress={() => setStep('pay')} />
            )}
          </View>
        )}
        {a.status === 'paid' && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
            <Button title="They paid back" variant="secondary" size="sm" onPress={() => setStep('repay')} />
            <Button title="Change plan" variant="secondary" size="sm" onPress={() => setStep('plan')} />
            {!a.recovered && <Button title="Undo payment" variant="ghost" size="sm" loading={undo.isPending} onPress={confirmUndo} />}
          </View>
        )}
      </View>
      {step && <AdvanceSheet step={step} advance={a} onClose={() => setStep(null)} />}
    </Card>
  );
}
