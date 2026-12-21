import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { api, type Envelope } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { money, monthName } from '@/lib/format';
import { months, RUN_STATUS, type PayrollRun } from '@/lib/hr';
import { Text } from '@/components/Text';
import { Badge, Button, Icon, Muted, Sheet } from '@/components/ui';
import { PickerField, SelectSheet } from '@/components/pickers';
import { ListHead, PagedList, usePaged } from '@/components/PagedList';
import { colors, radius } from '@/components/theme';
import { withAbility } from '@/components/NoAccess';

/** Each month's salaries: worked out as a draft, checked, finalized, then paid. */
function Payroll() {
  const list = usePaged<PayrollRun>(['payroll'], '/hr/payroll');
  const [running, setRunning] = useState(false);
  return (
    <View style={{ flex: 1 }}>
      <ListHead>
        <Button title="Run payroll for a month" icon="calculator-outline" onPress={() => setRunning(true)} />
      </ListHead>
      <PagedList
        list={list}
        icon="calculator-outline"
        empty="No payroll yet"
        message="Once a month is over, run its payroll. Salaries are worked out from attendance, leave and advances."
        render={(r) => (
          <Pressable
            onPress={() => router.push({ pathname: '/hr/payroll/[id]', params: { id: String(r.id) } })}
            accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: radius.md, backgroundColor: pressed ? colors.bg : '#fff', borderWidth: 1, borderColor: colors.border })}
          >
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ fontWeight: '700', fontSize: 15, color: colors.text }}>{monthName(r.month)}</Text>
              <Muted style={{ fontSize: 12 }}>{r.payslips_count === 1 ? '1 employee' : `${r.payslips_count ?? 0} employees`}</Muted>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <Text style={{ fontWeight: '800', color: colors.text }}>{money(r.total_net)}</Text>
              <Badge raw text={RUN_STATUS[r.status].text} tone={RUN_STATUS[r.status].tone} />
            </View>
            <Icon name="chevron-forward" size={16} color={colors.faint} />
          </Pressable>
        )}
      />
      {running && <RunSheet done={list.rows.map((r) => r.month)} onClose={() => setRunning(false)} />}
    </View>
  );
}

function RunSheet({ done, onClose }: { done: string[]; onClose: () => void }) {
  const options = months(-1, 12, -1).filter((m) => !done.includes(m));
  const [month, setMonth] = useState(options[0] ?? '');
  const [picking, setPicking] = useState(false);
  const m = useApiMutation(() => api.post<Envelope<PayrollRun>>('/hr/payroll', { month }), {
    invalidate: [['payroll']],
    toastValidation: false,
    onSuccess: (r) => {
      onClose();
      router.push({ pathname: '/hr/payroll/[id]', params: { id: String(r.data.id) } });
    },
  });
  return (
    <Sheet open onClose={onClose} title="Run payroll" footer={<Button title="Make the draft" loading={m.isPending} disabled={!month} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Muted>This makes a draft for you to check. Staff see nothing until you finalize it.</Muted>
      <PickerField label="Month" required value={month ? monthName(month) : null} placeholder="Every recent month is done" onPress={() => setPicking(true)} error={fieldError(m.error, 'month')} icon="calendar-outline" />
      <SelectSheet open={picking} onClose={() => setPicking(false)} title="Month" value={month} onSelect={setMonth} options={options.map((v) => ({ value: v, label: monthName(v) }))} />
    </Sheet>
  );
}

export default withAbility('payroll.manage', Payroll);
