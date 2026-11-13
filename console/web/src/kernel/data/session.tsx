// Who uses the page, and in which mode the server runs. The server says both (GET /v1/meta).
// In MOCK the page may name a sample person; the page offers that in MOCK only, and a LIVE server ignores a name.
// A page has one person for its whole life: a switch stores the choice and loads the page again, so nothing of
// the person before (a selection, a list, a request on its way) lives on under the new name.
import { useQuery, type QueryClient } from '@tanstack/react-query';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { Door } from './door.ts';
import type { Meta } from './providers.ts';

const CHOICE = 'df-console-person';
/**
 * The sample person that this tab chose (MOCK), or null. The page reads it once, when it starts.
 * Where the browser blocks the tab's storage, the page starts as nobody.
 */
export function chosenPerson(): string | null {
  try {
    return sessionStorage.getItem(CHOICE);
  } catch {
    return null;
  }
}
function choosePerson(name: string | null): void {
  try {
    if (name === null) sessionStorage.removeItem(CHOICE);
    else sessionStorage.setItem(CHOICE, name);
  } catch {
    // The tab cannot keep a choice: the page loads again as nobody.
  }
  location.reload();
}

export const metaQuery = (door: Door) => ({
  queryKey: ['meta', door.person()],
  queryFn: () => door.get<Meta>('/v1/meta'),
  staleTime: 10_000,
  // LIVE: the time of the data on the pages moves on, so the shell asks again.
  refetchInterval: 30_000,
});
/** For the permission provider: the newest answer for the person who asks now. */
export const readMeta = (client: QueryClient, door: Door) => (): Promise<Meta> =>
  client.fetchQuery(metaQuery(door));

export interface Session {
  meta: Meta;
  door: Door;
  /** MOCK only: names a sample person, or nobody (null), and loads the page again. */
  setPerson(name: string | null): void;
}
const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('This part needs the session.');
  return session;
}

export function SessionProvider(props: {
  door: Door;
  /** Shown before the first answer. */
  waiting: ReactNode;
  /** Shown when the server does not answer at the start. */
  failed: (error: string, retry: () => void) => ReactNode;
  children: ReactNode;
}) {
  const { door } = props;
  const meta = useQuery(metaQuery(door));
  const session = useMemo(
    (): Session | null => (meta.data ? { meta: meta.data, door, setPerson: choosePerson } : null),
    [meta.data, door],
  );
  if (!session) {
    // With a stored name the next try starts as nobody: a name that the server no longer knows cannot lock the tab.
    if (meta.error)
      return props.failed(meta.error.message, () =>
        door.person() ? choosePerson(null) : void meta.refetch(),
      );
    return props.waiting;
  }
  return <SessionContext.Provider value={session}>{props.children}</SessionContext.Provider>;
}
