import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import { RequestError } from './errors.js';
import { nameKey, nameWords } from './names.js';

export type LabelValue = string | number | boolean;
export type Labels = Record<string, LabelValue | LabelValue[]>;

export interface LinkId {
  from: string;
  type: string;
  to: string;
}

export interface LinkInput extends LinkId {
  /** Reads the same from either end, such as "friend of". */
  both_ways: boolean;
  since: string | null;
  until: string | null;
  note: string | null;
}

export interface ThingInput {
  id: string;
  name: string | null;
  other_names: string[];
  labels: Labels;
}

export interface Collection {
  id: number;
  name: string;
}

/** A link between two things, by their row numbers. The same one from several sources is one edge. */
export interface Edge {
  from: number;
  to: number;
  type: number;
  both: number;
}

/** A link as it is shown. */
export interface Link extends LinkId {
  both_ways?: true;
  sources: string[];
  /** What each source says about it, if any says more than that it exists. */
  details?: { source: string; since?: string; until?: string; note?: string }[];
}

export interface Thing {
  id: string;
  name?: string;
  labels?: Labels;
}

/** Whether a link counts today. */
export type LinkState = 'current' | 'ended' | 'not_started';

/** Which stored links to list. */
export interface LinkListing {
  /** Part of the id or a name of either thing. */
  match: string | null;
  /** Ids. Both ends of a link must be among them. */
  among: string[] | null;
  type: string | null;
  source: string | null;
  state: LinkState | null;
  after: number;
  limit: number;
}

/** A link as one source gave it. */
export interface StoredLink extends LinkId {
  from_name?: string;
  to_name?: string;
  both_ways?: true;
  source: string;
  since?: string;
  until?: string;
  note?: string;
  state: LinkState;
}

/** Which stored things to list. */
export interface ThingListing {
  /** Part of an id or name. */
  match: string | null;
  filter: Labels | null;
  linked: boolean | null;
  after: string | null;
  limit: number;
}

export interface StoredThing extends Thing {
  other_names?: string[];
  links: number;
  /** Whether it was sent itself, and so stays when its last link goes. */
  kept: boolean;
}

export type Direction = 'out' | 'in' | 'both';

/** Which links of a thing to look at. Null means all types, both ways. */
export type Follow = { type: number; direction: Direction }[] | null;

export interface TypeInput {
  type: string;
  description: string | null;
}

export interface Changes {
  added: number;
  updated: number;
  unchanged: number;
  /** Types that were added to the collection's list, if any were. */
  new_types?: string[];
}

const SCHEMA = `
  CREATE TABLE collections (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE);
  CREATE TABLE sources (
    id INTEGER PRIMARY KEY AUTOINCREMENT, collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    name TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE (collection_id, name)
  );
  -- The types of link that a collection allows. They stay when no link has them.
  CREATE TABLE types (
    id INTEGER PRIMARY KEY AUTOINCREMENT, collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    name TEXT NOT NULL, description TEXT, UNIQUE (collection_id, name)
  );
  -- "kept" is 1 for a thing that was sent itself. One that only links mention lasts as long as they do.
  CREATE TABLE things (
    id INTEGER PRIMARY KEY AUTOINCREMENT, collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    thing_id TEXT NOT NULL, name TEXT, labels TEXT NOT NULL DEFAULT '{}', kept INTEGER NOT NULL DEFAULT 0,
    UNIQUE (collection_id, thing_id)
  );
  CREATE TABLE names (
    id INTEGER PRIMARY KEY AUTOINCREMENT, thing INTEGER NOT NULL REFERENCES things(id) ON DELETE CASCADE,
    collection_id INTEGER NOT NULL, name TEXT NOT NULL, key TEXT NOT NULL
  );
  CREATE INDEX names_thing ON names(thing);
  CREATE INDEX names_key ON names(collection_id, key);
  CREATE TABLE name_words (
    collection_id INTEGER NOT NULL, word TEXT NOT NULL, name_id INTEGER NOT NULL REFERENCES names(id) ON DELETE CASCADE,
    PRIMARY KEY (collection_id, word, name_id)
  ) WITHOUT ROWID;
  CREATE INDEX name_words_name ON name_words(name_id);
  -- One row for each link from each source. One that goes both ways is kept with its ends in alphabetical order.
  CREATE TABLE links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_id INTEGER NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
    from_thing INTEGER NOT NULL REFERENCES things(id) ON DELETE CASCADE,
    type_id INTEGER NOT NULL REFERENCES types(id) ON DELETE CASCADE,
    to_thing INTEGER NOT NULL REFERENCES things(id) ON DELETE CASCADE,
    both_ways INTEGER NOT NULL, since TEXT, until TEXT, note TEXT,
    UNIQUE (source_id, from_thing, type_id, to_thing)
  );
  -- These two hold everything needed to walk along links, in each direction.
  CREATE INDEX links_from ON links(from_thing, type_id, both_ways, to_thing, since, until);
  CREATE INDEX links_to ON links(to_thing, type_id, both_ways, from_thing, since, until);
  CREATE INDEX links_type ON links(type_id);
`;

