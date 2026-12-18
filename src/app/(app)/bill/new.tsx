import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { BillForm } from '@/components/billing/BillForm';
import { CustomerPicker, type PickedCustomer } from '@/components/CustomerSheets';

/** Walk-in bill: someone at the counter, or a customer opened with ?customer=ID&name=&phone=. */
export default function WalkInBill() {
  const p = useLocalSearchParams<{ customer?: string; name?: string; phone?: string }>();
  const [customer, setCustomer] = useState<PickedCustomer | null>(p.customer ? { id: Number(p.customer), name: p.name ?? '', phone: p.phone ?? '' } : null);
  const [picking, setPicking] = useState(!customer);
  return (
    <>
      {customer && <BillForm customer={customer} onChangeCustomer={() => setPicking(true)} />}
      {picking && (
        <CustomerPicker
          typed
          title="Who is the bill for?"
          onClose={() => (customer ? setPicking(false) : router.back())}
          onPick={(c) => {
            setCustomer(c);
            setPicking(false);
          }}
        />
      )}
    </>
  );
}
