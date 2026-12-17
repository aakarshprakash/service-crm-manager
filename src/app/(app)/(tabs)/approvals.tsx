import { useEffect, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { api, type Paginated } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApprovalCounts, useApprovalKinds, useJobRequests, type ApprovalKind } from '@/lib/approvals';
import { JobDecision } from '@/components/JobDecision';
import { fieldError, useApiMutation } from '@/lib/hooks';
import { date, money, monthName, num, relative } from '@/lib/format';
import type { CashClose, ExpenseClaim, LeaveRequest, SalaryAdvance } from '@/lib/types';
import { Text } from '@/components/Text';
import { Badge, Button, Empty, ErrorView, Field, Icon, Input, Loading, Muted, Segmented, Sheet } from '@/components/ui';
import { Chip } from '@/components/pickers';
import { ClaimSheet, walletSplit } from '@/components/ClaimSheet';
import { AdvanceSheet, type AdvanceStep } from '@/components/AdvanceSheet';
import { colors, radius, shadow } from '@/components/theme';

const TITLE: Record<ApprovalKind, string> = { jobs: 'Jobs', claims: 'Expenses', leave: 'Leave', advances: 'Advances', cash: 'Cash' };
const HEADING: Record<ApprovalKind, string> = { jobs: 'Job requests', claims: 'Expense claims', leave: 'Leave requests', advances: 'Salary advances', cash: 'Cash closes' };

export default function Approvals() {
  const kinds = useApprovalKinds();
  const counts = useApprovalCounts();
  const p = useLocalSearchParams<{ tab?: string; at?: string }>();
  const [kind, setKind] = useState<ApprovalKind>(kinds[0] ?? 'claims');
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (p.tab && kinds.includes(p.tab as ApprovalKind)) setKind(p.tab as ApprovalKind);
  }, [p.tab, p.at, kinds.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!kinds.length) return <Empty icon="lock-closed-outline" title="Nothing to approve" message="Your role doesn’t approve job requests, expenses, leave, advances or cash." />;

  return (
    <View style={{ flex: 1 }}>
      <View style={{ backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: colors.border, padding: 12, paddingBottom: 6, gap: 8 }}>
        {kinds.length > 1 ? (
          <Segmented value={kind} onChange={setKind} columns={kinds.length > 4 ? 3 : undefined} options={kinds.map((k) => ({ value: k, label: TITLE[k], count: counts[k] || undefined }))} />
        ) : (
          <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, paddingHorizontal: 4 }}>{HEADING[kind]}</Text>
        )}
        {kind !== 'jobs' && (
        <View style={{ flexDirection: 'row', gap: 6, paddingBottom: 4 }}>
          <Chip label="Waiting" on={!done} onPress={() => setDone(false)} count={counts[kind]} />
          <Chip label="Decided" on={done} onPress={() => setDone(true)} />
        </View>
        )}
      </View>
      {kind === 'jobs' && <JobRequests />}
      {kind === 'claims' && <Claims done={done} />}
      {kind === 'leave' && <Leave done={done} />}
      {kind === 'advances' && <Advances done={done} />}
      {kind === 'cash' && <Cash done={done} />}
    </View>
  );
}

function usePaged<T>(key: string, path: string, params: Record<string, string>) {
  return useInfiniteQuery({
    queryKey: [key, params],
    queryFn: ({ pageParam }) => api.get<Paginated<T>>(path, { ...params, page: pageParam, per_page: 20 }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined),
  });
}

function List<T extends { id: number }>({ q, render, empty }: { q: ReturnType<typeof usePaged<T>>; render: (item: T) => React.ReactElement; empty: string }) {
  if (q.isLoading) return <Loading />;
  const rows = q.data?.pages.flatMap((pg) => pg.data) ?? [];
  if (q.error && !rows.length) return <ErrorView error={q.error} onRetry={q.refetch} />;
  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => String(r.id)}
      contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}
      renderItem={({ item }) => render(item)}
      onEndReachedThreshold={0.4}
      onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={q.refetch} colors={[colors.brand]} />}
      ListEmptyComponent={<Empty icon="checkmark-done-circle-outline" title={empty} />}
    />
  );
}

