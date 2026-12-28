import { RequestError } from './errors.js';
import { invalid, readFields, readId, readLink, readThing, readType, Repeats } from './input.js';
import type { Collection, Labels, LinkInput, Store, ThingInput, TypeInput } from './store.js';

const FORMAT = 'local-graph-export';
const FORMAT_VERSION = 1;

/** A collection as lines of JSON: one about it, then one for each type of link, each thing that was sent itself, and each link. */
export function* exportLines(store: Store, collection: Collection): Generator<string> {
  const db = store.snapshot();
  try {
    const count = (sql: string): number => (db.prepare(sql).get(collection.id) as { n: number }).n;
    yield JSON.stringify({
      format: FORMAT,
      version: FORMAT_VERSION,
      collection: collection.name,
      exported_at: new Date().toISOString(),
      types: count('SELECT count(*) AS n FROM types WHERE collection_id = ?'),
      things: count('SELECT count(*) AS n FROM things WHERE collection_id = ? AND kept = 1'),
      links: count('SELECT count(*) AS n FROM links WHERE type_id IN (SELECT id FROM types WHERE collection_id = ?)'),
    }) + '\n';

    for (const row of db.prepare('SELECT name, description FROM types WHERE collection_id = ? ORDER BY name').all(collection.id) as { name: string; description: string | null }[]) {
      yield JSON.stringify({ type: { type: row.name, ...(row.description !== null && { description: row.description }) } }) + '\n';
    }

    const namesOf = db.prepare('SELECT name FROM names WHERE thing = ? ORDER BY id');
    const things = db.prepare('SELECT id, thing_id, name, labels FROM things WHERE collection_id = ? AND kept = 1 ORDER BY thing_id').iterate(collection.id);
    for (const row of things as Iterable<unknown> as Iterable<{ id: number; thing_id: string; name: string | null; labels: string }>) {
      const names = (namesOf.all(row.id) as { name: string }[]).map(({ name }) => name);
      const others = row.name === null ? names : names.slice(1);
      const thing = { id: row.thing_id, ...(row.name !== null && { name: row.name }), ...(others.length > 0 && { other_names: others }), labels: JSON.parse(row.labels) as Labels };
      yield JSON.stringify({ thing }) + '\n';
    }

    const links = db
      .prepare(
        `SELECT s.name AS source, a.thing_id AS "from", t.name AS type, b.thing_id AS "to", both_ways, since, until, note
         FROM links l JOIN sources s ON s.id = l.source_id JOIN types t ON t.id = l.type_id
           JOIN things a ON a.id = l.from_thing JOIN things b ON b.id = l.to_thing
         WHERE s.collection_id = ? ORDER BY s.name, l.id`,
      )
      .iterate(collection.id);
    for (const row of links as Iterable<unknown> as Iterable<Record<string, unknown>>) {
      const { both_ways, ...fields } = row;
      const link = Object.fromEntries(Object.entries({ ...fields, ...(both_ways === 1 && { both_ways: true }) }).filter(([, value]) => value !== null));
      yield JSON.stringify({ link }) + '\n';
    }
  } finally {
    db.close();
  }
}

export interface Contents {
  types: TypeInput[];
  things: ThingInput[];
  /** By source. */
  links: Map<string, LinkInput[]>;
}

/** Splits a file into lines. Node's own line reader never ends if its input fails, such as when an upload is cut off. */
async function* linesOf(input: AsyncIterable<Buffer>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let rest = '';
  for await (const chunk of input) {
    const lines = decoder.decode(chunk, { stream: true }).split('\n');
    lines[0] = rest + lines[0];
    rest = lines.pop()!;
    yield* lines;
  }
  rest += decoder.decode();
  if (rest !== '') yield rest;
}

/** Reads an exported file. Throws if any of it is damaged or missing. */
export async function readExport(input: AsyncIterable<Buffer>): Promise<Contents> {
  const types = new Map<string, TypeInput>();
  const things = new Map<string, ThingInput>();
  const links = new Map<string, LinkInput[]>();
  const repeats = new Repeats();
  let expected = { types: -1, things: -1, links: -1 };
  let linkCount = 0;
  let line = 0;
  for await (const content of linesOf(input)) {
    line++;
    let value: unknown;
    try {
      value = JSON.parse(content);
    } catch {
      throw invalid(`Line ${line} of the file is damaged. Nothing was imported`);
    }
    const where = `Line ${line}`;
    const fields = readFields(value, where);
    if (line === 1) {
      if (fields['format'] !== FORMAT) throw invalid('This is not a file exported by local-graph');
      if (fields['version'] !== FORMAT_VERSION) throw invalid(`The file has format version ${String(fields['version'])}, and this copy of local-graph reads version ${FORMAT_VERSION}`);
      if (!['types', 'things', 'links'].every(count => Number.isInteger(fields[count]))) throw invalid('Line 1 of the file does not say how many types, things and links it has');
      expected = fields as unknown as typeof expected;
    } else if (fields['type'] !== undefined) {
      const type = readType(fields['type'], where);
      if (types.has(type.type)) throw invalid(`${where} repeats an earlier type. Nothing was imported`);
      types.set(type.type, type);
    } else if (fields['thing'] !== undefined) {
      const thing = readThing(fields['thing'], where);
      if (things.has(thing.id)) throw invalid(`${where} repeats an earlier thing. Nothing was imported`);
      things.set(thing.id, thing);
    } else {
      const link = readLink(fields['link'], where, ['source']);
      const source = readId((fields['link'] as Record<string, unknown>)['source'], `${where}.source`);
      if (!types.has(link.type)) throw invalid(`${where} has a type of link that the file doesn't list. Nothing was imported`);
      if (repeats.add(link, source)) throw invalid(`${where} repeats an earlier link. Nothing was imported`);
      const same = links.get(source);
      if (same) same.push(link);
      else links.set(source, [link]);
      linkCount++;
    }
  }
  if (line === 0) throw invalid('The file is empty');
  if (types.size !== expected.types || things.size !== expected.things || linkCount !== expected.links) {
    throw invalid(`The file is incomplete: it has ${types.size} of ${expected.types} types, ${things.size} of ${expected.things} things and ${linkCount} of ${expected.links} links. Nothing was imported`);
  }
  return { types: [...types.values()], things: [...things.values()], links };
}

export function importContents(store: Store, name: string, mode: 'merge' | 'replace' | null, { types, things, links }: Contents): { types: number; things: number; links: number } {
  return store.transaction(() => {
    if (store.find(name)) {
      if (!mode) throw new RequestError(409, 'collection_exists', `Collection ${name} already exists. To import into it, add ?mode=merge or ?mode=replace`);
      if (mode === 'replace') store.remove(name);
    }
    const collection = store.open(name);
    store.putTypes(collection, types);
    let count = 0;
    for (const [source, list] of links) {
      store.putLinks(collection, source, list, false);
      count += list.length;
    }
    store.putThings(collection, things);
    return { types: types.length, things: things.length, links: count };
  });
}
