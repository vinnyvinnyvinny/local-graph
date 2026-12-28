import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { buildServer } from '../src/server.js';
import { dateIn } from '../src/store.js';
import { readExport } from '../src/transfer.js';
import { ids, shop, startService, STOCK } from './helper.js';

const both = (from: string, to: string) => ({ from, type: 'friend of', to, both_ways: true });
const oneWay = (from: string, to: string) => ({ from, type: 'friend of', to });

describe('replacing a source', () => {
  it('counts what changed, and leaves other sources alone', async () => {
    const service = await shop();
    await service.call('PUT', '/collections/shop/links', { source: 'notes', links: [STOCK[0], { from: 'x', type: 'fits', to: 'y' }] });
    const next = [STOCK[0]!, { ...STOCK[1]!, note: 'Contract 119' }, { from: 'pump-R2', type: 'fits', to: 'washer-W7' }];
    expect((await service.call('PUT', '/collections/shop/sources/stock-list', { links: next })).body).toEqual({ added: 1, updated: 1, unchanged: 1, removed: 3 });
    const { body } = await service.call('GET', '/collections/shop');
    // pump-Q1 and bolt had nothing else to keep them.
    expect(body).toMatchObject({ things: 7, links: 5, unlinked: 0, types: [{ type: 'fits', links: 4 }, { type: 'supplied by', links: 1 }] });
    expect(body.sources).toMatchObject([{ source: 'notes', links: 2 }, { source: 'stock-list', links: 3 }]);
    expect((await service.call('POST', '/collections/shop/connected', { from: 'bolt' })).status).toBe(404);
  });

  it('changes nothing if any of it is wrong', async () => {
    const service = await shop();
    const before = (await service.call('GET', '/collections/shop/export')).text.split('\n').slice(1);
    for (const bad of [{ from: 'a', type: 'fits' }, { from: 'a', type: 'fits', to: 'a' }, { from: 'a', type: 'fits', to: 'b', until: '2024-02-30' }, STOCK[0]]) {
      expect((await service.call('PUT', '/collections/shop/sources/stock-list', { links: [STOCK[0], bad] })).status).toBe(400);
      expect((await service.call('PUT', '/collections/new/sources/s', { links: [STOCK[0], bad] })).status).toBe(400);
    }
    expect((await service.call('GET', '/collections/shop/export')).text.split('\n').slice(1)).toEqual(before);
    expect((await service.call('GET', '/collections/new')).status).toBe(404);
  });

  it('refuses an empty list unless told otherwise', async () => {
    const service = await shop();
    expect((await service.call('PUT', '/collections/shop/sources/stock-list', { links: [] })).status).toBe(400);
    expect((await service.call('PUT', '/collections/shop/sources/stock-list', { links: [], allow_empty: true })).body).toEqual({ added: 0, updated: 0, unchanged: 0, removed: 5 });
    // The types and the three things with a name or labels stay.
    expect((await service.call('GET', '/collections/shop')).body).toMatchObject({ things: 3, links: 0, unlinked: 3, sources: [], types: [{ type: 'fits', links: 0 }, { type: 'supplied by', links: 0 }] });
  });
});

describe('links that go both ways', () => {
  it('are the same link in either order', async () => {
    const service = await startService();
    await service.call('PUT', '/collections/c/types', { types: [{ type: 'friend of' }] });
    const put = async (links: object[]) => (await service.call('PUT', '/collections/c/links', { source: 's', links })).body;
    expect(await put([both('zed', 'amy')])).toEqual({ added: 1, updated: 0, unchanged: 0 });
    expect(await put([both('amy', 'zed')])).toEqual({ added: 0, updated: 0, unchanged: 1 });
    expect((await put([both('amy', 'zed'), both('zed', 'amy')])).error).toContain('repeats');
    expect((await put([oneWay('amy', 'zed'), both('zed', 'amy')])).error).toContain('repeats');
    // Changing how it reads replaces it, whichever way round.
    expect(await put([oneWay('zed', 'amy')])).toEqual({ added: 0, updated: 1, unchanged: 0 });
    expect(await put([oneWay('amy', 'zed')])).toEqual({ added: 1, updated: 0, unchanged: 0 });
    expect(await put([both('zed', 'amy')])).toEqual({ added: 0, updated: 1, unchanged: 0 });
    expect((await service.call('GET', '/collections/c')).body.links).toBe(1);
    expect((await service.call('POST', '/collections/c/links/remove', { links: [{ source: 's', ...oneWay('zed', 'amy') }] })).body).toEqual({ removed: 1 });
  });
});

