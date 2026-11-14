// The grid's rows, in pages, with one rule above all (docs/foundation/M1.md, section 5.3):
// ONE REVISION ON SCREEN. The cache belongs to one question (filter, search, sort) and one revision of the
// source. Another question gets another cache, so a late page of the old filter has no way to the screen.
// When an answer brings another revision, everything is dropped and the pages in view are asked again.
// An answer that was asked before the drop is thrown away when it arrives, whatever it says.
// This file has no React and no kit code in it.
export const PAGE_SIZE = 200;
/** How many pages stay in memory. The ones far from the view go first. */
export const KEEP_PAGES = 30;

export interface Answer<T> {
  data: T[];
  total: number;
  rev: string;
  asOf: string;
}
/** Reads one page of the list: `page` counts from 0, and `size` is how many rows a page has. */
export type Load<T> = (page: number, size: number) => Promise<Answer<T>>;
export type Cell<T> = { state: 'ready'; row: T } | { state: 'loading' } | { state: 'failed' };
type Page<T> = { state: 'ready'; rows: T[] } | { state: 'loading' } | { state: 'failed'; error: string };

const words = (error: unknown): string => (error instanceof Error ? error.message : 'It failed.');

export class GridCache<T> {
  /** The revision of every row in the cache. Null: not known (nothing loaded yet, or just dropped). */
  rev: string | null = null;
  /** How many rows the answer to this question has. Null before the first answer. */
  total: number | null = null;
  /** The time of the newest read. */
  asOf: string | null = null;
  /** How many times the source changed while this cache was open. */
  updates = 0;
  /** Moves with every change that a view must draw. */
  version = 0;
  readonly size: number;
  private readonly load: Load<T>;
  private readonly pages = new Map<number, Page<T>>();
  private readonly listeners = new Set<() => void>();
  /** Moves when the cache is dropped. An answer of an older generation is late, and is thrown away. */
  private generation = 0;
  /** The first and the last page in view. */
  private view: [number, number] = [0, 0];

  constructor(load: Load<T>, size: number = PAGE_SIZE) {
    this.load = load;
    this.size = size;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  /** The rows from `first` to `last` are in view: every page that they touch is loaded. */
  want(first: number, last: number): void {
    const end = this.total === null ? last : Math.min(last, Math.max(0, this.total - 1));
    this.view = [Math.floor(Math.max(0, first) / this.size), Math.floor(Math.max(0, end) / this.size)];
    let asked = false;
    for (let page = this.view[0]; page <= this.view[1]; page += 1) {
      if (!this.pages.has(page)) {
        this.ask(page);
        asked = true;
      }
    }
    if (asked) {
      this.forget();
      this.changed();
    }
  }

  cell(index: number): Cell<T> {
    const page = this.pages.get(Math.floor(index / this.size));
    if (!page || page.state === 'loading') return { state: 'loading' };
    if (page.state === 'failed') return { state: 'failed' };
    const row = page.rows[index % this.size];
    return row === undefined ? { state: 'loading' } : { state: 'ready', row };
  }

  /**
   * The loaded copy of one row. A view asks with every redraw, so an open detail shows the newest words of the source
   * (a fix whose scanner check arrives minutes later) without being closed. Null: that row is not loaded.
   */
  find(has: (row: T) => boolean): T | null {
    for (const page of this.pages.values()) {
      if (page.state !== 'ready') continue;
      const row = page.rows.find(has);
      if (row) return row;
    }
    return null;
  }

  /** The page of a row that could not be loaded: its rows (counted from 1) and the server's words. */
  problem(index: number): { page: number; from: number; to: number; error: string } | null {
    const number = Math.floor(index / this.size);
    const page = this.pages.get(number);
    if (page?.state !== 'failed') return null;
    const to = Math.min((number + 1) * this.size, this.total ?? Infinity);
    return { page: number, from: number * this.size + 1, to, error: page.error };
  }

  /** Nothing is known yet and the first read failed: the whole list could not be loaded. */
  firstError(): string | null {
    if (this.total !== null) return null;
    for (const page of this.pages.values()) if (page.state === 'failed') return page.error;
    return null;
  }

  /** Asks again for one failed page, or for every failed page in view. */
  retry(page?: number): void {
    const again = [...this.pages].filter(
      ([number, entry]) =>
        entry.state === 'failed' &&
        (page === undefined ? number >= this.view[0] && number <= this.view[1] : number === page),
    );
    for (const [number] of again) this.ask(number);
    if (again.length) this.changed();
  }

  /** Asks the server for one row to learn the revision. Another revision drops the cache. */
  async check(): Promise<void> {
    const generation = this.generation;
    let answer: Answer<T>;
    try {
      answer = await this.load(0, 1);
    } catch {
      return; // The rows stay as they are. The door knows that the server did not answer.
    }
    if (generation !== this.generation) return;
    if (this.rev !== null && answer.rev !== this.rev) return this.drop();
    if (this.rev !== null) {
      this.asOf = answer.asOf;
      this.changed();
    }
  }

  private ask(page: number): void {
    const generation = this.generation;
    const mine: Page<T> = { state: 'loading' };
    this.pages.set(page, mine);
    // An answer counts only while this request is still the page's entry. A page that was forgotten while it
    // loaded stays forgotten, so the cache never holds more pages than it keeps.
    const stale = (): boolean => generation !== this.generation || this.pages.get(page) !== mine;
    this.load(page, this.size).then(
      (answer) => {
        if (stale()) return; // late: asked before a drop, or forgotten
        if (this.rev !== null && answer.rev !== this.rev) return this.drop();
        this.rev = answer.rev;
        this.total = answer.total;
        this.asOf = answer.asOf;
        this.pages.set(page, { state: 'ready', rows: answer.data });
        this.changed();
      },
      (error: unknown) => {
        if (stale()) return;
        this.pages.set(page, { state: 'failed', error: words(error) });
        this.changed();
      },
    );
  }

  /** The source is at another revision. Nothing of the old one stays; only answers asked from now on count. */
  private drop(): void {
    this.generation += 1;
    this.rev = null;
    this.pages.clear();
    this.updates += 1;
    for (let page = this.view[0]; page <= this.view[1]; page += 1) this.ask(page);
    this.changed();
  }

  private forget(): void {
    if (this.pages.size <= KEEP_PAGES) return;
    const middle = (this.view[0] + this.view[1]) / 2;
    const far = [...this.pages.keys()].sort((a, b) => Math.abs(b - middle) - Math.abs(a - middle));
    for (const page of far.slice(0, this.pages.size - KEEP_PAGES)) this.pages.delete(page);
  }

  private changed(): void {
    this.version += 1;
    for (const listener of this.listeners) listener();
  }
}
