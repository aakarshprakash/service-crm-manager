import { useState } from 'react';
import { Linking, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api, openFile, openPdf, type Envelope } from '@/lib/api';
import { date, label, money, monthName, num, today } from '@/lib/format';
import { STAGE, type EmployeeDetail } from '@/lib/hr';
import { Text } from '@/components/Text';
import { Badge, Button, Card, ErrorView, ListRow, Loading, Muted, Row, Screen } from '@/components/ui';
import { AdvanceCard } from '@/components/AdvanceCard';
import { NewAdvanceSheet } from '@/components/AdvanceSheet';
import { toast } from '@/components/toast';
import { colors } from '@/components/theme';
import { withAbility } from '@/components/NoAccess';

/** One employee: how to reach them, what they are paid, leave left, advances, payslips and papers. */
function Employee() {
  const p = useLocalSearchParams<{ id: string; name?: string }>();
  const q = useQuery({ queryKey: ['employee', p.id], queryFn: () => api.get<Envelope<EmployeeDetail>>(`/hr/employees/${p.id}`).then((r) => r.data) });
  const [giving, setGiving] = useState(false);
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorView error={q.error} onRetry={q.refetch} />;
  const { user, profile: f, balances, advances, payslips, documents, assets } = q.data;
  const parts = f.components ?? [];
  const stage = user.status === 'inactive' ? STAGE.exited : STAGE[f.stage ?? 'active'];
  const fail = (e: unknown) => toast.error((e as Error).message);

  return (
    <>
      <Stack.Screen options={{ title: user.name }} />
      <Screen refreshing={q.isRefetching} onRefresh={q.refetch}>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ flex: 1, fontSize: 18, fontWeight: '700', color: colors.text }}>{user.name}</Text>
            <Badge raw text={stage.text} tone={stage.tone} />
          </View>
          <Muted>{[f.designation ?? label(user.role), f.department, user.branch].filter(Boolean).join(' · ')}</Muted>
          {!!user.phone && (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <Button title={user.phone} icon="call-outline" variant="secondary" size="sm" style={{ flex: 1 }} onPress={() => Linking.openURL(`tel:${user.phone}`)} />
              <Button title="WhatsApp" icon="logo-whatsapp" variant="secondary" size="sm" style={{ flex: 1 }} onPress={() => Linking.openURL(`https://wa.me/${user.phone!.replace(/\D/g, '').replace(/^(\d{10})$/, '91$1')}`)} />
            </View>
          )}
          <View style={{ marginTop: 10 }}>
            {!!f.employee_code && <Row k="Employee code" v={f.employee_code} />}
            {!!f.date_of_joining && <Row k="Joined" v={date(f.date_of_joining.slice(0, 10))} />}
            {!!f.date_of_leaving && <Row k="Last day" v={date(f.date_of_leaving.slice(0, 10))} />}
            {!!f.shift && <Row k="Shift" v={f.shift.name} />}
            {!!f.emergency_phone && <Row k="In an emergency" v={[f.emergency_name, f.emergency_relation && `(${f.emergency_relation})`, f.emergency_phone].filter(Boolean).join(' ')} />}
          </View>
        </Card>

        <Card title="Salary">
          {f.monthly_salary ? (
            <>
              <Text style={{ fontSize: 24, fontWeight: '800', color: colors.navy }}>{money(f.monthly_salary)}</Text>
              <Muted style={{ marginBottom: 6 }}>a month</Muted>
              {!!f.basic_salary && <Row k="Basic pay" v={money(f.basic_salary)} />}
              {parts.map((c, i) => (
                <Row key={i} k={c.name} v={`${c.type === 'deduction' ? '− ' : ''}${money(c.amount)}`} />
              ))}
              <Row k="Paid into" v={f.bank_account ? `${f.bank_name ?? 'Bank'} ••${f.bank_account.slice(-4)}` : 'No bank account saved'} />
            </>
          ) : (
            <Muted>No salary set yet. Set it on the web, under HR → Employees.</Muted>
          )}
        </Card>

        {balances.length > 0 && (
          <Card title="Leave this year">
            {balances.map((b) => (
              <Row key={b.leave_type.id} k={b.leave_type.name} v={b.remaining === null ? `${num(Number(b.used))} taken` : `${num(Number(b.remaining))} left of ${num(Number(b.quota))}`} />
            ))}
          </Card>
        )}

        <Card title="Salary advances" right={<Button title="Give an advance" size="sm" variant="secondary" onPress={() => setGiving(true)} />}>
          <Muted>{advances.length ? 'Newest first. What is left comes off the next salaries by itself.' : 'None taken.'}</Muted>
        </Card>
        {advances.slice(0, 5).map((a) => (
          <AdvanceCard key={a.id} advance={{ ...a, monthly_salary: f.monthly_salary }} name={user.name} />
        ))}

        {payslips.length > 0 && (
          <Card title="Payslips" padded={false}>
            {payslips.slice(0, 12).map((s, i) => (
              <ListRow
                key={s.id}
                first={i === 0}
                icon="document-text-outline"
                title={s.run ? monthName(s.run.month) : 'Payslip'}
                detail={s.run?.status === 'draft' ? 'Draft' : s.run?.status === 'paid' ? 'Paid' : 'To pay'}
                right={<Text style={{ fontWeight: '700', color: colors.text }}>{money(s.net_pay)}</Text>}
                onPress={() => openPdf(`/hr/payslips/${s.id}/pdf`, `payslip-${s.run?.month ?? s.id}.pdf`).catch(fail)}
              />
            ))}
          </Card>
        )}

        {documents.length > 0 && (
          <Card title="Documents" padded={false}>
            {documents.map((d, i) => (
              <ListRow
                key={d.id}
                first={i === 0}
                icon="attach-outline"
                tone={d.expires_on && d.expires_on.slice(0, 10) < today() ? colors.red : undefined}
                title={d.type_label}
                detail={[d.title, d.expires_on && `valid till ${date(d.expires_on.slice(0, 10))}`].filter(Boolean).join(' · ') || d.filename}
                onPress={() => openFile(`/hr/employees/${user.id}/documents/${d.id}`, d.filename, { mimeType: d.mime ?? 'application/octet-stream', UTI: 'public.data' }, 'This document is not on the server any more.').catch(fail)}
              />
            ))}
          </Card>
        )}

        {assets.length > 0 && (
          <Card title="Company things with them">
            {assets.map((a) => (
              <Row key={a.id} k={a.name} v={[a.asset_code, a.serial_no].filter(Boolean).join(' · ')} />
            ))}
          </Card>
        )}
        <Muted style={{ fontSize: 12, textAlign: 'center' }}>Changing the salary, adding documents, joining and leaving are on the web, under HR → Employees.</Muted>
      </Screen>
      {giving && <NewAdvanceSheet employee={user} salary={f.monthly_salary} onClose={() => setGiving(false)} />}
    </>
  );
}

export default withAbility('payroll.manage', Employee);
