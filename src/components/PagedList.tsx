import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { keepPreviousData, useInfiniteQuery, type QueryKey } from '@tanstack/react-query';
import { api, type Paginated } from '@/lib/api';
import { Empty, ErrorView, Icon, Input, Loading, type IconName } from '@/components/ui';
import { colors } from '@/components/theme';

type Params = Record<string, string | number | undefined>;

/** A list the API sends page by page; more is loaded as you scroll. `meta` is the first page's. */
export function usePaged<T>(key: QueryKey, path: string, params: Params = {}) {
  const q = useInfiniteQuery({
    queryKey: [...key, 'pages', params],
    queryFn: ({ pageParam }) => api.get<Paginated<T>>(path, { ...params, page: pageParam, per_page: 25 }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.current_page < last.meta.last_page ? last.meta.current_page + 1 : undefined),
    placeholderData: keepPreviousData,
  });
  return { q, rows: q.data?.pages.flatMap((p) => p.data) ?? [], meta: q.data?.pages[0]?.meta as Record<string, unknown> | undefined };
}

export function PagedList<T extends { id: number }>({ list, render, empty, icon, message, header }: { list: ReturnType<typeof usePaged<T>>; render: (item: T) => React.ReactElement; empty: string; icon?: IconName; message?: string; header?: React.ReactElement | null }) {
  const { q, rows } = list;
  if (q.isLoading) return <Loading />;
  if (q.error && !rows.length) return <ErrorView error={q.error} onRetry={q.refetch} />;
  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => String(r.id)}
      contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}
      keyboardShouldPersistTaps="handled"
      renderItem={({ item }) => render(item)}
      onEndReachedThreshold={0.4}
      onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
      refreshControl={<RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={q.refetch} colors={[colors.brand]} />}
      ListHeaderComponent={header}
      ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={colors.brand} style={{ padding: 16 }} /> : null}
      ListEmptyComponent={<Empty icon={icon} title={empty} message={message} />}
    />
  );
}

/** Search box with its magnifier, as at the top of every list. */
export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <View>
      <Input value={value} onChangeText={onChange} placeholder={placeholder} autoCorrect={false} style={{ paddingLeft: 40, height: 44 }} />
      <View style={{ position: 'absolute', left: 12, top: 12 }} pointerEvents="none">
        <Icon name="search" size={19} color={colors.faint} />
      </View>
    </View>
  );
}

/** The white strip above a list, for its search box and filters. */
export function ListHead({ children }: { children: React.ReactNode }) {
  return <View style={{ padding: 16, paddingBottom: 10, gap: 10, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: colors.border }}>{children}</View>;
}
