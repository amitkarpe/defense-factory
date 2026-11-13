import { useEffect, useState } from 'react';
import type { SavedGridState, SavedView } from '../../../../contract/views.ts';
import type { ListToolsKit } from '../../kernel/module.ts';
import {
  AlertIcon,
  Banner,
  Button,
  DownIcon,
  Drawer,
  Form,
  Menu,
  MenuCheck,
  MenuChoice,
  MenuNote,
  say,
  TextField,
} from '../../kernel/ui/index.ts';

/** The same question, whatever the order of the keys, the filter values or the columns (#234). */
function sameState(a: SavedGridState, b: SavedGridState): boolean {
  const normal = (s: SavedGridState) => ({
    q: s.q,
    sort: s.sort,
    order: s.order,
    filters: Object.entries(s.filters)
      .filter(([, values]) => values.length)
      .map(([id, values]) => [id, [...values].sort()] as const)
      .sort(([x], [y]) => x.localeCompare(y)),
    columns: [...s.columns].sort(),
  });
  return JSON.stringify(normal(a)) === JSON.stringify(normal(b));
}

/** Only the kit can reach a server, ask permission or apply a question to the grid. */
export function SavedViewsTools({ kit }: { kit: ListToolsKit }) {
  const [round, setRound] = useState(0),
    [loading, setLoading] = useState(true);
  const [error, setError] = useState(''),
    [name, setName] = useState(''),
    [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { get, source } = kit;
  const url = '/v1/views/items?list=' + encodeURIComponent(source);
  // The views of the list on screen only: another list's views never show, also not for a moment (#234).
  const [found, setFound] = useState<{ url: string; views: SavedView[] }>({ url: '', views: [] });
  const views = found.url === url ? found.views : [];
  /** Asks the server again. One fetch, in the effect. */
  const load = () => setRound((n) => n + 1);
  useEffect(() => {
    if (kit.mode !== 'MOCK') return;
    let current = true;
    setLoading(true);
    setError('');
    get<{ data: SavedView[] }>(url)
      .then(
        (answer) => {
          if (current) setFound({ url, views: answer.data });
        },
        (e: Error) => {
          if (current) setError(e.message);
        },
      )
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [get, url, kit.mode, round]);
  if (kit.mode !== 'MOCK') return null;
  const active = views.find((view) => sameState(view.state, kit.state));
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await kit.post('/v1/views/commands/save', { input: { list: source, name, state: kit.state } });
      load();
      setOpen(false);
      setName('');
      say('Saved view.', 'ok');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the view.');
    } finally {
      setBusy(false);
    }
  };
  const remove = async (view: SavedView) => {
    setBusy(true);
    try {
      await kit.post('/v1/views/commands/delete', { input: { id: view.id }, rev: view.revision });
      load();
      say(`Deleted view “${view.name}”. The current grid stays as it is.`, 'ok');
    } catch (e) {
      say(e instanceof Error ? e.message : 'Could not delete the view.', 'danger');
      load();
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Menu
        label="Saved views"
        trigger={
          <Button disabled={busy}>
            Saved views{active ? ': ' + active.name : ''}
            <DownIcon aria-hidden />
          </Button>
        }
      >
        {loading ? (
          <MenuNote>Loading views</MenuNote>
        ) : error ? (
          <MenuNote>{error}</MenuNote>
        ) : views.length === 0 ? (
          <MenuNote>No saved views yet. Set a filter, then save this view.</MenuNote>
        ) : (
          <MenuChoice
            value={active?.id ?? ''}
            options={views.map((v) => ({ value: v.id, label: v.name }))}
            onChange={(id) => {
              const view = views.find((v) => v.id === id);
              if (view) {
                kit.apply(view.state);
                say(`Using view “${view.name}”.`, 'info');
              }
            }}
          />
        )}
      </Menu>
      {error && (
        <Button onClick={load} disabled={loading}>
          Retry views
        </Button>
      )}
      <Menu
        label="Columns"
        trigger={
          <Button>
            Columns
            <DownIcon aria-hidden />
          </Button>
        }
      >
        {kit.columns.map((c) => (
          <MenuCheck
            key={c.id}
            checked={c.opens || kit.state.columns.includes(c.id)}
            disabled={c.opens}
            more={c.opens ? 'Opens the detail' : undefined}
            onChange={() => {
              // The column that opens the detail always shows, also when the saved state leaves it out (#241).
              const shown = (id: string) =>
                kit.state.columns.includes(id) || kit.columns.some((col) => col.id === id && col.opens);
              const columns = kit.columns
                .filter((col) => (col.id === c.id ? !shown(col.id) : shown(col.id)))
                .map((col) => col.id);
              if (columns.length) kit.apply({ ...kit.state, columns });
            }}
          >
            {c.title}
          </MenuCheck>
        ))}
      </Menu>
      {kit.may('views.save') && (
        <Button
          onClick={() => {
            setError('');
            setOpen(true);
          }}
          disabled={busy}
        >
          Save view
        </Button>
      )}
      {active && kit.may('views.delete') && (
        <Button onClick={() => void remove(active)} disabled={busy}>
          Delete view
        </Button>
      )}
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Save this grid view"
        about="Keep the filters, sort and columns. Selections are not saved."
      >
        <Form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <TextField
            label="View name"
            value={name}
            maxLength={60}
            required
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
          {error && (
            <Banner tone="danger" icon={AlertIcon}>
              {error}
            </Banner>
          )}
          <Button type="submit" look="primary" disabled={busy || !name.trim()}>
            {busy ? 'Saving' : 'Save view'}
          </Button>
        </Form>
      </Drawer>
    </>
  );
}
