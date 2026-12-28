import { RequestError } from './errors.js';
import type { ConnectedQuestion, RouteQuestion, SharedQuestion, Walk } from './questions.js';
import type { Direction, Labels, LabelValue, LinkId, LinkInput, LinkListing, LinkState, ThingInput, ThingListing, TypeInput } from './store.js';

const MAX_ID_LENGTH = 512;
const MAX_NOTE_LENGTH = 2000;
const MAX_STEPS = 6;
const MAX_LIMIT = 10_000;
const DEFAULT_LIMIT = 1000;
const MAX_SHARED = 20;
const MAX_LIST = 100;
const DEFAULT_LISTED = 100;

type Fields = Record<string, unknown>;

export const invalid = (message: string): RequestError => new RequestError(400, 'invalid_request', message);

export function readFields(value: unknown, name: string): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw invalid(`${name} must be a JSON object`);
  return value as Fields;
}

/** Refuses names it doesn't know, so that a typing mistake isn't silently ignored. */
function onlyKnown(fields: Fields, known: string[], where: string): void {
  const unknown = Object.keys(fields).find(name => !known.includes(name));
  if (unknown !== undefined) throw invalid(`Unknown field in ${where}: ${unknown}. Expected: ${known.join(', ')}`);
}

export function readName(name: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(name)) {
    throw invalid('A collection name can have up to 100 letters, numbers, dots, dashes and underscores, and starts with a letter or number');
  }
  return name;
}

/** Ids, types, sources and names. Two that look the same should be the same, so stray spaces are refused. */
export function readId(value: unknown, name: string): string {
  if (typeof value !== 'string' || value === '' || value.length > MAX_ID_LENGTH) throw invalid(`${name} must be text of 1 to ${MAX_ID_LENGTH} characters`);
  if (value !== value.trim() || /\p{Cc}/u.test(value) || !value.isWellFormed()) throw invalid(`${name} must not start or end with a space, or have control characters`);
  return value;
}

function readBoolean(value: unknown, name: string): boolean {
  if (value === undefined) return false;
  if (typeof value !== 'boolean') throw invalid(`${name} must be true or false`);
  return value;
}

function readDate(value: unknown, name: string): string | null {
  if (value === undefined || value === null) return null;
  const real = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
  if (!real) throw invalid(`${name} must be a date such as 2024-03-01`);
  return value as string;
}

function readNote(value: unknown, name: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.length > MAX_NOTE_LENGTH) throw invalid(`${name} must be text of up to ${MAX_NOTE_LENGTH} characters`);
  return value.trim() === '' ? null : value;
}

function readList(value: unknown, name: string, max: number, min = 1): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    throw invalid(max === Infinity ? `${name} must be a list with at least one entry` : `${name} must be a list of ${min} to ${max} entries`);
  }
  return value;
}

const isLabelValue = (value: unknown): value is LabelValue =>
  typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value));

function readLabels(value: unknown, name: string): Labels {
  if (value === undefined) return {};
  const labels = readFields(value, name);
  for (const [key, label] of Object.entries(labels)) {
    if (!isLabelValue(label) && !(Array.isArray(label) && label.every(isLabelValue))) {
      throw invalid(`${name}.${key} must be text, a number, true or false, or a list of those`);
    }
  }
  return labels as Labels;
}

// ── Links and things ─────────────────────────────────────────────────────────

const LINK_FIELDS = ['from', 'type', 'to', 'both_ways', 'since', 'until', 'note'];

export function readLink(value: unknown, name: string, others: string[] = []): LinkInput {
  const fields = readFields(value, name);
  onlyKnown(fields, [...others, ...LINK_FIELDS], name);
  const link = {
    from: readId(fields['from'], `${name}.from`),
    type: readId(fields['type'], `${name}.type`),
    to: readId(fields['to'], `${name}.to`),
    both_ways: readBoolean(fields['both_ways'], `${name}.both_ways`),
    since: readDate(fields['since'], `${name}.since`),
    until: readDate(fields['until'], `${name}.until`),
    note: readNote(fields['note'], `${name}.note`),
  };
  if (link.from === link.to) throw invalid(`${name} links something to itself`);
  if (link.since && link.until && link.since > link.until) throw invalid(`${name}.since is after its until`);
  return link;
}

