// ⌘K: every module's commands in one list, plus the saved views and "open finding F-…".
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useList } from '@refinedev/core';
import { Bookmark, FileSearch, Moon, Search, UserRound } from 'lucide-react';
import { Command as CommandRoot, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { MODULES } from '@/modules/index.ts';
import { useSession } from './session.tsx';
import { useTheme } from './theme.ts';
import { ROLE_LABEL } from './types.ts';
import type { Command } from './module.ts';

export function Palette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const { meta, actAs } = useSession();
  const { toggle } = useTheme();
  const [text, setText] = useState('');
  const views = useList<{ id: string; name: string; state: string }>({ resource: 'views', pagination: { mode: 'off' }, queryOptions: { enabled: open } });
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); onOpenChange(!open); } };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [open, onOpenChange]);
  useEffect(() => { if (!open) setText(''); }, [open]);

  const ctx = { navigate, toggleTheme: toggle, actAs };
  const commands: Command[] = [
    ...MODULES.flatMap(m => m.commands ?? []),
    ...views.result.data.map(v => ({ id: `view-${v.id}`, label: `View: ${v.name}`, group: 'Saved views', icon: Bookmark, run: () => navigate(`/findings?${v.state}&view=${v.id}`) })),
    { id: 'theme', label: 'Switch between light and dark', group: 'Settings', icon: Moon, keywords: 'theme dark light', run: () => toggle() },
    ...meta.people.map(p => ({ id: `person-${p.name}`, label: `Act as ${p.name} (${ROLE_LABEL[p.role]})`, group: 'Sample people', icon: UserRound, run: () => actAs(p.name) })),
  ];
  const groups = [...new Set(commands.map(c => c.group))];
  const id = text.trim().toUpperCase().match(/^F-?(\d{1,5})$/);
  const run = (command: Command) => { onOpenChange(false); command.run(ctx); };

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Search and commands" description="Go to a screen, open a saved view, or run a command">
      {/* shadcn v4: the dialog no longer brings its own Command root */}
      <CommandRoot>
      <CommandInput placeholder="Type a command, a view, or a finding number…" value={text} onValueChange={setText} />
      <CommandList>
        <CommandEmpty>Nothing found.</CommandEmpty>
        {text.trim() && (
          <CommandGroup heading="Findings" forceMount>
            {id && <CommandItem forceMount value={`open ${text}`} onSelect={() => { onOpenChange(false); navigate(`/findings/F-${id[1].padStart(5, '0')}`); }}><FileSearch />Open finding F-{id[1].padStart(5, '0')}</CommandItem>}
            <CommandItem forceMount value={`search ${text}`} onSelect={() => { onOpenChange(false); navigate(`/findings?q=${encodeURIComponent(text.trim())}`); }}><Search />Search findings for “{text.trim()}”</CommandItem>
          </CommandGroup>
        )}
        {groups.map(group => (
          <CommandGroup key={group} heading={group}>
            {commands.filter(c => c.group === group).map(c => <CommandItem key={c.id} value={`${c.label} ${c.keywords ?? ''}`} onSelect={() => run(c)}>{c.icon && <c.icon />}{c.label}</CommandItem>)}
          </CommandGroup>
        ))}
      </CommandList>
      </CommandRoot>
    </CommandDialog>
  );
}