/** Matches text that has this in it, for LIKE with ESCAPE '\\'. */
const containing = (text: string): string => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

const asList = <T>(value: T | T[]): T[] => (Array.isArray(value) ? value : [value]);

/** Every label in the filter must match. In lists, one item in common is enough. */
export function matchesFilter(labels: Labels, filter: Labels): boolean {
  return Object.entries(filter).every(([name, wanted]) => {
    if (!Object.hasOwn(labels, name)) return false;
    const has = asList(labels[name]!);
    return asList(wanted).some(value => has.includes(value));
  });
}

const optional = <T extends object>(fields: T): Partial<T> =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== null && value !== undefined)) as Partial<T>;

/** The date in a time zone, as YYYY-MM-DD. Dates written that way can be compared as text. */
export function dateIn(timeZone: string, now: number): string {
  const parts = new Intl.DateTimeFormat('en', { timeZone, calendar: 'gregory', numberingSystem: 'latn', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (type: string) => parts.find(each => each.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function unlisted(collection: Collection, types: string[], advice: string): RequestError {
  const shown = types.slice(0, 5).map(type => `"${type}"`).join(', ') + (types.length > 5 ? ` and ${types.length - 5} more` : '');
  return new RequestError(400, 'unknown_type', `Not on this collection's list of types: ${shown}. ${advice.replace('LIST', `/collections/${collection.name}/types`)}`, { unknown_types: types });
}

interface ThingRow {
  thing_id: string;
  name: string | null;
  labels: string;
}

export class Store {
  private readonly db: DatabaseSync;
  private readonly statements = new Map<string, StatementSync>();

  private date = { minute: -1, text: '' };

  /** @param timeZone where the day starts and ends, for links with dates */
  constructor(private readonly file: string, private readonly timeZone = 'UTC') {
    mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    this.db.function('labels_match', { deterministic: true }, (labels, filter) =>
      Number(matchesFilter(JSON.parse(String(labels)) as Labels, JSON.parse(String(filter)) as Labels)));
    const { user_version: version } = this.db.prepare('PRAGMA user_version').get() as { user_version: number };
    if (version > 1) throw new Error('The data was made by a newer version of local-graph');
    if (version === 0) {
      this.transaction(() => {
        this.db.exec(SCHEMA);
        this.db.exec('PRAGMA user_version = 1');
      });
    }
  }

  close(): void {
    this.db.close();
  }

  /** Throws if the data can't be read. */
  check(): void {
    // Once open, a file can still be read after it has been deleted, but everything is lost at the next restart.
    if (!existsSync(this.file)) throw new Error('The database file is gone');
    this.db.prepare('SELECT (SELECT count(*) FROM collections), (SELECT id FROM links LIMIT 1), (SELECT id FROM things LIMIT 1)').get();
  }

  private today(): string {
    const minute = Math.floor(Date.now() / 60_000);
    if (minute !== this.date.minute) {
      const text = dateIn(this.timeZone, minute * 60_000);
      // Statements have the date in them, so yesterday's are of no more use.
      if (text !== this.date.text) this.statements.clear();
      this.date = { minute, text };
    }
    return this.date.text;
  }

  /** Leaves out links that have ended or not started, unless any date will do. */
  private onDate(anyDate: boolean): string {
    if (anyDate) return '';
    const today = this.today();
    return ` AND (since IS NULL OR since <= '${today}') AND (until IS NULL OR until >= '${today}')`;
  }

  /** A separate connection, which keeps seeing the data as it is now. The caller closes it. */
  snapshot(): DatabaseSync {
    const db = new DatabaseSync(this.file, { readOnly: true });
    db.exec('BEGIN');
    db.prepare('SELECT count(*) FROM collections').get();
    return db;
  }

  /** All of the work is kept, or none of it. */
  transaction<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK');
      throw err;
    }
  }

  private sql(text: string): StatementSync {
    let statement = this.statements.get(text);
    if (!statement) this.statements.set(text, (statement = this.db.prepare(text)));
    return statement;
  }

  private one<T>(text: string, ...values: (string | number)[]): T | undefined {
    return this.sql(text).get(...values) as T | undefined;
  }

  private many<T>(text: string, ...values: (string | number)[]): T[] {
    return this.sql(text).all(...values) as T[];
  }

  // ── Collections ────────────────────────────────────────────────────────────

  collections(): Collection[] {
    return this.many('SELECT id, name FROM collections ORDER BY name');
  }

  find(name: string): Collection | null {
    return this.one<Collection>('SELECT id, name FROM collections WHERE name = ?', name) ?? null;
  }

  get(name: string): Collection {
    const collection = this.find(name);
    if (!collection) throw new RequestError(404, 'unknown_collection', `No collection named ${name}`);
    return collection;
  }

  /** Finds a collection, or makes it. */
  open(name: string): Collection {
    return this.find(name) ?? { id: Number(this.sql('INSERT INTO collections (name) VALUES (?)').run(name).lastInsertRowid), name };
  }

  remove(name: string): void {
    const { id } = this.get(name);
    this.sql('DELETE FROM collections WHERE id = ?').run(id);
  }

  counts(collection: Collection): { things: number; links: number } {
    return {
      things: this.one<{ n: number }>('SELECT count(*) AS n FROM things WHERE collection_id = ?', collection.id)!.n,
      links: this.one<{ n: number }>('SELECT count(*) AS n FROM links WHERE type_id IN (SELECT id FROM types WHERE collection_id = ?)', collection.id)!.n,
    };
  }

  describe({ id }: Pick<Collection, 'id'>): { unlinked: number; types: unknown[]; sources: unknown[] } {
    return {
      unlinked: this.one<{ n: number }>(
        `SELECT count(*) AS n FROM things t WHERE collection_id = ? AND kept = 1
           AND NOT EXISTS (SELECT 1 FROM links WHERE from_thing = t.id) AND NOT EXISTS (SELECT 1 FROM links WHERE to_thing = t.id)`,
        id,
      )!.n,
      types: this.types({ id }),
      sources: this.many('SELECT name AS source, (SELECT count(*) FROM links WHERE source_id = sources.id) AS links, updated_at FROM sources WHERE collection_id = ? ORDER BY name', id),
    };
  }

  // ── Types of link ──────────────────────────────────────────────────────────

  types({ id }: Pick<Collection, 'id'>): { type: string; description?: string; links: number }[] {
    const rows = this.many<{ type: string; description: string | null; links: number }>(
      'SELECT name AS type, description, (SELECT count(*) FROM links WHERE type_id = types.id) AS links FROM types WHERE collection_id = ? ORDER BY name',
      id,
    );
    return rows.map(({ type, description, links }) => ({ type, ...(description !== null && { description }), links }));
  }

  /** Only inside a transaction. Adds types to the list, or replaces their descriptions. */
  putTypes(collection: Collection, types: TypeInput[]): void {
    for (const { type, description } of types) {
      this.sql(
        `INSERT INTO types (collection_id, name, description) VALUES (?1, ?2, nullif(?3, ''))
         ON CONFLICT (collection_id, name) DO UPDATE SET description = excluded.description`,
      ).run(collection.id, type, description ?? '');
    }
  }

  private needType(collection: Collection, type: string): number {
    const row = this.typeRow(collection, type);
    if (row === null) throw new RequestError(404, 'unknown_type', `This collection's list has no type ${type}`);
    return row;
  }

  renameType(name: string, from: string, to: string): void {
    this.transaction(() => {
      const collection = this.get(name);
      const row = this.needType(collection, from);
      if (this.typeRow(collection, to) !== null) throw new RequestError(409, 'type_exists', `The type ${to} already exists. To make the two into one, use POST /collections/${name}/types/merge`);
      this.sql('UPDATE types SET name = ? WHERE id = ?').run(to, row);
    });
  }

  /**
   * Gives every link of one type another type, and takes the first off the list. A source may have the same link
   * under both. If they say the same, one goes. If not, it is refused, unless "keep" says which type's to keep.
   */
  mergeTypes(name: string, from: string, into: string, keep: 'from' | 'into' | null): { changed: number; joined: number } {
    return this.transaction(() => {
      const collection = this.get(name);
      const [old, remaining] = [this.needType(collection, from), this.needType(collection, into)];
      type Row = { id: number; source_id: number; a: number; b: number; both_ways: number; since: string | null; until: string | null; note: string | null };
      const columns = 'id, source_id, from_thing AS a, to_thing AS b, both_ways, since, until, note';
      const result = { changed: 0, joined: 0 };
      let conflicts = 0;
      const examples: { source: string; from: string; to: string }[] = [];
      for (const link of this.many<Row>(`SELECT ${columns} FROM links WHERE type_id = ?`, old)) {
        const same = this.many<Row>(
          `SELECT ${columns} FROM links WHERE source_id = ? AND type_id = ?
             AND ((from_thing = ? AND to_thing = ?) OR (from_thing = ? AND to_thing = ? AND (both_ways = 1 OR ? = 1)))`,
          link.source_id, remaining, link.a, link.b, link.b, link.a, link.both_ways,
        );
        const agree = same.every(row => row.a === link.a && row.both_ways === link.both_ways && row.since === link.since && row.until === link.until && row.note === link.note);
        if (!agree && keep === null) {
          conflicts++;
          const idOf = (thing: number) => this.showThing(thing).id;
          if (examples.length < 20) examples.push({ source: this.one<{ name: string }>('SELECT name FROM sources WHERE id = ?', link.source_id)!.name, from: idOf(link.a), to: idOf(link.b) });
          continue;
        }
        if (same.length > 0) result.joined++;
        else result.changed++;
        if (same.length > 0 && (agree || keep === 'into')) this.sql('DELETE FROM links WHERE id = ?').run(link.id);
        else {
          for (const { id } of same) this.sql('DELETE FROM links WHERE id = ?').run(id);
          this.sql('UPDATE links SET type_id = ? WHERE id = ?').run(remaining, link.id);
        }
      }
      if (conflicts > 0) {
        throw new RequestError(
          409,
          'merge_conflict',
          `Nothing was changed. Some links are there under both types, from the same source, but with different dates, notes or directions: ${conflicts}. To choose which to keep, send "keep": "into" or "from"`,
          { conflicts, examples },
        );
      }
      this.sql('UPDATE types SET description = coalesce(description, (SELECT description FROM types WHERE id = ?)) WHERE id = ?').run(old, remaining);
      this.sql('DELETE FROM types WHERE id = ?').run(old);
      return result;
    });
  }

  removeType(name: string, type: string): void {
    this.transaction(() => {
      const row = this.needType(this.get(name), type);
      const { n } = this.one<{ n: number }>('SELECT count(*) AS n FROM links WHERE type_id = ?', row)!;
      if (n > 0) throw new RequestError(409, 'type_in_use', `The type ${type} is still used, so it can't be removed. Remove its links first`, { links: n });
      this.sql('DELETE FROM types WHERE id = ?').run(row);
    });
  }

  // ── Changing links ─────────────────────────────────────────────────────────

  private sourceRow(collection: Collection, name: string): number | null {
    return this.one<{ id: number }>('SELECT id FROM sources WHERE collection_id = ? AND name = ?', collection.id, name)?.id ?? null;
  }

  private typeRow(collection: Collection, name: string): number | null {
    return this.one<{ id: number }>('SELECT id FROM types WHERE collection_id = ? AND name = ?', collection.id, name)?.id ?? null;
  }

  thingRow(collection: Collection, id: string): number | null {
    return this.one<{ id: number }>('SELECT id FROM things WHERE collection_id = ? AND thing_id = ?', collection.id, id)?.id ?? null;
  }

  /**
   * Only inside a transaction. Returns the counts, and the rows of the links it was given.
   * Refuses types that aren't on the collection's list, unless it may add them.
   */
  putLinks(collection: Collection, source: string, links: LinkInput[], allowNewTypes: boolean): { changes: Changes; rows: Set<number> } {
    const types = new Map([...new Set(links.map(({ type }) => type))].map(type => [type, this.typeRow(collection, type)]));
    const added = [...types].filter(([, row]) => row === null).map(([type]) => type);
    if (added.length > 0 && !allowNewTypes) {
      throw unlisted(collection, added, 'Nothing was saved. To add new types, use PUT LIST, or send "allow_new_types": true');
    }
    this.putTypes(collection, added.map(type => ({ type, description: null })));
    for (const type of added) types.set(type, this.typeRow(collection, type));

    const sourceId = Number(
      this.one<{ id: number }>(
        `INSERT INTO sources (collection_id, name, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (collection_id, name) DO UPDATE SET updated_at = excluded.updated_at RETURNING id`,
        collection.id, source, new Date().toISOString(),
      )!.id,
    );
    const things = new Map<string, number>();
    const thing = (id: string): number => {
      let row = things.get(id) ?? this.thingRow(collection, id);
      if (row === null) row = Number(this.sql('INSERT INTO things (collection_id, thing_id) VALUES (?, ?)').run(collection.id, id).lastInsertRowid);
      things.set(id, row);
      return row;
    };

    const changes: Changes = { added: 0, updated: 0, unchanged: 0, ...(added.length > 0 && { new_types: added }) };
    const rows = new Set<number>();
    for (const link of links) {
      const [first, second] = link.both_ways && link.to < link.from ? [link.to, link.from] : [link.from, link.to];
      const [from, to, type, both] = [thing(first), thing(second), types.get(link.type)!, Number(link.both_ways)];
      const held = this.many<{ id: number; from_thing: number; both_ways: number; since: string | null; until: string | null; note: string | null }>(
        `SELECT id, from_thing, both_ways, since, until, note FROM links
         WHERE source_id = ? AND type_id = ? AND ((from_thing = ? AND to_thing = ?) OR (from_thing = ? AND to_thing = ?))`,
        sourceId, type, from, to, to, from,
      );
      const same = held.find(row => row.from_thing === from);
      // A link that goes both ways takes the place of one in either direction, and the other way round.
      const replaced = held.filter(row => row !== same && (both || row.both_ways));
      for (const { id } of replaced) this.sql('DELETE FROM links WHERE id = ?').run(id);
      const values = [both, link.since, link.until, link.note] as const;
      if (same) {
        const changed = replaced.length > 0 || same.both_ways !== both || same.since !== link.since || same.until !== link.until || same.note !== link.note;
        if (changed) this.sql('UPDATE links SET both_ways = ?, since = ?, until = ?, note = ? WHERE id = ?').run(...values, same.id);
        changes[changed ? 'updated' : 'unchanged']++;
        rows.add(same.id);
      } else {
        const { lastInsertRowid } = this.sql(
          'INSERT INTO links (source_id, from_thing, type_id, to_thing, both_ways, since, until, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(sourceId, from, type, to, ...values);
        changes[replaced.length > 0 ? 'updated' : 'added']++;
        rows.add(Number(lastInsertRowid));
      }
    }
    return { changes, rows };
  }

  /** Makes a source hold exactly these links. */
  replaceSource(name: string, source: string, links: LinkInput[], allowNewTypes: boolean): Changes & { removed: number } {
    return this.transaction(() => {
      const collection = this.open(name);
      const { changes, rows } = this.putLinks(collection, source, links, allowNewTypes);
      const held = this.many<{ id: number }>('SELECT id FROM links WHERE source_id = ?', this.sourceRow(collection, source)!);
      const gone = held.filter(({ id }) => !rows.has(id)).map(({ id }) => id);
      this.deleteLinks(collection, gone);
      return { ...changes, removed: gone.length };
    });
  }

  removeSource(name: string, source: string): void {
    this.transaction(() => {
      const collection = this.get(name);
      const row = this.sourceRow(collection, source);
      if (row === null) throw new RequestError(404, 'unknown_source', `No source named ${source} in this collection`);
      this.deleteLinks(collection, this.many<{ id: number }>('SELECT id FROM links WHERE source_id = ?', row).map(({ id }) => id));
    });
  }

  /** Returns how many there were to remove. */
  removeLinks(name: string, links: (LinkId & { source: string })[]): number {
    return this.transaction(() => {
      const collection = this.get(name);
      const rows = new Set<number>();
      for (const { source, from, type, to } of links) {
        const [sourceId, typeId, a, b] = [this.sourceRow(collection, source), this.typeRow(collection, type), this.thingRow(collection, from), this.thingRow(collection, to)];
        if (sourceId === null || typeId === null || a === null || b === null) continue;
        const found = this.many<{ id: number }>(
          `SELECT id FROM links WHERE source_id = ? AND type_id = ?
             AND ((from_thing = ? AND to_thing = ?) OR (from_thing = ? AND to_thing = ? AND both_ways = 1))`,
          sourceId, typeId, a, b, b, a,
        );
        for (const { id } of found) rows.add(id);
      }
      this.deleteLinks(collection, [...rows]);
      return rows.size;
    });
  }

  /** Deletes links, then whatever only they were keeping. */
  private deleteLinks(collection: Collection, ids: number[]): void {
    const ends = new Set<number>();
    for (const id of ids) {
      const row = this.one<{ a: number; b: number }>('DELETE FROM links WHERE id = ? RETURNING from_thing AS a, to_thing AS b', id);
      if (row) ends.add(row.a).add(row.b);
    }
    this.tidy(collection, ends);
  }

  private tidy(collection: Collection, things: Iterable<number>): void {
    for (const id of things) {
      this.sql(
        `DELETE FROM things WHERE id = ? AND kept = 0
           AND NOT EXISTS (SELECT 1 FROM links WHERE from_thing = things.id) AND NOT EXISTS (SELECT 1 FROM links WHERE to_thing = things.id)`,
      ).run(id);
    }
    this.sql('DELETE FROM sources WHERE collection_id = ? AND NOT EXISTS (SELECT 1 FROM links WHERE source_id = sources.id)').run(collection.id);
  }

  // ── Changing things ────────────────────────────────────────────────────────

  /** Only inside a transaction. Replaces the names and labels of each thing, and keeps it until it is deleted. */
  putThings(collection: Collection, things: ThingInput[]): void {
    for (const { id, name, other_names, labels } of things) {
      const { id: row } = this.one<{ id: number }>(
        `INSERT INTO things (collection_id, thing_id, name, labels, kept) VALUES (?1, ?2, nullif(?3, ''), ?4, 1)
         ON CONFLICT (collection_id, thing_id) DO UPDATE SET name = excluded.name, labels = excluded.labels, kept = 1 RETURNING id`,
        collection.id, id, name ?? '', JSON.stringify(labels),
      )!;
      this.sql('DELETE FROM names WHERE thing = ?').run(row);
      for (const each of name === null ? other_names : [name, ...other_names]) {
        const { lastInsertRowid } = this.sql('INSERT INTO names (thing, collection_id, name, key) VALUES (?, ?, ?, ?)').run(row, collection.id, each, nameKey(each));
        for (const word of nameWords(each)) this.sql('INSERT INTO name_words (collection_id, word, name_id) VALUES (?, ?, ?)').run(collection.id, word, lastInsertRowid);
      }
    }
  }

  removeThing(name: string, id: string): void {
    this.transaction(() => {
      const collection = this.get(name);
      const row = this.needThing(collection, id);
      this.deleteLinks(collection, this.many<{ id: number }>('SELECT id FROM links WHERE from_thing = ? UNION SELECT id FROM links WHERE to_thing = ?', row, row).map(link => link.id));
      this.sql('DELETE FROM things WHERE id = ?').run(row);
    });
  }

  // ── Looking at what is stored ──────────────────────────────────────────────

  /** Links once for each source that has them, in the order they were first sent. */
  listLinks(collection: Collection, { match, among, type, source, state, after, limit }: LinkListing): { total: number; links: StoredLink[]; next: number | null } {
    const today = this.today();
    const where = ['t.collection_id = ?'];
    const values: (string | number)[] = [collection.id];
    if (type !== null) {
      const row = this.typeRow(collection, type);
      if (row === null) throw unlisted(collection, [type], 'To see the list, use GET LIST');
      where.push('l.type_id = ?');
      values.push(row);
    }
    if (source !== null) {
      const row = this.sourceRow(collection, source);
      if (row === null) throw new RequestError(404, 'unknown_source', `No source named ${source} in this collection`);
      where.push('l.source_id = ?');
      values.push(row);
    }
    if (match !== null) {
      const things = `SELECT id FROM things WHERE collection_id = ? AND thing_id LIKE ? ESCAPE '\\'
        UNION SELECT thing FROM names WHERE collection_id = ? AND key LIKE ? ESCAPE '\\'`;
      where.push(`(l.from_thing IN (${things}) OR l.to_thing IN (${things}))`);
      const wanted = [collection.id, containing(match), collection.id, containing(nameKey(match))];
      values.push(...wanted, ...wanted);
    }
    if (among !== null) {
      const things = 'SELECT id FROM things WHERE collection_id = ? AND thing_id IN (SELECT value FROM json_each(?))';
      where.push(`l.from_thing IN (${things}) AND l.to_thing IN (${things})`);
      const wanted = [collection.id, JSON.stringify(among)];
      values.push(...wanted, ...wanted);
    }
    if (state === 'ended') where.push('l.until < ?');
    if (state === 'not_started') where.push('l.since > ?');
    if (state === 'current') where.push('(l.since IS NULL OR l.since <= ?) AND (l.until IS NULL OR l.until >= ?)');
    if (state !== null) values.push(...(state === 'current' ? [today, today] : [today]));

    const from = 'FROM links l JOIN types t ON t.id = l.type_id';
    const { total } = this.one<{ total: number }>(`SELECT count(*) AS total ${from} WHERE ${where.join(' AND ')}`, ...values)!;
    type Row = { id: number; from: string; from_name: string | null; type: string; to: string; to_name: string | null; both_ways: number; source: string; since: string | null; until: string | null; note: string | null };
    // One extra shows whether there are more.
    const rows = this.many<Row>(
      `SELECT l.id, f.thing_id AS "from", f.name AS from_name, t.name AS type, g.thing_id AS "to", g.name AS to_name, l.both_ways, s.name AS source, l.since, l.until, l.note
       ${from} JOIN things f ON f.id = l.from_thing JOIN things g ON g.id = l.to_thing JOIN sources s ON s.id = l.source_id
       WHERE ${where.join(' AND ')} AND l.id > ? ORDER BY l.id LIMIT ?`,
      ...values, after, limit + 1,
    );
    const links = rows.slice(0, limit).map(({ id: _id, both_ways, ...row }) => ({
      ...(optional(row) as LinkId & { source: string }),
      ...(both_ways && { both_ways: true as const }),
      state: row.until !== null && row.until < today ? ('ended' as const) : row.since !== null && row.since > today ? ('not_started' as const) : ('current' as const),
    }));
    return { total, links, next: rows.length > limit ? rows[limit - 1]!.id : null };
  }

  /** Every thing, including ones that only links mention, in order of id. */
  listThings(collection: Collection, { match, filter, linked, after, limit }: ThingListing): { total: number; things: StoredThing[]; more: boolean } {
    const where = ['collection_id = ?'];
    const values: (string | number)[] = [collection.id];
    if (match !== null) {
      where.push("(thing_id LIKE ? ESCAPE '\\' OR id IN (SELECT thing FROM names WHERE collection_id = ? AND key LIKE ? ESCAPE '\\'))");
      values.push(containing(match), collection.id, containing(nameKey(match)));
    }
    if (filter !== null) {
      where.push('labels_match(labels, ?)');
      values.push(JSON.stringify(filter));
    }
    if (linked !== null) {
      const has = '(EXISTS (SELECT 1 FROM links WHERE from_thing = things.id) OR EXISTS (SELECT 1 FROM links WHERE to_thing = things.id))';
      where.push(linked ? has : `NOT ${has}`);
    }
    const { total } = this.one<{ total: number }>(`SELECT count(*) AS total FROM things WHERE ${where.join(' AND ')}`, ...values)!;
    if (after !== null) {
      where.push('thing_id > ?');
      values.push(after);
    }
    const rows = this.many<{ id: number; kept: number; links: number }>(
      `SELECT id, kept, (SELECT count(*) FROM links WHERE from_thing = things.id) + (SELECT count(*) FROM links WHERE to_thing = things.id) AS links
       FROM things WHERE ${where.join(' AND ')} ORDER BY thing_id LIMIT ?`,
      ...values, limit + 1,
    );
    return { total, things: rows.slice(0, limit).map(({ id, kept, links }) => ({ ...this.showNamed(id), links, kept: kept === 1 })), more: rows.length > limit };
  }

  // ── Reading ────────────────────────────────────────────────────────────────

  needThing(collection: Collection, id: string): number {
    const row = this.thingRow(collection, id);
    if (row === null) throw new RequestError(404, 'unknown_thing', `Nothing in this collection has the id ${id}`);
    return row;
  }

  /** Turns names of types into row numbers. Refuses ones that aren't on the list, as an empty answer would look like a real one. */
  readFollow(collection: Collection, follow: Record<string, Direction> | null): Follow {
    if (follow === null) return null;
    const known: { type: number; direction: Direction }[] = [];
    const unknown: string[] = [];
    for (const [name, direction] of Object.entries(follow)) {
      const type = this.typeRow(collection, name);
      if (type === null) unknown.push(name);
      else known.push({ type, direction });
    }
    if (unknown.length > 0) throw unlisted(collection, unknown, 'To see the list, use GET LIST');
    return known;
  }

  /**
   * The links that can be followed from a thing, once for each source that has them, next to each other.
   * The indexes are already in this order, so sorting costs nothing.
   */
  *edges(thing: number, follow: Follow, anyDate: boolean): Generator<Edge> {
    const dates = this.onDate(anyDate);
    const select = 'SELECT from_thing AS "from", to_thing AS "to", type_id AS type, both_ways AS "both" FROM links WHERE';
    const read = (where: string, ...values: number[]) => this.sql(`${select} ${where}${dates} ORDER BY ${where.startsWith('from') ? 'type_id, both_ways, to_thing' : 'type_id, both_ways, from_thing'}`).iterate(...values) as Iterable<unknown> as Iterable<Edge>;
    if (follow === null) {
      yield* read('from_thing = ?', thing);
      yield* read('to_thing = ?', thing);
      return;
    }
    for (const { type, direction } of follow) {
      yield* read(`from_thing = ? AND type_id = ?${direction === 'in' ? ' AND both_ways = 1' : ''}`, thing, type);
      yield* read(`to_thing = ? AND type_id = ?${direction === 'out' ? ' AND both_ways = 1' : ''}`, thing, type);
    }
  }

  labelsOf(thing: number): Labels {
    return JSON.parse(this.one<{ labels: string }>('SELECT labels FROM things WHERE id = ?', thing)!.labels) as Labels;
  }

  showThing(thing: number): Thing {
    const row = this.one<ThingRow>('SELECT thing_id, name, labels FROM things WHERE id = ?', thing)!;
    return { id: row.thing_id, ...(row.name !== null && { name: row.name }), ...(row.labels !== '{}' && { labels: JSON.parse(row.labels) as Labels }) };
  }

  showLink({ from, to, type, both }: Edge, anyDate: boolean): Link {
    const idOf = (thing: number) => this.one<{ thing_id: string }>('SELECT thing_id FROM things WHERE id = ?', thing)!.thing_id;
    const rows = this.many<{ source: string; since: string | null; until: string | null; note: string | null }>(
      `SELECT s.name AS source, since, until, note FROM links JOIN sources s ON s.id = source_id
       WHERE from_thing = ? AND type_id = ? AND both_ways = ? AND to_thing = ?${this.onDate(anyDate)} ORDER BY s.name`,
      from, type, both, to,
    );
    const details = rows.filter(({ since, until, note }) => since ?? until ?? note).map(row => optional(row) as { source: string });
    return {
      from: idOf(from),
      type: this.one<{ name: string }>('SELECT name FROM types WHERE id = ?', type)!.name,
      to: idOf(to),
      ...(both && { both_ways: true as const }),
      sources: rows.map(({ source }) => source),
      ...(details.length > 0 && { details }),
    };
  }

  /** Things with the labels asked for, in order of id. */
  labelled(collection: Collection, filter: Labels, limit: number): { found: (Thing & { other_names?: string[] })[]; more: boolean } {
    const rows = this.sql("SELECT id, labels FROM things WHERE collection_id = ? AND kept = 1 AND labels <> '{}' ORDER BY thing_id").iterate(collection.id);
    const found: (Thing & { other_names?: string[] })[] = [];
    for (const { id, labels } of rows as Iterable<unknown> as Iterable<{ id: number; labels: string }>) {
      if (!matchesFilter(JSON.parse(labels) as Labels, filter)) continue;
      if (found.length === limit) return { found, more: true };
      found.push(this.showNamed(id));
    }
    return { found, more: false };
  }

  /** A thing with all of its names. */
  private showNamed(thing: number): Thing & { other_names?: string[] } {
    const { id, name, labels } = this.showThing(thing);
    // The first name kept for a thing is its main one, if it has one.
    const names = this.many<{ name: string }>('SELECT name FROM names WHERE thing = ? ORDER BY id', thing).map(row => row.name);
    const others = name === undefined ? names : names.slice(1);
    return { id, ...(name !== undefined && { name }), ...(others.length > 0 && { other_names: others }), ...(labels && { labels }) };
  }

  /** Things with a name that has all the words asked for, or that exact id. Exact names come first. */
  named(collection: Collection, name: string, filter: Labels | null, limit: number): { found: (Thing & { other_names?: string[]; exact: boolean })[]; more: boolean } {
    const key = nameKey(name);
    const exact = new Set(this.many<{ thing: number }>('SELECT DISTINCT thing FROM names WHERE collection_id = ? AND key = ?', collection.id, key).map(row => row.thing));
    const byId = this.thingRow(collection, name);
    if (byId !== null) exact.add(byId);
    const all = new Set(exact);
    const words = nameWords(name);
    if (words.length > 0) {
      const rows = this.many<{ thing: number }>(
        `SELECT DISTINCT thing FROM names WHERE id IN (
           SELECT name_id FROM name_words WHERE collection_id = ?1 AND word IN (SELECT value FROM json_each(?2))
           GROUP BY name_id HAVING count(*) = json_array_length(?2)) ORDER BY thing`,
        collection.id, JSON.stringify(words),
      );
      for (const { thing } of rows) all.add(thing);
    }
    const found: (Thing & { other_names?: string[]; exact: boolean })[] = [];
    for (const thing of all) {
      if (filter && !matchesFilter(this.labelsOf(thing), filter)) continue;
      if (found.length === limit) return { found, more: true };
      found.push({ ...this.showNamed(thing), exact: exact.has(thing) });
    }
    return { found, more: false };
  }
}