/** Notices when a source gives the same link twice, whichever way round it is if it goes both ways. */
export class Repeats {
  private readonly oneWay = new Set<string>();
  private readonly bothWays = new Set<string>();

  /** Returns whether the link repeats an earlier one. */
  add({ from, type, to, both_ways }: LinkInput, source = ''): boolean {
    const there = JSON.stringify([source, type, from, to]);
    const back = JSON.stringify([source, type, to, from]);
    const repeated = this.bothWays.has(there) || this.bothWays.has(back) || this.oneWay.has(there) || (both_ways && this.oneWay.has(back));
    (both_ways ? this.bothWays : this.oneWay).add(there);
    return repeated;
  }
}

function readLinkList(value: unknown): LinkInput[] {
  const repeats = new Repeats();
  return (value as unknown[]).map((entry, i) => {
    const link = readLink(entry, `links[${i}]`);
    if (repeats.add(link)) throw invalid(`links[${i}] repeats an earlier link in this request`);
    return link;
  });
}

export function readLinks(body: unknown): { source: string; links: LinkInput[]; allowNewTypes: boolean } {
  const fields = readFields(body, 'The request');
  onlyKnown(fields, ['source', 'links', 'allow_new_types'], 'the request');
  return {
    source: readId(fields['source'], 'source'),
    links: readLinkList(readList(fields['links'], 'links', Infinity)),
    allowNewTypes: readBoolean(fields['allow_new_types'], 'allow_new_types'),
  };
}

export function readReplacement(body: unknown): { links: LinkInput[]; allowNewTypes: boolean } {
  const fields = readFields(body, 'The request');
  onlyKnown(fields, ['links', 'allow_empty', 'allow_new_types'], 'the request');
  const allowEmpty = readBoolean(fields['allow_empty'], 'allow_empty');
  if (!Array.isArray(fields['links'])) throw invalid('links must be a list');
  if (fields['links'].length === 0 && !allowEmpty) throw invalid('links is empty, which would remove everything from this source. If that is right, add "allow_empty": true');
  return { links: readLinkList(fields['links']), allowNewTypes: readBoolean(fields['allow_new_types'], 'allow_new_types') };
}

export function readRemovals(body: unknown): (LinkId & { source: string })[] {
  const fields = readFields(body, 'The request');
  onlyKnown(fields, ['links'], 'the request');
  return readList(fields['links'], 'links', Infinity).map((entry, i) => {
    const name = `links[${i}]`;
    const link = readFields(entry, name);
    onlyKnown(link, ['source', 'from', 'type', 'to'], name);
    return { source: readId(link['source'], `${name}.source`), from: readId(link['from'], `${name}.from`), type: readId(link['type'], `${name}.type`), to: readId(link['to'], `${name}.to`) };
  });
}

export function readType(value: unknown, name: string): TypeInput {
  const fields = readFields(value, name);
  onlyKnown(fields, ['type', 'description'], name);
  return { type: readId(fields['type'], `${name}.type`), description: readNote(fields['description'], `${name}.description`) };
}

export function readTypes(body: unknown): TypeInput[] {
  const fields = readFields(body, 'The request');
  onlyKnown(fields, ['types'], 'the request');
  const seen = new Set<string>();
  return readList(fields['types'], 'types', Infinity).map((entry, i) => {
    const type = readType(entry, `types[${i}]`);
    if (seen.has(type.type)) throw invalid(`types[${i}] is in this request twice`);
    seen.add(type.type);
    return type;
  });
}