function Item({ children, onPress }: { children: React.ReactNode; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 6, ...shadow }, pressed && { opacity: 0.85 }]}>
      {children}
    </Pressable>
  );
}

/* ---------------- Job requests (cancel / resume) ---------------- */

function JobRequests() {
  const q = useJobRequests();
  if (q.isLoading) return <Loading />;
  if (q.error && !q.data) return <ErrorView error={q.error} onRetry={q.refetch} />;
  return (
    <FlatList
      data={q.data ?? []}
      keyExtractor={(j) => String(j.id)}
      contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={q.refetch} colors={[colors.brand]} />}
      ListEmptyComponent={<Empty icon="checkmark-done-circle-outline" title="No job requests waiting" message="Technicians’ requests to cancel a job or go back to a pending one show up here." />}
      renderItem={({ item: j }) => (
        <Item onPress={() => router.push(`/job/${j.id}`)}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontWeight: '700', color: colors.text }}>{j.crm_call_id}</Text>
            <Badge text={j.status} />
            <View style={{ flex: 1 }} />
            <Icon name="chevron-forward" size={16} color={colors.faint} />
          </View>
          <Muted>
            {j.customer?.name ?? 'Customer'}{j.technician ? ` · ${j.technician.name}` : ''}
          </Muted>
          <JobDecision job={j} />
        </Item>
      )}
    />
  );
}

/* ---------------- Expense claims ---------------- */

