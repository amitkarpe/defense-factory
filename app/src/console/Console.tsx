// Goal 40 prototype A: what the console screens share. Who acts, the Refine data provider, the header controls and the ⌘K palette.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Refine, useCustom, useInvalidate, useList } from '@refinedev/core';
import { Button, Pill, cn } from '../ui.tsx';
import { Menu, MenuItem, Modal } from './parts.tsx';
import { ROLE, consoleProvider, setActingPerson, type Meta, type Person } from './api.ts';
import { ALL_OPEN, go } from './route.ts';

interface Session { meta: Meta | null; me: Person | null; error: string; retry: () => void; actAs: (name: string) => void; refresh: () => void; say: (text: string, bad?: boolean) => void; can: (action: string) => boolean }
const Context = createContext<Session | null>(null);
export const useConsole = () => { const s = useContext(Context); if (!s) throw new Error('No console'); return s; };

/** Wraps the whole app. The old tabs still work when the Estate server is down; the console tabs then say so. */
export function ConsoleRoot({ children }: { children: ReactNode }) {
  return <Refine dataProvider={consoleProvider} resources={[{ name: 'findings' }, { name: 'requests' }, { name: 'views' }]} options={{ disableTelemetry: true }}><SessionProvider>{children}</SessionProvider></Refine>;
}
function SessionProvider({ children }: { children: ReactNode }) {
  const { result, query } = useCustom<Meta>({ url: '/meta', method: 'get', queryOptions: { retry: 1, staleTime: 60_000 }, errorNotification: false });
  const invalidate = useInvalidate();
  const [notice, setNotice] = useState<{ text: string; bad: boolean } | null>(null);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(null), 5000); return () => clearTimeout(timer); }, [notice]);
  const refresh = useCallback(() => { void invalidate({ invalidates: ['all'] }); }, [invalidate]);
  const actAs = useCallback((name: string) => { setActingPerson(name); refresh(); }, [refresh]); // every answer may depend on who asks
  const meta = (result.data as Partial<Meta> | undefined)?.people ? (result.data as Meta) : null;
  const me = meta?.actor ?? null;
  const can = (action: string) => !!me && !!meta?.policy[action]?.includes(me.role);
  return (
    <Context.Provider value={{ meta, me, error: query.isError ? query.error.message : '', retry: () => void query.refetch(), actAs, refresh, say: (text, bad = false) => setNotice({ text, bad }), can }}>
      {children}
      {notice && <div role="status" className={cn('fixed right-4 bottom-4 z-50 max-w-sm rounded-2xl border-2 p-4 font-bold shadow-lg', notice.bad ? 'border-crit bg-crit-bg text-crit' : 'border-ok bg-ok-bg text-ok')}>{notice.text}</div>}
    </Context.Provider>
  );
}

/** Shown in place of a console screen while the server is away. */
export function ServerGate({ children }: { children: ReactNode }) {
  const { meta, error, retry } = useConsole();
  if (meta) return <>{children}</>;
  return error ? <p role="alert" className="rounded-2xl bg-crit-bg p-4 text-crit">{error} <Button size="sm" onClick={retry}>Retry</Button></p> : <p className="p-6 text-muted">Loading…</p>;
}

