import type { ComponentType } from 'react';
import { useAuth } from '@/lib/auth';
import { Empty } from '@/components/ui';

/** What someone sees when a link or notification opens a page their role can't use. */
export function NoAccess() {
  return <Empty icon="lock-closed-outline" title="Not for your role" message="Ask an admin if you need this page." />;
}

/** Shows the page only to roles with one of `abilities`; everyone else gets NoAccess instead of a server error. */
export function withAbility<P extends object>(abilities: string | string[], Page: ComponentType<P>) {
  const list = Array.isArray(abilities) ? abilities : [abilities];
  function Guarded(props: P) {
    const { can } = useAuth();
    return list.some((a) => can(a)) ? <Page {...props} /> : <NoAccess />;
  }
  Guarded.displayName = `withAbility(${Page.displayName ?? Page.name})`;
  return Guarded;
}