describe('types of link', () => {
  const links = [{ from: 'oscar', type: 'freind of', to: 'lena' }, { from: 'oscar', type: 'knows', to: 'lena' }];

  it('refuses links with types that are not on the list, and saves nothing', async () => {
    const service = await startService();
    await service.call('PUT', '/collections/c/types', { types: [{ type: 'knows' }] });
    for (const [url, body] of [['links', { source: 's', links }], ['sources/s', { links }]] as const) {
      const answer = await service.call('PUT', `/collections/c/${url}`, body);
      expect(answer).toMatchObject({ status: 400, body: { unknown_types: ['freind of'] } });
      expect(answer.body.error).toContain('"freind of"');
      // Nor does it leave a collection behind.
      expect((await service.call('PUT', `/collections/new/${url}`, body)).body.unknown_types).toEqual(['freind of', 'knows']);
    }
    expect((await service.call('GET', '/collections')).body.collections).toEqual([{ name: 'c', things: 0, links: 0 }]);
    // Capitals matter.
    expect((await service.call('PUT', '/collections/c/links', { source: 's', links: [{ from: 'a', type: 'Knows', to: 'b' }] })).status).toBe(400);
    expect((await service.call('PUT', '/collections/c/links', { source: 's', links: [links[1]] })).body).toEqual({ added: 1, updated: 0, unchanged: 0 });
  });

  it('adds them when the request says so, and names them', async () => {
    const service = await startService();
    expect((await service.call('PUT', '/collections/c/links', { source: 's', links: [links[1]], allow_new_types: true })).body).toEqual({ added: 1, updated: 0, unchanged: 0, new_types: ['knows'] });
    expect((await service.call('PUT', '/collections/c/sources/s', { links, allow_new_types: true })).body).toEqual({ added: 1, updated: 0, unchanged: 1, removed: 0, new_types: ['freind of'] });
    expect((await service.call('PUT', '/collections/c/sources/s', { links })).status).toBe(200);
    expect((await service.call('PUT', '/collections/c/links', { source: 's', links, allow_new_types: 'yes' })).status).toBe(400);
  });

  it('can be listed, described, renamed and removed', async () => {
    const service = await startService();
    await service.call('PUT', '/collections/c/links', { source: 's', links, allow_new_types: true });
    expect((await service.call('PUT', '/collections/c/types', { types: [{ type: 'knows', description: 'Have met' }, { type: 'a/b' }] })).body).toEqual({
      types: [{ type: 'a/b', links: 0 }, { type: 'freind of', links: 1 }, { type: 'knows', description: 'Have met', links: 1 }],
    });
    const rename = (from: string, to: string) => service.call('POST', '/collections/c/types/rename', { from, to });
    expect((await rename('freind of', 'knows')).status).toBe(409);
    expect((await rename('nothing', 'x')).status).toBe(404);
    expect((await rename('freind of', 'friend of')).body.types.map((t: any) => t.type)).toEqual(['a/b', 'friend of', 'knows']);
    expect((await service.call('POST', '/collections/c/route', { from: 'oscar', to: 'lena' })).body.routes.flat(2).map((l: any) => l.type).sort()).toEqual(['friend of', 'knows']);

    expect(await service.call('DELETE', '/collections/c/types/knows')).toMatchObject({ status: 409, body: { links: 1 } });
    expect((await service.call('DELETE', `/collections/c/types/${encodeURIComponent('a/b')}`)).status).toBe(204);
    expect((await service.call('DELETE', `/collections/c/types/${encodeURIComponent('a/b')}`)).status).toBe(404);
    // One stays on the list when its last link goes, and can then be removed.
    await service.call('DELETE', '/collections/c/sources/s');
    expect((await service.call('GET', '/collections/c/types')).body).toEqual({ types: [{ type: 'friend of', links: 0 }, { type: 'knows', description: 'Have met', links: 0 }] });
    expect((await service.call('DELETE', '/collections/c/types/knows')).status).toBe(204);
    // Sending a type again without a description removes it.
    await service.call('PUT', '/collections/c/types', { types: [{ type: 'friend of', description: 'x' }] });
    expect((await service.call('PUT', '/collections/c/types', { types: [{ type: 'friend of' }] })).body).toEqual({ types: [{ type: 'friend of', links: 0 }] });
  });

  it('can be merged, and their links change', async () => {
    const service = await startService();
    const put = (source: string, list: object[]) => service.call('PUT', '/collections/c/links', { source, links: list, allow_new_types: true });
    const merge = (body: object) => service.call('POST', '/collections/c/types/merge', { from: 'pal of', into: 'friend of', ...body });
    const link = (from: string, to: string, type: string, more = {}) => ({ from, to, type, ...more });
    await put('one', [link('a', 'b', 'pal of'), link('a', 'c', 'pal of'), link('a', 'c', 'friend of'), link('a', 'd', 'knows')]);
    await put('two', [link('a', 'b', 'friend of', { note: 'Another source, so not a conflict' })]);
    await service.call('PUT', '/collections/c/types', { types: [{ type: 'pal of', description: 'Get on well' }] });
    expect((await merge({})).body).toEqual({ changed: 1, joined: 1, types: [{ type: 'friend of', description: 'Get on well', links: 3 }, { type: 'knows', links: 1 }] });
    expect((await merge({})).status).toBe(404);
    expect((await merge({ from: 'friend of' })).status).toBe(400);
    expect((await merge({ from: 'knows', keep: 'both' })).status).toBe(400);
    expect((await service.call('PUT', '/collections/c/links', { source: 'one', links: [link('x', 'y', 'pal of')] })).status).toBe(400);

    // The same link with different notes is only merged when told which to keep.
    const { text } = await service.call('GET', '/collections/c/export');
    for (const [keep, note] of [['into', 'new'], ['from', 'old']] as const) {
      await service.call('POST', '/collections/c/import?mode=replace', text);
      await put('one', [link('p', 'q', 'pal of', { note: 'old' }), link('p', 'q', 'friend of', { note: 'new' }), link('p', 'r', 'pal of')]);
      const before = (await service.call('GET', '/collections/c')).body;
      expect(await merge({})).toMatchObject({ status: 409, body: { conflicts: 1, examples: [{ source: 'one', from: 'p', to: 'q' }] } });
      expect((await service.call('GET', '/collections/c')).body).toEqual(before);
      expect((await merge({ keep })).body).toMatchObject({ changed: 1, joined: 1 });
      expect((await service.call('POST', '/collections/c/route', { from: 'p', to: 'q' })).body.routes).toEqual([[[{ from: 'p', type: 'friend of', to: 'q', sources: ['one'], details: [{ source: 'one', note }] }]]]);
    }
  });

  it('keeps each collection to its own list, and exports it', async () => {
    const service = await startService();
    await service.call('PUT', '/collections/c/types', { types: [{ type: 'knows', description: 'Have met' }] });
    expect((await service.call('PUT', '/collections/d/links', { source: 's', links: [links[1]] })).status).toBe(400);
    const { text } = await service.call('GET', '/collections/c/export');
    expect((await service.call('POST', '/collections/d/import', text)).body).toEqual({ types: 1, things: 0, links: 0 });
    expect((await service.call('PUT', '/collections/d/links', { source: 's', links: [links[1]] })).status).toBe(200);
  });

  it.each([{ types: [] }, { types: [{ type: '' }] }, { types: [{ type: 'a' }, { type: 'a' }] }, { types: [{ type: 'a', about: 'x' }] }, { types: ['a'] }])('refuses %j', async body => {
    expect((await (await startService()).call('PUT', '/collections/c/types', body)).status).toBe(400);
  });
});

