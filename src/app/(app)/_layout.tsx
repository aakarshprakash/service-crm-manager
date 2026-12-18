import { View } from 'react-native';
import { Stack } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { ForcePasswordChange } from '@/components/ChangePassword';
import { FONT } from '@/components/Text';
import { colors } from '@/components/theme';

export default function AppLayout() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  // A temporary password from the admin must be replaced before anything else.
  if (user?.must_change_password) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top }}>
        <ForcePasswordChange />
      </View>
    );
  }
  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.navy,
        headerTitleStyle: { color: colors.text, fontFamily: FONT.bold, fontSize: 18 },
        headerShadowVisible: false,
        headerStyle: { backgroundColor: '#fff' },
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="job/[id]" options={{ title: 'Job' }} />
      <Stack.Screen name="job/new" options={{ title: 'New job' }} />
      <Stack.Screen name="job/bill/[id]" options={{ title: 'Bill job' }} />
      <Stack.Screen name="estimate/[id]" options={{ title: 'Estimate' }} />
      <Stack.Screen name="estimate/form" options={{ title: 'Estimate' }} />
      <Stack.Screen name="invoice/[id]" options={{ title: 'Invoice' }} />
      <Stack.Screen name="cash/[id]" options={{ title: 'Cash close' }} />
      <Stack.Screen name="accounts/index" options={{ title: 'Accounts' }} />
      <Stack.Screen name="accounts/dues" options={{ title: 'Customer dues' }} />
      <Stack.Screen name="accounts/received" options={{ title: 'Money received' }} />
      <Stack.Screen name="accounts/expenses" options={{ title: 'Expenses' }} />
      <Stack.Screen name="accounts/profit-loss" options={{ title: 'Profit & loss' }} />
      <Stack.Screen name="accounts/day-book" options={{ title: 'Day book' }} />
      <Stack.Screen name="accounts/technicians" options={{ title: 'Technician money' }} />
      <Stack.Screen name="accounts/technician/[id]" options={{ title: 'Technician money' }} />
      <Stack.Screen name="accounts/transfers" options={{ title: 'Cash and bank moves' }} />
      <Stack.Screen name="accounts/day-close" options={{ title: 'Close the office day' }} />
      <Stack.Screen name="hr/advances" options={{ title: 'Salary advances' }} />
      <Stack.Screen name="hr/employees" options={{ title: 'Employees' }} />
      <Stack.Screen name="hr/employee/[id]" options={{ title: 'Employee' }} />
      <Stack.Screen name="hr/payroll/index" options={{ title: 'Payroll' }} />
      <Stack.Screen name="hr/payroll/[id]" options={{ title: 'Payroll' }} />
      <Stack.Screen name="hr/payroll/slip" options={{ title: 'Payslip' }} />
      <Stack.Screen name="enquiries" options={{ title: 'Enquiries' }} />
      <Stack.Screen name="enquiry/[id]" options={{ title: 'Enquiry' }} />
      <Stack.Screen name="estimates" options={{ title: 'Estimates' }} />
      <Stack.Screen name="bill/new" options={{ title: 'Walk-in bill' }} />
      <Stack.Screen name="assets" options={{ title: 'Tools and devices' }} />
      <Stack.Screen name="customers" options={{ title: 'Customers' }} />
      <Stack.Screen name="customer/[id]" options={{ title: 'Customer' }} />
      <Stack.Screen name="stock" options={{ title: 'Stock' }} />
      <Stack.Screen name="team" options={{ title: 'Team today' }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="me" options={{ title: 'My attendance & leave' }} />
    </Stack>
  );
}
