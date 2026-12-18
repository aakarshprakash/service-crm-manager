import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useDebounced } from '@/lib/hooks';
import { date, label, money } from '@/lib/format';
import { STAGE, type EmployeeRow, type Stage } from '@/lib/hr';
import { Text } from '@/components/Text';
import { Badge, Muted } from '@/components/ui';
import { Chip } from '@/components/pickers';
import { ListHead, PagedList, SearchBox, usePaged } from '@/components/PagedList';
import { colors, radius } from '@/components/theme';
import { withAbility } from '@/components/NoAccess';

const FILTERS: { value: Stage | 'current'; label: string }[] = [
  { value: 'current', label: 'Everyone now' },
  { value: 'onboarding', label: 'Joining' },
  { value: 'notice', label: 'On notice' },
  { value: 'exited', label: 'Left' },
];

/** Everyone on the staff, with what they do and what they are paid. */
function Employees() {
  const [stage, setStage] = useState<Stage | 'current'>('current');
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim(), 350);
  const list = usePaged<EmployeeRow>(['employees'], '/hr/employees', { stage, search: term || undefined });
  const counts = (list.meta?.stages ?? {}) as Partial<Record<Stage, number>>;
  const expiring = (list.meta?.expiring_documents ?? []) as { user_id: number; name: string; type_label: string; expires_on: string }[];
  return (
    <View style={{ flex: 1 }}>
      <ListHead>
        <SearchBox value={search} onChange={setSearch} placeholder="Name, phone, code or job title" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {FILTERS.map((f) => (
            <Chip key={f.value} label={f.label} on={stage === f.value} count={f.value === 'onboarding' || f.value === 'notice' ? counts[f.value] : undefined} onPress={() => setStage(f.value)} />
          ))}
        </ScrollView>
        {!!list.meta && (
          <Muted>
            Salaries a month: <Text style={{ fontWeight: '700', color: colors.text }}>{money(Number(list.meta.monthly_payroll ?? 0))}</Text>
          </Muted>
        )}
      </ListHead>
      <PagedList
        list={list}
        icon="people-outline"
        empty={term ? `No one matches “${term}”` : 'No one here'}
        header={
          expiring.length ? (
            <View style={{ padding: 12, borderRadius: radius.md, backgroundColor: colors.amberSoft, gap: 2, marginBottom: 2 }}>
              <Text style={{ color: colors.amber, fontWeight: '700', fontSize: 13 }}>Documents running out</Text>
              {expiring.slice(0, 5).map((d, i) => (
                <Text key={i} style={{ color: colors.amber, fontSize: 13 }}>
                  {d.name}: {d.type_label}, {date(d.expires_on)}
                </Text>
              ))}
            </View>
          ) : null
        }
        render={(u) => (
          <Pressable
            onPress={() => router.push({ pathname: '/hr/employee/[id]', params: { id: String(u.id), name: u.name } })}
            accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.md, backgroundColor: pressed ? colors.bg : '#fff', borderWidth: 1, borderColor: colors.border })}
          >
            <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: colors.brand, fontWeight: '700' }}>{u.name.slice(0, 1).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontWeight: '700', color: colors.text }} numberOfLines={1}>
                {u.name}
              </Text>
              <Muted style={{ fontSize: 12 }}>{[u.profile?.designation ?? label(u.role), u.branch].filter(Boolean).join(' · ')}</Muted>
              {u.advance_outstanding > 0 && <Text style={{ fontSize: 12, color: colors.amber }}>Advance left: {money(u.advance_outstanding)}</Text>}
            </View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <Text style={{ fontWeight: '700', color: u.profile?.monthly_salary ? colors.text : colors.faint, fontSize: 13 }}>{u.profile?.monthly_salary ? money(u.profile.monthly_salary) : 'No salary set'}</Text>
              {u.stage !== 'active' && <Badge raw text={STAGE[u.stage].text} tone={STAGE[u.stage].tone} />}
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

export default withAbility('payroll.manage', Employees);
