import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { money, monthName, num } from '@/lib/format';
import { RUN_STATUS, type PayrollRun } from '@/lib/hr';
import { Text } from '@/components/Text';
import { Badge, Button, Card, ErrorView, Icon, Loading, Muted, Screen, Sheet } from '@/components/ui';
import { MoneyTile } from '@/components/accounts/parts';
import { MoneyFields, moneyForm } from '@/components/MoneyFields';
import { colors, radius } from '@/components/theme';
import { withAbility } from '@/components/NoAccess';

const WHY = { no_salary: 'no salary set', left_out: 'left out by you', new: 'salary set after this draft was made' };
const STEP_TEXT: Record<PayrollRun['status'], string> = {
  draft: 'Open each payslip to check it, or to add a bonus or a deduction. Finalize when all are right: staff see their payslips then.',
  finalized: 'Staff can see their payslips. Mark it paid once the salaries are sent.',
  paid: 'The salaries are in expenses, under “Salaries & wages”.',
};

/** One month's payroll: check each payslip, finalize, then mark it paid. */
function PayrollMonth() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const key = ['payroll', id];
  const q = useQuery({ queryKey: key, queryFn: () => api.get<Envelope<PayrollRun>>(`/hr/payroll/${id}`).then((r) => r.data) });
  const [paying, setPaying] = useState(false);
  const refresh = { invalidate: [['payroll'], ['salary-advances'], ['employee'], ['expenses'], ['books']] };
  const put = { onSuccess: (r: Envelope<PayrollRun>) => qc.setQueryData(key, r.data) };
  const finalize = useApiMutation(() => api.post(`/hr/payroll/${id}/finalize`), refresh);
  const reopen = useApiMutation(() => api.post(`/hr/payroll/${id}/reopen`), refresh);
  const undo = useApiMutation(() => api.delete(`/hr/payroll/${id}/pay`), refresh);
  const remove = useApiMutation(() => api.delete(`/hr/payroll/${id}`), {
    onSuccess: () => {
      router.back();
      qc.invalidateQueries({ queryKey: ['payroll', 'pages'] });
    },
  });
  const recalc = useApiMutation(() => api.post<Envelope<PayrollRun>>(`/hr/payroll/${id}/recalculate`), put);
  const add = useApiMutation((user: number) => api.post<Envelope<PayrollRun>>(`/hr/payroll/${id}/leave-out`, { user_id: user, out: false }), put);
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorView error={q.error} onRetry={q.refetch} />;
  const run = q.data;
  const slips = run.payslips ?? [];
  const missing = run.missing ?? [];
  const noBank = run.status === 'draft' ? slips.filter((s) => s.no_bank).length : 0;
  const ask = (title: string, message: string, yes: string, go: () => void, danger = false) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: yes, style: danger ? 'destructive' : 'default', onPress: go },
    ]);

  return (
    <>
      <Stack.Screen options={{ title: `Payroll · ${monthName(run.month)}` }} />
      <Screen refreshing={q.isRefetching} onRefresh={q.refetch}>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Muted>{run.status === 'paid' ? 'Paid to' : run.status === 'draft' ? 'Draft for' : 'To pay'} {slips.length === 1 ? '1 employee' : `${slips.length} employees`}</Muted>
            <Badge raw text={RUN_STATUS[run.status].text} tone={RUN_STATUS[run.status].tone} />
          </View>
          <Text style={{ fontSize: 30, fontWeight: '800', color: colors.navy }}>{money(run.total_net)}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <MoneyTile label="Before deductions" value={run.total_gross} />
            <MoneyTile label="Deductions" value={run.total_deductions} tone={colors.amber} />
          </View>
          <Muted style={{ marginTop: 10 }}>{STEP_TEXT[run.status]}</Muted>
          <View style={{ gap: 8, marginTop: 12 }}>
            {run.status === 'draft' && (
              <>
                <Button title="Finalize" icon="checkmark-done" loading={finalize.isPending} disabled={!slips.length} onPress={() => ask('Finalize this payroll?', `${slips.length} payslips, ${money(run.total_net)} to pay. Staff are told, and the month’s attendance is locked. Until it is paid you can take it back to a draft.`, 'Finalize', () => finalize.mutate(undefined))} />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button title="Work out again" icon="refresh" variant="secondary" size="sm" loading={recalc.isPending} style={{ flex: 1 }} onPress={() => recalc.mutate(undefined)} />
                  <Button title="Delete draft" icon="trash-outline" variant="secondary" size="sm" loading={remove.isPending} style={{ flex: 1 }} onPress={() => ask('Delete this draft?', 'You can run payroll for the month again afterwards.', 'Delete', () => remove.mutate(undefined), true)} />
                </View>
              </>
            )}
            {run.status === 'finalized' && (
              <>
                <Button title="Mark as paid" icon="cash-outline" onPress={() => setPaying(true)} />
                <Button title="Back to draft" icon="arrow-undo-outline" variant="secondary" size="sm" loading={reopen.isPending} onPress={() => ask('Take it back to a draft?', 'Staff can’t see these payslips until you finalize again.', 'Back to draft', () => reopen.mutate(undefined))} />
              </>
            )}
            {run.status === 'paid' && <Button title="Undo payment" icon="arrow-undo-outline" variant="secondary" size="sm" loading={undo.isPending} onPress={() => ask('Undo the payment?', 'The salary expenses are removed from the books. The payroll stays finalized.', 'Undo payment', () => undo.mutate(undefined), true)} />}
          </View>
        </Card>

        {missing.length > 0 && (
          <View style={{ padding: 14, borderRadius: radius.md, backgroundColor: colors.amberSoft, borderWidth: 1, borderColor: '#FDE68A', gap: 8 }}>
            <Text style={{ fontWeight: '700', color: colors.amber }}>Not on this payroll</Text>
            {missing.map((p) => (
              <View key={p.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ flex: 1, color: colors.text, fontSize: 13 }}>
                  <Text style={{ fontWeight: '700' }}>{p.name}</Text>, {WHY[p.reason]}
                </Text>
                {p.reason !== 'no_salary' && <Button title="Add" size="sm" variant="secondary" disabled={add.isPending} onPress={() => add.mutate(p.user_id)} />}
              </View>
            ))}
          </View>
        )}
        {noBank > 0 && <Muted>{noBank === 1 ? 'One person has' : `${noBank} people have`} no bank account saved.</Muted>}

        <Card title="Payslips" padded={false}>
          {slips.map((s, i) => (
            <Pressable
              key={s.id}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/hr/payroll/slip', params: { run: String(run.id), slip: String(s.id) } })}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, backgroundColor: pressed ? colors.bg : 'transparent' })}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontWeight: '600', color: colors.text }} numberOfLines={1}>
                  {s.user?.name}
                </Text>
                <Muted style={{ fontSize: 12 }}>
                  Present {num(Number(s.present_days))} of {num(Number(s.working_days))}
                  {Number(s.lop_days) ? ` · ${num(Number(s.lop_days))} without pay` : ''}
                  {s.advance_recovery ? ' · advance taken back' : ''}
                </Muted>
                {s.last_salary && <Badge raw text="Last salary" tone="amber" />}
              </View>
              <Text style={{ fontWeight: '700', color: colors.text }}>{money(s.net_pay)}</Text>
              <Icon name="chevron-forward" size={16} color={colors.faint} />
            </Pressable>
          ))}
          {!slips.length && <Muted style={{ padding: 16 }}>No one is on this payroll.</Muted>}
        </Card>
      </Screen>
      {paying && <PaySheet run={run} onClose={() => setPaying(false)} />}
    </>
  );
}

function PaySheet({ run, onClose }: { run: PayrollRun; onClose: () => void }) {
  const [form, setForm] = useState(moneyForm({ method: 'bank_transfer' }));
  const m = useApiMutation(() => api.post(`/hr/payroll/${run.id}/pay`, { payment_method: form.method, paid_on: form.day }), { invalidate: [['payroll'], ['expenses'], ['books'], ['employee']], toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Sheet open onClose={onClose} title={`Mark ${money(run.total_net)} as paid`} footer={<Button title="Mark as paid" loading={m.isPending} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Muted>Save this after the salaries are sent. Each one is added to expenses.</Muted>
      <MoneyFields form={form} onChange={setForm} amount={false} reference={false} dayLabel="Paid on" errors={{ day: e('paid_on') ?? e('status'), method: e('payment_method') }} />
    </Sheet>
  );
}

export default withAbility('payroll.manage', PayrollMonth);
