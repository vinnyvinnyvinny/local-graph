import { describe, expect, it } from 'vitest';
import { ids, shop, startService, type Service } from './helper.js';

const ask = (service: Service, kind: string, body: object, name = 'shop') => service.call('POST', `/collections/${name}/${kind}`, body);
const link = (from: string, to: string, type = 'knows', more = {}) => ({ from, type, to, ...more });
async function made(links: object[], options?: object): Promise<Service> {
  const service = await startService(options);
  const { status } = await service.call('PUT', '/collections/shop/links', { source: 's', links, allow_new_types: true });
  expect(status).toBe(200);
  return service;
}

describe('connected', () => {
  it("answers the design's example, and shows the route", async () => {
    const answer = await ask(await shop(), 'connected', { from: 'acme', steps: 2, follow: { 'supplied by': 'in', fits: 'out' }, filter: { kind: 'machine' } });
    expect(answer.body).toEqual({
      complete: true,
      more_steps: false,
      count: 1,
      results: [
        {
          id: 'dishwasher-X200',
          name: 'Dishwasher X200',
          labels: { kind: 'machine' },
          steps: 2,
          route: [
            [{ from: 'pump-P9', type: 'supplied by', to: 'acme', sources: ['stock-list'], details: [{ source: 'stock-list', since: '2024-03-01', note: 'Contract 118' }] }],
            [{ from: 'pump-P9', type: 'fits', to: 'dishwasher-X200', sources: ['stock-list'] }],
          ],
        },
      ],
    });
  });

  it('without follow, goes every way, one step by default', async () => {
    const service = await shop();
    expect(ids(await ask(service, 'connected', { from: 'dishwasher-X200' }))).toEqual(['pump-P9', 'pump-Q1']);
    expect(ids(await ask(service, 'connected', { from: 'acme', steps: 6 })).sort()).toEqual(['bolt', 'dishwasher-X200', 'pump-P9', 'pump-Q1', 'washer-W7']);
  });

  it('follows a link that goes both ways whatever the direction asked for', async () => {
    const service = await made([link('zoe', 'adam', 'friend of', { both_ways: true })]);
    for (const from of ['zoe', 'adam']) {
      for (const direction of ['in', 'out', 'both']) expect((await ask(service, 'connected', { from, follow: { 'friend of': direction } })).body.count).toBe(1);
    }
  });

  it('does not go round in circles, or return the thing it started from', async () => {
    const service = await made([link('a', 'b'), link('b', 'c'), link('c', 'a')]);
    expect(ids(await ask(service, 'connected', { from: 'a', steps: 6, follow: { knows: 'out' } }))).toEqual(['b', 'c']);
  });

  it('can avoid passing through a thing, but still returns it', async () => {
    const service = await made([link('a', 'hub'), link('hub', 'b'), link('hub', 'c')]);
    expect(ids(await ask(service, 'connected', { from: 'a', steps: 3, not_through: ['hub'] }))).toEqual(['hub']);
  });

  it('says when there are more than the limit, but not when there are exactly as many', async () => {
    const service = await made([link('a', 'b'), link('a', 'c'), link('a', 'd')]);
    expect((await ask(service, 'connected', { from: 'a', limit: 3 })).body).toMatchObject({ complete: true, count: 3 });
    expect((await ask(service, 'connected', { from: 'a', limit: 2 })).body).toMatchObject({ complete: false, stopped_by: 'limit', count: 2 });
  });

  it('says when links lead further than the steps asked for', async () => {
    const service = await made([link('a', 'b'), link('b', 'c'), link('c', 'a'), link('c', 'd', 'pays'), link('d', 'e', 'knows', { until: '2001-01-01' })]);
    const further = async (body: object) => (await ask(service, 'connected', { from: 'a', ...body })).body.more_steps;
    const out = { knows: 'out' };
    expect(await further({ follow: out })).toBe(true);
    // Back to where it started is nothing new, and "pays" isn't followed.
    expect(await further({ follow: out, steps: 2 })).toBe(false);
    expect(await further({ steps: 1 })).toBe(true);
    // Only through a thing to avoid, or a link that has ended.
    expect(await further({ steps: 1, not_through: ['c'], follow: { knows: 'in' } })).toBe(false);
    expect(await further({ steps: 2 })).toBe(false);
    expect(await further({ steps: 2, any_date: true })).toBe(true);
    // Unknown if it stopped early.
    expect(await further({ limit: 1 })).toBeUndefined();
    // A hub takes too long to look through, so it says that there may be more.
    const hub = await made([link('a', 'hub'), ...Array.from({ length: 9 }, (_, i) => link('a', `b${i}`)), ...Array.from({ length: 9 }, (_, i) => link('hub', `b${i}`))], { maxWork: 10 });
    expect((await ask(hub, 'connected', { from: 'a' })).body).toMatchObject({ complete: true, more_steps: true, count: 10 });
  });

  it('says when it stopped because there was too much to look through', async () => {
    const service = await made(Array.from({ length: 30 }, (_, i) => link('a', `b${i}`)), { maxWork: 10 });
    expect((await ask(service, 'connected', { from: 'a' })).body).toMatchObject({ complete: false, stopped_by: 'work', count: 10 });
    expect((await ask(service, 'route', { from: 'a', to: 'b29' })).body).toMatchObject({ complete: false, stopped_by: 'work', steps: null, searched_steps: 0, routes: [] });
    expect((await ask(service, 'shared', { things: ['a', 'b1'] })).body).toMatchObject({ complete: false, stopped_by: 'work' });
  });

  it('refuses types that are not on the list, so a typing mistake is not taken for an answer', async () => {
    const service = await shop();
    for (const [kind, body] of [['connected', { from: 'acme' }], ['route', { from: 'acme', to: 'bolt' }], ['shared', { things: ['acme', 'bolt'] }]] as const) {
      const answer = await ask(service, kind, { ...body, follow: { fits: 'out', 'suplied by': 'in' } });
      expect(answer).toMatchObject({ status: 400, body: { unknown_types: ['suplied by'] } });
      expect(answer.body.error).toContain('GET /collections/shop/types');
    }
    // One that is on the list, but that no link has, is a fair question.
    await service.call('PUT', '/collections/shop/types', { types: [{ type: 'owns' }] });
    expect((await ask(service, 'connected', { from: 'acme', follow: { owns: 'out' } })).body).toEqual({ complete: true, more_steps: false, count: 0, results: [] });
  });

  it('shows every link between two things, at each step', async () => {
    const service = await made([link('a', 'b', 'knows'), link('a', 'b', 'works with'), link('b', 'a', 'pays'), link('b', 'c', 'knows'), link('c', 'b', 'pays'), link('c', 'd', 'pays')]);
    const types = (route: any[][]) => route.map(step => step.map(l => l.type));
    const { body } = await ask(service, 'connected', { from: 'a', steps: 2 });
    expect(body.results.map((result: any) => types(result.route))).toEqual([[['knows', 'works with', 'pays']], [['knows', 'works with', 'pays'], ['knows', 'pays']]]);
    // Only those that could be followed.
    expect(types((await ask(service, 'connected', { from: 'a', follow: { knows: 'out', pays: 'out' } })).body.results[0].route)).toEqual([['knows']]);
    // Stopping at the limit doesn't leave any out for the things it returns.
    const cut = await ask(service, 'connected', { from: 'b', limit: 1 });
    expect(cut.body).toMatchObject({ complete: false, stopped_by: 'limit', count: 1 });
    expect(types(cut.body.results[0].route)[0]).toHaveLength(cut.body.results[0].id === 'a' ? 3 : 2);
  });

  it('leaves out links that have ended or not started, unless any date will do', async () => {
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    const service = await made([link('a', 'past', 'knows', { until: day(-1) }), link('a', 'today', 'knows', { until: day(0) }), link('a', 'later', 'knows', { until: day(1) }), link('a', 'starts today', 'knows', { since: day(0) }), link('a', 'future', 'knows', { since: day(1) })]);
    expect(ids(await ask(service, 'connected', { from: 'a' })).sort()).toEqual(['later', 'starts today', 'today']);
    expect(ids(await ask(service, 'connected', { from: 'a', any_date: true })).sort()).toEqual(['future', 'later', 'past', 'starts today', 'today']);
    expect((await ask(service, 'route', { from: 'a', to: 'past' })).body).toMatchObject({ complete: true, routes: [] });
    expect((await ask(service, 'route', { from: 'a', to: 'future' })).body).toMatchObject({ complete: true, routes: [] });
  });

  it('shows a link once with every source, and without sources that say it has ended', async () => {
    const service = await made([link('a', 'b')]);
    await service.call('PUT', '/collections/shop/links', { source: 'other', links: [link('a', 'b')] });
    await service.call('PUT', '/collections/shop/links', { source: 'old', links: [link('a', 'b', 'knows', { until: '2001-01-01' })] });
    const now = await ask(service, 'connected', { from: 'a' });
    expect(now.body.count).toBe(1);
    expect(now.body.results[0].route).toEqual([[{ from: 'a', type: 'knows', to: 'b', sources: ['other', 's'] }]]);
    const all = await ask(service, 'connected', { from: 'a', any_date: true });
    expect(all.body.results[0].route[0][0]).toMatchObject({ sources: ['old', 'other', 's'], details: [{ source: 'old', until: '2001-01-01' }] });
  });
});

