import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api, openPdf, type Envelope } from '@/lib/api';
import { fieldError, useApiMutation, useLookups } from '@/lib/hooks';
import { date, hours, money, monthName, num, today } from '@/lib/format';
import type { AttendanceDay, AttendanceSummary, LeaveBalance, LeaveRequest, Payslip } from '@/lib/types';
import { DutyCard } from '@/components/DutyCard';
import { DateField, PickerField, SelectSheet } from '@/components/pickers';
import { MyAdvances } from '@/components/SalaryAdvance';
import { MyExpenses } from '@/components/MyExpenses';
import { Text } from '@/components/Text';
import { toast } from '@/components/toast';
import { Badge, Button, Card, ErrorView, Field, Icon, Input, Loading, Muted, Screen, Sheet } from '@/components/ui';
import { colors, dayTone, radius } from '@/components/theme';

/** Self service for every staff member, as on the web's "My HR" page: punch, expenses, salary advance, attendance, leave and payslips. */
export default function Me() {
  return (
    <Screen>
      <DutyCard />
      <MyExpenses />
      <MyAdvances />
      <MyAttendance />
      <MyLeave />
      <MyPayslips />
    </Screen>
  );
}

const thisMonth = () => today().slice(0, 7);

function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const DAY_LABEL: Record<string, string> = {
  present: 'Present', half_day: 'Half day', absent: 'Absent', leave: 'On leave', unpaid_leave: 'Unpaid leave',
  holiday: 'Holiday', weekly_off: 'Weekly off', not_joined: 'Not employed', future: '',
};

function MyAttendance() {
  const [month, setMonth] = useState(thisMonth());
  const [picked, setPicked] = useState<AttendanceDay | null>(null);
  const q = useQuery({
    queryKey: ['my-attendance', month],
    queryFn: () => api.get<Envelope<{ month: string; days: AttendanceDay[]; summary: AttendanceSummary }>>('/my/attendance', { month }).then((r) => r.data),
  });
  const d = q.data;
  const first = d?.days[0]?.date ? new Date(`${d.days[0].date}T00:00:00`).getDay() : 0;
  const offset = (first + 6) % 7; // Monday-first grid
  const now = today();

  return (
    <Card title="My attendance">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <Pressable onPress={() => { setMonth(shiftMonth(month, -1)); setPicked(null); }} hitSlop={10} accessibilityLabel="Previous month">
          <Icon name="chevron-back" color={colors.brand} />
        </Pressable>
        <Text style={{ fontWeight: '700', color: colors.text }}>{monthName(month)}</Text>
        <Pressable onPress={() => { setMonth(shiftMonth(month, 1)); setPicked(null); }} disabled={month >= thisMonth()} hitSlop={10} accessibilityLabel="Next month">
          <Icon name="chevron-forward" color={month >= thisMonth() ? colors.border : colors.brand} />
        </Pressable>
      </View>
      {q.isLoading ? (
        <Loading />
      ) : !d ? (
        <ErrorView error={q.error} onRetry={q.refetch} />
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((w, i) => (
              <Text key={i} style={{ width: `${100 / 7}%`, textAlign: 'center', fontSize: 11, color: colors.faint, paddingBottom: 4 }}>
                {w}
              </Text>
            ))}
            {Array.from({ length: offset }).map((_, i) => (
              <View key={`b${i}`} style={{ width: `${100 / 7}%` }} />
            ))}
            {d.days.map((day) => {
              const tone = dayTone[day.status] ?? { fg: colors.muted, bg: colors.bg };
              return (
                <View key={day.date} style={{ width: `${100 / 7}%`, padding: 2 }}>
                  <Pressable
                    onPress={() => setPicked(day.date === picked?.date ? null : day)}
                    accessibilityLabel={`${date(day.date)}: ${DAY_LABEL[day.status] || 'no record'}`}
                    style={{ aspectRatio: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: tone.bg, borderWidth: day.date === now || day.date === picked?.date ? 2 : 0, borderColor: colors.brand }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: tone.fg }}>{Number(day.date.slice(8))}</Text>
                    {!!day.code && <Text style={{ fontSize: 9, color: tone.fg }}>{day.code}</Text>}
                  </Pressable>
                </View>
              );
            })}
          </View>
          {picked && (
            <View style={{ marginTop: 10, padding: 12, borderRadius: radius.sm, backgroundColor: colors.bg, gap: 2 }}>
              <Text style={{ fontWeight: '600', color: colors.text }}>
                {date(picked.date)} · {DAY_LABEL[picked.status] || 'No record'}
              </Text>
              <Muted style={{ fontSize: 13 }}>
                {[picked.in && `In ${picked.in}`, picked.out && `Out ${picked.out}`, picked.minutes ? hours(picked.minutes) : null, picked.late_minutes ? `${picked.late_minutes} min late` : null, picked.outside && 'Outside the office area', picked.leave_type ?? picked.holiday ?? picked.note]
                  .filter(Boolean)
                  .join(' · ') || 'Nothing recorded.'}
              </Muted>
            </View>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            {(
              [
                ['Present', num(d.summary.present)],
                ['Leave', num(d.summary.paid_leave)],
                ['Unpaid', num(d.summary.unpaid_leave)],
                ['Absent', num(d.summary.absent)],
                ['Holidays', num(d.summary.holidays)],
                ['Hours', hours(d.summary.minutes)],
              ] as const
            ).map(([k, v]) => (
              <View key={k} style={{ flexBasis: '31%', flexGrow: 1, padding: 8, borderRadius: radius.sm, backgroundColor: colors.bg, alignItems: 'center' }}>
                <Text style={{ fontSize: 11, color: colors.muted }}>{k}</Text>
                <Text style={{ fontWeight: '700', color: colors.text }}>{v}</Text>
              </View>
            ))}
          </View>
        </>
      )}
    </Card>
  );
}