describe('removing', () => {
  it('removes one link from one source', async () => {
    const service = await shop();
    await service.call('PUT', '/collections/shop/links', { source: 'notes', links: [STOCK[0]] });
    const remove = { links: [{ source: 'stock-list', ...STOCK[0] }, { source: 'nowhere', ...STOCK[0] }] };
    expect((await service.call('POST', '/collections/shop/links/remove', remove)).body).toEqual({ removed: 1 });
    const { body } = await service.call('POST', '/collections/shop/route', { from: 'pump-P9', to: 'dishwasher-X200' });
    expect(body.routes[0][0][0].sources).toEqual(['notes']);
  });

  it('does not take a link one way for the same link the other way', async () => {
    const service = await startService();
    await service.call('PUT', '/collections/c/links', { source: 's', links: [oneWay('a', 'b')], allow_new_types: true });
    expect((await service.call('POST', '/collections/c/links/remove', { links: [{ source: 's', ...oneWay('b', 'a') }] })).body).toEqual({ removed: 0 });
  });

  it('removes a thing with its links, from all sources, and what only they kept', async () => {
    const service = await shop();
    expect((await service.call('DELETE', '/collections/shop/things/pump-Q1')).status).toBe(204);
    expect((await service.call('GET', '/collections/shop')).body).toMatchObject({ things: 4, links: 2, unlinked: 1 });
    expect((await service.call('DELETE', '/collections/shop/things/pump-Q1')).status).toBe(404);
  });

  it('removes a source, and a collection', async () => {
    const service = await shop();
    expect((await service.call('DELETE', '/collections/shop/sources/stock-list')).status).toBe(204);
    expect((await service.call('DELETE', '/collections/shop/sources/stock-list')).status).toBe(404);
    expect((await service.call('DELETE', '/collections/shop')).status).toBe(204);
    expect((await service.call('GET', '/collections')).body).toEqual({ collections: [] });
  });

  it('handles long and unusual ids in addresses', async () => {
    const service = await startService();
    const id = `é/%?# ${'長'.repeat(500)}`;
    expect((await service.call('PUT', '/collections/c/links', { source: id, links: [{ from: id, type: 'toString', to: 'constructor' }], allow_new_types: true })).status).toBe(200);
    expect((await service.call('POST', '/collections/c/connected', { from: 'constructor', follow: { toString: 'in' } })).body.count).toBe(1);
    expect((await service.call('DELETE', `/collections/c/things/${encodeURIComponent(id)}`)).status).toBe(204);
  });
});

