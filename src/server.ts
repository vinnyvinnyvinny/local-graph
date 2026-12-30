import Fastify, { type FastifyError, type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { refusalReason } from './access.js';
import { checkKeys, READS, noKeyWarning } from './access-level.js';
import { appOf, APPS_READ, canRead, checkAppKeys, checkRequest, describeAccess } from './app-keys.js';
import { loadConfig, type Config } from './config.js';
import { RequestError } from './errors.js';
import { invalid, readConnected, readFind, readId, readLinkListing, readLinks, readMerge, readName, readRemovals, readRename, readReplacement, readRoute, readShared, readThingListing, readThings, readTypes } from './input.js';
import { PAGE } from './page.js';
import { Questions } from './questions.js';
import { Store, type Collection } from './store.js';
import { exportLines, importContents, readExport } from './transfer.js';

const { version: VERSION } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };

const SLOW_REQUEST_MS = 5000;
// Keep below stop_grace_period in docker-compose.yml.
const SHUTDOWN_LIMIT_MS = 25_000;
// The most links one question may look at. See "Speed" in the README.
const MAX_WORK = 200_000;
// An id can have 512 characters, and each can take 9 in a web address.
const MAX_PARAM_LENGTH = 512 * 9;

const MB = 1024 * 1024;

type Named = { Params: { name: string } };

export interface Options extends Partial<Config> {
  maxWork?: number;
}

