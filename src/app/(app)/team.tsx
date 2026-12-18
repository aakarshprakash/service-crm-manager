import { useState } from 'react';
import { FlatList, Linking, Pressable, RefreshControl, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fieldError, useApiMutation, useStaffOptions } from '@/lib/hooks';
import { date, label, today } from '@/lib/format';
import { addDays } from '@/lib/accounts';
import { pickDate } from '@/components/pickers';
import { Text } from '@/components/Text';
import { Button, Empty, ErrorView, Field, Icon, Input, Loading, Muted, Segmented, Sheet, StatTile } from '@/components/ui';
import { colors, dayTone, radius } from '@/components/theme';

interface DailyRow {
  user: { id: number; name: string; role: string; branch: string | null; punch_status: 'in' | 'out' };
  day: { status: string; in: string | null; out: string | null; outside: boolean; leave_type?: string | null; adjusted?: boolean; note?: string | null; late_minutes?: number };
  punches: { id: number; type: 'in' | 'out'; lat: number | null; lng: number | null; within_fence: boolean | null; created_at: string }[];
}

/** Who's working today: attendance for HR roles, on-duty status for everyone else. */
export default function Team() {
  const { can } = useAuth();
  return can('hr.view') ? <Attendance /> : <OnDuty />;
}

function Attendance() {
  const staff = useStaffOptions();
  const manages = useAuth().can('hr.manage');
  const [day, setDay] = useState(today());
  const [fixing, setFixing] = useState<DailyRow | null>(null);
  const isToday = day === today();
  const q = useQuery({
    queryKey: ['hr', 'daily', day],
    queryFn: () => api.get<Envelope<DailyRow[]> & { meta: { present: number; on_leave: number; absent: number; on_duty_now: number } }>('/hr/attendance/daily', { date: day }),
    refetchInterval: 120_000,
  });
  const days = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, paddingHorizontal: 16, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <Pressable onPress={() => setDay(addDays(day, -1))} hitSlop={10} accessibilityRole="button" accessibilityLabel="Day before">
        <Icon name="chevron-back" size={22} color={colors.brand} />
      </Pressable>
      <Pressable onPress={() => pickDate(day, setDay, today())} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }} accessibilityRole="button" accessibilityLabel="Choose a day">
        <Text style={{ fontWeight: '700', color: colors.text }}>{isToday ? `Today, ${date(day)}` : date(day)}</Text>
        <Icon name="calendar-outline" size={16} color={colors.brand} />
      </Pressable>
      <Pressable disabled={isToday} onPress={() => setDay(addDays(day, 1))} hitSlop={10} accessibilityRole="button" accessibilityLabel="Day after">
        <Icon name="chevron-forward" size={22} color={isToday ? colors.border : colors.brand} />
      </Pressable>
    </View>
  );
  if (!q.data)
    return (
      <View style={{ flex: 1 }}>
        {days}
        {q.isLoading ? <Loading /> : <ErrorView error={q.error} onRetry={q.refetch} />}
      </View>
    );
  const m = q.data.meta;
  const phone = (id: number) => staff.data?.find((s) => s.id === id)?.phone;
  // Technicians first, people on duty at the top.
  const rows = q.data.data.slice().sort((a, b) => Number(b.user.role === 'technician') - Number(a.user.role === 'technician') || Number(b.user.punch_status === 'in') - Number(a.user.punch_status === 'in'));
  return (
    <View style={{ flex: 1 }}>
      {days}
    <FlatList
      data={rows}
      keyExtractor={(r) => String(r.user.id)}
      contentContainerStyle={{ padding: 16, gap: 10 }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={q.refetch} colors={[colors.brand]} />}
      ListHeaderComponent={
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 4 }}>
          {isToday && <StatTile label="On duty" value={m.on_duty_now} tone={colors.green} />}
          <StatTile label="Present" value={m.present} tone={colors.brand} />
          <StatTile label="Leave" value={m.on_leave} tone={colors.sky} />
          <StatTile label="Absent" value={m.absent} tone={colors.red} />
        </View>
      }
      ListEmptyComponent={<Empty icon="people-outline" title="No staff yet" />}
      renderItem={({ item: r }) => {
        const tone = dayTone[r.day.status] ?? { fg: colors.muted, bg: colors.bg };
        const last = [...r.punches].reverse().find((p) => p.lat && p.lng);
        const tel = phone(r.user.id);
        return (
          <View style={{ backgroundColor: '#fff', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: isToday && r.user.punch_status === 'in' ? colors.accent : colors.border }} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: colors.text }}>{r.user.name}</Text>
                <Muted style={{ fontSize: 12 }}>
                  {label(r.user.role)}
                  {r.user.branch ? ` · ${r.user.branch}` : ''}
                </Muted>
              </View>
              <Pressable disabled={!manages} onPress={() => setFixing(r)} hitSlop={8} accessibilityRole={manages ? 'button' : undefined} accessibilityLabel={manages ? `Change attendance of ${r.user.name}` : undefined} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: manages ? 5 : 2, borderRadius: 999, backgroundColor: tone.bg }}>
                <Text style={{ fontSize: 12, fontWeight: '600', color: tone.fg }}>{r.day.leave_type ?? label(r.day.status)}</Text>
                {manages && <Icon name="create-outline" size={13} color={tone.fg} />}
              </Pressable>
              {last && (
                <Pressable onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${last.lat},${last.lng}`)} hitSlop={8} accessibilityLabel={`Where ${r.user.name} last punched`}>
                  <Icon name="location-outline" size={20} color={colors.brand} />
                </Pressable>
              )}
              {tel && (
                <Pressable onPress={() => Linking.openURL(`tel:${tel}`)} hitSlop={8} accessibilityLabel={`Call ${r.user.name}`}>
                  <Icon name="call-outline" size={20} color={colors.brand} />
                </Pressable>
              )}
            </View>
            {r.day.in && (
              <Muted style={{ fontSize: 12, marginLeft: 20 }}>
                {/* The register sends local times as HH:MM already. */}
                In {r.day.in}
                {r.day.out ? ` · Out ${r.day.out}` : ''}
                {r.day.outside ? ' · outside site' : ''}
              </Muted>
            )}
            {r.day.adjusted && <Muted style={{ fontSize: 12, marginLeft: 20 }}>Changed by the office{r.day.note ? `: ${r.day.note}` : ''}</Muted>}
          </View>
        );
      }}
    />
      {fixing && <AttendanceSheet row={fixing} day={day} onClose={() => setFixing(null)} />}
    </View>
  );
}

type Mark = 'present' | 'half_day' | 'absent' | 'punches';

/** Put one person's day right: they forgot to punch, or left early. */
function AttendanceSheet({ row, day, onClose }: { row: DailyRow; day: string; onClose: () => void }) {
  const current = (['present', 'half_day', 'absent'] as const).find((s) => s === row.day.status);
  const [status, setStatus] = useState<Mark>(current ?? 'present');
  const [note, setNote] = useState(row.day.note ?? '');
  const m = useApiMutation(() => api.post('/hr/attendance/adjust', { user_id: row.user.id, date: day, status: status === 'punches' ? null : status, note: note.trim() || null }), { invalidate: [['hr'], ['employee']], toastValidation: false, onSuccess: onClose });
  return (
    <Sheet open onClose={onClose} title={`${row.user.name}, ${date(day)}`} footer={<Button title="Save" loading={m.isPending} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Field label="Mark the day as" error={fieldError(m.error, 'status') ?? fieldError(m.error, 'date')}>
        <Segmented
          columns={2}
          value={status}
          onChange={setStatus}
          options={[
            { value: 'present' as Mark, label: 'Present' },
            { value: 'half_day' as Mark, label: 'Half day' },
            { value: 'absent' as Mark, label: 'Absent' },
            ...(row.day.adjusted ? [{ value: 'punches' as Mark, label: 'Follow punches' }] : []),
          ]}
        />
      </Field>
      <Field label="Why (optional)" error={fieldError(m.error, 'note')}>
        <Input value={note} onChangeText={setNote} maxLength={300} placeholder="e.g. Forgot to punch in" />
      </Field>
    </Sheet>
  );
}

function OnDuty() {
  const q = useStaffOptions('technician');
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorView error={q.error} onRetry={q.refetch} />;
  const rows = q.data.slice().sort((a, b) => Number(b.punch_status === 'in') - Number(a.punch_status === 'in'));
  return (
    <FlatList
      data={rows}
      keyExtractor={(t) => String(t.id)}
      contentContainerStyle={{ padding: 16, gap: 10 }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={q.refetch} colors={[colors.brand]} />}
      ListEmptyComponent={<Empty icon="people-outline" title="No technicians yet" />}
      renderItem={({ item: t }) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 14 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: t.punch_status === 'in' ? colors.accent : colors.border }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: colors.text }}>{t.name}</Text>
            <Muted style={{ fontSize: 12 }}>{t.punch_status === 'in' ? 'On duty' : 'Off duty'}</Muted>
          </View>
          {t.phone && (
            <Pressable onPress={() => Linking.openURL(`tel:${t.phone}`)} hitSlop={8} accessibilityLabel={`Call ${t.name}`}>
              <Icon name="call-outline" size={20} color={colors.brand} />
            </Pressable>
          )}
        </View>
      )}
    />
  );
}
