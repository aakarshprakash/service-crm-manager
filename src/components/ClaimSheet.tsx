import { useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { api } from '@/lib/api';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { date, money } from '@/lib/format';
import type { ExpenseClaim } from '@/lib/types';
import { Text } from '@/components/Text';
import { Button, Field, Input, Muted, Segmented, Sheet } from '@/components/ui';
import { colors, radius } from '@/components/theme';

const METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank' },
  { value: 'cheque', label: 'Cheque' },
] as const;

/** "₹270 from wallet, ₹30 from collection": where the money for a claim comes from. */
export const walletSplit = (c: ExpenseClaim) => {
  const wallet = c.wallet_amount ?? 0;
  return c.amount > wallet ? `${money(wallet)} from wallet, ${money(c.amount - wallet)} from collection` : 'Paid from office wallet';
};

/** One expense claim: its bill photo, and approve or reject. */
export function ClaimSheet({ claim, onClose }: { claim: ExpenseClaim; onClose: () => void }) {
  const [action, setAction] = useState<'approve' | 'reject' | null>(null);
  const [method, setMethod] = useState<(typeof METHODS)[number]['value']>('cash');
  const [note, setNote] = useState('');
  const [zoom, setZoom] = useState(false);
  const m = useApiMutation(
    (a: 'approve' | 'reject') => api.post(`/expense-claims/${claim.id}/${a}`, a === 'approve' ? { payment_method: claim.paid_from === 'own_money' ? method : undefined, note: note || undefined } : { note }),
    { invalidate: [['expense-claims'], ['cash-summary'], ['cash-close'], ['cash-closes'], ['dashboard']], toastValidation: false, onSuccess: onClose },
  );
  const pending = claim.status === 'pending';
  const wallet = claim.wallet_amount ?? 0;
  const rest = claim.amount - wallet;
  return (
    <Sheet
      open
      onClose={onClose}
      title={`${claim.user?.name ?? 'Claim'} · ${money(claim.amount)}`}
      footer={
        pending ? (
          action ? (
            <>
              <Button title="Back" variant="secondary" onPress={() => setAction(null)} style={{ flex: 1 }} />
              <Button title={action === 'approve' ? 'Approve' : 'Reject'} variant={action === 'approve' ? 'success' : 'danger'} loading={m.isPending} disabled={action === 'reject' && !note.trim()} onPress={() => m.mutate(action)} style={{ flex: 1 }} />
            </>
          ) : (
            <>
              <Button title="Reject" variant="secondary" icon="close" onPress={() => setAction('reject')} style={{ flex: 1 }} />
              <Button title="Approve" variant="success" icon="checkmark" onPress={() => setAction('approve')} style={{ flex: 1 }} />
            </>
          )
        ) : undefined
      }
    >
      <View style={{ gap: 4 }}>
        <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text }}>
          {claim.category?.name} · {date(claim.claim_date)}
        </Text>
        {claim.job && (
          <Pressable onPress={() => { onClose(); router.push(`/job/${claim.job!.id}`); }}>
            <Text style={{ color: colors.brand }}>Job {claim.job.crm_call_id} ›</Text>
          </Pressable>
        )}
        {!!wallet && claim.status !== 'rejected' && <Text style={{ color: colors.violet, fontWeight: '600' }}>{walletSplit(claim)}</Text>}
        {claim.description ? <Text style={{ color: colors.text, marginTop: 4 }}>“{claim.description}”</Text> : null}
        {!pending && (
          <Text style={{ color: claim.status === 'rejected' ? colors.red : colors.green, marginTop: 4 }}>
            {claim.status === 'rejected' ? 'Rejected' : 'Approved'}
            {claim.decider ? ` by ${claim.decider.name}` : ''}
            {claim.decision_note ? ` – ${claim.decision_note}` : ''}
          </Text>
        )}
      </View>
      {claim.receipt_url ? (
        <Pressable onPress={() => setZoom((z) => !z)} accessibilityLabel="Receipt photo, tap to enlarge">
          <Image source={{ uri: claim.receipt_url }} style={{ width: '100%', height: zoom ? 460 : 220, borderRadius: radius.sm, backgroundColor: colors.bg }} resizeMode="contain" />
        </Pressable>
      ) : (
        <Muted>No receipt photo attached.</Muted>
      )}
      {action === 'approve' && claim.paid_from === 'own_money' && (
        <Field label="Reimbursed by" required error={fieldError(m.error, 'payment_method')}>
          <Segmented value={method} onChange={setMethod} options={METHODS.map((x) => ({ ...x }))} />
        </Field>
      )}
      {action === 'approve' && claim.paid_from === 'cash_in_hand' && (
        <Muted>
          {!wallet
            ? 'Booked as an expense and taken off what they hand over. If they spent more than they hold, the office owes them the rest.'
            : rest
              ? `Booked as an expense: ${money(wallet)} comes out of their office wallet and ${money(rest)} off what they hand over.`
              : 'Booked as an expense and paid from their office wallet. What they hand over doesn’t change.'}
        </Muted>
      )}
      {action === 'reject' && claim.paid_from === 'cash_in_hand' && (
        <Text style={{ color: colors.amber }}>
          {!wallet
            ? 'It comes off their balance: they hand over that much more, or the office owes them that much less.'
            : rest
              ? `${money(wallet)} goes back to their office wallet, and they hand over ${money(rest)} more.`
              : `${money(wallet)} goes back to their office wallet. What they hand over doesn’t change.`}
        </Text>
      )}
      {action && (
        <Field label={action === 'approve' ? 'Note (optional)' : 'Reason'} required={action === 'reject'} error={fieldError(m.error, 'note') ?? fieldError(m.error, 'claim')}>
          <Input value={note} onChangeText={setNote} multiline maxLength={300} autoFocus={action === 'reject'} />
        </Field>
      )}
    </Sheet>
  );
}