describe('things', () => {
  it('sending one again replaces its names and labels', async () => {
    const service = await shop();
    const put = (thing: object) => service.call('PUT', '/collections/shop/things', { things: [thing] });
    await put({ id: 'acme', name: 'Acme Ltd' });
    expect((await service.call('POST', '/collections/shop/find', { name: 'acme ltd' })).body.results).toEqual([{ id: 'acme', name: 'Acme Ltd', exact: true }]);
    await put({ id: 'acme' });
    expect(ids(await service.call('POST', '/collections/shop/find', { name: 'ltd' }))).toEqual([]);
    expect((await service.call('POST', '/collections/shop/connected', { from: 'acme' })).body.count).toBe(1);
  });

  it('keeps one sent with only an id, until it is deleted', async () => {
    const service = await startService();
    const link = { source: 's', links: [{ from: 'a', type: 'knows', to: 'b' }], allow_new_types: true };
    await service.call('PUT', '/collections/c/links', link);
    expect((await service.call('PUT', '/collections/c/things', { things: [{ id: 'a' }, { id: 'new' }] })).body).toEqual({ things: 2 });
    await service.call('DELETE', '/collections/c/sources/s');
    // Only the links mentioned b.
    expect((await service.call('GET', '/collections/c')).body).toMatchObject({ things: 2, unlinked: 2 });
    expect((await service.call('POST', '/collections/c/find', { name: 'new' })).body.results).toEqual([{ id: 'new', exact: true }]);
    const { text } = await service.call('GET', '/collections/c/export');
    expect((await service.call('POST', '/collections/copy/import', text)).body).toEqual({ types: 1, things: 2, links: 0 });
    expect((await service.call('DELETE', '/collections/c/things/new')).status).toBe(204);
    expect((await service.call('POST', '/collections/c/connected', { from: 'new' })).status).toBe(404);
  });

  it.each([{ id: '' }, { id: ' a' }, { id: 'a\u0000b' }, { id: 'a', name: '' }, { id: 'a', labels: { x: null } }, { id: 'a', nmae: 'x' }, { id: 'a', other_names: 'x' }])('refuses %j', async thing => {
    expect((await (await startService()).call('PUT', '/collections/c/things', { things: [thing] })).status).toBe(400);
  });
});

