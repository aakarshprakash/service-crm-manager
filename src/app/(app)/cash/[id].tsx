import { useState, type ReactNode } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api, type Envelope } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { date, dateTime, METHOD_LABEL, money, toMajor, toMinor, today } from '@/lib/format';
import type { CashClose, CashPayment, CashSummary, ExpenseClaim, WalletDay } from '@/lib/types';
import { Text } from '@/components/Text';
import { Badge, Button, Card, ErrorView, Field, Icon, Input, Loading, Muted, Row, Screen, Segmented, Sheet } from '@/components/ui';
import { ClaimSheet } from '@/components/ClaimSheet';
import { CountCash } from '@/components/CountCash';
import { colors, radius } from '@/components/theme';

const difference = (diff: number) => `${money(Math.abs(diff))} ${diff < 0 ? 'short' : 'extra'}`;

/** Checking one hand-over: what to take from the technician, what it is made of, and counting it in. */
export default function CashCloseDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { can } = useAuth();
  const q = useQuery({ queryKey: ['cash-close', id], queryFn: () => api.get<Envelope<{ close: CashClose; payments: CashPayment[]; wallet?: WalletDay | null }>>(`/accounts/cash-close/${id}`).then((r) => r.data) });
  const c = q.data?.close;
  const day = c?.close_date.slice(0, 10);
  const summary = useQuery({
    queryKey: ['cash-summary', c?.technician_id, day],
    queryFn: () => api.get<Envelope<CashSummary>>('/accounts/cash-summary', { technician_id: c!.technician_id, date: day }).then((r) => r.data),
    enabled: !!c,
  });
  const [dialog, setDialog] = useState<'count' | 'deposit' | null>(null);
  const [claim, setClaim] = useState<ExpenseClaim | null>(null);
  if (q.isLoading) return <Loading />;
  if (!c) return <ErrorView error={q.error} onRetry={q.refetch} />;

  const name = c.technician?.name ?? 'the technician';
  const first = name.split(' ')[0];
  const due = Math.max(0, c.expected_in_hand);
  const owes = c.expected_in_hand < 0;
  const s = summary.data;
  const claims = s?.expense_claims ?? [];
  const pending = claims.filter((x) => x.status === 'pending');
  const pendingTotal = pending.reduce((n, x) => n + x.amount, 0);
  const verifier = can('cash.verify');
  // Nothing to show on a day before the wallet existed, or after it was emptied.
  const walletDay = q.data?.wallet;
  const w = walletDay && (walletDay.rows.length || walletDay.opening || walletDay.closing || walletDay.held) ? walletDay : null;
  const openClaim = (x: (typeof claims)[number]) =>
    setClaim({
      id: x.id, user_id: c.technician_id, claim_date: x.claim_date, amount: x.claim_amount ?? x.amount, wallet_amount: x.wallet_amount, paid_from: 'cash_in_hand',
      description: x.description, receipt_url: x.receipt_url ?? null, status: x.status, decision_note: null, cash_close_id: c.id, created_at: x.claim_date,
      user: c.technician, category: x.category ? { id: 0, name: x.category } : null, job: x.job_id && x.call_id ? { id: x.job_id, crm_call_id: x.call_id } : null,
    });

  return (
    <>
      <Stack.Screen options={{ title: `${first} · ${date(c.close_date)}` }} />
      <Screen refreshing={q.isRefetching} onRefresh={() => { q.refetch(); summary.refetch(); }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Badge text={c.status} />
          <Muted style={{ flex: 1 }}>
            Handed over {dateTime(c.submitted_at)}
            {c.force_closed ? ' by admin' : ''}
          </Muted>
          {c.technician?.phone && <Button title="Call" icon="call-outline" variant="ghost" size="sm" onPress={() => Linking.openURL(`tel:${c.technician?.phone}`)} />}
        </View>

        <Card padded={false}>
          <View style={{ padding: 18, gap: 2, backgroundColor: owes && !pending.length ? colors.amberSoft : colors.brandSoft, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md }}>
            <Text style={{ color: colors.muted }}>{owes ? `Office owes ${name}` : `Take from ${name}`}</Text>
            {pending.length ? (
              <Text style={{ fontSize: 18, fontWeight: '700', color: colors.amber }}>Decide {pending.length === 1 ? 'the expense' : `${pending.length} expenses`} below first</Text>
            ) : (
              <Text style={{ fontSize: 32, fontWeight: '800', color: owes ? colors.amber : colors.text, fontVariant: ['tabular-nums'] }}>{money(Math.abs(c.expected_in_hand))}</Text>
            )}
          </View>
          <View style={{ padding: 16 }}>
            {!!c.opening_balance && <Row k="Carried from before" v={money(c.opening_balance)} />}
            <Row k="Cash collected" v={money(c.total_cash_collected)} />
            {!!c.total_cheque_collected && <Row k="Cheques collected" v={money(c.total_cheque_collected)} />}
            {!!c.total_advances && <Row k="Paid by the office" v={money(c.total_advances)} />}
            {!!c.total_expenses && <Row k="Expenses" v={`− ${money(c.total_expenses)}`} vStyle={{ color: colors.red }} />}
            {!!pendingTotal && <Muted style={{ fontSize: 12 }}>{money(pendingTotal)} of the expenses is waiting for approval.</Muted>}
            {!!c.total_digital_collected && <Muted style={{ marginTop: 6, fontSize: 12 }}>UPI and bank {money(c.total_digital_collected)}: already with the company, not handed over.</Muted>}
          </View>
        </Card>

        <Card>
          <Step done warn={c.amount_confirmed !== due} title={`${first} counted ${money(c.amount_confirmed)}`} note={c.amount_confirmed === due ? 'Same as the amount to take' : difference(c.amount_confirmed - due)} quote={c.technician_remarks} />
          <Step
            done={!!c.verified_at}
            warn={!!c.discrepancy_amount}
            title={c.verified_at ? `Office counted ${money(c.amount_verified)}` : 'Office count'}
            note={c.verified_at ? [c.discrepancy_amount ? difference(c.discrepancy_amount) : null, c.verifier?.name, dateTime(c.verified_at)].filter(Boolean).join(' · ') : 'Not counted yet'}
            quote={c.discrepancy_remarks}
          />
          <Step
            done={!!c.verified_at && c.closing_balance <= 0}
            warn={!!c.verified_at && c.closing_balance < 0}
            title={c.verified_at && c.closing_balance < 0 ? `Office owes ${first} ${money(-c.closing_balance)}` : c.total_deposited > 0 ? `Taken in ${money(c.total_deposited)}` : 'Cash taken in'}
            note={
              c.closing_balance > 0
                ? c.is_latest === false && c.latest_close_date
                  ? `${money(c.closing_balance)} went on to the hand-over of ${date(c.latest_close_date)}`
                  : `${money(c.closing_balance)} is still with ${first}`
                : c.verified_at ? 'Nothing left to take' : 'After the count'
            }
          />
          {verifier && c.status === 'submitted' && (
            <Button title={pending.length ? 'Decide the expenses first' : owes && !c.amount_confirmed ? 'Settle' : 'Count & take cash'} icon="cash-outline" size="lg" disabled={!!pending.length || summary.isLoading} onPress={() => setDialog('count')} />
          )}
          {verifier && c.status === 'verified' && c.closing_balance > 0 && c.is_latest !== false && (
            <Button title="Take the cash now" icon="business-outline" variant="secondary" onPress={() => setDialog('deposit')} />
          )}
        </Card>

        {!!s?.after_close && (
          <View style={{ flexDirection: 'row', gap: 10, padding: 14, borderRadius: radius.md, backgroundColor: colors.brandSoft }}>
            <Icon name="information-circle-outline" color={colors.brand} />
            <Text style={{ flex: 1, color: colors.text }}>{first} collected another {money(s.after_close)} after handing over. It comes with the next hand-over.</Text>
          </View>
        )}

        {(!!claims.length || !!s?.office_expenses?.length) && (
          <Card title={`Expenses (${claims.length + (s?.office_expenses?.length ?? 0)})`} padded={false}>
            {[...pending, ...claims.filter((x) => x.status !== 'pending')].map((x, i) => (
              <Line
                key={x.id}
                first={!i}
                title={x.category ?? 'Expense'}
                detail={[date(x.claim_date), x.call_id, x.receipt_url ? 'Bill photo' : 'No bill photo'].filter(Boolean).join(' · ')}
                amount={x.amount}
                badge={<Badge text={x.status} />}
                onPress={x.status === 'pending' && !can('expenses.manage') ? undefined : () => openClaim(x)}
              />
            ))}
            {s?.office_expenses?.map((e, i) => <Line key={`o${e.id}`} first={!i && !claims.length} title={e.category ?? 'Expense'} detail={[date(e.expense_date), 'Entered by the office', e.description].filter(Boolean).join(' · ')} amount={e.amount} />)}
          </Card>
        )}

        {w && (
          <Card title="Office wallet">
            <Muted style={{ fontSize: 12, marginBottom: 6 }}>For expenses only. Not part of this hand-over.</Muted>
            <Row k="At the start of the day" v={money(w.opening)} />
            {!!w.added && <Row k="Added by the office" v={money(w.added)} />}
            {!!w.returned && <Row k="Given back" v={`− ${money(w.returned)}`} />}
            {!!w.spent && <Row k="Spent on expenses" v={`− ${money(w.spent)}`} />}
            <Row k="At the end of the day" v={money(w.closing)} strong />
            {!!w.held && <Row k="Held for approval" v={money(w.held)} vStyle={{ color: colors.amber }} />}
            {w.rows.filter((r) => r.type === 'expense').map((r) => (
              <Muted key={r.key} style={{ marginTop: 4, fontSize: 12 }}>
                {r.category ?? 'Expense'}
                {r.call_id ? ` · ${r.call_id}` : ''}: {money(r.amount)}
                {r.claim_amount !== r.amount ? ` of ${money(r.claim_amount ?? 0)}` : ''}
                {r.status === 'pending' ? ' · waiting for approval' : ''}
              </Muted>
            ))}
          </Card>
        )}

        <Card title={`Collections (${q.data!.payments.length})`} padded={false}>
          {q.data!.payments.length ? (
            q.data!.payments.map((p, i) => (
              <Line key={p.id} first={!i} title={p.customer ?? '–'} detail={[METHOD_LABEL[p.method] ?? p.method, p.receipt_number, p.call_id].filter(Boolean).join(' · ')} amount={p.amount} onPress={p.job_id ? () => router.push(`/job/${p.job_id}`) : undefined} />
            ))
          ) : (
            <Muted style={{ padding: 16 }}>No collections, only money carried from before.</Muted>
          )}
        </Card>

        {!!c.deposits?.length && (
          <Card title="Cash taken in" padded={false}>
            {c.deposits.map((d, i) => <Line key={d.id} first={!i} title={d.deposited_to === 'bank' ? 'Bank' : 'Office cash'} detail={[date(d.deposit_date), d.reference_no].filter(Boolean).join(' · ')} amount={d.amount} />)}
          </Card>
        )}
      </Screen>

      {dialog === 'count' && <CountSheet close={c} onClose={() => setDialog(null)} />}
      {dialog === 'deposit' && <DepositSheet close={c} onClose={() => setDialog(null)} />}
      {claim && <ClaimSheet claim={claim} onClose={() => setClaim(null)} />}
    </>
  );
}