describe('route', () => {
  it('returns every shortest route', async () => {
    const service = await made([link('a', 'b'), link('a', 'c'), link('b', 'd'), link('c', 'd'), link('a', 'x'), link('x', 'y'), link('y', 'd')]);
    const { body } = await ask(service, 'route', { from: 'a', to: 'd' });
    expect(body).toMatchObject({ complete: true, steps: 2, searched_steps: 2 });
    expect(body.routes.map((route: any[]) => route.map(([step]) => `${step.from}${step.to}`).join()).sort()).toEqual(['ab,bd', 'ac,cd']);
  });

  it('shows links of different types together, and the same link from two sources once', async () => {
    const service = await made([link('a', 'b', 'friend of'), link('a', 'b', 'works with')]);
    await service.call('PUT', '/collections/shop/links', { source: 'other', links: [link('a', 'b', 'friend of')] });
    expect((await ask(service, 'route', { from: 'a', to: 'b' })).body.routes.map((route: any[][]) => route.map(step => step.map(l => l.type)))).toEqual([[['friend of', 'works with']]]);
  });

  it('gives up to 5, and says if there are more', async () => {
    const via = (n: number) => Array.from({ length: n }, (_, i) => [link('a', `m${i}`), link(`m${i}`, 'z')]).flat();
    expect((await ask(await made(via(5)), 'route', { from: 'a', to: 'z' })).body).toMatchObject({ complete: true, routes: { length: 5 } });
    expect((await ask(await made(via(6)), 'route', { from: 'a', to: 'z' })).body).toMatchObject({ complete: false, stopped_by: 'limit', routes: { length: 5 } });
  });

  it('says how far it looked when there is none', async () => {
    const service = await made([link('a', 'b'), link('b', 'c'), link('c', 'd'), link('x', 'y')]);
    expect((await ask(service, 'route', { from: 'a', to: 'd', max_steps: 2 })).body).toEqual({ complete: true, more_steps: true, steps: null, searched_steps: 2, routes: [] });
    expect((await ask(service, 'route', { from: 'a', to: 'y' })).body).toEqual({ complete: true, more_steps: false, steps: null, searched_steps: 6, routes: [] });
    expect((await ask(service, 'route', { from: 'd', to: 'a', follow: { knows: 'out' } })).body.routes).toEqual([]);
    expect((await ask(service, 'route', { from: 'a', to: 'd', not_through: ['b'] })).body.routes).toEqual([]);
  });
});