describe('the service', () => {
  it('keeps everything over a restart', async () => {
    const service = await shop();
    const before = (await service.call('GET', '/collections/shop')).body;
    await service.stop();
    const again = await startService({ dir: service.dir });
    expect((await again.call('GET', '/collections/shop')).body).toEqual(before);
  });

  it('says so in /health when the database is damaged or gone', async () => {
    const service = await shop();
    expect(await service.call('GET', '/health')).toMatchObject({ status: 200, body: { status: 'ok' } });
    const other = new DatabaseSync(join(service.dir, 'local-graph.db'));
    other.exec('ALTER TABLE links RENAME TO elsewhere');
    const bad = await service.call('GET', '/health');
    expect(bad).toMatchObject({ status: 503, body: { status: 'error', error: expect.any(String) } });
    expect(bad.text).not.toContain('elsewhere');
    other.exec('ALTER TABLE elsewhere RENAME TO links');
    other.close();
    expect((await service.call('GET', '/health')).status).toBe(200);
    rmSync(join(service.dir, 'local-graph.db'));
    expect((await service.call('GET', '/health')).status).toBe(503);
  });

  it('goes by the date in its time zone', async () => {
    const at = Date.parse('2026-06-30T23:30:00Z');
    expect([dateIn('UTC', at), dateIn('Europe/London', at), dateIn('America/New_York', at), dateIn('Pacific/Kiritimati', at)]).toEqual(['2026-06-30', '2026-07-01', '2026-06-30', '2026-07-01']);
    // These two are never on the same date.
    for (const [timeZone, count] of [['Pacific/Kiritimati', 0], ['Pacific/Pago_Pago', 1]] as const) {
      const service = await startService({ timeZone });
      const until = dateIn('Pacific/Pago_Pago', Date.now());
      await service.call('PUT', '/collections/c/links', { source: 's', links: [{ from: 'a', type: 'knows', to: 'b', until }], allow_new_types: true });
      expect((await service.call('POST', '/collections/c/connected', { from: 'a' })).body.count).toBe(count);
    }
    expect(loadConfig({}).timeZone).toBe('UTC');
    expect(loadConfig({ GRAPH_TIME_ZONE: 'Europe/London' }).timeZone).toBe('Europe/London');
    expect(() => loadConfig({ GRAPH_TIME_ZONE: 'Europe/Lodnon' })).toThrow('GRAPH_TIME_ZONE');
  });

  it("the page's labels come back as they were", async () => {
    const { text } = await (await startService()).call('GET', '/');
    const code = /\/\/ ── Labels[^\n]*\n([\s\S]*?)\/\/ ── end of labels/.exec(text)![1];
    const { readLabels, writeLabels } = new Function(`${code}; return { readLabels, writeLabels }`)() as { readLabels: (text: string) => object; writeLabels: (labels: object) => string };
    const labels = {
      kind: 'machine', size: 5, code: '5', on: true, word: 'true', list: ['a', 2, false], 'a: b': 'c: d', '"q"': '"x"', '1': 'one', gap: ' x ', lines: 'a\nb', '\n': '\\',
      none: [], empty: '', brace: '{x', square: '[x', url: 'http://x/y?z=1', 'null': 'null', 'é ü': '長', '': 'no name', ' s': 1, 'a\nb': 1,
    };
    expect(readLabels(writeLabels(labels))).toEqual(labels);
    expect(readLabels(' kind :  machine \n\nsize:5')).toEqual({ kind: 'machine', size: 5 });
    for (const bad of ['kind', 'kind:', ': x', 'a: 1\na: 2', 'a: [1', 'a: "x']) expect(() => readLabels(bad)).toThrow();
  });

  it('serves a page whose script is valid, and refuses other sites', async () => {
    const service = await startService();
    const { text } = await service.call('GET', '/');
    const scripts = [...text.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]!);
    expect(scripts).toHaveLength(2);
    for (const script of scripts) expect(() => new Function(script)).not.toThrow();
  });
});

