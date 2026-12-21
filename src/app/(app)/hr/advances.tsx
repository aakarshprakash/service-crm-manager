import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useDebounced } from '@/lib/hooks';
import { ADVANCE_STATUS } from '@/lib/hr';
import type { SalaryAdvance } from '@/lib/types';
import { Button } from '@/components/ui';
import { Chip } from '@/components/pickers';
import { MoneyTile } from '@/components/accounts/parts';
import { ListHead, PagedList, SearchBox, usePaged } from '@/components/PagedList';
import { AdvanceCard } from '@/components/AdvanceCard';
import { NewAdvanceSheet } from '@/components/AdvanceSheet';
import { colors } from '@/components/theme';
import { withAbility } from '@/components/NoAccess';

const FILTERS = ['requested', 'approved', 'paid', 'closed', 'rejected'] as const;

/** Salary given before payday: what is asked for, what is to be paid, and what is still to be taken back. */
function SalaryAdvances() {
  const [status, setStatus] = useState<(typeof FILTERS)[number] | ''>('');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const term = useDebounced(search.trim(), 350);
  const list = usePaged<SalaryAdvance>(['salary-advances'], '/hr/salary-advances', { status: status || undefined, search: term || undefined });
  const counts = (list.meta?.counts ?? {}) as Partial<Record<SalaryAdvance['status'], number>>;
  return (
    <View style={{ flex: 1 }}>
      <ListHead>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <MoneyTile label="To pay out" value={Number(list.meta?.to_pay ?? 0)} tone={colors.violet} onPress={() => setStatus('approved')} />
          <MoneyTile label="Still to take back" value={Number(list.meta?.outstanding ?? 0)} tone={colors.brand} onPress={() => setStatus('paid')} />
        </View>
        <Button title="Give an advance" icon="add" onPress={() => setAdding(true)} />
        <SearchBox value={search} onChange={setSearch} placeholder="Employee name" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          <Chip label="All" on={!status} onPress={() => setStatus('')} />
          {FILTERS.map((s) => (
            <Chip key={s} label={ADVANCE_STATUS[s].text} on={status === s} count={s === 'requested' || s === 'approved' ? counts[s] : undefined} onPress={() => setStatus(s)} />
          ))}
        </ScrollView>
      </ListHead>
      <PagedList list={list} icon="cash-outline" empty="No salary advances here" message="Staff can ask for one in their app, or you can give one." render={(a) => <AdvanceCard advance={a} />} />
      {adding && <NewAdvanceSheet onClose={() => setAdding(false)} />}
    </View>
  );
}

export default withAbility('payroll.manage', SalaryAdvances);