describe('shared', () => {
  it('returns what is linked to all of them, with the links to each', async () => {
    const service = await made([link('oscar', 'sam', 'friend of', { both_ways: true }), link('lena', 'sam', 'friend of', { both_ways: true }), link('oscar', 'jo', 'friend of'), link('oscar', 'lena'), link('sam', 'oscar', 'works with')]);
    const { body } = await ask(service, 'shared', { things: ['oscar', 'lena'] });
    expect(body).toMatchObject({ complete: true, count: 1, results: [{ id: 'sam' }] });
    expect(body.results[0].links.map((l: any) => `${l.from} ${l.type} ${l.to}`)).toEqual(['oscar friend of sam', 'sam works with oscar', 'lena friend of sam']);
    await service.call('PUT', '/collections/shop/links', { source: 's', links: [link('ali', 'jo')] });
    expect((await ask(service, 'shared', { things: ['oscar', 'lena', 'ali'] })).body).toEqual({ complete: true, count: 0, results: [] });
  });

  it('can filter, follow and limit', async () => {
    const service = await shop();
    expect(ids(await ask(service, 'shared', { things: ['pump-P9', 'pump-Q1'], follow: { fits: 'out' }, filter: { kind: 'machine' } }))).toEqual(['dishwasher-X200']);
    expect(ids(await ask(service, 'shared', { things: ['pump-P9', 'pump-Q1'], follow: { fits: 'in' } }))).toEqual([]);
    const many = await made([link('a', 'x'), link('a', 'y'), link('b', 'x'), link('b', 'y')]);
    expect((await ask(many, 'shared', { things: ['a', 'b'], limit: 1 })).body).toMatchObject({ complete: false, stopped_by: 'limit', count: 1 });
    expect((await ask(many, 'shared', { things: ['a', 'b'], limit: 2 })).body).toMatchObject({ complete: true, count: 2 });
  });
});

