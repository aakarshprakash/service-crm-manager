import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { useDebounced } from '@/lib/hooks';
import type { Customer } from '@/lib/types';
import { Text } from '@/components/Text';
import { Button, Muted } from '@/components/ui';
import { Chip } from '@/components/pickers';
import { ListHead, PagedList, SearchBox, usePaged } from '@/components/PagedList';
import { CustomerSheet } from '@/components/CustomerSheets';
import { colors, radius } from '@/components/theme';

const VIEWS = [
  { value: '', label: 'All' },
  { value: 'open', label: 'With an open job' },
  { value: 'dues', label: 'Money to collect' },
];

export default function Customers() {
  const { can } = useAuth();
  const [search, setSearch] = useState('');
  const [view, setView] = useState('');
  const [adding, setAdding] = useState(false);
  const q = useDebounced(search.trim(), 350);
  const list = usePaged<Customer>(['customers'], '/customers', { search: q || undefined, view: view || undefined });
  return (
    <View style={{ flex: 1 }}>
      <ListHead>
        {can('customers.manage') && <Button title="Add customer" icon="person-add-outline" onPress={() => setAdding(true)} />}
        <SearchBox value={search} onChange={setSearch} placeholder="Name, phone, CRM ID or serial number" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {VIEWS.map((v) => (
            <Chip key={v.label} label={v.label} on={view === v.value} onPress={() => setView(v.value)} />
          ))}
        </ScrollView>
      </ListHead>
      <PagedList
        list={list}
        icon="people-outline"
        empty={q ? `No customer matches “${q}”` : view ? 'Nobody here' : 'No customers yet'}
        render={(c) => (
          <Pressable onPress={() => router.push(`/customer/${c.id}`)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.md, backgroundColor: pressed ? colors.bg : '#fff', borderWidth: 1, borderColor: colors.border })}>
            <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: colors.brand, fontWeight: '700' }}>{c.name.slice(0, 1).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '600', color: colors.text }} numberOfLines={1}>
                {c.name}
              </Text>
              <Muted style={{ fontSize: 12 }}>
                {c.phone}
                {c.city ? ` · ${c.city}` : ''}
              </Muted>
            </View>
            <Muted style={{ fontSize: 12 }}>
              {c.jobs_count ?? 0} job{c.jobs_count === 1 ? '' : 's'}
            </Muted>
          </Pressable>
        )}
      />
      {adding && <CustomerSheet start={search.trim()} onSaved={(c) => router.push(`/customer/${c.id}`)} onClose={() => setAdding(false)} />}
    </View>
  );
}
