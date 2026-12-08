// One list page: search, filters, the selection bar, the grid and the detail drawer. A module gives the
// definition (kernel/module.ts) and this part does the rest, the same way for every module.
import { useDataProvider, type CrudFilter } from '@refinedev/core';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router';
import { DoorError, newKey } from '../data/door.ts';
import { useMay } from '../data/may.ts';
import { SEARCH, allowed } from '../data/providers.ts';
import { saveFile } from '../data/save.ts';
import { useSession } from '../data/session.tsx';
import type { ActionKit, Column, ListToolsKit, ListPage as ListDef, SelectionAction } from '../module.ts';
import {
  Badge,
  Button,
  clock,
  count,
  countOf,
  DownIcon,
  Drawer,
  EmptyState,
  EmptyIcon,
  ErrorState,
  Fields,
  AiPanel,
  ReadingPanel,
  FilterIcon,
  Menu,
  MenuCheck,
  MenuNote,
  RefreshIcon,
  say,
  SearchField,
  Form,
  TextField,
} from '../ui/index.ts';
import type { Answer, Load } from './cache.ts';
import { GridView } from './GridView.tsx';
import {
  isNarrowed,
  narrowOf,
  nextSort,
  queryKey,
  readQuery,
  toggleFilter,
  writeQuery,
  type GridQuery,
  type Shape,
} from './query.ts';
import { forServer } from './selection.ts';
import { useGridKeys } from './useGridKeys.ts';
import { useGridQuery } from './useGridQuery.ts';
import { useGridRange } from './useGridRange.ts';
import { useSelection } from './useSelection.ts';

/** The same words as the server's refusal (409), for a selection that the page drops by itself. */
const CHANGED = 'The list changed since you selected. Look again, then select.';
const TYPING_MS = 250;

interface FacetAnswer {
  facets: Record<string, { value: string; count: number }[]>;
}

const filtersOf = (query: GridQuery): CrudFilter[] => [
  { field: SEARCH, operator: 'contains', value: query.q },
  ...Object.entries(query.filters).map(([field, value]): CrudFilter => ({ field, operator: 'in', value })),
];

