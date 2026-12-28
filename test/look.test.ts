import { describe, expect, it } from 'vitest';
import { shop, startService, type Service } from './helper.js';

const links = async ({ call }: Service, body: object = {}) => (await call('POST', '/collections/shop/links/list', body)).body;
const things = async ({ call }: Service, body: object = {}) => (await call('POST', '/collections/shop/things/list', body)).body;
const ends = (body: { links: { from: string; to: string }[] }) => body.links.map(({ from, to }) => `${from} ${to}`);
const ids = (body: { things: { id: string }[] }) => body.things.map(({ id }) => id);

describe('listing links', () => {
  it('gives every link, once for each source', async () => {
    const service = await shop();
    await service.call('PUT', '/collections/shop/links', { source: 'catalogue', links: [{ from: 'pump-P9', type: 'fits', to: 'dishwasher-X200', both_ways: true }] });
    const answer = await links(service);
    expect(answer).toMatchObject({ complete: true, total: 6 });
    expect(answer.next).toBeUndefined();
    expect(answer.links[0]).toEqual({ from: 'pump-P9', type: 'fits', to: 'dishwasher-X200', to_name: 'Dishwasher X200', source: 'stock-list', state: 'current' });
    expect(answer.links[1]).toEqual({ from: 'pump-P9', type: 'supplied by', to: 'acme', to_name: 'Acme', source: 'stock-list', since: '2024-03-01', note: 'Contract 118', state: 'current' });
    expect(answer.links[5]).toMatchObject({ source: 'catalogue', both_ways: true, from: 'dishwasher-X200' });
  });

  it('goes on from where it stopped', async () => {
    const service = await shop();
    const all = ends(await links(service));
    const seen: string[] = [];
    let next: string | undefined;
    do {
      const answer = await links(service, { limit: 2, ...(next && { after: next }) });
      expect(answer.total).toBe(5);
      expect(answer.complete).toBe(answer.next === undefined);
      seen.push(...ends(answer));
      next = answer.next;
    } while (next);
    expect(seen).toEqual(all);
  });

  it('picks by type, source, thing and date', async () => {
    const service = await shop();
    await service.call('PUT', '/collections/shop/links', {
      source: 'old',
      links: [
        { from: 'pump-P9', type: 'fits', to: 'gone', until: '2001-01-01' },
        { from: 'pump-P9', type: 'fits', to: 'coming', since: '2999-01-01' },
      ],
    });
    await service.call('PUT', '/collections/shop/things', { things: [{ id: 'bolt', name: 'Zoë & Söhne' }] });
    expect(await links(service, { type: 'fits' })).toMatchObject({ total: 5 });
    expect(await links(service, { source: 'old' })).toMatchObject({ total: 2 });
    expect(ends(await links(service, { state: 'ended' }))).toEqual(['pump-P9 gone']);
    expect(ends(await links(service, { state: 'not_started' }))).toEqual(['pump-P9 coming']);
    expect(await links(service, { state: 'current' })).toMatchObject({ total: 5 });
    expect(ends(await links(service, { match: 'zoe' }))).toEqual(['pump-Q1 bolt']);
    expect(ends(await links(service, { match: 'WASHER-w' }))).toEqual(['pump-Q1 washer-W7']);
    expect(await links(service, { match: '%' })).toMatchObject({ total: 0 });
    expect(ends(await links(service, { among: ['pump-Q1', 'washer-W7', 'acme', 'missing'] }))).toEqual(['pump-Q1 washer-W7']);
  });

  it('does not mix up collections', async () => {
    const service = await shop();
    await service.call('PUT', '/collections/other/links', { source: 'x', links: [{ from: 'a', type: 'fits', to: 'b' }], allow_new_types: true });
    expect(await links(service)).toMatchObject({ total: 5 });
    expect((await service.call('POST', '/collections/other/links/list', { match: 'pump' })).body.total).toBe(0);
  });

  it.each([
    [{ limit: 0 }, 400, 'invalid_request'],
    [{ after: 'x' }, 400, 'invalid_request'],
    [{ state: 'lost' }, 400, 'invalid_request'],
    [{ match: ' ' }, 400, 'invalid_request'],
    [{ kind: 'x' }, 400, 'invalid_request'],
    [{ type: 'fist' }, 400, 'unknown_type'],
    [{ source: 'nowhere' }, 404, 'unknown_source'],
  ])('refuses %j', async (body, status, code) => {
    const { call } = await shop();
    expect(await call('POST', '/collections/shop/links/list', body)).toMatchObject({ status, body: { code } });
  });
});

describe('listing things', () => {
  it('gives every thing, including ones only links mention', async () => {
    const service = await shop();
    await service.call('PUT', '/collections/shop/things', { things: [{ id: 'alone', other_names: ['Solo'] }] });
    const answer = await things(service);
    expect(answer).toMatchObject({ complete: true, total: 7 });
    expect(ids(answer)).toEqual(['acme', 'alone', 'bolt', 'dishwasher-X200', 'pump-P9', 'pump-Q1', 'washer-W7']);
    expect(answer.things[0]).toEqual({ id: 'acme', name: 'Acme', labels: { kind: 'supplier' }, links: 1, kept: true });
    expect(answer.things[1]).toEqual({ id: 'alone', other_names: ['Solo'], links: 0, kept: true });
    expect(answer.things[4]).toEqual({ id: 'pump-P9', links: 2, kept: false });
  });

  it('picks, and goes on from where it stopped', async () => {
    const service = await shop();
    await service.call('PUT', '/collections/shop/things', { things: [{ id: 'alone', other_names: ['Zoë'] }] });
    expect(ids(await things(service, { linked: false }))).toEqual(['alone']);
    expect(await things(service, { linked: true })).toMatchObject({ total: 6 });
    expect(ids(await things(service, { match: 'zoe' }))).toEqual(['alone']);
    expect(ids(await things(service, { filter: { kind: 'machine' } }))).toEqual(['dishwasher-X200', 'washer-W7']);
    const first = await things(service, { limit: 3 });
    expect(first).toMatchObject({ complete: false, stopped_by: 'limit', next: 'bolt', total: 7 });
    expect(ids(await things(service, { limit: 3, after: first.next }))).toEqual(['dishwasher-X200', 'pump-P9', 'pump-Q1']);
  });

  it('answers 404 without the collection', async () => {
    const { call } = await startService();
    for (const kind of ['links', 'things']) expect((await call('POST', `/collections/none/${kind}/list`)).body.code).toBe('unknown_collection');
  });
});