const LEAVE_TONE: Record<LeaveRequest['status'], string> = { pending: 'pending', approved: 'approved', rejected: 'rejected', cancelled: 'cancelled' };

function MyLeave() {
  const q = useQuery({ queryKey: ['my-leaves'], queryFn: () => api.get<Envelope<{ year: number; balances: LeaveBalance[]; requests: LeaveRequest[] }>>('/my/leaves').then((r) => r.data) });
  const [applying, setApplying] = useState(false);
  const cancel = useApiMutation((id: number) => api.post(`/my/leaves/${id}/cancel`), { invalidate: [['my-leaves'], ['my-attendance']], success: 'Leave request cancelled.' });
  const d = q.data;
  const now = today();

  return (
    <Card title="My leave" right={<Button title="Apply" icon="add" size="sm" onPress={() => setApplying(true)} />}>
      {q.isLoading ? (
        <Loading />
      ) : !d ? (
        <ErrorView error={q.error} onRetry={q.refetch} />
      ) : (
        <View style={{ gap: 14 }}>
          {d.balances.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {d.balances.map((b) => (
                <View key={b.leave_type.id} style={{ flexBasis: '47%', flexGrow: 1, padding: 10, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border }}>
                  <Muted style={{ fontSize: 12 }}>{b.leave_type.name}</Muted>
                  <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text }}>{b.remaining === null ? num(b.used) : num(b.remaining)}</Text>
                  <Muted style={{ fontSize: 11 }}>
                    {b.remaining === null ? 'days taken' : `left of ${num(b.quota)}`}
                    {b.pending > 0 ? ` · ${num(b.pending)} pending` : ''}
                  </Muted>
                </View>
              ))}
            </View>
          )}
          {!d.requests.length ? (
            <Muted>No leave requests yet.</Muted>
          ) : (
            d.requests.map((l, i) => {
              const canCancel = l.status === 'pending' || (l.status === 'approved' && l.from_date > now);
              return (
                <View key={l.id} style={{ flexDirection: 'row', gap: 10, paddingTop: i ? 12 : 0, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ fontWeight: '600', color: colors.text }}>
                      {l.type?.name} · {num(l.days)} day{l.days === 1 ? '' : 's'}
                    </Text>
                    <Muted style={{ fontSize: 13 }}>
                      {date(l.from_date)}
                      {l.to_date !== l.from_date ? ` → ${date(l.to_date)}` : ''}
                    </Muted>
                    {!!l.decision_note && <Muted style={{ fontSize: 13 }}>“{l.decision_note}”</Muted>}
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 6 }}>
                    <Badge text={l.status} tone={LEAVE_TONE[l.status]} />
                    {canCancel && (
                      <Pressable onPress={() => cancel.mutate(l.id)} disabled={cancel.isPending} hitSlop={8}>
                        <Text style={{ color: colors.red, fontSize: 13, fontWeight: '600' }}>Cancel</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              );
            })
          )}
        </View>
      )}
      {applying && <ApplyLeave onClose={() => setApplying(false)} />}
    </Card>
  );
}

