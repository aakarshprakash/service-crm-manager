import { useState } from 'react';
import { Alert, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { getPushStatus, registerForPush } from '@/lib/push';
import { Text } from '@/components/Text';
import { Button, Card, ListRow, Muted, Screen, type IconName } from '@/components/ui';
import { toast } from '@/components/toast';
import { ChangePasswordForm } from '@/components/ChangePassword';
import { colors } from '@/components/theme';

export default function More() {
  const { user, can, logout } = useAuth();
  const [testing, setTesting] = useState(false);
  const [changing, setChanging] = useState(false);

  const testPush = async () => {
    setTesting(true);
    try {
      const status = await registerForPush();
      if (status === 'denied') return toast.error('Notifications are turned off for Servon Manager in your phone settings.');
      if (status !== 'registered') return toast.error('Push notifications are not available on this phone.');
      await api.post('/auth/device/test');
      toast.success('Test notification sent – it should arrive in a few seconds.');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setTesting(false);
    }
  };

  const groups = [
    {
      title: 'Customers and sales',
      links: [
        can('customers.view') && { icon: 'people-outline', title: 'Customers', detail: 'Search, add, history, start a job', to: '/customers' },
        can('enquiries.view') && { icon: 'chatbubble-ellipses-outline', title: 'Enquiries', detail: 'Who asked, and who to call back', to: '/enquiries', tone: colors.amber },
        can('estimates.view') && { icon: 'document-text-outline', title: 'Estimates', detail: 'Quotes waiting for an answer', to: '/estimates', tone: colors.sky },
        can('billing.walkin') && { icon: 'receipt-outline', title: 'Walk-in bill', detail: 'Bill someone at the counter', to: '/bill/new', tone: colors.green },
      ],
    },
    {
      title: 'Money',
      links: [
        (can('accounts.view') || can('expenses.manage') || can('payments.record')) && { icon: 'stats-chart-outline', title: 'Accounts', detail: can('accounts.view') ? 'Money in hand, dues, expenses, profit' : 'Payments received and expenses', to: '/accounts', tone: colors.green },
        can('cash.verify') && { icon: 'wallet-outline', title: 'Technician money', detail: 'Wallets, cash they hold, what you owe them', to: '/accounts/technicians', tone: colors.violet },
        can('payroll.manage') && { icon: 'cash-outline', title: 'Salary advances', detail: 'Give, approve and take back', to: '/hr/advances', tone: colors.amber },
        can('payroll.manage') && { icon: 'calculator-outline', title: 'Payroll', detail: 'Work out and pay the month’s salaries', to: '/hr/payroll', tone: colors.navy },
      ],
    },
    {
      title: 'Staff and parts',
      links: [
        (can('hr.view') || can('users.options')) && { icon: 'id-card-outline', title: 'Team today', detail: can('hr.view') ? 'Attendance and who is on duty' : 'Technicians on duty', to: '/team', tone: colors.green },
        can('payroll.manage') && { icon: 'person-outline', title: 'Employees', detail: 'Salary, bank details, joining and leaving', to: '/hr/employees' },
        can('inventory.view') && { icon: 'cube-outline', title: 'Stock', detail: can('inventory.manage') ? 'Add parts, give to technicians, low stock' : 'Parts on hand and low stock', to: '/stock', tone: colors.violet },
        can('assets.view') && { icon: 'hammer-outline', title: 'Tools and devices', detail: 'Which technician has what', to: '/assets', tone: colors.sky },
      ],
    },
    {
      title: 'You',
      links: [
        can('self.service') && { icon: 'calendar-outline', title: 'My expenses, advance & pay', detail: 'Add an expense, ask for an advance, leave, payslips', to: '/me', tone: colors.sky },
        { icon: 'notifications-outline', title: 'Notifications', detail: 'Alerts sent to you', to: '/notifications', tone: colors.amber },
      ],
    },
  ]
    .map((g) => ({ ...g, links: g.links.filter(Boolean) as { icon: IconName; title: string; detail: string; to: string; tone?: string }[] }))
    .filter((g) => g.links.length);

  return (
    <Screen>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontSize: 20, fontWeight: '700' }}>{user?.name.slice(0, 1)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>{user?.name}</Text>
            <Muted>
              {user?.role_label} · {user?.tenant?.name}
            </Muted>
            <Muted style={{ fontSize: 12 }}>{user?.email ?? user?.phone}</Muted>
          </View>
        </View>
      </Card>

      {groups.map((g) => (
        <Card key={g.title} title={g.title} padded={false}>
          {g.links.map((l, i) => (
            <ListRow key={l.to} first={i === 0} icon={l.icon} title={l.title} detail={l.detail} tone={l.tone} onPress={() => router.push(l.to as never)} />
          ))}
        </Card>
      ))}

      <Card title="Push notifications">
        <Muted>New complaints from customers, technicians asking to cancel or go back to a job, cash closes to verify, expense and leave requests, low stock and a 9:30 am summary of overdue and unassigned jobs.</Muted>
        <Button title="Send a test notification" icon="notifications-outline" variant="secondary" size="sm" loading={testing} onPress={testPush} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
        {getPushStatus() === 'denied' && <Text style={{ color: colors.amber, marginTop: 6, fontSize: 12 }}>Notifications are blocked in phone settings.</Text>}
      </Card>

      <Card title="Password">
        {changing ? (
          <ChangePasswordForm onDone={() => setChanging(false)} />
        ) : (
          <>
            <Muted>Changing it signs you out of your other phones and browsers.</Muted>
            <Button title="Change password" icon="key-outline" variant="secondary" size="sm" onPress={() => setChanging(true)} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
          </>
        )}
      </Card>

      <Button
        title="Sign out"
        icon="log-out-outline"
        variant="secondary"
        onPress={() =>
          Alert.alert('Sign out?', 'You will stop getting notifications on this phone.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Sign out', style: 'destructive', onPress: () => void logout() },
          ])
        }
      />
      <Muted style={{ textAlign: 'center', fontSize: 12 }}>Servon Manager v{Constants.expoConfig?.version} · Powered by <Text style={{ fontWeight: '700', letterSpacing: 1.5 }}>SYSNAC</Text></Muted>
    </Screen>
  );
}
