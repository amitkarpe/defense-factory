// The console page: the data seams, the session, the frame, and one route for each page of each module.
// The kernel knows no module by name. main.tsx hands it the list from modules/index.ts.
import { Refine } from '@refinedev/core';
import { QueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { newKey, type Door } from './data/door.ts';
import { accessControl, dataProvider } from './data/providers.ts';
import { readMeta, SessionProvider, useSession } from './data/session.tsx';
import { ListPage } from './grid/ListPage.tsx';
import type { PageModule, ViewPage } from './module.ts';
import { Shell } from './shell/Shell.tsx';
import { Button, EmptyIcon, EmptyState, ErrorState, Notes, RefreshIcon, Skeleton } from './ui/index.ts';

export function Console({ modules, door }: { modules: readonly PageModule[]; door: Door }) {
  const client = useMemo(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } }),
    [],
  );
  const data = useMemo(() => dataProvider(door), [door]);
  const access = useMemo(() => accessControl(readMeta(client, door)), [client, door]);
  const pages = modules.flatMap((module) => module.pages);

  return (
    <BrowserRouter>
      {/* Refine is used for two seams only, and it sends nothing anywhere: its usage report is off. */}
      <Refine
        dataProvider={data}
        accessControlProvider={access}
        options={{ disableTelemetry: true, reactQuery: { clientConfig: client } }}
      >
        <SessionProvider
          door={door}
          waiting={
            <div role="status" aria-label="Loading" className="grid min-h-dvh place-content-center">
              <Skeleton className="w-40" />
            </div>
          }
          failed={(error, retry) => (
            <div className="flex min-h-dvh">
              <ErrorState title="The console cannot start" text={error}>
                <Button icon={RefreshIcon} onClick={retry}>
                  Try again
                </Button>
              </ErrorState>
            </div>
          )}
        >
          <Routes>
            {pages.map((page) => (
              <Route
                key={page.path}
                path={page.path}
                element={
                  <Shell modules={modules} title={page.title}>
                    {page.kind === 'view' ? (
                      <ViewRoute key={page.path} page={page} door={door} />
                    ) : (
                      <ListPage key={page.path} page={page} />
                    )}
                  </Shell>
                }
              />
            ))}
            {pages.length > 0 && <Route path="/" element={<Navigate to={pages[0].path} replace />} />}
            <Route
              path="*"
              element={
                <Shell modules={modules} title="Console">
                  <EmptyState
                    icon={EmptyIcon}
                    title={pages.length ? 'This page does not exist' : 'No module is installed yet'}
                    text={
                      pages.length
                        ? 'Pick a page from the menu.'
                        : 'The first module comes with the Audit list.'
                    }
                  />
                </Shell>
              }
            />
          </Routes>
          <Notes />
        </SessionProvider>
      </Refine>
    </BrowserRouter>
  );
}

/** A view page gets reads and commands through the door, the mode, and what the person may do. */
function ViewRoute({ page, door }: { page: ViewPage; door: Door }) {
  const { meta, setPerson } = useSession();
  const { search } = useLocation();
  const kit = useMemo(() => {
    // Sample data: who may ask and who may decide come from the policy table, so no page names a role.
    const may = (who: string, action: string) => (meta.policy[action] ?? []).includes(who);
    const asks = meta.people.find(
      (p) => may(p.role, 'operations.patch-install') && !may(p.role, 'operations.decide'),
    );
    const approves = meta.people.find((p) => may(p.role, 'operations.decide'));
    return {
      get: door.get,
      mode: meta.mode,
      query: new URLSearchParams(search),
      post: <A,>(path: string, body: unknown) => door.post<A>(path, body, newKey()),
      may: (action: string) => (meta.policy[action] ?? []).includes(meta.actor.role),
      sample:
        asks && approves
          ? { asks: asks.name, approves: approves.name, person: door.person(), pick: setPerson }
          : undefined,
    };
  }, [door, meta, search, setPerson]);
  return <page.View kit={kit} />;
}
