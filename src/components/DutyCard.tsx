import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { time } from '@/lib/format';
import { punch, punchRuleText, usePunchState } from '@/lib/punch';
import { Text } from '@/components/Text';
import { toast } from '@/components/toast';
import { Button, Card, Icon, Muted } from '@/components/ui';
import { colors } from '@/components/theme';

/** Punch in / out for office staff (same rules as the web header button: geo-fenced when the company turns it on). */
export function DutyCard({ link }: { link?: boolean }) {
  const qc = useQueryClient();
  const { user, refresh } = useAuth();
  const q = usePunchState(!!user);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const status = q.data?.punch_status ?? user?.punch_status ?? 'out';
  const since = q.data?.punched_at ?? user?.punched_at ?? null;
  const on = status === 'in';

  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await punch(on ? 'out' : 'in', q.data?.attendance, qc, refresh);
      (r.outside ? toast.info : toast.success)(r.message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: on ? colors.accent : colors.faint }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>{on ? 'On duty' : 'Off duty'}</Text>
          <Muted style={{ fontSize: 13 }}>{on ? (since ? `Since ${time(since)}` : 'Punched in') : 'Punch in to start your day'}</Muted>
        </View>
        <Button
          title={on ? 'Punch out' : 'Punch in'}
          icon={on ? 'log-out-outline' : 'finger-print-outline'}
          variant={on ? 'secondary' : 'success'}
          size="sm"
          loading={busy}
          onPress={go}
        />
      </View>
      {q.data && (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border }}>
          <Icon name="locate-outline" size={16} color={colors.muted} />
          <Muted style={{ flex: 1, fontSize: 12 }}>{punchRuleText(q.data.attendance)}</Muted>
        </View>
      )}
      {link && (
        <Pressable onPress={() => router.push('/me')} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10 }}>
          <Text style={{ color: colors.brand, fontWeight: '600', fontSize: 13 }}>My attendance, leave & payslips</Text>
          <Icon name="chevron-forward" size={14} color={colors.brand} />
        </Pressable>
      )}
      {error && (
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, backgroundColor: colors.redSoft, borderRadius: 10, padding: 12 }}>
          <Icon name="alert-circle-outline" color={colors.red} />
          <Text style={{ flex: 1, color: colors.red }}>{error}</Text>
        </View>
      )}
    </Card>
  );
}
