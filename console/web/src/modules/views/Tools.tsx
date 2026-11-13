import { useEffect, useState } from 'react';
import type { SavedView } from '../../../../contract/views.ts';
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

/** Only the kit can reach a server, ask permission or apply a question to the grid. */
export function SavedViewsTools({ kit }: { kit: ListToolsKit }) {
  const [views, setViews] = useState<SavedView[]>([]),
    [loading, setLoading] = useState(true);
  const [error, setError] = useState(''),
    [name, setName] = useState(''),
    [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { get, source } = kit;
  const url = '/v1/views/items?list=' + encodeURIComponent(source);
  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setViews((await get<{ data: SavedView[] }>(url)).data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load saved views.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    if (kit.mode !== 'MOCK') return;
    let current = true;
    get<{ data: SavedView[] }>(url)
      .then(
        (answer) => {
          if (current) setViews(answer.data);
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
  }, [get, url, kit.mode]);
  if (kit.mode !== 'MOCK') return null;
  const active = views.find((view) => JSON.stringify(view.state) === JSON.stringify(kit.state));
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await kit.post('/v1/views/commands/save', { input: { list: source, name, state: kit.state } });
      await load();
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
      await load();
      say(`Deleted view “${view.name}”. The current grid stays as it is.`, 'ok');
    } catch (e) {
      say(e instanceof Error ? e.message : 'Could not delete the view.', 'danger');
      await load();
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
        <Button onClick={() => void load()} disabled={loading}>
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
            checked={kit.state.columns.includes(c.id)}
            onChange={() => {
              const columns = kit.state.columns.includes(c.id)
                ? kit.state.columns.filter((id) => id !== c.id)
                : kit.columns
                    .filter((column) => kit.state.columns.includes(column.id) || column.id === c.id)
                    .map((column) => column.id);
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
