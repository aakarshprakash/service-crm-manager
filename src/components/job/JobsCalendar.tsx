import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import { time, today } from '@/lib/format';
import type { JobStatus, Named, Priority } from '@/lib/types';
import { Text } from '@/components/Text';
import { Badge, ErrorView, Icon, Loading, Muted } from '@/components/ui';
import { ymd } from '@/components/pickers';
import { colors, radius } from '@/components/theme';

interface CalendarJob {
  id: number;
  crm_call_id: string;
  status: JobStatus;
  priority: Priority;
  scheduled_at: string;
  customer?: Named | null;
  technician?: Named | null;
}

const DAY = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const RANGE = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

/** Monday of the week the date falls in. */
function weekStart(d: Date) {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
  return s;
}

/** Visits by day for a week (GET /jobs/calendar), with the list's filters. Tap a job to open it. */
export function JobsCalendar({ filters }: { filters: Record<string, string | undefined> }) {
  const [start, setStart] = useState(() => weekStart(new Date()));
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)), [start]);
  const from = ymd(days[0]!);
  const to = ymd(days[6]!);
  const q = useQuery({
    queryKey: ['jobs', 'calendar', from, to, filters],
    queryFn: () => api.get<Envelope<CalendarJob[]>>('/jobs/calendar', { ...filters, from, to }).then((r) => r.data),
  });
  const byDay = useMemo(() => {
    const m = new Map<string, CalendarJob[]>();
    for (const j of q.data ?? []) {
      const key = ymd(new Date(j.scheduled_at));
      m.set(key, [...(m.get(key) ?? []), j]);
    }
    return m;
  }, [q.data]);
  const move = (weeks: number) => setStart((s) => new Date(s.getFullYear(), s.getMonth(), s.getDate() + weeks * 7));
  const now = today();

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 }}>
        <Pressable onPress={() => move(-1)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Previous week">
          <Icon name="chevron-back" color={colors.brand} />
        </Pressable>
        <Pressable onPress={() => setStart(weekStart(new Date()))} accessibilityRole="button" accessibilityLabel="This week">
          <Text style={{ fontWeight: '700', color: colors.text }}>
            {RANGE.format(days[0]!)} – {RANGE.format(days[6]!)}
          </Text>
          <Muted style={{ fontSize: 11, textAlign: 'center' }}>{q.data ? `${q.data.length} visit${q.data.length === 1 ? '' : 's'}` : ' '}</Muted>
        </Pressable>
        <Pressable onPress={() => move(1)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Next week">
          <Icon name="chevron-forward" color={colors.brand} />
        </Pressable>
      </View>
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorView error={q.error} onRetry={q.refetch} />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 12, paddingBottom: 96 }} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={q.refetch} colors={[colors.brand]} />}>
          {days.map((d) => {
            const key = ymd(d);
            const jobs = byDay.get(key) ?? [];
            const isToday = key === now;
            return (
              <View key={key} style={{ backgroundColor: '#fff', borderRadius: radius.md, borderWidth: 1, borderColor: isToday ? colors.brand : colors.border, overflow: 'hidden' }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 8, backgroundColor: isToday ? colors.brandSoft : colors.bg }}>
                  <Text style={{ fontWeight: '700', color: isToday ? colors.brand : colors.text }}>
                    {DAY.format(d)}
                    {isToday ? ' · Today' : ''}
                  </Text>
                  <Muted style={{ fontSize: 12 }}>{jobs.length || 'No'} visit{jobs.length === 1 ? '' : 's'}</Muted>
                </View>
                {jobs.map((j, i) => (
                  <Pressable
                    key={j.id}
                    onPress={() => router.push(`/job/${j.id}`)}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, backgroundColor: pressed ? colors.bg : '#fff' })}
                  >
                    <Text style={{ width: 62, fontSize: 12, fontWeight: '600', color: colors.text }}>{time(j.scheduled_at)}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '600', color: colors.text }} numberOfLines={1}>
                        {j.customer?.name ?? j.crm_call_id}
                      </Text>
                      <Muted style={{ fontSize: 12 }}>
                        {j.crm_call_id} · {j.technician?.name ?? 'Unassigned'}
                      </Muted>
                    </View>
                    {j.priority === 'high' && <Badge text="high" />}
                    <Badge text={j.status} />
                  </Pressable>
                ))}
              </View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}
