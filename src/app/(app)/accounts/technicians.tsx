import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { money } from '@/lib/format';
import type { Named, WalletBalance } from '@/lib/types';
import { Text } from '@/components/Text';
import { Button, Card, Empty, ErrorView, Icon, Loading, Muted, Screen } from '@/components/ui';
import { MoneyTile } from '@/components/accounts/parts';
import { PayTechnicianSheet, WalletSheet } from '@/components/accounts/TechnicianMoney';
import { colors } from '@/components/theme';
import { withAbility } from '@/components/NoAccess';

interface Holder {
  technician: Named & { branch: string | null };
  cash_in_hand: number;
  wallet: WalletBalance | null;
}

/** Every technician's two pots: cash they collected and still hold, and the office wallet for expenses. */
function TechnicianMoney() {
  const { can } = useAuth();
  const manages = can('expenses.manage');
  const [sheet, setSheet] = useState<'wallet' | 'pay' | null>(null);
  const q = useQuery({ queryKey: ['tech-money', 'overview'], queryFn: () => api.get<Envelope<{ technicians: Holder[] }>>('/accounts/overview').then((r) => r.data) });
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorView error={q.error} onRetry={q.refetch} />;
  const all = q.data.technicians;
  // People with money on them come first.
  const idle = (t: Holder) => Number(!t.cash_in_hand && !t.wallet?.balance);
  const rows = [...all].sort((a, b) => idle(a) - idle(b) || a.technician.name.localeCompare(b.technician.name));
  const held = all.reduce((n, t) => n + Math.max(0, t.cash_in_hand), 0);
  const owed = all.reduce((n, t) => n + Math.max(0, -t.cash_in_hand), 0);
  const wallets = all.reduce((n, t) => n + (t.wallet?.balance ?? 0), 0);

  return (
    <Screen refreshing={q.isRefetching} onRefresh={q.refetch}>
      <Card>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <MoneyTile label="In wallets" value={wallets} tone={colors.violet} />
          <MoneyTile label="Cash with them" value={held} tone={colors.amber} />
          <MoneyTile label="Office owes" value={owed} tone={owed ? colors.red : colors.muted} />
        </View>
        {manages && (
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Button title="Add wallet money" icon="wallet-outline" onPress={() => setSheet('wallet')} style={{ flex: 1.6, paddingHorizontal: 8 }} />
            <Button title="Pay" icon="cash-outline" variant="secondary" onPress={() => setSheet('pay')} style={{ flex: 1 }} />
          </View>
        )}
      </Card>

      <Card padded={false}>
        {rows.length ? (
          rows.map((t, i) => (
            <Pressable
              key={t.technician.id}
              accessibilityRole="button"
              accessibilityLabel={`Open ${t.technician.name}`}
              onPress={() => router.push({ pathname: '/accounts/technician/[id]', params: { id: String(t.technician.id), name: t.technician.name } })}
              style={({ pressed }) => ({ paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, backgroundColor: pressed ? colors.bg : 'transparent', gap: 6 })}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ flex: 1, fontSize: 15, fontWeight: '700', color: colors.text }} numberOfLines={1}>
                  {t.technician.name}
                </Text>
                <Icon name="chevron-forward" size={16} color={colors.faint} />
              </View>
              <View style={{ flexDirection: 'row', gap: 16 }}>
                <Pot label={t.wallet?.held ? `Wallet, ${money(t.wallet.available)} free` : 'Wallet'} value={t.wallet?.balance ?? 0} tone={colors.violet} />
                <Pot label={t.cash_in_hand < 0 ? 'Office owes them' : 'Cash to hand over'} value={Math.abs(t.cash_in_hand)} tone={t.cash_in_hand < 0 ? colors.red : colors.amber} />
              </View>
            </Pressable>
          ))
        ) : (
          <Empty icon="people-outline" title="No technicians yet" />
        )}
      </Card>
      <Muted style={{ fontSize: 12, textAlign: 'center' }}>Wallet money is only for expenses. It is never part of the cash a technician hands over.</Muted>

      {sheet === 'wallet' && <WalletSheet type="topup" onClose={() => setSheet(null)} />}
      {sheet === 'pay' && <PayTechnicianSheet onClose={() => setSheet(null)} />}
    </Screen>
  );
}

function Pot({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={{ fontSize: 12, color: colors.muted }} numberOfLines={1}>
        {label}
      </Text>
      <Text style={{ fontSize: 16, fontWeight: '700', color: value ? tone : colors.faint }}>{money(value)}</Text>
    </View>
  );
}

export default withAbility('cash.verify', TechnicianMoney);
