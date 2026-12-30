import { matchesFilter, type Collection, type Direction, type Edge, type Follow, type Labels, type Link, type Store, type Thing } from './store.js';

/** Why an answer isn't everything there is. */
export type StoppedBy = 'limit' | 'work';

export interface Walk {
  follow: Record<string, Direction> | null;
  /** Whether to include links that have ended or not started. */
  any_date: boolean;
}

export interface ConnectedQuestion extends Walk {
  from: string;
  steps: number;
  filter: Labels | null;
  not_through: string[];
  limit: number;
}

export interface RouteQuestion extends Walk {
  from: string;
  to: string;
  max_steps: number;
  not_through: string[];
}

export interface SharedQuestion extends Walk {
  things: string[];
  filter: Labels | null;
  limit: number;
}

const MAX_ROUTES = 5;

const otherEnd = (edge: Edge, thing: number): number => (edge.from === thing ? edge.to : edge.from);
const sameEdge = (a: Edge | null, b: Edge): boolean => a !== null && a.from === b.from && a.to === b.to && a.type === b.type && a.both === b.both;

/** The start of every answer: whether it is everything, and if not, why. */
const completeness = (stoppedBy: StoppedBy | null) => ({ complete: stoppedBy === null, ...(stoppedBy && { stopped_by: stoppedBy }) });

/** One step along a route, with every link between the two things. */
interface Step {
  previous: number;
  edges: Edge[];
}

export class Questions {
  /** @param maxWork the most links one question may look at, so that none can hold up the service for long */
  constructor(private readonly store: Store, private readonly maxWork: number) {}

  /**
   * Whether links lead further than the steps that were asked for, to things not reached yet. Someone who
   * wanted everything should then ask for more steps. If looking takes too long, it says that they do.
   */
  private leadsFurther(ends: number[], walk: { start: number; blocked: Set<number>; follow: Follow; anyDate: boolean; reached: { has(thing: number): boolean } }): boolean {
    let work = 0;
    for (const thing of ends) {
      if (thing !== walk.start && walk.blocked.has(thing)) continue;
      for (const edge of this.store.edges(thing, walk.follow, walk.anyDate)) {
        if (!walk.reached.has(otherEnd(edge, thing)) || ++work > this.maxWork) return true;
      }
    }
    return false;
  }

  /** Everything within some number of steps, nearest first. */
  connected(collection: Collection, question: ConnectedQuestion) {
    const { store } = this;
    const start = store.needThing(collection, question.from);
    const blocked = new Set(question.not_through.map(id => store.needThing(collection, id)));
    const follow = store.readFollow(collection, question.follow);

    // How each thing was first reached. Visiting each thing once gives the shortest way, and can't loop.
    const reached = new Map<number, (Step & { steps: number }) | null>([[start, null]]);
    const matches: number[] = [];
    let stoppedBy: StoppedBy | null = null;
    let work = 0;
    let frontier = [start];
    for (let steps = 1; steps <= question.steps && frontier.length > 0 && !stoppedBy; steps++) {
      const next: number[] = [];
      for (const thing of frontier) {
        if (thing !== start && blocked.has(thing)) continue;
        let last: Edge | null = null;
        for (const edge of store.edges(thing, follow, question.any_date)) {
          if (++work > this.maxWork) {
            stoppedBy ??= 'work';
            break;
          }
          // The same link from another source. These come one after the other.
          if (sameEdge(last, edge)) continue;
          last = edge;
          const other = otherEnd(edge, thing);
          const known = reached.get(other);
          if (known !== undefined) {
            // Another link between the same two things.
            if (known?.previous === thing) known.edges.push(edge);
            continue;
          }
          // At the limit, only the rest of the links to things already found are wanted.
          if (stoppedBy) continue;
          if (!question.filter || matchesFilter(store.labelsOf(other), question.filter)) {
            if (matches.length === question.limit) {
              stoppedBy = 'limit';
              continue;
            }
            matches.push(other);
          }
          reached.set(other, { previous: thing, edges: [edge], steps });
          next.push(other);
        }
        if (stoppedBy) break;
      }
      frontier = next;
    }

    // Many routes share steps, so each is looked up once.
    const shown = new Map<number, Link[]>();
    const results = matches.map(thing => {
      const { steps } = reached.get(thing)!;
      const route: Link[][] = [];
      for (let at = thing, step = reached.get(at); step; at = step.previous, step = reached.get(at)) {
        let links = shown.get(at);
        if (!links) shown.set(at, (links = step.edges.map(edge => store.showLink(edge, question.any_date))));
        route.unshift(links);
      }
      return { ...store.showThing(thing), steps, route };
    });
    const further = !stoppedBy && this.leadsFurther(frontier, { start, blocked, follow, anyDate: question.any_date, reached });
    return { ...completeness(stoppedBy), ...(!stoppedBy && { more_steps: further }), count: results.length, results };
  }

