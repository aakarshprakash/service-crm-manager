import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api, type Envelope, type Paginated } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useDebounced, useLookups, useStaffOptions } from '@/lib/hooks';
import type { Job, JobStatus } from '@/lib/types';
import { JobCard } from '@/components/JobCard';
import { JobsCalendar } from '@/components/job/JobsCalendar';
import { JobFilters, activeFilterCount, emptyFilters, filterParams, type Filters } from '@/components/job/JobFilters';
import { Chip } from '@/components/pickers';
import { Empty, ErrorView, Icon, Input, Loading } from '@/components/ui';
import { Text } from '@/components/Text';
import { colors } from '@/components/theme';

type Quick = 'high' | 'aged' | 'no_location' | 'feedback_pending' | 'part_to_order';
type View_ = 'active' | 'all' | 'today' | 'overdue' | 'unassigned' | JobStatus | `quick:${Quick}`;

const STATUSES: { value: JobStatus; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'pending', label: 'Pending' },
  { value: 'part_pending', label: 'Part pending' },
  { value: 'cancel_requested', label: 'Cancel requests' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

function params(view: View_): Record<string, string> {
  if (view.startsWith('quick:')) return { quick: view.slice(6) };
  switch (view) {
    case 'active':
      return { status: 'open,in_progress,pending,part_pending,cancel_requested', sort: 'priority' };
    case 'all':
      return {};
    case 'today':
      return { today: '1', sort: 'scheduled' };
    case 'overdue':
      return { overdue: '1', sort: 'scheduled' };
    case 'unassigned':
      return { technician_id: 'unassigned', status: 'open,pending', sort: 'oldest' };
    default:
      return { status: view };
  }
}

const VIEW_VALUES = ['active', 'all', 'today', 'overdue', 'unassigned', ...STATUSES.map((s) => s.value)];

export default function Jobs() {
  const { can } = useAuth();
  const p = useLocalSearchParams<{ status?: string; at?: string }>();
  const lookups = useLookups();
  const techs = useStaffOptions('technician');
  const [view, setView] = useState<View_>('active');
  const [mode, setMode] = useState<'list' | 'calendar'>('list');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [filtering, setFiltering] = useState(false);
  const q = useDebounced(search.trim(), 350);

  // Dashboard tiles open this tab with a filter.
  useEffect(() => {
    if (p.status && VIEW_VALUES.includes(p.status)) {
      setView(p.status as View_);
      setMode('list');
    }
  }, [p.status, p.at]);

  const panel = useMemo(() => filterParams(filters), [filters]);
  const viewParams = params(view);
  // A sort chosen in Filters wins over the view's own order; a technician chosen there wins too, except on Unassigned.
  const filter = useMemo(
    () => ({ ...viewParams, ...panel, ...(view === 'unassigned' ? { technician_id: 'unassigned' } : {}), ...(filters.sort ? { sort: filters.sort } : {}), search: q || undefined }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view, panel, filters.sort, q],
  );
  const list = useInfiniteQuery({
    queryKey: ['jobs', filter],
    queryFn: ({ pageParam }) => api.get<Paginated<Job>>('/jobs', { ...filter, page: pageParam, per_page: 20 }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined),
    placeholderData: keepPreviousData,
    enabled: mode === 'list',
  });
  const countParams = { ...panel, search: q || undefined };
  const counts = useQuery({
    queryKey: ['jobs', 'counts', countParams],
    queryFn: () => api.get<Envelope<Record<JobStatus, number>>>('/jobs/counts', countParams).then((r) => r.data),
  });
  const quickCounts = useQuery({
    queryKey: ['jobs', 'quick-counts', countParams],
    queryFn: () => api.get<Envelope<Record<string, number>>>('/jobs/quick-counts', countParams).then((r) => r.data),
  });
  const rows = list.data?.pages.flatMap((pg) => pg.data) ?? [];
  const total = list.data?.pages[0]?.meta.total;
  const c = counts.data;
  const qc = quickCounts.data;
  const oldDays = lookups.data?.job_age?.old ?? 7;
  const hasLocations = (lookups.data?.service_locations?.length ?? 0) > 0;
  const nFilters = activeFilterCount(filters);
  const techName = filters.technician_id === 'unassigned' ? 'Unassigned' : techs.data?.find((t) => String(t.id) === filters.technician_id)?.name;

  const chips: { value: View_; label: string; count?: number; tone?: string }[] = [
    { value: 'active', label: 'Active', count: c ? c.open + c.in_progress + c.pending + (c.part_pending ?? 0) + (c.cancel_requested ?? 0) : undefined },
    { value: 'today', label: 'Visit today', count: qc?.today },
    { value: 'overdue', label: 'Overdue', count: qc?.overdue, tone: colors.red },
    { value: 'unassigned', label: 'Unassigned', count: qc?.unassigned, tone: colors.amber },
    { value: 'quick:high', label: 'High priority', count: qc?.high, tone: colors.red },
    { value: 'quick:aged', label: `Old jobs (${oldDays}+ days)`, count: qc?.aged, tone: '#C2410C' },
    ...(hasLocations ? [{ value: 'quick:no_location' as View_, label: 'No location', count: qc?.no_location }] : []),
    { value: 'quick:feedback_pending', label: 'Feedback pending', count: qc?.feedback_pending, tone: colors.amber },
    { value: 'quick:part_to_order', label: 'Part not ordered', count: qc?.part_to_order, tone: colors.red },
    ...STATUSES.map((s) => ({ value: s.value as View_, label: s.label, count: c?.[s.value] })),
    { value: 'all', label: 'All jobs' },
  ];

  return (
    <View style={{ flex: 1 }}>
      <View style={{ backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: colors.border, paddingTop: 10, gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16 }}>
          <View style={{ flex: 1 }}>
            <Input value={search} onChangeText={setSearch} placeholder="Job no., phone, name, serial, part code" autoCorrect={false} returnKeyType="search" style={{ paddingLeft: 40, height: 44 }} />
            <View style={{ position: 'absolute', left: 12, top: 12 }} pointerEvents="none">
              <Icon name="search" size={19} color={colors.faint} />
            </View>
          </View>
          <IconButton icon="options-outline" label={nFilters ? `Filters, ${nFilters} on` : 'Filters'} on={nFilters > 0} badge={nFilters || undefined} onPress={() => setFiltering(true)} />
          <IconButton
            icon={mode === 'list' ? 'calendar-outline' : 'list-outline'}
            label={mode === 'list' ? 'Calendar view' : 'List view'}
            on={mode === 'calendar'}
            onPress={() => setMode((m) => (m === 'list' ? 'calendar' : 'list'))}
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 16, paddingBottom: 10 }}>
          {nFilters > 0 && <Chip label={`${techName && nFilters === 1 ? techName : `${nFilters} filter${nFilters === 1 ? '' : 's'}`} ✕`} on onPress={() => setFilters(emptyFilters)} tone={colors.violet} />}
          {mode === 'list' && chips.map((v) => <Chip key={v.value} label={v.label} on={view === v.value} onPress={() => setView(v.value)} count={v.count} tone={v.tone} />)}
          {mode === 'calendar' && <Text style={{ color: colors.muted, fontSize: 12, paddingVertical: 6 }}>Visits by day, with the filters above.</Text>}
        </ScrollView>
      </View>

      {mode === 'calendar' ? (
        <JobsCalendar filters={{ ...panel, search: q || undefined }} />
      ) : list.isLoading ? (
        <Loading />
      ) : list.error && !rows.length ? (
        <ErrorView error={list.error} onRetry={list.refetch} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(j) => String(j.id)}
          contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 96 }}
          renderItem={({ item }) => <JobCard job={item} />}
          onEndReachedThreshold={0.4}
          onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && list.fetchNextPage()}
          refreshControl={
            <RefreshControl
              refreshing={list.isRefetching && !list.isFetchingNextPage}
              onRefresh={() => {
                list.refetch();
                counts.refetch();
                quickCounts.refetch();
              }}
              colors={[colors.brand]}
            />
          }
          ListHeaderComponent={total !== undefined && rows.length ? <Text style={{ color: colors.muted, fontSize: 12 }}>{total} job{total === 1 ? '' : 's'}</Text> : null}
          ListFooterComponent={list.isFetchingNextPage ? <ActivityIndicator color={colors.brand} style={{ padding: 16 }} /> : null}
          ListEmptyComponent={
            <Empty
              icon="clipboard-outline"
              title={q ? `Nothing matches “${q}”` : 'No jobs here'}
              message={view === 'overdue' ? 'Every open job is on schedule.' : view === 'unassigned' ? 'Every open job has a technician.' : nFilters ? 'Try clearing some filters.' : undefined}
            />
          }
        />
      )}

      {can('jobs.manage') && (
        <Pressable
          onPress={() => router.push('/job/new')}
          accessibilityRole="button"
          accessibilityLabel="New job"
          style={({ pressed }) => ({ position: 'absolute', right: 18, bottom: 18, width: 58, height: 58, borderRadius: 29, backgroundColor: pressed ? colors.brandDark : colors.brand, alignItems: 'center', justifyContent: 'center', elevation: 6, shadowColor: '#0B2545', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } })}
        >
          <Icon name="add" size={30} color="#fff" />
        </Pressable>
      )}

      {filtering && <JobFilters value={filters} onApply={setFilters} onClose={() => setFiltering(false)} showSort={mode === 'list'} />}
    </View>
  );
}

function IconButton({ icon, label, on, badge, onPress }: { icon: 'options-outline' | 'calendar-outline' | 'list-outline'; label: string; on: boolean; badge?: number; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: on ? colors.brand : colors.border, backgroundColor: on ? colors.brandSoft : '#fff', alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon name={icon} size={22} color={on ? colors.brand : colors.muted} />
      {!!badge && (
        <View style={{ position: 'absolute', top: -5, right: -5, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{badge}</Text>
        </View>
      )}
    </Pressable>
  );
}
