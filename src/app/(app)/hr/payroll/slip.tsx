import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, openPdf, type Envelope } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { money, monthName, num, toMajor, toMinor } from '@/lib/format';
import type { PayrollRun, SalarySlip } from '@/lib/hr';
import { Text } from '@/components/Text';
import { Button, Card, ErrorView, Field, Icon, Input, Loading, Muted, Row, Screen, Sheet } from '@/components/ui';
import { Chip } from '@/components/pickers';
import { toast } from '@/components/toast';
import { colors, radius } from '@/components/theme';
import { withAbility } from '@/components/NoAccess';

type LineType = 'earning' | 'deduction';
const QUICK: Record<LineType, string[]> = { earning: ['Bonus', 'Incentive', 'Overtime', 'Arrears'], deduction: ['Fine', 'Loss or damage', 'Excess paid earlier'] };

/** One payslip: how the net pay is worked out, and this month's extras and cuts while it is a draft. */
function Slip() {
  const p = useLocalSearchParams<{ run: string; slip: string }>();
  const qc = useQueryClient();
  const key = ['payroll', p.run];
  const q = useQuery({ queryKey: key, queryFn: () => api.get<Envelope<PayrollRun>>(`/hr/payroll/${p.run}`).then((r) => r.data) });
  const [adding, setAdding] = useState<LineType | null>(null);
  const [editing, setEditing] = useState(false);
  const run = q.data;
  const s = run?.payslips?.find((x) => String(x.id) === p.slip);
  const save = useApiMutation((body: object) => api.patch(`/hr/payroll/${p.run}/payslips/${p.slip}`, body), { invalidate: [['payroll']] });
  const leaveOut = useApiMutation(() => api.post<Envelope<PayrollRun>>(`/hr/payroll/${p.run}/leave-out`, { user_id: s?.user_id, out: true }), {
    onSuccess: (r) => {
      router.back();
      qc.setQueryData(key, r.data);
    },
  });
  if (q.isLoading) return <Loading />;
  if (!run || !s) return <ErrorView error={q.error ?? new Error('This payslip is not on the payroll any more.')} onRetry={q.refetch} />;
  const draft = run.status === 'draft';
  const lines = s.adjustments ?? [];
  const removeLine = (i: number) => save.mutate({ adjustments: lines.filter((_, j) => j !== i) });
  const extra = (type: LineType) => lines.map((l, i) => ({ ...l, i })).filter((l) => l.type === type);

  return (
    <>
      <Stack.Screen options={{ title: s.user?.name ?? 'Payslip' }} />
      <Screen refreshing={q.isRefetching} onRefresh={q.refetch}>
        <Card>
          <Muted>Net pay for {monthName(run.month)}</Muted>
          <Text style={{ fontSize: 30, fontWeight: '800', color: colors.green }}>{money(s.net_pay)}</Text>
          <Muted>{[s.employee_code, s.designation].filter(Boolean).join(' · ')}</Muted>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Button title="Payslip PDF" icon="document-text-outline" variant="secondary" size="sm" style={{ flex: 1 }} onPress={() => openPdf(`/hr/payslips/${s.id}/pdf`, `payslip-${run.month}.pdf`).catch((e) => toast.error((e as Error).message))} />
            <Button title="Open employee" icon="person-outline" variant="secondary" size="sm" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/hr/employee/[id]', params: { id: String(s.user_id) } })} />
          </View>
        </Card>

        <Card title="Pay">
          {(s.earnings ?? []).map((l, i) => (
            <Row key={i} k={l.name} v={money(l.amount)} />
          ))}
          {extra('earning').map((l) => (
            <Adjustment key={l.i} line={l} onRemove={draft ? () => removeLine(l.i) : undefined} busy={save.isPending} />
          ))}
          {draft && <Button title="Add to pay" icon="add" variant="secondary" size="sm" style={{ alignSelf: 'flex-start', marginTop: 8 }} onPress={() => setAdding('earning')} />}
        </Card>

        <Card title="Taken off">
          {(s.deductions ?? []).map((l, i) => (
            <Row key={i} k={l.name} v={`− ${money(l.amount)}`} />
          ))}
          {!!s.lop_amount && <Row k={`${num(Number(s.lop_days))} days without pay`} v={`− ${money(s.lop_amount)}`} />}
          {extra('deduction').map((l) => (
            <Adjustment key={l.i} line={l} onRemove={draft ? () => removeLine(l.i) : undefined} busy={save.isPending} />
          ))}
          {!!s.advance_recovery && <Row k="Salary advance taken back" v={`− ${money(s.advance_recovery)}`} />}
          {!s.deductions?.length && !s.lop_amount && !s.advance_recovery && !extra('deduction').length && <Muted>Nothing.</Muted>}
          {draft && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              <Button title="Deduct" icon="remove" variant="secondary" size="sm" onPress={() => setAdding('deduction')} />
              <Button title={s.advance_outstanding ? 'Change days or advance' : 'Change days without pay'} icon="create-outline" variant="secondary" size="sm" onPress={() => setEditing(true)} />
            </View>
          )}
          {!!s.advance_outstanding && <Muted style={{ marginTop: 8, fontSize: 12 }}>Salary advance still owed: {money(s.advance_outstanding)}</Muted>}
        </Card>

        <Card title="Attendance">
          <Row k="Present" v={`${num(Number(s.present_days))} of ${num(Number(s.working_days))} working days`} />
          <Row k="Paid leave" v={num(Number(s.paid_leave_days))} />
          <Row k="Weekly offs and holidays" v={num(Number(s.weekly_offs) + Number(s.holidays))} />
          <Row k="Absent or unpaid leave" v={num(Number(s.absent_days) + Number(s.unpaid_leave_days))} />
        </Card>
        {!!s.note && <Muted>Note: {s.note}</Muted>}

        {draft && (
          <Button
            title="Leave out of this payroll"
            icon="person-remove-outline"
            variant="ghost"
            loading={leaveOut.isPending}
            onPress={() =>
              Alert.alert(`Leave ${s.user?.name} out?`, 'They get no payslip for this month. You can add them back while it is a draft.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Leave out', style: 'destructive', onPress: () => leaveOut.mutate(undefined) },
              ])
            }
          />
        )}
      </Screen>
      {adding && <LineSheet type={adding} slip={s} onClose={() => setAdding(null)} />}
      {editing && <DaysSheet slip={s} onClose={() => setEditing(false)} />}
    </>
  );
}

