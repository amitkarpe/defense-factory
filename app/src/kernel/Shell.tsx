// The frame around every page: the side menu (built from the modules), and the bar with the mode, the theme and the acting person.
import { Link, Outlet, useLocation } from 'react-router';
import { FlaskConical, Moon, Search, ShieldCheck, Sun } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { MODULES } from '@/modules/index.ts';
import { useSession } from './session.tsx';
import { useTheme } from './theme.ts';
import { ROLE_LABEL } from './types.ts';
import type { NavItem } from './module.ts';

const initials = (name: string) => name.split(' ').map(p => p[0]).join('').slice(0, 2);

function NavLink({ item }: { item: NavItem }) {
  const location = useLocation();
  const [path, query = ''] = item.to.split('?');
  const want = new URLSearchParams(query).get('module'), have = new URLSearchParams(location.search).get('module');
  const active = item.section === 'features' ? location.pathname === path && have === want : (path === '/' ? location.pathname === '/' : location.pathname.startsWith(path)) && !(path === '/findings' && have);
  return (
    <Link to={item.to} data-testid={item.testid} aria-current={active ? 'page' : undefined}
      className={cn('flex items-center gap-3 rounded-lg px-3 py-2 text-[0.95rem] text-sidebar-muted transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground max-lg:justify-center max-lg:px-0', active && 'bg-sidebar-accent font-semibold text-sidebar-foreground')}>
      <item.icon className="size-[1.15rem] shrink-0" /><span className="max-lg:hidden">{item.label}</span>
    </Link>
  );
}

export function Shell({ onPalette }: { onPalette: () => void }) {
  const { meta, me, actAs } = useSession();
  const { theme, toggle } = useTheme();
  const nav = MODULES.flatMap(m => m.nav ?? []);
  return (
    <div className="flex h-dvh bg-background text-foreground">
      <aside className="flex w-56 shrink-0 flex-col gap-6 bg-sidebar p-3 text-sidebar-foreground max-lg:w-16 print:hidden">
        <Link to="/" className="flex items-center gap-2.5 px-2 pt-2 max-lg:justify-center max-lg:px-0">
          <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground"><ShieldCheck className="size-5" /></span>
          <span className="leading-tight max-lg:hidden"><span className="block font-bold tracking-tight">Defense Factory</span><span className="block text-xs text-sidebar-muted">AWS operations console</span></span>
        </Link>
        <nav className="space-y-1" aria-label="Main">{nav.filter(n => n.section === 'main').map(n => <NavLink key={n.to} item={n} />)}</nav>
        <nav className="space-y-1" aria-label="Modules">
          <p className="px-3 pb-1 text-xs font-semibold tracking-wider text-sidebar-muted uppercase max-lg:hidden">Modules</p>
          {nav.filter(n => n.section === 'features').map(n => <NavLink key={n.to} item={n} />)}
        </nav>
        <p className="mt-auto px-3 text-xs text-sidebar-muted max-lg:hidden">Prototype B · clean slate<br />Refine headless + shadcn/ui</p>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b bg-card px-5 print:hidden">
          <button onClick={onPalette} className="flex h-9 w-full max-w-md items-center gap-2 rounded-lg border bg-background px-3 text-sm text-muted-foreground hover:border-ring">
            <Search className="size-4" /><span className="flex-1 truncate text-left">Search findings, views and commands</span>
            <kbd className="rounded border bg-muted px-1.5 font-mono text-xs">⌘K</kbd>
          </button>
          <div className="flex-1" />
          <span data-testid="mode-pill" title="Sample data. Nothing here is real, and nothing reaches AWS."
            className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold whitespace-nowrap', meta.mode === 'MOCK' ? 'bg-mock-soft text-mock' : 'bg-critical-soft text-critical')}>
            <FlaskConical className="size-4" />{meta.mode === 'MOCK' ? 'MOCK · sample data' : 'LIVE · lab'}
          </span>
          <Button variant="ghost" size="icon" data-testid="theme-toggle" aria-label={theme === 'dark' ? 'Switch to light' : 'Switch to dark'} onClick={toggle}>{theme === 'dark' ? <Sun /> : <Moon />}</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button data-testid="person-menu" className="flex items-center gap-2.5 rounded-lg py-1 pr-2 pl-1 text-left hover:bg-muted">
                <span className="grid size-8 place-items-center rounded-full bg-primary/15 text-xs font-bold text-primary">{initials(me.name)}</span>
                <span className="leading-tight max-sm:hidden"><span className="block text-sm font-semibold">{me.name}</span><span className="block text-xs text-muted-foreground">{ROLE_LABEL[me.role]}</span></span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel>Act as a sample person</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuRadioGroup value={me.name} onValueChange={actAs}>
                {meta.people.map(p => (
                  <DropdownMenuRadioItem key={p.name} value={p.name} data-testid={`person-${p.name.replaceAll(' ', '-')}`}>
                    <span className="flex-1">{p.name}</span><span className="text-xs text-muted-foreground">{ROLE_LABEL[p.role]}</span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
        <main className="min-h-0 flex-1 overflow-auto"><Outlet /></main>
      </div>
    </div>
  );
}

/** The top of a page: a title, one line under it, and the page's own buttons. */
export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-2xl font-bold tracking-tight">{title}</h1>{subtitle && <p className="text-muted-foreground">{subtitle}</p>}</div>
      {children && <div className="flex items-center gap-2">{children}</div>}
    </div>
  );
}
