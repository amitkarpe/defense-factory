// The frame of the console: the menu, the page's title, the mode, who uses it, and the banner that shows
// when the server does not answer. Every page of every module sits inside it.
import { useQueryClient } from '@tanstack/react-query';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { freshness } from '../data/providers.ts';
import { useSession } from '../data/session.tsx';
import { signOut } from '../data/signin.ts';
import type { PageModule } from '../module.ts';
import { roleWords } from '../../../../contract/people.ts';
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
  ListIcon,
  Menu,
  MenuChoice,
  MenuItem,
  MenuNote,
  NoContactIcon,
  Palette,
  PersonIcon,
  say,
  SignInIcon,
  SignOutIcon,
  sgt,
} from '../ui/index.ts';
import { SignIn } from './SignIn.tsx';
import { useDark } from './theme.ts';

const NOBODY = '';

export function Shell(props: { modules: readonly PageModule[]; title: string; children: ReactNode }) {
  const { meta, door, setPerson } = useSession();
  const [dark, toggleDark] = useDark();
  const contact = useSyncExternalStore(door.subscribe, door.contact);
  const pages = props.modules
    .flatMap((module) => module.pages)
    .filter((page) => !(page.kind === 'view' && page.hidden));
  const mock = meta.mode === 'MOCK';
  // LIVE (M3 slice 3): the pages read the console's copy of the lab's log. Its time is always on screen.
  const fresh = freshness(meta.followedAt, Date.now());
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [signing, setSigning] = useState(false);
  const signedIn = meta.signedIn;
  const client = useQueryClient();
  // Signed out here in every case. When the sign-in service did not confirm it, the person reads why, and the
  // header shows the reader again without a reload (the note would go with it).
  const leave = () =>
    void signOut(door).then(
      () => location.reload(),
      (e: Error) => {
        say(e.message, 'warn');
        void client.invalidateQueries({ queryKey: ['meta'] });
      },
    );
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

  const link = (page: (typeof pages)[number]) => (
    <NavLink
      key={page.path}
      to={page.path}
      className={({ isActive }) =>
        cx(
          'hidden h-control items-center gap-3 rounded-lg px-3 text-sm font-medium md:flex md:h-10 md:text-base',
          isActive
            ? 'bg-sidebar-accent text-sidebar-foreground'
            : 'text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground',
        )
      }
    >
      <page.icon aria-hidden className="size-4 shrink-0 md:size-5" />
      {page.title}
    </NavLink>
  );
  const main = pages.filter((page) => page.group === 'main');
  const operations = pages.filter((page) => page.group === 'operations');
  const rest = pages.filter((page) => page.group !== 'main' && page.group !== 'operations');
  const heading = (text: string) => (
    <p className="hidden px-3 pt-5 pb-1 text-xs font-semibold tracking-wider text-sidebar-muted uppercase md:block">
      {text}
    </p>
  );
  const initials = meta.actor.name
    .split(/\s+/)
    .map((word) => word[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const who = (
    <>
      <span
        aria-hidden
        className="grid size-8 place-items-center rounded-full bg-accent text-xs font-bold text-accent-foreground"
      >
        {initials}
      </span>
      <span className="flex flex-col text-left leading-tight">
        <span className="text-sm font-semibold">{meta.actor.name}</span>
        <span className="text-xs text-muted-foreground">{roleWords(meta.actor.role)}</span>
      </span>
    </>
  );

  return (
    <div className="flex min-h-dvh flex-col md:h-dvh md:flex-row">
      <nav
        aria-label="Console"
        className="flex shrink-0 items-center justify-between gap-1 bg-sidebar p-2 text-sidebar-foreground md:w-menu md:flex-col md:flex-nowrap md:items-stretch md:justify-start md:p-3"
      >
        <div className="flex items-center gap-3 px-2 py-1 md:mb-5">
          <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground">
            <BrandIcon aria-hidden className="size-5" />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="font-bold">Defense Factory</span>
            <span className="text-xs text-sidebar-muted">AWS operations console</span>
          </span>
        </div>
        {/* On a phone the pages sit behind one menu button (#253); the links below show from md up. */}
        <div className="md:hidden">
          <Menu
            label="Pages"
            trigger={
              <button
                type="button"
                aria-label="Pages"
                className="grid size-9 place-items-center rounded-md text-sidebar-foreground hover:bg-sidebar-accent"
              >
                <ListIcon aria-hidden className="size-5" />
              </button>
            }
          >
            <MenuChoice
              value={pathname}
              onChange={(path) => void navigate(path)}
              options={[...main, ...operations, ...rest].map((page) => ({
                value: page.path,
                label: page.title,
              }))}
            />
          </Menu>
        </div>
        {main.map(link)}
        {operations.length > 0 && heading('Operations')}
        {operations.map(link)}
        {rest.length > 0 && heading('Modules')}
        {rest.map(link)}
      </nav>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-card px-4 py-2 md:px-page">
          <Palette entries={entries} />
          <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            <Badge tone={mock ? 'warn' : 'ok'} className="uppercase">
              {mock ? 'Mock · sample data' : meta.mode}
            </Badge>
            {!mock && (
              <Badge tone={fresh === 'fresh' ? 'plain' : 'warn'}>
                {meta.followedAt === null ? 'Log not read yet' : `Log as of ${sgt(meta.followedAt)}`}
              </Badge>
            )}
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
                  <Button look="quiet" data-part="person">
                    {who}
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
                      more: roleWords(person.role),
                    })),
                  ]}
                />
                {door.person() !== null && (
                  <MenuItem onSelect={() => void navigate('/profile')}>
                    <PersonIcon aria-hidden className="absolute left-2 size-4" />
                    Profile
                  </MenuItem>
                )}
              </Menu>
            ) : signedIn ? (
              <Menu
                label="Who uses the console"
                trigger={
                  <Button look="quiet" data-part="person">
                    {who}
                    <DownIcon aria-hidden className="size-4" />
                  </Button>
                }
              >
                <MenuItem onSelect={() => void navigate('/profile')}>
                  <PersonIcon aria-hidden className="absolute left-2 size-4" />
                  Profile
                </MenuItem>
                <MenuItem onSelect={leave}>
                  <SignOutIcon aria-hidden className="absolute left-2 size-4" />
                  Sign out
                </MenuItem>
              </Menu>
            ) : (
              <>
                <span className="inline-flex items-center gap-2" data-part="person">
                  {who}
                </span>
                {!mock && (
                  <Button look="primary" icon={SignInIcon} onClick={() => setSigning(true)}>
                    Sign in
                  </Button>
                )}
              </>
            )}
          </div>
        </header>
        {!mock && <SignIn open={signing} onClose={() => setSigning(false)} />}
        {!contact.ok && (
          <Banner tone="warn" icon={NoContactIcon}>
            <span>The console server does not answer.</span>
            <span className="tabular font-normal">
              {contact.last === null ? 'No contact yet.' : `Last contact at ${clock(contact.last)}.`} What you
              see may be old.
            </span>
          </Banner>
        )}
        <main className="flex min-h-0 flex-1 flex-col p-4 md:px-page md:py-5">
          <h1 className="mb-4 text-2xl font-bold tracking-title md:text-3xl">{props.title}</h1>
          {props.children}
        </main>
      </div>
    </div>
  );
}