function Step({ done, warn, title, note, quote }: { done: boolean; warn?: boolean; title: string; note: string; quote?: string | null }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 6 }}>
      <Icon name={warn ? 'alert-circle' : done ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={warn ? colors.amber : done ? colors.green : colors.faint} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '600', color: done || warn ? colors.text : colors.muted }}>{title}</Text>
        <Muted style={warn ? { color: colors.amber, fontWeight: '600' } : undefined}>{note}</Muted>
        {quote ? <Text style={{ color: colors.text, marginTop: 2 }}>“{quote}”</Text> : null}
      </View>
    </View>
  );
}

function Line({ first, title, detail, amount, badge, onPress }: { first: boolean; title: string; detail: string; amount: number; badge?: ReactNode; onPress?: () => void }) {
  return (
    <Pressable disabled={!onPress} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 11, borderTopWidth: first ? 0 : 1, borderTopColor: colors.border }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.text, fontWeight: '600' }} numberOfLines={1}>{title}</Text>
        <Muted style={{ fontSize: 12 }}>{detail}</Muted>
      </View>
      {badge}
      <Text style={{ fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] }}>{money(amount)}</Text>
      {onPress && <Icon name="chevron-forward" size={16} color={colors.faint} />}
    </Pressable>
  );
}

const refresh = (c: CashClose) => [['cash-close', String(c.id)], ['cash-closes'], ['cash-summary'], ['dashboard']];