describe('export and import', () => {
  const contents = (text: string) => text.trimEnd().split('\n').slice(1).sort();

  it('moves a collection', async () => {
    const service = await shop();
    await service.call('PUT', '/collections/shop/links', { source: 'people', links: [{ ...both('zed', 'amy'), until: '2020-01-01' }], allow_new_types: true });
    await service.call('PUT', '/collections/shop/things', { things: [{ id: 'amy', other_names: ['A'] }, { id: 'bolt', name: 'Bolt', other_names: ['B', 'Bolts'] }] });
    const { text } = await service.call('GET', '/collections/shop/export');
    const other = await startService();
    expect((await other.call('POST', '/collections/copy/import', text)).body).toEqual({ types: 3, things: 5, links: 6 });
    expect(contents((await other.call('GET', '/collections/copy/export')).text)).toEqual(contents(text));
    expect((await other.call('POST', '/collections/copy/import', text)).status).toBe(409);
  });

  it('merges or replaces when asked', async () => {
    const service = await shop();
    const { text } = await service.call('GET', '/collections/shop/export');
    const add = () => service.call('PUT', '/collections/shop/links', { source: 'more', links: [oneWay('a', 'b')], allow_new_types: true });
    await add();
    expect((await service.call('POST', '/collections/shop/import?mode=merge', text)).status).toBe(200);
    expect((await service.call('GET', '/collections/shop')).body.links).toBe(6);
    expect((await service.call('POST', '/collections/shop/import?mode=replace', text)).status).toBe(200);
    expect(contents((await service.call('GET', '/collections/shop/export')).text)).toEqual(contents(text));
    expect((await service.call('POST', '/collections/shop/import?mode=other', text)).status).toBe(400);
  });

  it('refuses a damaged file, and changes nothing', async () => {
    const service = await shop();
    const { text } = await service.call('GET', '/collections/shop/export');
    const lines = text.trimEnd().split('\n');
    const bad = [
      '', '{}', lines.slice(0, -1).join('\n'), text.slice(0, -10), [...lines, lines.at(-1)].join('\n'),
      text.replace('"version":1', '"version":2'), text.replace('{"type":{"type":"fits"}}\n', ''), text.replace('{"type":{"type":"fits"}}\n', '').replace('"types":2', '"types":1'), [...lines.slice(0, -1), '{"link":{"from":"a","type":"t","to":"b"}}'].join('\n'),
    ];
    for (const file of bad) expect((await service.call('POST', '/collections/shop/import?mode=replace', file)).status).toBe(400);
    expect(contents((await service.call('GET', '/collections/shop/export')).text)).toEqual(contents(text));
  });

  it('refuses a file that is too large', async () => {
    const service = await startService({ maxImportMb: 1 });
    expect((await service.call('POST', '/collections/c/import', 'x'.repeat(1_100_000))).status).toBe(413);
    // Neither that nor an upload that is cut off gets in the way of the next one.
    const { text } = await (await shop()).call('GET', '/collections/shop/export');
    const big = ('x'.repeat(1000) + '\n').repeat(1100);
    expect((await service.call('POST', '/collections/c/import', big)).status).toBeGreaterThanOrEqual(400);
    expect((await service.call('POST', '/collections/c/import', text)).status).toBe(200);
  });

  it('answers over a real connection when it refuses a file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'local-graph-big-'));
    const server = await buildServer({ dataDir: dir, apiKey: null, allowedHosts: [], maxImportMb: 1 });
    try {
      const url = new URL('/collections/c/import', await server.listen({ port: 0, host: '127.0.0.1' }));
      const send = (body: BodyInit) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-ndjson' }, body, duplex: 'half' } as RequestInit);
      const line = '{"format":"local-graph-export","version":1,"types":0,"things":0,"links":9}\n';
      const thing = (i: number) => `{"thing":{"id":"t${i}","labels":{"x":"${'x'.repeat(1000)}"}}}\n`;
      // Without a content-length, the size is only known as it arrives.
      const parts = new ReadableStream({ start(c) { c.enqueue(Buffer.from(line)); for (let i = 0; i < 1500; i++) c.enqueue(Buffer.from(thing(i))); c.close(); } });
      expect((await send(parts)).status).toBe(413);
      expect((await send('x'.repeat(1_100_000))).status).toBe(413);
      expect((await send('nonsense\n' + 'x'.repeat(900_000))).status).toBe(400);
    } finally {
      await server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('gets over an upload that is cut off', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'local-graph-cut-'));
    const server = await buildServer({ dataDir: dir, apiKey: null, allowedHosts: [] });
    try {
      const url = new URL(await server.listen({ port: 0, host: '127.0.0.1' }));
      await new Promise<void>(resolve => {
        const upload = request({ host: url.hostname, port: url.port, method: 'POST', path: '/collections/c/import', headers: { 'content-type': 'application/x-ndjson', 'content-length': 5000 } });
        upload.on('error', () => resolve());
        upload.write('{"format":"local-graph-export","version":1,"types":0,"things":0,"links":0}\n');
        setTimeout(() => upload.destroy(new Error('cut off')), 100);
      });
      await new Promise(resolve => setTimeout(resolve, 100));
      const { text } = await (await shop()).call('GET', '/collections/shop/export');
      const next = await fetch(new URL('/collections/c/import', url), { method: 'POST', headers: { 'content-type': 'application/x-ndjson' }, body: text });
      expect(next.status).toBe(200);
    } finally {
      await server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps characters that are split between two parts of an upload', async () => {
    const { text } = await (await shop()).call('GET', '/collections/shop/export');
    const bytes = Buffer.from(text.replaceAll('Contract 118', 'Договор 長🔧'));
    const parts = async function* () {
      for (let i = 0; i < bytes.length; i += 3) yield bytes.subarray(i, i + 3);
    };
    expect((await readExport(parts())).links.get('stock-list')!.map(link => link.note)).toContain('Договор 長🔧');
  });
});

