// Who acts on this page, and what the server says about the estate. In MOCK the person is picked from sample people.
import { createContext, useCallback, useContext, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, setActingPerson } from './api.ts';
import type { Meta, Person } from './types.ts';

interface Session { meta: Meta; me: Person; actAs: (name: string) => void }
const Context = createContext<Session | null>(null);
export const useSession = () => { const s = useContext(Context); if (!s) throw new Error('No session'); return s; };

export function SessionProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const meta = useQuery({ queryKey: ['meta'], queryFn: () => api<Meta>('/meta'), retry: 1, staleTime: Infinity });
  const actAs = useCallback((name: string) => {
    setActingPerson(name);
    void client.invalidateQueries(); // every answer may depend on who asks
  }, [client]);
  if (meta.isError) return (
    <div className="grid h-dvh place-items-center p-6">
      <div role="alert" className="max-w-md space-y-3 rounded-xl border bg-card p-6 text-center">
        <p className="text-lg font-semibold">The server does not answer</p>
        <p className="text-muted-foreground">{meta.error.message}</p>
        <button className="rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground" onClick={() => void meta.refetch()}>Retry</button>
      </div>
    </div>
  );
  if (!meta.data) return <div className="grid h-dvh place-items-center text-muted-foreground">Loading…</div>;
  return <Context.Provider value={{ meta: meta.data, me: meta.data.actor, actAs }}>{children}</Context.Provider>;
}
