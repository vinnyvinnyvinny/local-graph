import { describe, expect, it } from 'vitest';
import { startService } from './helper.js';

// Compares the service with a deliberately simple version of the same questions, on small random sets of links.

type Link = { source: string; from: string; type: string; to: string; both_ways?: boolean; since?: string; until?: string };
type Follow = Record<string, 'in' | 'out' | 'both'> | undefined;
type Step = { link: Link; to: string };

/** The same numbers each time, so that a failure can be repeated. */
function random(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const upTo = (n: number) => Math.floor(next() * n);
  return { upTo, chance: (p: number) => next() < p, pick: <T>(list: readonly T[]): T => list[upTo(list.length)]! };
}

const TYPES = ['fits', 'knows', 'owns'];
const edgeKey = (l: Link) => (l.both_ways ? `both ${l.type} ${[l.from, l.to].sort()}` : `one ${l.type} ${l.from},${l.to}`);

/** Every way to take one step from a thing. */
function stepsFrom(links: Link[], thing: string, follow: Follow): Step[] {
  const steps: Step[] = [];
  for (const link of links) {
    const wanted = follow ? follow[link.type] : 'both';
    if (!wanted) continue;
    if (link.from === thing && (link.both_ways || wanted !== 'in')) steps.push({ link, to: link.to });
    if (link.to === thing && (link.both_ways || wanted !== 'out')) steps.push({ link, to: link.from });
  }
  return steps;
}

/** The fewest steps to everything, by trying every link again until nothing changes. */
function distances(links: Link[], start: string, max: number, follow: Follow, blocked: string[]): Map<string, number> {
  const found = new Map([[start, 0]]);
  for (let round = 0; round < max; round++) {
    for (const [thing, steps] of [...found]) {
      if (steps !== round || (thing !== start && blocked.includes(thing))) continue;
      for (const { to } of stepsFrom(links, thing, follow)) if (!found.has(to)) found.set(to, round + 1);
    }
  }
  return found;
}

/** Every route of exactly this many steps, written as the things it goes through. */
function walks(links: Link[], at: string, target: string, left: number, blocked: string[], start: string): string[] {
  if (left === 0) return at === target ? [at] : [];
  if (at !== start && blocked.includes(at)) return [];
  const next = new Set(stepsFrom(links, at, undefined).map(({ to }) => to));
  return [...next].flatMap(to => walks(links, to, target, left - 1, blocked, start).map(rest => `${at}|${rest}`));
}