describe('questions that are wrong', () => {
  it.each([
    ['connected', { from: 'nobody' }, 404], ['route', { from: 'acme', to: 'nobody' }, 404], ['shared', { things: ['acme', 'nobody'] }, 404],
    ['connected', { from: 'acme', not_through: ['nobody'] }, 404],
    ['connected', {}, 400], ['connected', { from: 'acme', steps: 7 }, 400], ['connected', { from: 'acme', step: 1 }, 400], ['connected', { from: 'acme', limit: 0 }, 400],
    ['connected', { from: 'acme', follow: {} }, 400], ['connected', { from: 'acme', follow: { fits: 'up' } }, 400], ['connected', { from: 'acme', follow: ['fits'] }, 400],
    ['connected', { from: 'acme', filter: 'x' }, 400], ['route', { from: 'acme', to: 'acme' }, 400], ['shared', { things: ['acme'] }, 400], ['shared', { things: ['acme', 'acme'] }, 400],
  ])('%s %j gives %i', async (kind, body, status) => {
    const answer = await ask(await shop(), kind, body);
    expect(answer.status).toBe(status);
    expect(answer.body.error).toEqual(expect.any(String));
  });

  it('404 for a collection that does not exist', async () => {
    expect((await ask(await startService(), 'connected', { from: 'a' })).status).toBe(404);
  });
});

describe('find', () => {
  it('ignores capitals and accents, needs every word, and returns every match', async () => {
    const service = await startService();
    await service.call('PUT', '/collections/p/things', {
      things: [
        { id: 'k1', name: 'Oscar Bell', labels: { kind: 'person' } }, { id: 'k2', name: 'Oscar Marsh' }, { id: 'z', name: 'Zoë Müller', other_names: ['Zo', 'Bell of Leeds'] },
        { id: 'only-other', other_names: ['Nickname'] }, { id: 'kr', name: 'OSCAR' }, { id: 'hi', name: 'कि' },
      ],
    });
    const find = (body: object) => ask(service, 'find', body, 'p');
    expect(ids(await find({ name: 'oscar' }))).toEqual(['kr', 'k1', 'k2']);
    expect((await find({ name: 'oscar' })).body.results.map((r: any) => r.exact)).toEqual([true, false, false]);
    expect(ids(await find({ name: '  bell OSCAR ' }))).toEqual(['k1']);
    expect((await find({ name: 'zoe muller' })).body.results).toEqual([{ id: 'z', name: 'Zoë Müller', other_names: ['Zo', 'Bell of Leeds'], exact: true }]);
    expect((await find({ name: 'nickname' })).body.results).toEqual([{ id: 'only-other', other_names: ['Nickname'], exact: true }]);
    // Words from two different names of one thing don't make a match.
    expect(ids(await find({ name: 'zoe bell' }))).toEqual([]);
    expect(ids(await find({ name: 'bell', filter: { kind: 'person' } }))).toEqual(['k1']);
    expect((await find({ name: 'oscar', limit: 2 })).body).toMatchObject({ complete: false, stopped_by: 'limit', count: 2 });
    expect(ids(await find({ name: 'क' }))).toEqual([]);
    expect(ids(await find({ name: '%' }))).toEqual([]);
    expect((await find({ name: ' ' })).status).toBe(400);
  });

  it('lists things by label, without a name', async () => {
    const service = await shop();
    const find = async (body: object) => (await ask(service, 'find', body)).body;
    expect(await find({ filter: { kind: 'machine' } })).toEqual({
      complete: true,
      count: 2,
      results: [{ id: 'dishwasher-X200', name: 'Dishwasher X200', labels: { kind: 'machine' } }, { id: 'washer-W7', labels: { kind: 'machine' } }],
    });
    expect(await find({ filter: { kind: ['machine', 'supplier'] }, limit: 2 })).toMatchObject({ complete: false, stopped_by: 'limit', count: 2 });
    expect(await find({ filter: { kind: 'person' } })).toEqual({ complete: true, count: 0, results: [] });
    for (const body of [{}, { filter: {} }, { limit: 5 }, { name: null, filter: { kind: 'machine' } }]) expect((await ask(service, 'find', body)).status).toBe(400);
  });

  it('finds a thing without a name by its id', async () => {
    expect((await ask(await shop(), 'find', { name: 'bolt' })).body.results).toEqual([{ id: 'bolt', exact: true }]);
  });
});
