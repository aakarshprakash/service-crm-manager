import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useDebounced } from '@/lib/hooks';
import { date, money } from '@/lib/format';
import type { Estimate } from '@/lib/types';
import { Text } from '@/components/Text';
import { Badge, Button, Muted } from '@/components/ui';
import { Chip } from '@/components/pickers';
import { MoneyTile } from '@/components/accounts/parts';
import { ListHead, PagedList, SearchBox, usePaged } from '@/components/PagedList';
import { CustomerPicker } from '@/components/CustomerSheets';
import { colors, radius } from '@/components/theme';

const FILTERS = [
  { value: 'open', label: 'Waiting for an answer' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'expired', label: 'Expired' },
  { value: '', label: 'All' },
];

/** Every estimate, with or without a job. */
export default function Estimates() {
  const { can } = useAuth();
  const [status, setStatus] = useState('open');
  const [search, setSearch] = useState('');
  const [picking, setPicking] = useState(false);
  const term = useDebounced(search.trim(), 350);
  const list = usePaged<Estimate>(['estimates'], '/estimates', { status: status || undefined, search: term || undefined });
  const sum = useQuery({ queryKey: ['estimates', 'summary'], queryFn: () => api.get<Envelope<{ open_total: number; approved_total: number }>>('/estimates/summary').then((r) => r.data) }).data;
  return (
    <View style={{ flex: 1 }}>
      <ListHead>
        {!!sum && (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <MoneyTile label="Waiting for an answer" value={sum.open_total} tone={colors.amber} />
            <MoneyTile label="Approved" value={sum.approved_total} tone={colors.green} />
          </View>
        )}
        {can('estimates.manage') && <Button title="New estimate" icon="add" onPress={() => setPicking(true)} />}
        <SearchBox value={search} onChange={setSearch} placeholder="Customer, phone or estimate number" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {FILTERS.map((f) => (
            <Chip key={f.label} label={f.label} on={status === f.value} onPress={() => setStatus(f.value)} />
          ))}
        </ScrollView>
      </ListHead>
      <PagedList
        list={list}
        icon="document-text-outline"
        empty={term ? `No estimate matches “${term}”` : 'No estimates here'}
        render={(e) => (
          <Pressable onPress={() => router.push(`/estimate/${e.id}`)} accessibilityRole="button" style={({ pressed }) => ({ padding: 14, gap: 4, borderRadius: radius.md, backgroundColor: pressed ? colors.bg : '#fff', borderWidth: 1, borderColor: colors.border })}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ flex: 1, fontWeight: '700', color: colors.text }} numberOfLines={1}>
                {e.customer?.name ?? 'Customer'}
              </Text>
              <Text style={{ fontWeight: '800', color: colors.text }}>{money(e.total_amount)}</Text>
            </View>
            {!!e.subject && (
              <Text style={{ color: colors.text }} numberOfLines={1}>
                {e.subject}
              </Text>
            )}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Muted style={{ fontSize: 12, flex: 1 }}>{[e.estimate_number, date(e.estimate_date.slice(0, 10)), e.job?.crm_call_id].filter(Boolean).join(' · ')}</Muted>
              <Badge text={e.is_expired ? 'expired' : e.status} />
            </View>
          </Pressable>
        )}
      />
      {picking && (
        <CustomerPicker
          title="Who is the estimate for?"
          onClose={() => setPicking(false)}
          onPick={(c) => {
            setPicking(false);
            router.push({ pathname: '/estimate/form', params: { customer: String(c.id) } });
          }}
        />
      )}
    </View>
  );
}