describe('random links', () => {
  it.each(Array.from({ length: 150 }, (_, seed) => seed))('agree with a simple version, set %i', async seed => {
    const { upTo, chance, pick } = random(seed + 1);
    const service = await startService();
    await service.call('PUT', '/collections/c/types', { types: TYPES.map(type => ({ type })) });
    const things = Array.from({ length: 3 + upTo(9) }, (_, i) => `t${i}`);
    const makeLink = (source: string): Link => {
      const from = pick(things);
      const to = pick(things.filter(thing => thing !== from));
      const dates = pick([{}, {}, {}, {}, {}, {}, { until: '2001-01-01' }, { since: '2999-01-01' }]);
      return { source, from, type: pick(TYPES), to, ...(chance(0.25) && { both_ways: true }), ...dates };
    };
    // What each source says, by link. This is what the service should end up holding.
    let held: Link[] = [];
    const clash = (a: Link, b: Link) =>
      a.source === b.source && a.type === b.type &&
      ((a.from === b.from && a.to === b.to) || ((a.both_ways || b.both_ways) && a.from === b.to && a.to === b.from));
    const plain = ({ source: _source, ...link }: Link) => link;

    for (let change = 0; change < 8; change++) {
      const source = pick(['one', 'two']);
      const links: Link[] = [];
      for (let i = 1 + upTo(12); i > 0; i--) {
        const link = makeLink(source);
        if (!links.some(other => clash(link, other))) links.push(link);
      }
      const kind = upTo(6);
      if (kind <= 1) {
        expect((await service.call('PUT', '/collections/c/links', { source, links: links.map(plain) })).status).toBe(200);
        held = [...held.filter(old => !links.some(link => clash(old, link))), ...links];
      } else if (kind === 2) {
        const { status, body } = await service.call('PUT', `/collections/c/sources/${source}`, { links: links.map(plain) });
        expect(status).toBe(200);
        expect(body.added + body.updated + body.unchanged).toBe(links.length);
        held = [...held.filter(old => old.source !== source), ...links];
      } else if (kind === 4) {
        const from = pick(TYPES);
        const into = pick(TYPES.filter(type => type !== from));
        const keep = pick([undefined, 'from', 'into'] as const);
        // What a link says, whichever way round it is written if it goes both ways.
        const says = (link: Link) => [edgeKey({ ...link, type: '' }), link.since, link.until].join();
        let next = held.filter(link => link.type !== from);
        let conflict = false;
        for (const link of held.filter(each => each.type === from).map(each => ({ ...each, type: into }))) {
          const same = next.filter(other => clash(other, link));
          if (same.some(other => says(other) !== says(link))) conflict = true;
          if (same.length === 0 || keep === 'from') next = [...next.filter(other => !same.includes(other)), link];
        }
        const { status } = await service.call('POST', '/collections/c/types/merge', { from, into, ...(keep && { keep }) });
        expect(status).toBe(conflict && !keep ? 409 : 200);
        if (status === 200) held = next;
        await service.call('PUT', '/collections/c/types', { types: [{ type: from }] });
      } else if (kind === 3 && held.length > 0) {
        const gone = pick(held);
        const { body } = await service.call('POST', '/collections/c/links/remove', { links: [{ source: gone.source, from: gone.from, type: gone.type, to: gone.to }] });
        expect(body).toEqual({ removed: 1 });
        held = held.filter(link => link !== gone);
      } else if (held.length > 0) {
        const gone = pick(held).from;
        expect((await service.call('DELETE', `/collections/c/things/${gone}`)).status).toBe(204);
        held = held.filter(link => link.from !== gone && link.to !== gone);
      }
    }
    if (held.length === 0) return;
    const present = [...new Set(held.flatMap(link => [link.from, link.to]))];
    const { body: summary } = await service.call('GET', '/collections/c');
    expect(summary).toMatchObject({ things: present.length, links: held.length, unlinked: 0 });

    const red = present.filter(() => chance(0.5));
    if (red.length > 0) await service.call('PUT', '/collections/c/things', { things: red.map(id => ({ id, labels: { colour: 'red' } })) });

    for (let question = 0; question < 15; question++) {
      const any_date = chance(0.3);
      const links = held.filter(link => any_date || (!link.until && !link.since));
      const follow: Follow = chance(0.5) ? undefined : Object.fromEntries(TYPES.filter(() => chance(0.6)).concat('fits').map(type => [type, pick(['in', 'out', 'both'] as const)]));
      const walk = { any_date, ...(follow && { follow }) };
      const from = pick(present);
      const steps = 1 + upTo(6);
      const not_through = present.filter(() => chance(0.15));
      const filter = chance(0.4) ? { colour: 'red' } : undefined;
      const passes = (id: string) => !filter || red.includes(id);

      const connected = (await service.call('POST', '/collections/c/connected', { from, steps, not_through, ...walk, ...(filter && { filter }) })).body;
      const near = distances(links, from, steps, follow, not_through);
      near.delete(from);
      expect(connected.complete).toBe(true);
      expect(connected.more_steps).toBe(distances(links, from, steps + 1, follow, not_through).size > near.size + 1);
      expect(Object.fromEntries(connected.results.map((r: any) => [r.id, r.steps]))).toEqual(Object.fromEntries([...near].filter(([id]) => passes(id))));
      // Each step has to have every link between two things that could be followed, and lead from one end to the other.
      const follows = (route: any[][], allowed: Follow): string[] => {
        const path = [from];
        for (const step of route) {
          const at = path.at(-1)!;
          const to = step[0].from === at ? step[0].to : step[0].from;
          const between = stepsFrom(links, at, allowed).filter(s => s.to === to).map(s => edgeKey(s.link));
          expect(between.length).toBeGreaterThan(0);
          expect(step.map(edgeKey).sort()).toEqual([...new Set(between)].sort());
          for (const shown of step) expect(shown.sources).toEqual([...new Set(links.filter(l => edgeKey(l) === edgeKey(shown)).map(l => l.source))].sort());
          path.push(to);
        }
        return path;
      };
      for (const { id, steps: length, route } of connected.results) {
        const path = follows(route, follow);
        expect([path.at(-1), path.length - 1]).toEqual([id, length]);
      }

      if (present.length < 2) continue;
      const to = pick(present.filter(id => id !== from));
      const route = (await service.call('POST', '/collections/c/route', { from, to, max_steps: steps, not_through, any_date })).body;
      const distance = distances(links, from, steps, undefined, not_through).get(to);
      expect(route.steps).toBe(distance ?? null);
      expect(route.more_steps).toBe(distance === undefined ? distances(links, from, steps + 1, undefined, not_through).size > distances(links, from, steps, undefined, not_through).size : undefined);
      const all = distance === undefined ? [] : walks(links, from, to, distance, not_through, from);
      expect(route.routes).toHaveLength(Math.min(5, all.length));
      expect(route.complete).toBe(all.length <= 5);
      const paths = route.routes.map((r: any[][]) => follows(r, undefined).join('|'));
      expect(new Set(paths).size).toBe(paths.length);
      for (const path of paths) expect(all).toContain(path);

      const shared = (await service.call('POST', '/collections/c/shared', { things: [from, to], ...walk, ...(filter && { filter }) })).body;
      const beside = (thing: string) => stepsFrom(links, thing, follow);
      const expected = present.filter(id => id !== from && id !== to && passes(id) && [from, to].every(thing => beside(thing).some(step => step.to === id)));
      expect(shared.results.map((r: any) => r.id).sort()).toEqual(expected.sort());
      for (const { id, links: shown } of shared.results) {
        const all = [from, to].flatMap(thing => beside(thing).filter(step => step.to === id).map(step => edgeKey(step.link)));
        expect(shown.map(edgeKey).sort()).toEqual([...new Set(all)].sort());
      }
    }

    const { text } = await service.call('GET', '/collections/c/export');
    expect((await service.call('POST', '/collections/copy/import', text)).body.links).toBe(held.length);
    const sorted = (file: string) => file.trimEnd().split('\n').slice(1).sort();
    expect(sorted((await service.call('GET', '/collections/copy/export')).text)).toEqual(sorted(text));
  });
});