function ApplyLeave({ onClose }: { onClose: () => void }) {
  const lookups = useLookups();
  const [form, setForm] = useState({ leave_type_id: null as number | null, from_date: today(), to_date: today(), half_day: false, reason: '' });
  const [picking, setPicking] = useState(false);
  const m = useApiMutation(
    () => api.post('/my/leaves', { ...form, to_date: form.half_day ? form.from_date : form.to_date, reason: form.reason.trim() || null }),
    { invalidate: [['my-leaves']], toastValidation: false, success: 'Leave request sent.', onSuccess: onClose },
  );
  const e = (n: string) => fieldError(m.error, n);
  const types = lookups.data?.leave_types ?? [];
  const chosen = types.find((t) => t.id === form.leave_type_id);

  return (
    <Sheet open onClose={onClose} title="Apply for leave" footer={<Button title="Send request" loading={m.isPending} disabled={!form.leave_type_id} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Muted>Your manager is notified and decides from the web or the Manager app.</Muted>
      <PickerField label="Leave type" required value={chosen ? `${chosen.name}${chosen.is_paid ? '' : ' (unpaid)'}` : null} onPress={() => setPicking(true)} error={e('leave_type_id')} icon="list-outline" />
      <DateField
        label={form.half_day ? 'Date' : 'From'}
        required
        value={form.from_date}
        onChange={(v) => setForm({ ...form, from_date: v, to_date: v > form.to_date ? v : form.to_date })}
        error={e('from_date')}
      />
      {!form.half_day && <DateField label="To" required value={form.to_date} min={form.from_date} onChange={(v) => setForm({ ...form, to_date: v })} error={e('to_date')} />}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ color: colors.text, fontWeight: '600' }}>Half day</Text>
        <Switch value={form.half_day} onValueChange={(v) => setForm({ ...form, half_day: v })} trackColor={{ true: colors.brand }} />
      </View>
      {!!e('half_day') && <Text style={{ color: colors.red, fontSize: 12 }}>{e('half_day')}</Text>}
      <Field label="Reason" error={e('reason')}>
        <Input value={form.reason} onChangeText={(v) => setForm({ ...form, reason: v })} multiline maxLength={500} />
      </Field>
      <SelectSheet
        open={picking}
        onClose={() => setPicking(false)}
        title="Leave type"
        value={form.leave_type_id ?? undefined}
        onSelect={(v) => setForm({ ...form, leave_type_id: v })}
        emptyText="No leave types set up yet. Ask your admin."
        options={types.map((t) => ({ value: t.id, label: t.name, detail: t.is_paid ? undefined : 'Unpaid' }))}
      />
    </Sheet>
  );
}

function MyPayslips() {
  const q = useQuery({ queryKey: ['my-payslips'], queryFn: () => api.get<Envelope<Payslip[]>>('/my/payslips').then((r) => r.data) });
  const [busy, setBusy] = useState<number | null>(null);
  const open = async (p: Payslip) => {
    setBusy(p.id);
    try {
      await openPdf(`/my/payslips/${p.id}/pdf`, `payslip-${p.run?.month ?? p.id}.pdf`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card title="My payslips" padded={false}>
      {q.isLoading ? (
        <Loading />
      ) : !q.data ? (
        <ErrorView error={q.error} onRetry={q.refetch} />
      ) : !q.data.length ? (
        <Muted style={{ padding: 16 }}>No payslips yet. They appear here once payroll is run for a month.</Muted>
      ) : (
        q.data.map((p, i) => (
          <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '600', color: colors.text }}>{p.run ? monthName(p.run.month) : 'Payslip'}</Text>
              <Muted style={{ fontSize: 12 }}>
                {num(p.present_days)} days present{p.lop_days > 0 ? ` · ${num(p.lop_days)} LOP` : ''} · {p.run?.status === 'paid' ? 'Paid' : 'Processing'}
              </Muted>
            </View>
            <Text style={{ fontWeight: '700', color: colors.text }}>{money(p.net_pay)}</Text>
            <Button title="PDF" icon="document-outline" variant="secondary" size="sm" loading={busy === p.id} onPress={() => open(p)} />
          </View>
        ))
      )}
    </Card>
  );
}