export function readRename(body: unknown): { from: string; to: string } {
  const fields = readFields(body, 'The request');
  onlyKnown(fields, ['from', 'to'], 'the request');
  return { from: readId(fields['from'], 'from'), to: readId(fields['to'], 'to') };
}

export function readMerge(body: unknown): { from: string; into: string; keep: 'from' | 'into' | null } {
  const fields = readFields(body, 'The request');
  onlyKnown(fields, ['from', 'into', 'keep'], 'the request');
  const [from, into] = [readId(fields['from'], 'from'), readId(fields['into'], 'into')];
  if (from === into) throw invalid('from and into must be different');
  const { keep = null } = fields;
  if (keep !== null && keep !== 'from' && keep !== 'into') throw invalid('keep must be "from" or "into"');
  return { from, into, keep };
}

export function readThing(value: unknown, name: string): ThingInput {
  const fields = readFields(value, name);
  onlyKnown(fields, ['id', 'name', 'other_names', 'labels'], name);
  const others = fields['other_names'] === undefined ? [] : readList(fields['other_names'], `${name}.other_names`, MAX_LIST, 0);
  return {
    id: readId(fields['id'], `${name}.id`),
    name: fields['name'] === undefined ? null : readId(fields['name'], `${name}.name`),
    other_names: others.map((other, i) => readId(other, `${name}.other_names[${i}]`)),
    labels: readLabels(fields['labels'], `${name}.labels`),
  };
}

export function readThings(body: unknown): ThingInput[] {
  const fields = readFields(body, 'The request');
  onlyKnown(fields, ['things'], 'the request');
  const seen = new Set<string>();
  return readList(fields['things'], 'things', Infinity).map((entry, i) => {
    const thing = readThing(entry, `things[${i}]`);
    if (seen.has(thing.id)) throw invalid(`things[${i}].id is used twice in this request`);
    seen.add(thing.id);
    return thing;
  });
}

// ── Questions ────────────────────────────────────────────────────────────────

function readWhole(value: unknown, name: string, fallback: number, max: number): number {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > max) throw invalid(`${name} must be a whole number from 1 to ${max}`);
  return value as number;
}

const readFilter = (value: unknown): Labels | null => (value === undefined ? null : readLabels(value, 'filter'));

function readIds(value: unknown, name: string, min: number, max: number): string[] {
  const ids = readList(value, name, max, min).map((id, i) => readId(id, `${name}[${i}]`));
  if (new Set(ids).size !== ids.length) throw invalid(`${name} has the same id twice`);
  return ids;
}

function readWalk(fields: Fields): Walk {
  const { follow } = fields;
  if (follow === undefined) return { follow: null, any_date: readBoolean(fields['any_date'], 'any_date') };
  const entries = Object.entries(readFields(follow, 'follow'));
  if (entries.length === 0 || entries.length > MAX_LIST) throw invalid(`follow must have 1 to ${MAX_LIST} types of link. To follow them all, leave it out`);
  for (const [type, direction] of entries) {
    if (direction !== 'out' && direction !== 'in' && direction !== 'both') throw invalid(`follow["${type}"] must be "out", "in" or "both"`);
  }
  return { follow: Object.fromEntries(entries) as Record<string, Direction>, any_date: readBoolean(fields['any_date'], 'any_date') };
}

export function readConnected(body: unknown): ConnectedQuestion {
  const fields = readFields(body, 'The request');
  onlyKnown(fields, ['from', 'steps', 'follow', 'filter', 'not_through', 'limit', 'any_date'], 'the request');
  return {
    ...readWalk(fields),
    from: readId(fields['from'], 'from'),
    steps: readWhole(fields['steps'], 'steps', 1, MAX_STEPS),
    filter: readFilter(fields['filter']),
    not_through: fields['not_through'] === undefined ? [] : readIds(fields['not_through'], 'not_through', 0, MAX_LIST),
    limit: readWhole(fields['limit'], 'limit', DEFAULT_LIMIT, MAX_LIMIT),
  };
}