type Where = 'office' | 'bank' | 'keep';
type Settle = 'cash' | 'upi' | 'carry';

/** Count what they hand over and say where the cash is now, in one go. */
function CountSheet({ close, onClose }: { close: CashClose; onClose: () => void }) {
  const { can } = useAuth();
  const name = close.technician?.name ?? 'the technician';
  // A later hand-over already carries this day's cash: it is taken in there, only the count is saved here.
  const later = close.is_latest === false && !!close.latest_close_date;
  const due = Math.max(0, close.expected_in_hand);
  const owed = later ? 0 : Math.max(0, -close.expected_in_hand);
  const [amount, setAmount] = useState(toMajor(close.amount_confirmed) || '0');
  const [remarks, setRemarks] = useState('');
  const [where, setWhere] = useState<Where>(later ? 'keep' : 'office');
  const [settle, setSettle] = useState<Settle>(can('expenses.manage') ? 'cash' : 'carry');
  const [reference, setReference] = useState('');
  const [counting, setCounting] = useState(false);
  const diff = toMinor(amount) - due;
  const needsRef = owed ? settle === 'upi' : where === 'bank';
  const m = useApiMutation(
    async () => {
      const left = (await api.patch<Envelope<CashClose>>(`/accounts/cash-close/${close.id}/verify`, { amount_verified: toMinor(amount), discrepancy_remarks: remarks.trim() || null })).data.closing_balance;
      // The count is saved by now. If the next step fails, say so instead of showing the whole thing as failed.
      try {
        if (left < 0 && !later && settle !== 'carry') {
          await api.post('/accounts/advances', { technician_id: close.technician_id, cash_close_id: close.id, amount: -left, given_on: today(), method: settle, reference_no: settle === 'upi' ? reference.trim() : null, note: `Settled what the office owed for ${date(close.close_date)}` });
          return { message: `Checked. Paid ${name} ${money(-left)}.` };
        }
        if (left > 0 && where !== 'keep') {
          await api.post(`/accounts/cash-close/${close.id}/deposit`, { amount: left, deposited_to: where, reference_no: where === 'bank' ? reference.trim() : null, deposit_date: today() });
          return { message: where === 'office' ? `Checked. ${money(left)} is now in the office cash.` : `Checked. ${money(left)} recorded as paid into the bank.` };
        }
      } catch (e) {
        return { message: `The count is saved, but the cash wasn’t: ${e instanceof Error ? e.message : 'try again'}` };
      }
      return { message: 'Hand-over checked.' };
    },
    { invalidate: refresh(close), toastValidation: false, onSuccess: onClose },
  );
  const title = owed ? (settle === 'carry' ? 'Save and carry forward' : `Save and pay ${money(owed)}`) : where === 'keep' ? 'Save the count' : 'Save and take the cash';

  return (
    <>
      <Sheet
        open={!counting}
        onClose={onClose}
        title={`Cash from ${name}`}
        footer={<Button title={title} size="lg" loading={m.isPending} disabled={(diff !== 0 && !remarks.trim()) || (needsRef && !reference.trim())} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}
      >
        <Field label="How much did you count? (₹)" required error={fieldError(m.error, 'amount_verified')} hint={`Should be ${money(due)}`}>
          <Input value={amount} onChangeText={(v) => setAmount(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" selectTextOnFocus style={{ fontSize: 22, fontWeight: '700' }} />
        </Field>
        <Button title="Count by notes" icon="calculator-outline" variant="secondary" size="sm" onPress={() => setCounting(true)} />
        {diff !== 0 && (
          <>
            <Text style={{ padding: 10, borderRadius: radius.sm, backgroundColor: diff < 0 ? colors.redSoft : colors.amberSoft, color: diff < 0 ? colors.red : colors.amber }}>
              {difference(diff)}. Count again. If it is still different, say why.
            </Text>
            <Field label="Why is it different?" required error={fieldError(m.error, 'discrepancy_remarks')}>
              <Input value={remarks} onChangeText={setRemarks} multiline maxLength={500} />
            </Field>
          </>
        )}
        {later ? (
          <Muted>This day’s cash is part of the hand-over of {date(close.latest_close_date!)}. Save the count here and take the cash in with that one.</Muted>
        ) : owed ? (
          can('expenses.manage') ? (
            <Field label={`The office owes ${name} ${money(owed)}`}>
              <Segmented value={settle} onChange={setSettle} options={[{ value: 'cash', label: 'Pay cash' }, { value: 'upi', label: 'Pay by UPI' }, { value: 'carry', label: 'Next time' }]} />
            </Field>
          ) : (
            <Muted>The office owes {name} {money(owed)}. It goes on the next hand-over.</Muted>
          )
        ) : (
          <Field label="Where is the cash now?">
            <Segmented value={where} onChange={setWhere} options={[{ value: 'office', label: 'Office' }, { value: 'bank', label: 'Bank' }, { value: 'keep', label: 'With them' }]} />
          </Field>
        )}
        {needsRef && (
          <Field label={owed ? 'UPI reference' : 'Bank slip number'} required error={fieldError(m.error, 'reference_no')}>
            <Input value={reference} onChangeText={setReference} autoCapitalize="characters" maxLength={100} />
          </Field>
        )}
      </Sheet>
      <CountCash open={counting} onClose={() => setCounting(false)} cheques={close.total_cheque_collected} onUse={(total) => setAmount(toMajor(total))} />
    </>
  );
}

function DepositSheet({ close, onClose }: { close: CashClose; onClose: () => void }) {
  const [form, setForm] = useState({ amount: toMajor(close.closing_balance), deposited_to: 'office' as 'bank' | 'office', reference_no: '', remarks: '' });
  const m = useApiMutation(() => api.post(`/accounts/cash-close/${close.id}/deposit`, { ...form, amount: toMinor(form.amount), reference_no: form.reference_no || null, deposit_date: today() }), { invalidate: refresh(close), toastValidation: false, onSuccess: onClose });
  const tooMuch = toMinor(form.amount) > close.closing_balance;
  return (
    <Sheet open onClose={onClose} title="Take the cash" footer={<Button title="Save" loading={m.isPending} disabled={toMinor(form.amount) <= 0 || tooMuch || (form.deposited_to === 'bank' && !form.reference_no.trim())} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Muted>
        Cash still with {close.technician?.name}: {money(close.closing_balance)}
      </Muted>
      <Field label="Where is it now?">
        <Segmented value={form.deposited_to} onChange={(v) => setForm({ ...form, deposited_to: v })} options={[{ value: 'office', label: 'Office cash', icon: 'home-outline' }, { value: 'bank', label: 'Bank', icon: 'business-outline' }]} />
      </Field>
      <Field label="Amount (₹)" required error={tooMuch ? `They hold ${money(close.closing_balance)}` : fieldError(m.error, 'amount')}>
        <Input value={form.amount} onChangeText={(v) => setForm({ ...form, amount: v.replace(/[^\d.]/g, '') })} keyboardType="decimal-pad" />
      </Field>
      {form.deposited_to === 'bank' && (
        <Field label="Bank slip number" required error={fieldError(m.error, 'reference_no')}>
          <Input value={form.reference_no} onChangeText={(v) => setForm({ ...form, reference_no: v })} autoCapitalize="characters" />
        </Field>
      )}
      <Field label="Remarks" error={fieldError(m.error, 'deposit_date')}>
        <Input value={form.remarks} onChangeText={(v) => setForm({ ...form, remarks: v })} />
      </Field>
    </Sheet>
  );
}