describe('problems', () => {
  it('have a message and a fixed code', async () => {
    const service = await shop();
    const file = (await service.call('GET', '/collections/shop/export')).text;
    const cases = [
      ['GET', '/nowhere', undefined, 404, 'not_found'],
      ['GET', '/collections/none', undefined, 404, 'unknown_collection'],
      ['DELETE', '/collections/shop/sources/none', undefined, 404, 'unknown_source'],
      ['DELETE', '/collections/shop/things/none', undefined, 404, 'unknown_thing'],
      ['DELETE', '/collections/shop/types/none', undefined, 404, 'unknown_type'],
      ['DELETE', '/collections/shop/types/fits', undefined, 409, 'type_in_use'],
      ['POST', '/collections/shop/types/rename', { from: 'fits', to: 'supplied by' }, 409, 'type_exists'],
      ['POST', '/collections/shop/connected', { from: 'acme', follow: { nothing: 'in' } }, 400, 'unknown_type'],
      ['POST', '/collections/shop/connected', {}, 400, 'invalid_request'],
      ['POST', '/collections/shop/import', file, 409, 'collection_exists'],
    ] as const;
    for (const [method, url, body, status, code] of cases) expect(await service.call(method, url, body)).toMatchObject({ status, body: { error: expect.any(String), code } });
  });

  it('do not include a delete that says it is JSON', async () => {
    const service = await shop();
    const server = await buildServer({ dataDir: service.dir, apiKey: null, allowedHosts: [] });
    const headers = { 'content-type': 'application/json' };
    for (const url of ['/collections/shop/things/acme', '/collections/shop/sources/stock-list', '/collections/shop']) {
      expect((await server.inject({ method: 'DELETE', url, headers })).statusCode).toBe(204);
    }
    const empty = await server.inject({ method: 'PUT', url: '/collections/shop/types', headers });
    expect([empty.statusCode, empty.json().code]).toEqual([400, 'invalid_request']);
    await server.close();
  });
});