export function ListPage<T>({ page }: { page: ListDef<T> }) {
  const { door, meta } = useSession();
  const provider = useDataProvider()();
  const shape = useMemo(
    (): Shape => ({
      sorts: page.columns.flatMap((column) => (column.sort ? [column.sort] : [])),
      filters: page.filters.map((filter) => filter.id),
      defaultSort: page.defaultSort,
      columns: page.columns.map((column) => column.id),
    }),
    [page],
  );
  const [query, setQuery] = useGridQuery(shape);

  // One cache for one question of one person. Another question is another cache.
  const question = `${meta.actor.name} ${page.source} ${queryKey(query)}`;
  const asked = useRef(query);
  asked.current = query;
  const load = useMemo<Load<T>>(
    () => (pageNumber, size) =>
      provider.getList({
        resource: page.source,
        pagination: { currentPage: pageNumber + 1, pageSize: size },
        sorters: [{ field: asked.current.sort, order: asked.current.order }],
        filters: filtersOf(asked.current),
      }) as unknown as Promise<Answer<T>>,
    // `question` names everything that the load reads.
    [question, provider],
  );
  const cache = useGridRange(load);
  const total = cache.total ?? 0;

  const narrow = useMemo(() => narrowOf(query), [query]);
  const picked = useSelection(narrow);
  const { selection } = picked;
  const [open, setOpen] = useState<T | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  // An address `?open=<id>` opens that row once the list is loaded. A name that is no row says so, and nothing opens.
  const [params] = useSearchParams();
  const wanted = params.get('open');
  const opened = useRef<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  useEffect(() => {
    if (!wanted) {
      opened.current = null;
      setMissing(null);
      return;
    }
    if (opened.current === wanted || cache.total === null) return;
    const hit = cache.find((line) => page.id(line) === wanted);
    if (hit) {
      opened.current = wanted;
      setMissing(null);
      setOpen(() => hit);
      return;
    }
    // Only the first 200 rows (the first page) are looked through; a longer list says so, it does not fetch by name.
    const checked = Math.min(cache.total, 200);
    const loaded = Array.from({ length: checked }, (_, i) => cache.cell(i).state === 'ready').every(Boolean);
    if (loaded) {
      opened.current = wanted;
      setMissing(wanted);
    }
  }, [wanted, cache, cache.version, page]);

  const row = useCallback(
    (index: number): T | null => {
      const cell = cache.cell(index);
      return cell.state === 'ready' ? cell.row : null;
    },
    [cache],
  );
  const keys = useGridKeys({
    total,
    onTick: useCallback(
      (index: number) => {
        const line = row(index);
        if (line) picked.tick(page.id(line));
        else cache.retry();
      },
      [row, picked, page, cache],
    ),
    onOpen: useCallback(
      (index: number) => {
        const line = row(index);
        if (line) setOpen(() => line);
        else cache.retry();
      },
      [row, cache],
    ),
    // Shift with a move selects every loaded row on the way. A row that is not loaded has no id yet.
    onExtend: useCallback(
      (from: number, to: number) => {
        for (let index = Math.min(from, to); index <= Math.max(from, to); index += 1) {
          const line = row(index);
          if (line) picked.tick(page.id(line), true);
        }
      },
      [row, picked, page],
    ),
  });
  const { setActive } = keys;
  useEffect(() => setActive(0), [cache, setActive]);

  // The source changed while the grid was open: say so, once for each change.
  const updates = cache.updates;
  useEffect(() => {
    if (updates > 0) say('Updated. The list changed, and it was loaded again.', 'info');
  }, [cache, updates]);
  // "All matching" belongs to one revision. At another one the page drops it, as the server would refuse it.
  // Only a selection that is older than the change is dropped: one made on the new rows stays.
  const rev = cache.rev;
  const clear = picked.clear;
  useEffect(() => {
    if (selection.all && rev !== null && rev !== selection.rev) {
      clear();
      say(CHANGED, 'warn');
    }
  }, [selection, rev, clear]);

  // The server answers again: ask again for what failed while it was away.
  const contact = useSyncExternalStore(door.subscribe, door.contact);
  useEffect(() => {
    if (contact.ok) cache.retry();
  }, [contact.ok, cache]);

  // The search field: the address changes when the typing stops.
  const [typed, setTyped] = useState(query.q);
  const urlText = useRef(query.q);
  if (urlText.current !== query.q) {
    urlText.current = query.q;
    if (typed !== query.q) setTyped(query.q);
  }
  useEffect(() => {
    if (typed === asked.current.q) return;
    const timer = setTimeout(() => setQuery({ ...asked.current, q: typed }), TYPING_MS);
    return () => clearTimeout(timer);
  }, [typed, setQuery]);

  const facets = useQuery({
    queryKey: ['facets', meta.actor.name, page.source, narrow, rev],
    queryFn: async () =>
      (await provider.custom!({ url: `${page.source}/facets`, method: 'get', filters: filtersOf(query) }))
        .data as unknown as FacetAnswer,
    enabled: page.filters.length > 0 && rev !== null,
    placeholderData: keepPreviousData,
  });

  const selectedCount = picked.count(total);
  // The one line of an action that shows for one line only. It is null while that line is not loaded.
  const one = ((): T | null => {
    if (selectedCount !== 1) return null;
    if (selection.all) return cache.find((line) => !selection.except.has(page.id(line)));
    const [id] = [...selection.ids];
    return id === undefined ? null : cache.find((line) => page.id(line) === id);
  })();
  const all = selection.all && selection.except.size === 0 ? 'all' : selectedCount > 0 ? 'some' : 'none';
  const kit = useMemo<ActionKit>(
    () => ({ post: (path, body) => door.post(path, body, newKey()), get: door.get, save: saveFile }),
    [door],
  );
  // The page's lifetime: an action that follows work stops when the person leaves this page (PR #270).
  const life = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    life.current = controller;
    return () => controller.abort();
  }, []);
  // The first page, and only when every row of it is loaded. A tool reads this instead of asking again:
  // a second read can stay on an older answer while this list has already moved on (the fleet example plan).
  const rows: unknown[] = [];
  if (cache.total !== null) {
    const count = Math.min(cache.total, cache.size);
    for (let i = 0; i < count; i += 1) {
      const cell = cache.cell(i);
      if (cell.state !== 'ready') {
        rows.length = 0;
        break;
      }
      rows.push(cell.row);
    }
  }
  const tools: ListToolsKit = {
    ...kit,
    rows,
    source: page.source,
    mode: meta.mode,
    state: { ...query, columns: query.columns?.length ? query.columns : page.columns.map((c) => c.id) },
    columns: page.columns.map(({ id, title, opens }) => ({ id, title, opens: !!opens })),
    may: (action) => allowed(meta, action),
    apply: (state) => {
      setOpen(null);
      setQuery(readQuery(writeQuery(state, shape), shape));
    },
  };
  const Tools = page.Tools;
  // The column that opens a row's detail always shows, also in a saved view without it (#234).
  const visible = query.columns?.length
    ? page.columns.filter((c) => c.opens || query.columns!.includes(c.id))
    : page.columns;
  const run = async <A,>(action: SelectionAction<A>, answer?: string, whole?: number) => {
    try {
      // An empty answer says nothing: the action stopped by itself (a page that the person left).
      const words = await action.run(
        forServer(selection),
        { ...kit, signal: life.current?.signal },
        answer,
        whole,
      );
      if (words) say(words, 'ok');
      // A command may have changed the list (M3: Approve): look again, so the grid shows it now.
      void cache.check();
    } catch (error) {
      say(error instanceof Error ? error.message : 'It failed.', 'danger');
      // A refusal for a changed list: look again now, so the grid shows the list as it is.
      if (error instanceof DoorError && error.status === 409) void cache.check();
    }
  };
  // An open drawer follows the newest copy of its row: the list asks the source again every few seconds, so a proof
  // that the scanner fills in later shows in the drawer without closing it (G41 slice 2.3b).
  const shown = open ? (cache.find((row) => page.id(row) === page.id(open)) ?? open) : null;
  const Extra = page.Extra;
  const detail = shown
    ? page.detail(shown, {
        mode: meta.mode,
        may: (action) => allowed(meta, action),
      })
    : null;
  const firstError = cache.firstError();

  return (
    <div ref={frame} className="flex min-h-0 flex-1 flex-col gap-3">
      {Tools && (
        <div className="flex flex-wrap items-center gap-2">
          <Tools kit={tools} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {page.search && (
          <SearchField
            label={page.search}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            className="w-72 max-w-full"
          />
        )}
        {page.filters.map((filter) => {
          const ticked = query.filters[filter.id] ?? [];
          const values = facets.data?.facets[filter.id] ?? [];
          return (
            <Menu
              key={filter.id}
              label={filter.title}
              trigger={
                <Button icon={FilterIcon} data-filter={filter.id}>
                  {filter.title}
                  {ticked.length > 0 && <Badge tone="info">{ticked.length}</Badge>}
                  <DownIcon aria-hidden className="size-4" />
                </Button>
              }
            >
              {values.map((entry) => (
                <MenuCheck
                  key={entry.value}
                  checked={ticked.includes(entry.value)}
                  onChange={() => setQuery(toggleFilter(query, filter.id, entry.value))}
                  more={count(entry.count)}
                >
                  {entry.value}
                </MenuCheck>
              ))}
              {values.length === 0 && (
                <MenuNote>{facets.isError ? 'Could not load the values.' : 'Loading'}</MenuNote>
              )}
            </Menu>
          );
        })}
        {isNarrowed(query) && (
          <Button look="quiet" onClick={() => setQuery({ ...query, q: '', filters: {} })}>
            Clear the filter
          </Button>
        )}
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2 text-sm text-muted-foreground">
          {!contact.ok && <Badge tone="warn">Old data</Badge>}
          <span data-part="total" className="tabular">
            {cache.total === null ? (firstError ? 'Not loaded' : 'Loading') : countOf(total, page.noun)}
          </span>
          {cache.asOf && <span className="tabular">as of {clock(cache.asOf)}</span>}
          <Button
            look="quiet"
            icon={RefreshIcon}
            label="Look for changes"
            onClick={() => void cache.check()}
          />
        </div>
      </div>

      <div className="flex min-h-control flex-wrap items-center gap-2 text-sm" data-part="selection">
        <span className="tabular font-medium">
          {selectedCount === 0
            ? `No ${page.noun[0]} selected`
            : selection.all
              ? `${count(selectedCount)} of ${countOf(total, page.noun)} selected`
              : `${countOf(selectedCount, page.noun)} selected`}
        </span>
        {selectedCount > 0 && (
          <Button look="quiet" onClick={picked.clear}>
            Clear
          </Button>
        )}
        {page.actions
          .filter((action) => !action.mockOnly || meta.mode === 'MOCK')
          .filter((action) => !action.shown || (one !== null && action.shown(one)))
          .map((action) => (
            <ActionButton
              key={action.id}
              action={action}
              disabled={action.one ? selectedCount !== 1 : selectedCount === 0}
              onRun={run}
            />
          ))}
      </div>

      {missing && (
        <p role="status" data-part="open-missing" className="rounded-lg border bg-card p-3 text-sm">
          No {page.noun[0]} named “{missing}” was found
          {cache.total !== null && cache.total > 200 ? ' in the first 200 rows' : ' in this list'}.
        </p>
      )}

      {firstError ? (
        <ErrorState
          title={`Could not load the ${page.noun[1]}`}
          text={firstError}
          className="rounded-lg border"
        >
          <Button icon={RefreshIcon} onClick={() => cache.retry()}>
            Try again
          </Button>
        </ErrorState>
      ) : cache.total === 0 ? (
        <div className="flex min-h-64 flex-1 rounded-lg border bg-card">
          {isNarrowed(query) ? (
            <EmptyState
              icon={FilterIcon}
              title={`No ${page.noun[0]} matches`}
              text="Nothing matches this search and these filters."
            >
              <Button onClick={() => setQuery({ ...query, q: '', filters: {} })}>Clear the filter</Button>
            </EmptyState>
          ) : (
            <EmptyState icon={EmptyIcon} title={page.empty.title} text={page.empty.text} />
          )}
        </div>
      ) : (
        <GridView
          label={page.title}
          columns={visible}
          cache={cache}
          rowId={page.id}
          sort={query}
          onSort={(column: Column<T>) => column.sort && setQuery(nextSort(query, column.sort, column.first))}
          isSelected={picked.isSelected}
          all={all}
          allLabel={`Select all ${countOf(total, page.noun)} that match`}
          onAll={() => (all === 'all' ? picked.clear() : rev !== null && picked.selectAll(rev))}
          onTick={(line) => picked.tick(page.id(line))}
          onOpen={(line: T) => setOpen(() => line)}
          keys={keys}
        />
      )}

      <Drawer
        open={detail !== null}
        onClose={() => setOpen(null)}
        title={detail?.title ?? ''}
        about={detail?.about}
        onPrint={detail?.print ? () => window.print() : undefined}
        returnFocus={() => frame.current?.querySelector<HTMLElement>('[role="row"][tabindex="0"]')?.focus()}
      >
        {detail?.panel && <ReadingPanel parts={detail.panel} />}
        {/* The sample page has no AI model, but a person looks for the button here: it says so when pressed. */}
        {detail?.panel && meta.mode !== 'LIVE' && (
          <AiPanel sample busy={false} answer={null} why="" onAsk={() => undefined} />
        )}
        {detail?.fields && <Fields fields={detail.fields} />}
        {Extra && shown && <Extra key={page.id(shown)} row={shown} kit={tools} />}
      </Drawer>
    </div>
  );
}

/** A button of the selection bar. It shows only when the person's role has the action. */
function ActionButton<T>(props: {
  action: SelectionAction<T>;
  disabled: boolean;
  onRun(action: SelectionAction<T>, answer?: string, whole?: number): Promise<void>;
}) {
  const may = useMay(props.action.action);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState('');
  const [written, setWritten] = useState(() => String(props.action.whole?.start ?? ''));
  if (!may) return null;
  const go = (justAsked?: string, whole?: number) => {
    setBusy(true);
    void props.onRun(props.action, justAsked, whole).finally(() => setBusy(false));
  };
  const { ask, whole } = props.action;
  // A whole number is checked here, in words, before anything is sent: the server checks it again.
  const start = () => {
    if (!whole) return go();
    const problem = whole.problem(written);
    if (problem) return say(problem, 'danger');
    go(undefined, Number(written));
  };
  return (
    <>
      {whole && (
        <TextField
          label={whole.label}
          type="number"
          min={whole.min}
          max={whole.max}
          value={written}
          onChange={(event) => setWritten(event.target.value)}
          className="w-36"
        />
      )}
      <Button
        look="primary"
        icon={props.action.icon}
        disabled={props.disabled || busy}
        data-action={props.action.id}
        title={props.action.tip}
        onClick={() => (ask ? setAsking(true) : start())}
      >
        {props.action.title}
      </Button>
      {ask && (
        <Drawer open={asking} onClose={() => setAsking(false)} title={props.action.title} about={ask.about}>
          <Form
            onSubmit={(event) => {
              event.preventDefault();
              setAsking(false);
              go(answer.trim());
              setAnswer('');
            }}
          >
            <TextField
              label={ask.label}
              required
              maxLength={200}
              autoFocus
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
            />
            {ask.note && !answer.trim() && <p className="text-sm text-muted-foreground">{ask.note}</p>}
            <Button look="primary" icon={props.action.icon} type="submit" disabled={!answer.trim()}>
              {props.action.title}
            </Button>
          </Form>
        </Drawer>
      )}
    </>
  );
}
