// Who uses the page, and in which mode the server runs. The server says both (GET /v1/meta).
// In MOCK the page may name a sample person. In LIVE it never names anyone.
import { keepPreviousData, useQuery, type QueryClient } from '@tanstack/react-query';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Door } from './door.ts';
import type { Meta } from './providers.ts';

export const metaQuery = (door: Door) => ({
  queryKey: ['meta', door.person()],
  queryFn: () => door.get<Meta>('/v1/meta'),
  staleTime: 10_000,
});
/** For the permission provider: the newest answer for the person who asks now. */
export const readMeta = (client: QueryClient, door: Door) => (): Promise<Meta> =>
  client.fetchQuery(metaQuery(door));

export interface Session {
  meta: Meta;
  door: Door;
  /**
   * The person that the page names now (MOCK), or null. It changes at once, before the server has answered
   * for that person: until then `meta` is still the answer for the person before.
   */
  person: string | null;
  /** MOCK only: names a sample person, or nobody (null). */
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
  // The door holds the name. This state only makes the page ask again.
  const [person, setPersonState] = useState(door.person());
  // While the answer for another person is on its way, the page stays as it is.
  const meta = useQuery({
    ...metaQuery(door),
    queryKey: ['meta', person],
    placeholderData: keepPreviousData,
  });
  const session = useMemo(
    (): Session | null =>
      meta.data
        ? {
            meta: meta.data,
            door,
            person,
            setPerson: (name) => {
              door.setPerson(name);
              setPersonState(name);
            },
          }
        : null,
    [meta.data, door, person],
  );
  if (!session) {
    if (meta.error) return props.failed(meta.error.message, () => void meta.refetch());
    return props.waiting;
  }
  return <SessionContext.Provider value={session}>{props.children}</SessionContext.Provider>;
}