function Adjustment({ line, onRemove, busy }: { line: { name: string; type: LineType; amount: number }; onRemove?: () => void; busy: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
      <Text style={{ flex: 1, fontSize: 14, color: colors.text }}>{line.name}</Text>
      <Text style={{ fontSize: 14, color: line.type === 'earning' ? colors.green : colors.red }}>
        {line.type === 'earning' ? '+' : '−'} {money(line.amount)}
      </Text>
      {onRemove && (
        <Pressable onPress={onRemove} disabled={busy} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${line.name}`}>
          <Icon name="trash-outline" size={18} color={colors.red} />
        </Pressable>
      )}
    </View>
  );
}

function LineSheet({ type, slip, onClose }: { type: LineType; slip: SalarySlip; onClose: () => void }) {
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const lines = slip.adjustments ?? [];
  const at = lines.length;
  const m = useApiMutation(() => api.patch(`/hr/payroll/${slip.payroll_run_id}/payslips/${slip.id}`, { adjustments: [...lines, { name: name.trim(), type, amount: toMinor(amount) }] }), { invalidate: [['payroll']], toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Sheet open onClose={onClose} title={type === 'earning' ? 'Add to pay' : 'Deduct from pay'} footer={<Button title="Save" loading={m.isPending} disabled={!name.trim() || !toMinor(amount)} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Muted>For this month only.</Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {QUICK[type].map((x) => (
          <Chip key={x} label={x} on={name === x} onPress={() => setName(x)} />
        ))}
      </View>
      <Field label="What for" required error={e(`adjustments.${at}.name`)}>
        <Input value={name} onChangeText={setName} maxLength={60} />
      </Field>
      <Field label="Amount (₹)" required error={e(`adjustments.${at}.amount`) ?? e('adjustments')}>
        <Input value={amount} onChangeText={(v) => setAmount(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0" style={{ fontSize: 20, height: 54 }} />
      </Field>
    </Sheet>
  );
}

function DaysSheet({ slip: s, onClose }: { slip: SalarySlip; onClose: () => void }) {
  const was = { lop: num(Number(s.lop_days)), advance: toMajor(s.advance_recovery) };
  const [lop, setLop] = useState(was.lop);
  const [advance, setAdvance] = useState(was.advance);
  const [note, setNote] = useState(s.note ?? '');
  const owes = !!s.advance_outstanding;
  // Only what was changed is sent: anything sent counts as set by hand and no longer follows attendance or the plan.
  const body = { note: note.trim() || null, ...(lop !== was.lop ? { lop_days: Number(lop || 0) } : {}), ...(owes && advance !== was.advance ? { advance_recovery: toMinor(advance) } : {}) };
  const m = useApiMutation(() => api.patch(`/hr/payroll/${s.payroll_run_id}/payslips/${s.id}`, body), { invalidate: [['payroll']], toastValidation: false, onSuccess: onClose });
  const e = (n: string) => fieldError(m.error, n);
  return (
    <Sheet open onClose={onClose} title={`Change ${s.user?.name?.split(' ')[0]}’s payslip`} footer={<Button title="Save" loading={m.isPending} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Field label="Days without pay" error={e('lop_days')} hint={s.lop_manual ? 'Set by hand.' : `From attendance. ${money(Math.round(s.gross / s.days_in_month))} a day.`}>
        <Input value={lop} onChangeText={(v) => setLop(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" />
      </Field>
      {owes && (
        <Field label="Salary advance to take back (₹)" error={e('advance_recovery')} hint={`${money(s.advance_outstanding)} is owed.`}>
          <Input value={advance} onChangeText={(v) => setAdvance(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" placeholder="0" />
        </Field>
      )}
      <Field label="Note on the payslip" error={e('note')}>
        <Input value={note} onChangeText={setNote} maxLength={300} />
      </Field>
      <View style={{ padding: 12, borderRadius: radius.sm, backgroundColor: colors.bg }}>
        <Muted>The net pay is worked out again when you save.</Muted>
      </View>
    </Sheet>
  );
}

export default withAbility('payroll.manage', Slip);