  /** The shortest ways from one thing to another. */
  route(collection: Collection, question: RouteQuestion) {
    const { store } = this;
    const start = store.needThing(collection, question.from);
    const target = store.needThing(collection, question.to);
    const blocked = new Set(question.not_through.map(id => store.needThing(collection, id)));
    const follow = store.readFollow(collection, question.follow);

    const reached = new Map<number, { steps: number; by: Step[] }>([[start, { steps: 0, by: [] }]]);
    let stoppedBy: StoppedBy | null = null;
    let work = 0;
    let searched = 0;
    let frontier = [start];
    walk: while (searched < question.max_steps && frontier.length > 0 && !reached.has(target)) {
      const next: number[] = [];
      for (const thing of frontier) {
        if (thing !== start && blocked.has(thing)) continue;
        let last: Edge | null = null;
        for (const edge of store.edges(thing, follow, question.any_date)) {
          if (++work > this.maxWork) {
            stoppedBy = 'work';
            break walk;
          }
          if (sameEdge(last, edge)) continue;
          last = edge;
          const other = otherEnd(edge, thing);
          const known = reached.get(other);
          if (!known) {
            reached.set(other, { steps: searched + 1, by: [{ previous: thing, edges: [edge] }] });
            next.push(other);
          } else if (known.steps === searched + 1) {
            const step = known.by.at(-1)!;
            if (step.previous === thing) step.edges.push(edge);
            else known.by.push({ previous: thing, edges: [edge] });
          }
        }
      }
      searched++;
      frontier = next;
    }
    const none = stoppedBy === null && !reached.has(target);
    const further = none && this.leadsFurther(frontier, { start, blocked, follow, anyDate: question.any_date, reached });
    // Every thing that can be reached has been, so further steps would find nothing more.
    if (none) searched = question.max_steps;

    const routes: Edge[][][] = [];
    const collect = (thing: number, after: Edge[][]): void => {
      if (thing === start) {
        routes.push(after);
        return;
      }
      for (const { edges, previous } of reached.get(thing)?.by ?? []) {
        if (routes.length > MAX_ROUTES) return;
        collect(previous, [edges, ...after]);
      }
    };
    collect(target, []);
    if (routes.length > MAX_ROUTES) stoppedBy ??= 'limit';
    return {
      ...completeness(stoppedBy),
      ...(none && { more_steps: further }),
      steps: reached.get(target)?.steps ?? null,
      searched_steps: searched,
      routes: routes.slice(0, MAX_ROUTES).map(route => route.map(edges => edges.map(edge => store.showLink(edge, question.any_date)))),
    };
  }

  /** What is linked directly to all of the things given. */
  shared(collection: Collection, question: SharedQuestion): object {
    const { store } = this;
    const given = question.things.map(id => store.needThing(collection, id));
    const follow = store.readFollow(collection, question.follow);

    let stoppedBy: StoppedBy | null = null;
    // Each gets its own part of the work, so that one with a great many links leaves some for the rest.
    const share = Math.floor(this.maxWork / given.length);
    let common: Map<number, Edge[]> | null = null;
    for (const thing of given) {
      const here = new Map<number, Edge[]>();
      let work = 0;
      let last: Edge | null = null;
      for (const edge of store.edges(thing, follow, question.any_date)) {
        if (++work > share) {
          stoppedBy = 'work';
          break;
        }
        if (sameEdge(last, edge)) continue;
        last = edge;
        const other = otherEnd(edge, thing);
        if (given.includes(other) || (common && !common.has(other))) continue;
        const links = here.get(other);
        if (links) links.push(edge);
        else here.set(other, [...(common?.get(other) ?? []), edge]);
      }
      common = here;
    }

    const results: (Thing & { links: Link[] })[] = [];
    for (const [thing, edges] of common!) {
      if (question.filter && !matchesFilter(store.labelsOf(thing), question.filter)) continue;
      if (results.length === question.limit) {
        stoppedBy = 'limit';
        break;
      }
      results.push({ ...store.showThing(thing), links: edges.map(edge => store.showLink(edge, question.any_date)) });
    }
    return { ...completeness(stoppedBy), count: results.length, results };
  }
}
