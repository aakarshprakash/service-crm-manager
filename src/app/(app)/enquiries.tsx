import { useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useDebounced } from '@/lib/hooks';
import { relative } from '@/lib/format';
import { ENQUIRY_STATUS, followUp, type Enquiry, type EnquirySummary } from '@/lib/enquiries';
import { Text } from '@/components/Text';
import { Badge, Button, Icon, Muted } from '@/components/ui';
import { Chip } from '@/components/pickers';
import { ListHead, PagedList, SearchBox, usePaged } from '@/components/PagedList';
import { EnquirySheet } from '@/components/EnquirySheet';
import { colors, radius } from '@/components/theme';

/** People who asked about a service or a sale, with who to call back first. */
export default function Enquiries() {
  const { can } = useAuth();
  const p = useLocalSearchParams<{ status?: string }>();
  const [status, setStatus] = useState(p.status ?? 'open');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const term = useDebounced(search.trim(), 350);
  const list = usePaged<Enquiry>(['enquiries'], '/enquiries', { status: status || undefined, search: term || undefined });
  const sum = useQuery({ queryKey: ['enquiries', 'summary'], queryFn: () => api.get<Envelope<EnquirySummary>>('/enquiries/summary').then((r) => r.data) }).data;
  const filters = [
    { value: 'open', label: 'Open', count: sum?.open },
    { value: 'due', label: 'Call now', count: sum ? sum.due_today + sum.overdue : undefined, tone: colors.red },
    { value: 'converted', label: 'Converted' },
    { value: 'lost', label: 'Lost' },
    { value: '', label: 'All' },
  ];
  return (
    <View style={{ flex: 1 }}>
      <ListHead>
        {can('enquiries.manage') && <Button title="New enquiry" icon="add" onPress={() => setAdding(true)} />}
        <SearchBox value={search} onChange={setSearch} placeholder="Name, phone, product or number" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {filters.map((f) => (
            <Chip key={f.label} label={f.label} on={status === f.value} count={f.count} tone={f.tone} onPress={() => setStatus(f.value)} />
          ))}
        </ScrollView>
      </ListHead>
      <PagedList
        list={list}
        icon="chatbubble-ellipses-outline"
        empty={term ? `Nothing matches “${term}”` : status === 'due' ? 'No one to call right now' : 'No enquiries here'}
        render={(e) => {
          const next = followUp(e);
          return (
            <Pressable
              onPress={() => router.push({ pathname: '/enquiry/[id]', params: { id: String(e.id) } })}
              accessibilityRole="button"
              style={({ pressed }) => ({ padding: 14, gap: 4, borderRadius: radius.md, backgroundColor: pressed ? colors.bg : '#fff', borderWidth: 1, borderColor: colors.border })}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ flex: 1, fontWeight: '700', fontSize: 15, color: colors.text }} numberOfLines={1}>
                  {e.name}
                </Text>
                <Badge raw text={ENQUIRY_STATUS[e.status].text} tone={ENQUIRY_STATUS[e.status].tone} />
                <Pressable onPress={() => Linking.openURL(`tel:${e.phone}`)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Call ${e.name}`}>
                  <Icon name="call-outline" size={20} color={colors.brand} />
                </Pressable>
              </View>
              <Text style={{ color: colors.text }} numberOfLines={1}>
                {e.type === 'sales' ? 'Wants to buy' : 'Service'}: {[e.brand?.name, e.product].filter(Boolean).join(' ') || e.details || 'not said'}
              </Text>
              {next && <Text style={{ fontSize: 13, fontWeight: '600', color: next.late ? colors.red : colors.amber }}>{next.text}</Text>}
              <Muted style={{ fontSize: 12 }}>
                {e.enquiry_number} · {relative(e.created_at)}
                {e.assignee ? ` · ${e.assignee.name}` : ''}
              </Muted>
            </Pressable>
          );
        }}
      />
      {adding && <EnquirySheet onClose={() => setAdding(false)} />}
    </View>
  );
}