export async function buildServer({ maxWork = MAX_WORK, ...overrides }: Options = {}): Promise<FastifyInstance> {
  const config: Config = { ...loadConfig(), ...overrides };
  checkKeys(config);
  checkAppKeys(config);
  const store = new Store(join(config.dataDir, 'local-graph.db'), config.timeZone);
  const questions = new Questions(store, maxWork);
  const server = Fastify({ logger: false, bodyLimit: config.maxRequestMb * MB, routerOptions: { maxParamLength: MAX_PARAM_LENGTH } });

  // Some HTTP helpers say that every request is JSON, even one with nothing in it, such as a delete.
  const parseJson = server.getDefaultJsonParser('error', 'error');
  server.addContentTypeParser('application/json', { parseAs: 'string' }, (request, body, done) => {
    if (body.length === 0) done(null, undefined);
    else void parseJson(request, body as string, done);
  });

  server.addHook('onRequest', async (request, reply) => {
    const reason = refusalReason(request.headers.host, request.headers.origin, config.allowedHosts);
    if (reason) throw new RequestError(403, 'forbidden', reason);
    try {
      checkRequest(config, request);
    } catch (err) {
      if (err instanceof RequestError && err.status === 401) reply.header('www-authenticate', 'Bearer');
      throw err;
    }
  });

  server.setErrorHandler((err: FastifyError | RequestError, _request, reply) => {
    if (err instanceof RequestError) return reply.status(err.status).send({ error: err.message, code: err.code, ...err.details });
    // Fastify's own refusals, such as for a body that is not JSON.
    if ('statusCode' in err && err.statusCode && err.statusCode < 500) return reply.status(err.statusCode).send({ error: err.message, code: 'invalid_request' });
    console.error(`[graph] ${err.message}`);
    return reply.status(500).send({ error: 'Something went wrong. The service log says more', code: 'internal_error' });
  });
  server.setNotFoundHandler((_request, reply) => reply.status(404).send({ error: 'Unknown address', code: 'not_found' }));

  // Logs must never include ids, names, notes or questions.
  server.addHook('onResponse', async (request: FastifyRequest, reply: FastifyReply) => {
    if (reply.statusCode < 400 && reply.elapsedTime < SLOW_REQUEST_MS) return;
    const app = appOf(config, request);
    console.log(`[graph] ${request.method} ${request.routeOptions.url ?? '(unknown path)'} ${reply.statusCode} in ${Math.round(reply.elapsedTime)}ms${app ? ` for ${app.app}` : ''}`);
  });

  // Closing waits for every connection. One that finishes its request meanwhile would otherwise stay open.
  let closing: NodeJS.Timeout | undefined;
  server.addHook('preClose', async () => {
    closing = setInterval(() => server.server.closeIdleConnections(), 100);
  });
  server.addHook('onClose', async () => {
    clearInterval(closing);
    store.close();
  });

  const describe = (collection: Collection) => ({ name: collection.name, ...store.counts(collection) });

  // ── Service ───────────────────────────────────────────────────────────────

  server.get('/', async (_request, reply) => {
    // The page may talk to this service and nothing else.
    reply.header('content-security-policy', "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    return reply.type('text/html; charset=utf-8').send(PAGE);
  });

  server.get('/health', async (_request, reply) => {
    try {
      store.check();
    } catch (err) {
      console.error(`[graph] The database can't be read: ${err instanceof Error ? err.message : err}`);
      return reply.status(503).send({ status: 'error', version: VERSION, error: "The database can't be read. The service log says more" });
    }
    return { status: 'ok', version: VERSION };
  });

  server.get('/access', APPS_READ, async request => describeAccess(config, request));

  // ── Collections ───────────────────────────────────────────────────────────

  server.get('/collections', APPS_READ, async request => {
    const readable = canRead(config, request);
    return { collections: store.collections().filter(({ name }) => readable(name)).map(describe) };
  });

  server.get<Named>('/collections/:name', READS, async request => {
    const collection = store.get(request.params.name);
    return { ...describe(collection), ...store.describe(collection) };
  });

  server.delete<Named>('/collections/:name', async (request, reply) => {
    store.remove(request.params.name);
    return reply.status(204).send();
  });

  // ── Types of link ─────────────────────────────────────────────────────────

  server.get<Named>('/collections/:name/types', READS, async request => ({ types: store.types(store.get(request.params.name)) }));

  server.put<Named>('/collections/:name/types', async request => {
    const name = readName(request.params.name);
    const types = readTypes(request.body);
    return store.transaction(() => {
      const collection = store.open(name);
      store.putTypes(collection, types);
      return { types: store.types(collection) };
    });
  });

  server.post<Named>('/collections/:name/types/rename', async request => {
    const { from, to } = readRename(request.body);
    store.renameType(request.params.name, from, to);
    return { types: store.types(store.get(request.params.name)) };
  });

  server.post<Named>('/collections/:name/types/merge', async request => {
    const { from, into, keep } = readMerge(request.body);
    const result = store.mergeTypes(request.params.name, from, into, keep);
    return { ...result, types: store.types(store.get(request.params.name)) };
  });

  server.delete<{ Params: { name: string; type: string } }>('/collections/:name/types/:type', async (request, reply) => {
    store.removeType(request.params.name, request.params.type);
    return reply.status(204).send();
  });

  // ── Links and things ──────────────────────────────────────────────────────

  server.put<Named>('/collections/:name/links', async request => {
    const name = readName(request.params.name);
    const { source, links, allowNewTypes } = readLinks(request.body);
    return store.transaction(() => store.putLinks(store.open(name), source, links, allowNewTypes).changes);
  });

  server.post<Named>('/collections/:name/links/remove', async request => {
    const links = readRemovals(request.body);
    const removed = store.removeLinks(request.params.name, links);
    return { removed };
  });

  server.put<{ Params: { name: string; source: string } }>('/collections/:name/sources/:source', async request => {
    const name = readName(request.params.name);
    const { links, allowNewTypes } = readReplacement(request.body);
    return store.replaceSource(name, readId(request.params.source, 'The source'), links, allowNewTypes);
  });

  server.delete<{ Params: { name: string; source: string } }>('/collections/:name/sources/:source', async (request, reply) => {
    store.removeSource(request.params.name, request.params.source);
    return reply.status(204).send();
  });

  server.put<Named>('/collections/:name/things', async request => {
    const name = readName(request.params.name);
    const things = readThings(request.body);
    store.transaction(() => store.putThings(store.open(name), things));
    return { things: things.length };
  });

  server.delete<{ Params: { name: string; id: string } }>('/collections/:name/things/:id', async (request, reply) => {
    store.removeThing(request.params.name, request.params.id);
    return reply.status(204).send();
  });

  // ── Looking at what is stored ─────────────────────────────────────────────

  // POSTs, so that ids and names stay out of addresses, which proxies may log.
  server.post<Named>('/collections/:name/links/list', READS, async request => {
    const listing = readLinkListing(request.body);
    const { total, links, next } = store.listLinks(store.get(request.params.name), listing);
    return { complete: next === null, ...(next !== null && { stopped_by: 'limit', next: String(next) }), total, links };
  });

  server.post<Named>('/collections/:name/things/list', READS, async request => {
    const listing = readThingListing(request.body);
    const { total, things, more } = store.listThings(store.get(request.params.name), listing);
    return { complete: !more, ...(more && { stopped_by: 'limit', next: things.at(-1)!.id }), total, things };
  });

  // ── Questions ─────────────────────────────────────────────────────────────

  server.post<Named>('/collections/:name/find', READS, async request => {
    const { name, filter, limit } = readFind(request.body);
    const collection = store.get(request.params.name);
    const { found, more } = name === null ? store.labelled(collection, filter!, limit) : store.named(collection, name, filter, limit);
    return { complete: !more, ...(more && { stopped_by: 'limit' }), count: found.length, results: found };
  });

  server.post<Named>('/collections/:name/connected', READS, async request => {
    const question = readConnected(request.body);
    return questions.connected(store.get(request.params.name), question);
  });

  server.post<Named>('/collections/:name/route', READS, async request => {
    const question = readRoute(request.body);
    return questions.route(store.get(request.params.name), question);
  });

  server.post<Named>('/collections/:name/shared', READS, async request => {
    const question = readShared(request.body);
    return questions.shared(store.get(request.params.name), question);
  });

  // ── Export and import ─────────────────────────────────────────────────────

  server.get<Named>('/collections/:name/export', READS, async (request, reply) => {
    const collection = store.get(request.params.name);
    reply.header('content-type', 'application/x-ndjson; charset=utf-8');
    reply.header('content-disposition', `attachment; filename="${collection.name}.jsonl"`);
    return reply.send(Readable.from(exportLines(store, collection)));
  });

  // In a scope of its own, because its body is read line by line instead of as JSON.
  let importing = false;
  await server.register(async scope => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser('*', (_request, _payload, done) => done(null));

    scope.post<Named & { Querystring: { mode?: string } }>('/collections/:name/import', { bodyLimit: config.maxImportMb * MB }, async request => {
      const name = readName(request.params.name);
      const { mode = null } = request.query;
      if (mode !== null && mode !== 'merge' && mode !== 'replace') throw invalid('mode must be merge or replace');
      if (!mode && store.find(name)) throw new RequestError(409, 'collection_exists', `Collection ${name} already exists. To import into it, add ?mode=merge or ?mode=replace`);
      if (importing) throw new RequestError(409, 'import_in_progress', 'Another import is running. Try again when it has finished');
      importing = true;
      try {
        const tooLarge = new RequestError(413, 'file_too_large', `The file is over ${config.maxImportMb} MB. GRAPH_MAX_IMPORT_MB can raise this`);
        if (Number(request.headers['content-length']) > config.maxImportMb * MB) throw tooLarge;
        const body = async function* (): AsyncGenerator<Buffer> {
          let bytes = 0;
          // Without destroyOnReturn, refusing a file would close the connection before the answer is sent.
          for await (const chunk of request.raw.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
            bytes += chunk.length;
            if (bytes > config.maxImportMb * MB) throw tooLarge;
            yield chunk;
          }
        };
        // Everything is read and checked first, so that a bad file changes nothing.
        const contents = await readExport(body());
        return importContents(store, name, mode, contents);
      } finally {
        importing = false;
        // Discards what is left of a refused file. Otherwise the next request on this connection would wait for ever.
        request.raw.resume();
      }
    });
  });

  return server;
}

// Finishes requests already being handled, then exits. A second signal, or taking
// too long, exits straight away.
function stopOnSignal(server: FastifyInstance): void {
  let stopping = false;
  const stop = (signal: string) => {
    if (stopping) process.exit(1);
    stopping = true;
    console.log(`[graph] ${signal} received, finishing active requests`);
    setTimeout(() => {
      console.error('[graph] Requests still running, stopping anyway');
      process.exit(1);
    }, SHUTDOWN_LIMIT_MS);
    server.close().then(
      () => {
        console.log('[graph] Stopped');
        process.exit(0);
      },
      (err: unknown) => {
        console.error('[graph] Stopping failed:', err instanceof Error ? err.message : err);
        process.exit(1);
      },
    );
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const config = loadConfig();
    const warning = noKeyWarning(process.env, config, config.host, config.appKeys?.length);
    const server = await buildServer(config);
    stopOnSignal(server);
    await server.listen({ port: config.port, host: config.host });
    console.log(`[graph] Listening on ${config.host}:${config.port}. Dates are in ${config.timeZone}`);
    if (warning) console.warn(`[graph] ${warning}`);
  } catch (err) {
    console.error('[graph] Fatal:', err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