const THEME_KEY = 'defense-factory.theme';
try { const saved = localStorage.getItem(THEME_KEY); if (saved) document.documentElement.dataset.theme = saved; } catch { /* the system theme is used */ }
const isDark = () => (document.documentElement.dataset.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
export function toggleTheme() { const next = isDark() ? 'light' : 'dark'; document.documentElement.dataset.theme = next; try { localStorage.setItem(THEME_KEY, next); } catch { /* until reload */ } }

/** The console's controls in the app header: the MOCK pill, the theme switch and the acting person. */
export function ConsoleControls({ onPalette }: { onPalette: () => void }) {
  const { meta, me, actAs } = useConsole();
  const [, redraw] = useState(0);
  if (!meta || !me) return null;
  return <>
    <Pill data-testid="mode-pill" className="bg-warn-bg text-warn">🧪 MOCK · sample data</Pill>
    <Button size="sm" variant="quiet" onClick={onPalette} aria-label="Search and commands">🔎 <kbd className="rounded border border-line px-1 text-xs">⌘K</kbd></Button>
    <Button size="sm" variant="quiet" data-testid="theme-toggle" aria-label="Switch between light and dark" onClick={() => { toggleTheme(); redraw(n => n + 1); }}>{isDark() ? '☀️' : '🌙'}</Button>
    <Menu testid="person-menu" align="right" closeOnPick label={<>👤 {me.name} · {ROLE[me.role]}</>}>
      <p className="px-3 py-1 text-xs font-bold text-muted">Sample people. Pick who acts.</p>
      {meta.people.map(p => <MenuItem key={p.name} data-testid={`person-${p.name.replace(/ /g, '-')}`} className={cn(p.name === me.name && 'bg-brand-soft font-bold')} onClick={() => actAs(p.name)}>
        <span className="flex-1">{p.name}</span><span className="text-xs text-muted">{ROLE[p.role]}</span></MenuItem>)}
    </Menu>
  </>;
}

/** ⌘K: go to a screen, open a saved view, switch theme or person. */
export function Palette({ open, onClose, onTab }: { open: boolean; onClose: () => void; onTab: (tab: string) => void }) {
  const { meta, actAs } = useConsole();
  const [text, setText] = useState('');
  const views = useList<{ id: string; name: string; state: string }>({ resource: 'views', pagination: { mode: 'off' }, queryOptions: { enabled: open && !!meta }, errorNotification: false });
  useEffect(() => { if (!open) setText(''); }, [open]);
  const commands: { label: string; run: () => void }[] = [
    { label: '📊 Go to Overview', run: () => go('/') }, { label: '📋 Go to Findings', run: () => go(ALL_OPEN) },
    ...[['security', '🔒 Go to Security'], ['operations', '⚙️ Go to Operations'], ['audit', '🧾 Go to Audit'], ['estate', '🌐 Go to Estate']].map(([tab, label]) => ({ label, run: () => onTab(tab) })),
    ...(views.result.data ?? []).map(v => ({ label: `🔖 View: ${v.name}`, run: () => go(`/findings?${v.state}&view=${v.id}`) })),
    { label: '🌓 Switch between light and dark', run: toggleTheme },
    ...(meta?.people ?? []).map(p => ({ label: `👤 Act as ${p.name} (${ROLE[p.role]})`, run: () => actAs(p.name) })),
  ];
  const id = text.trim().toUpperCase().match(/^F-?(\d{1,5})$/);
  if (id) commands.unshift({ label: `🔎 Open finding F-${id[1].padStart(5, '0')}`, run: () => go(`/findings/F-${id[1].padStart(5, '0')}`) });
  else if (text.trim()) commands.push({ label: `🔎 Search findings for “${text.trim()}”`, run: () => go(`/findings?q=${encodeURIComponent(text.trim())}`) });
  const shown = commands.filter(c => id || c.label.toLowerCase().includes(text.trim().toLowerCase()) || c.label.startsWith('🔎 Search'));
  const run = (c: { run: () => void }) => { onClose(); c.run(); };
  return (
    <Modal open={open} onClose={onClose} title="Search and commands" className="mt-[15vh]">
      <input autoFocus aria-label="Command" placeholder="Type a command, a view, or a finding number…" value={text} onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && shown[0]) run(shown[0]); }} className="w-full rounded-2xl border-2 border-line bg-surface px-4 py-2" />
      <ul className="max-h-72 overflow-auto">{shown.map(c => <li key={c.label}><MenuItem className="text-base" onClick={() => run(c)}>{c.label}</MenuItem></li>)}
        {shown.length === 0 && <li className="p-3 text-muted">Nothing found.</li>}</ul>
    </Modal>
  );
}
