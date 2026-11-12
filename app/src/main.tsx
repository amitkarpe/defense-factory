import { StrictMode, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes } from 'react-router';
import { Refine } from '@refinedev/core';
import routerProvider from '@refinedev/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { MODULES } from '@/modules/index.ts';
import { accessControl, authProvider, dataProvider, notifications } from '@/kernel/providers.ts';
import { SessionProvider, useSession } from '@/kernel/session.tsx';
import { Shell } from '@/kernel/Shell.tsx';
import { Palette } from '@/kernel/Palette.tsx';
import './index.css';

// Screenshot tests open the page with ?still: no motion, so two runs give the same pixels.
if (new URLSearchParams(location.search).has('still')) document.documentElement.classList.add('still');

const client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false } } });

function Console() {
  const { meta, me } = useSession();
  const [palette, setPalette] = useState(false);
  const auth = useMemo(() => authProvider(me), [me]);
  const access = useMemo(() => accessControl(meta.policy, meta.people), [meta.policy, meta.people]);
  return (
    <Refine dataProvider={dataProvider} routerProvider={routerProvider} authProvider={auth} accessControlProvider={access} notificationProvider={notifications}
      resources={MODULES.flatMap(m => m.resources ?? []).map(name => ({ name }))}
      options={{ disableTelemetry: true, reactQuery: { clientConfig: client } }}>
      <TooltipProvider>
        <Routes>
          <Route element={<Shell onPalette={() => setPalette(true)} />}>
            {MODULES.flatMap(m => m.routes ?? []).map(r => <Route key={r.path} path={r.path} element={r.element} />)}
            <Route path="*" element={<div className="p-10 text-center"><p className="text-lg font-semibold">This page does not exist</p><Link className="text-primary underline" to="/">Go to the overview</Link></div>} />
          </Route>
        </Routes>
        <Palette open={palette} onOpenChange={setPalette} />
        <Toaster position="bottom-right" />
      </TooltipProvider>
    </Refine>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <SessionProvider><Console /></SessionProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