export function readRoute(body: unknown): RouteQuestion {
  const fields = readFields(body, 'The request');
  onlyKnown(fields, ['from', 'to', 'max_steps', 'follow', 'not_through', 'any_date'], 'the request');
  const [from, to] = [readId(fields['from'], 'from'), readId(fields['to'], 'to')];
  if (from === to) throw invalid('from and to must be different');
  return {
    ...readWalk(fields),
    from,
    to,
    max_steps: readWhole(fields['max_steps'], 'max_steps', MAX_STEPS, MAX_STEPS),
    not_through: fields['not_through'] === undefined ? [] : readIds(fields['not_through'], 'not_through', 0, MAX_LIST),
  };
}

export function readShared(body: unknown): SharedQuestion {
  const fields = readFields(body, 'The request');
  onlyKnown(fields, ['things', 'follow', 'filter', 'limit', 'any_date'], 'the request');
  return {
    ...readWalk(fields),
    things: readIds(fields['things'], 'things', 2, MAX_SHARED),
    filter: readFilter(fields['filter']),
    limit: readWhole(fields['limit'], 'limit', DEFAULT_LIMIT, MAX_LIMIT),
  };
}

export function readFind(body: unknown): { name: string | null; filter: Labels | null; limit: number } {
  const fields = readFields(body, 'The request');
  onlyKnown(fields, ['name', 'filter', 'limit'], 'the request');
  const filter = readFilter(fields['filter']);
  const limit = readWhole(fields['limit'], 'limit', DEFAULT_LIMIT, MAX_LIMIT);
  const { name } = fields;
  if (name === undefined) {
    if (!filter || Object.keys(filter).length === 0) throw invalid('Give a name, or a filter with at least one label');
    return { name: null, filter, limit };
  }
  if (typeof name !== 'string' || name.trim() === '' || name.length > MAX_ID_LENGTH) throw invalid(`name must be text of 1 to ${MAX_ID_LENGTH} characters`);
  return { name: name.trim(), filter, limit };
}

// ── Looking at what is stored ────────────────────────────────────────────────

function readMatch(value: unknown): string | null {
  if (value === undefined) return null;
  if (typeof value !== 'string' || value.trim() === '' || value.length > MAX_ID_LENGTH) throw invalid(`match must be text of 1 to ${MAX_ID_LENGTH} characters`);
  return value.trim();
}

export function readLinkListing(body: unknown): LinkListing {
  const fields = readFields(body ?? {}, 'The request');
  onlyKnown(fields, ['match', 'among', 'type', 'source', 'state', 'after', 'limit'], 'the request');
  const { among, type, source, state, after } = fields;
  if (state !== undefined && state !== 'current' && state !== 'ended' && state !== 'not_started') throw invalid('state must be "current", "ended" or "not_started"');
  if (after !== undefined && !(typeof after === 'string' && /^\d{1,15}$/.test(after))) throw invalid('after must be the "next" of an earlier answer');
  return {
    match: readMatch(fields['match']),
    among: among === undefined ? null : readIds(among, 'among', 1, MAX_LIMIT),
    type: type === undefined ? null : readId(type, 'type'),
    source: source === undefined ? null : readId(source, 'source'),
    state: (state as LinkState | undefined) ?? null,
    after: Number(after ?? 0),
    limit: readWhole(fields['limit'], 'limit', DEFAULT_LISTED, MAX_LIMIT),
  };
}

export function readThingListing(body: unknown): ThingListing {
  const fields = readFields(body ?? {}, 'The request');
  onlyKnown(fields, ['match', 'filter', 'linked', 'after', 'limit'], 'the request');
  const { linked, after } = fields;
  return {
    match: readMatch(fields['match']),
    filter: readFilter(fields['filter']),
    linked: linked === undefined ? null : readBoolean(linked, 'linked'),
    after: after === undefined ? null : readId(after, 'after'),
    limit: readWhole(fields['limit'], 'limit', DEFAULT_LISTED, MAX_LIMIT),
  };
}