function Claims({ done }: { done: boolean }) {
  const q = usePaged<ExpenseClaim>('expense-claims', '/expense-claims', { status: done ? 'approved,rejected' : 'pending' });
  const [open, setOpen] = useState<ExpenseClaim | null>(null);
  return (
    <>
      <List
        q={q}
        empty={done ? 'No decided claims yet' : 'No expense claims waiting'}
        render={(c) => (
          <Item onPress={() => setOpen(c)}>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              {c.receipt_url ? (
                <Image source={{ uri: c.receipt_url }} style={{ width: 52, height: 52, borderRadius: 8, backgroundColor: colors.border }} />
              ) : (
                <View style={{ width: 52, height: 52, borderRadius: 8, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="receipt-outline" color={colors.faint} />
                </View>
              )}
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ fontWeight: '700', color: colors.text, flex: 1 }} numberOfLines={1}>
                    {c.user?.name}
                  </Text>
                  <Text style={{ fontWeight: '800', color: colors.text }}>{money(c.amount)}</Text>
                </View>
                <Text style={{ color: colors.text }} numberOfLines={1}>
                  {c.category?.name}
                  {c.job ? ` · ${c.job.crm_call_id}` : ''}
                </Text>
                {!!c.wallet_amount && c.status !== 'rejected' && <Text style={{ color: colors.violet, fontSize: 12, fontWeight: '600' }}>{walletSplit(c)}</Text>}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Muted style={{ fontSize: 12, flex: 1 }}>
                    {date(c.claim_date)}
                  </Muted>
                  {c.status !== 'pending' && <Badge text={c.status} />}
                </View>
              </View>
            </View>
          </Item>
        )}
      />
      {open && <ClaimSheet claim={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/* ---------------- Leave ---------------- */

function Leave({ done }: { done: boolean }) {
  const { user } = useAuth();
  const q = usePaged<LeaveRequest>('hr-leave', '/hr/leave-requests', { status: done ? 'approved,rejected,cancelled' : 'pending' });
  const [deciding, setDeciding] = useState<{ leave: LeaveRequest; status: 'approved' | 'rejected' } | null>(null);
  return (
    <>
      <List
        q={q}
        empty={done ? 'No decided leave yet' : 'No leave requests waiting'}
        render={(l) => (
          <Item>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Text style={{ fontWeight: '700', color: colors.text, flex: 1 }}>{l.user?.name}</Text>
              {l.status === 'pending' ? <Muted style={{ fontSize: 12 }}>{relative(l.created_at)}</Muted> : <Badge text={l.status} />}
            </View>
            <Text style={{ color: colors.text }}>
              {l.type?.name} · <Text style={{ fontWeight: '700' }}>{num(l.days)}</Text> day{l.days === 1 ? '' : 's'}
              {l.half_day ? ' (half day)' : ''}
            </Text>
            <Muted>
              {date(l.from_date)}
              {l.to_date !== l.from_date ? ` → ${date(l.to_date)}` : ''}
            </Muted>
            {l.reason ? <Text style={{ color: '#334155' }}>“{l.reason}”</Text> : null}
            {l.decision_note ? <Muted>Note: {l.decision_note}</Muted> : null}
            {l.status === 'pending' && l.user_id !== user?.id && (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                <Button title="Reject" variant="secondary" size="sm" icon="close" style={{ flex: 1 }} onPress={() => setDeciding({ leave: l, status: 'rejected' })} />
                <Button title="Approve" variant="success" size="sm" icon="checkmark" style={{ flex: 1 }} onPress={() => setDeciding({ leave: l, status: 'approved' })} />
              </View>
            )}
            {l.status === 'pending' && l.user_id === user?.id && <Muted style={{ fontSize: 12 }}>Your own request – another approver decides it.</Muted>}
          </Item>
        )}
      />
      {deciding && <LeaveSheet {...deciding} onClose={() => setDeciding(null)} />}
    </>
  );
}

function LeaveSheet({ leave, status, onClose }: { leave: LeaveRequest; status: 'approved' | 'rejected'; onClose: () => void }) {
  const [note, setNote] = useState('');
  const approve = status === 'approved';
  const m = useApiMutation(() => api.patch(`/hr/leave-requests/${leave.id}`, { status, note: note || null }), { invalidate: [['hr-leave']], toastValidation: false, onSuccess: onClose });
  return (
    <Sheet
      open
      onClose={onClose}
      title={`${approve ? 'Approve' : 'Reject'} ${leave.user?.name?.split(' ')[0]}’s leave?`}
      footer={<Button title={approve ? 'Approve' : 'Reject'} variant={approve ? 'success' : 'danger'} loading={m.isPending} disabled={!approve && !note.trim()} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}
    >
      <Muted>
        {leave.type?.name}, {num(leave.days)} day(s) from {date(leave.from_date)}. They are notified on their phone.
      </Muted>
      <Field label={approve ? 'Note (optional)' : 'Reason'} required={!approve} error={fieldError(m.error, 'note') ?? fieldError(m.error, 'status')}>
        <Input value={note} onChangeText={setNote} multiline maxLength={500} />
      </Field>
    </Sheet>
  );
}

/* ---------------- Salary advances ---------------- */

const ADVANCE: Record<SalaryAdvance['status'], { text: string; tone: string }> = {
  requested: { text: 'Request', tone: 'pending' },
  approved: { text: 'To pay out', tone: 'verified' },
  paid: { text: 'Being taken back', tone: 'open' },
  closed: { text: 'Settled', tone: 'completed' },
  rejected: { text: 'Rejected', tone: 'rejected' },
  cancelled: { text: 'Cancelled', tone: 'cancelled' },
};

function Advances({ done }: { done: boolean }) {
  const { user } = useAuth();
  const q = usePaged<SalaryAdvance>('salary-advances', '/hr/salary-advances', { status: done ? 'paid,closed,rejected' : 'requested,approved' });
  const [open, setOpen] = useState<{ advance: SalaryAdvance; step: AdvanceStep } | null>(null);
  return (
    <>
      <List
        q={q}
        empty={done ? 'No decided advances yet' : 'No salary advances waiting'}
        render={(a) => {
          const own = a.user_id === user?.id && user?.role !== 'admin';
          return (
            <Item>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text style={{ fontWeight: '700', color: colors.text, flex: 1 }}>{a.user?.name}</Text>
                <Text style={{ fontWeight: '800', color: colors.text }}>{money(a.amount || a.requested_amount)}</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Muted style={{ fontSize: 12, flex: 1 }}>
                  {relative(a.created_at)}
                  {a.monthly_salary ? ` · salary ${money(a.monthly_salary)}` : ''}
                </Muted>
                <Badge raw text={ADVANCE[a.status].text} tone={ADVANCE[a.status].tone} />
              </View>
              {!!a.reason && <Text style={{ color: '#334155' }}>“{a.reason}”</Text>}
              {a.amount > 0 && a.amount !== a.requested_amount && <Muted style={{ fontSize: 13 }}>Asked for {money(a.requested_amount)}</Muted>}
              {a.status === 'requested' ? (
                <Muted style={{ fontSize: 13 }}>Wants to pay it back over {a.months === 1 ? '1 salary' : `${a.months} salaries`}</Muted>
              ) : (
                a.status !== 'rejected' && !!a.recover_from && (
                  <Muted style={{ fontSize: 13 }}>
                    {money(a.monthly_amount)} a month from {monthName(a.recover_from)}
                    {a.status === 'paid' ? ` · ${money(a.outstanding)} left` : ''}
                  </Muted>
                )
              )}
              {!!a.decision_note && <Muted>Note: {a.decision_note}</Muted>}
              {(a.status === 'requested' || a.status === 'approved') &&
                (own ? (
                  <Muted style={{ fontSize: 12 }}>This is your own – someone else decides it.</Muted>
                ) : (
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                    <Button title={a.status === 'approved' ? 'Cancel advance' : 'Reject'} variant="secondary" size="sm" icon="close" style={{ flex: 1 }} onPress={() => setOpen({ advance: a, step: 'reject' })} />
                    {a.status === 'requested' ? (
                      <Button title="Approve" variant="success" size="sm" icon="checkmark" style={{ flex: 1 }} onPress={() => setOpen({ advance: a, step: 'approve' })} />
                    ) : (
                      <Button title="Record payment" size="sm" icon="cash-outline" style={{ flex: 1 }} onPress={() => setOpen({ advance: a, step: 'pay' })} />
                    )}
                  </View>
                ))}
            </Item>
          );
        }}
      />
      {open && <AdvanceSheet {...open} onClose={() => setOpen(null)} />}
    </>
  );
}

/* ---------------- Cash close ---------------- */

function Cash({ done }: { done: boolean }) {
  const q = usePaged<CashClose>('cash-closes', '/accounts/cash-close', { status: done ? 'verified,closed' : 'submitted' });
  return (
    <List
      q={q}
      empty={done ? 'No verified closes yet' : 'No cash closes to verify'}
      render={(c) => {
        // Below zero the office owes them, so there is nothing to hand over: that is not a difference.
        const due = Math.max(0, c.expected_in_hand);
        const mismatch = c.amount_confirmed !== due;
        return (
          <Item onPress={() => router.push(`/cash/${c.id}`)}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Text style={{ fontWeight: '700', color: colors.text, flex: 1 }}>{c.technician?.name}</Text>
              <Text style={{ fontWeight: '800', color: colors.text }}>{money(c.amount_confirmed)}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Muted style={{ flex: 1 }}>
                {date(c.close_date)} · {c.expected_in_hand < 0 ? `office owes ${money(-c.expected_in_hand)}` : `expected ${money(due)}`}
              </Muted>
              {c.status !== 'submitted' && <Badge text={c.status} />}
            </View>
            {mismatch && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="warning-outline" size={16} color={colors.amber} />
                <Text style={{ color: colors.amber, fontSize: 13, fontWeight: '600' }}>
                  {c.amount_confirmed < due ? 'Short' : 'Extra'} by {money(Math.abs(c.amount_confirmed - due))}
                </Text>
              </View>
            )}
          </Item>
        );
      }}
    />
  );
}
