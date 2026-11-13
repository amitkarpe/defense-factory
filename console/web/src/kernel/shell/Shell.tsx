// The frame of the console: the menu, the page's title, the mode, who uses it, and the banner that shows
// when the server does not answer. Every page of every module sits inside it.
import { useSyncExternalStore, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router';
import { useSession } from '../data/session.tsx';
import type { PageModule } from '../module.ts';
import {
  Badge,
  Banner,
  BrandIcon,
  Button,
  clock,
  cx,
  DarkIcon,
  DownIcon,
  LightIcon,
  Menu,
  MenuChoice,
  MenuNote,
  NoContactIcon,
  Palette,
  PersonIcon,
} from '../ui/index.ts';
import { useDark } from './theme.ts';

const NOBODY = '';

export function Shell(props: { modules: readonly PageModule[]; title: string; children: ReactNode }) {
  const { meta, door, setPerson } = useSession();
  const [dark, toggleDark] = useDark();
  const contact = useSyncExternalStore(door.subscribe, door.contact);
  const pages = props.modules.flatMap((module) => module.pages);
  const mock = meta.mode === 'MOCK';
  const navigate = useNavigate();
  // The palette (⌘K) only moves the person to a page or changes the look. It never acts on data.
  const entries = [
    ...pages.map((page) => ({
      id: `page:${page.path}`,
      title: `Go to ${page.title}`,
      icon: page.icon,
      run: () => void navigate(page.path),
    })),
    {
      id: 'look',
      title: dark ? 'Use the light look' : 'Use the dark look',
      icon: dark ? LightIcon : DarkIcon,
      run: toggleDark,
    },
  ];

  return (
    <div className="flex min-h-dvh flex-col md:h-dvh md:flex-row">
      <nav
        aria-label="Console"
        className="flex shrink-0 flex-wrap items-center gap-1 bg-sidebar p-2 text-sidebar-foreground md:w-menu md:flex-col md:flex-nowrap md:items-stretch md:p-3"
      >
        <div className="flex items-center gap-2 px-2 py-1 font-semibold md:mb-3">
          <BrandIcon aria-hidden className="size-5" />
          Defense Factory
        </div>
        {pages.map((page) => (
          <NavLink
            key={page.path}
            to={page.path}
            className={({ isActive }) =>
              cx(
                'flex h-control items-center gap-2 rounded-md px-3 text-sm font-medium',
                isActive
                  ? 'bg-sidebar-accent text-sidebar-foreground'
                  : 'text-sidebar-muted hover:bg-sidebar-accent',
              )
            }
          >
            <page.icon aria-hidden className="size-4 shrink-0" />
            {page.title}
          </NavLink>
        ))}
      </nav>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-card px-4 py-2 md:px-page md:py-4">
          <h1 className="text-lg font-semibold md:text-title md:tracking-title">{props.title}</h1>
          <Badge tone={mock ? 'warn' : 'ok'} className="uppercase">
            {mock ? 'Mock · sample data' : meta.mode}
          </Badge>
          <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            <Button
              look="quiet"
              icon={dark ? LightIcon : DarkIcon}
              label={dark ? 'Use the light look' : 'Use the dark look'}
              onClick={toggleDark}
            />
            {meta.people.length > 0 ? (
              <Menu
                label="Who uses the console"
                trigger={
                  <Button icon={PersonIcon} data-part="person">
                    {meta.actor.name} · {meta.actor.role}
                    <DownIcon aria-hidden className="size-4" />
                  </Button>
                }
              >
                <MenuNote>Sample people, in the mock mode only</MenuNote>
                <MenuChoice
                  value={door.person() ?? NOBODY}
                  onChange={(name) => setPerson(name === NOBODY ? null : name)}
                  options={[
                    { value: NOBODY, label: 'Nobody named' },
                    ...meta.people.map((person) => ({
                      value: person.name,
                      label: person.name,
                      more: person.role,
                    })),
                  ]}
                />
              </Menu>
            ) : (
              <span
                className="inline-flex items-center gap-2 text-sm text-muted-foreground"
                data-part="person"
              >
                <PersonIcon aria-hidden className="size-4" />
                {meta.actor.name} · {meta.actor.role}
              </span>
            )}
          </div>
        </header>
        {!contact.ok && (
          <Banner tone="warn" icon={NoContactIcon}>
            <span>The console server does not answer.</span>
            <span className="tabular font-normal">
              {contact.last === null ? 'No contact yet.' : `Last contact at ${clock(contact.last)}.`} What you
              see may be old.
            </span>
          </Banner>
        )}
        <main className="flex min-h-0 flex-1 flex-col p-4 md:px-page md:py-5">{props.children}</main>
        <Palette entries={entries} />
      </div>
    </div>
  );
}
