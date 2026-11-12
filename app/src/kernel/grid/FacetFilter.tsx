// A filter button whose choices and counts come from the server's facets. Ticked values show on the button, with a clear ✕.
import { Check, ChevronDown, X } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { num } from '../format.ts';

export interface FacetOption { value: string; label?: string; count?: number }
interface Props { label: string; options: FacetOption[]; selected: string[]; onChange: (values: string[]) => void; single?: boolean; search?: boolean; testid?: string }

export function FacetFilter({ label, options, selected, onChange, single, search, testid }: Props) {
  const text = (value: string) => options.find(o => o.value === value)?.label ?? value;
  const pick = (value: string) => {
    if (single) return onChange(selected.includes(value) ? [] : [value]);
    onChange(selected.includes(value) ? selected.filter(v => v !== value) : [...selected, value]);
  };
  return (
    <div className="inline-flex">
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" data-testid={testid} className={cn('h-8', selected.length && 'rounded-r-none border-primary/50 bg-accent text-accent-foreground')}>
            <span className={cn(selected.length && 'font-normal opacity-80')}>{label}{selected.length ? ':' : ''}</span>
            {selected.length > 0 && <span className="max-w-44 truncate font-semibold">{selected.length > 2 ? `${selected.length} chosen` : selected.map(text).join(', ')}</span>}
            {!selected.length && <ChevronDown className="opacity-50" />}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-0">
          <Command>
            {search && <CommandInput placeholder={`Find ${label.toLowerCase()}…`} />}
            <CommandList>
              <CommandEmpty>Nothing found.</CommandEmpty>
              <CommandGroup>
                {options.map(o => {
                  const on = selected.includes(o.value);
                  return (
                    <CommandItem key={o.value} value={o.label ?? o.value} onSelect={() => pick(o.value)} data-testid={testid && `${testid}-${o.value}`}>
                      <span className={cn('grid size-4 place-items-center rounded-sm border', on && 'border-primary bg-primary text-primary-foreground')}>{on && <Check className="size-3" />}</span>
                      <span className="flex-1 truncate">{o.label ?? o.value}</span>
                      {o.count !== undefined && <span className="tabular text-xs text-muted-foreground">{num(o.count)}</span>}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {selected.length > 0 && (
        <Button variant="outline" size="icon-sm" aria-label={`Clear ${label}`} className="h-8 rounded-l-none border-l-0 border-primary/50 bg-accent text-accent-foreground" onClick={() => onChange([])}><X /></Button>
      )}
    </div>
  );
}
