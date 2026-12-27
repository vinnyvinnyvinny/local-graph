import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach } from 'vitest';
import { buildServer, type Options } from '../src/server.js';

export interface Service {
  dir: string;
  call(method: 'GET' | 'PUT' | 'POST' | 'DELETE', url: string, body?: unknown): Promise<{ status: number; body: any; text: string }>;
  stop(): Promise<void>;
}

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** A service with its own empty folder, which goes when the test ends. */
export async function startService({ dir, ...options }: Options & { dir?: string } = {}): Promise<Service> {
  const dataDir = dir ?? mkdtempSync(join(tmpdir(), 'local-graph-'));
  if (!dir) cleanups.push(() => rmSync(dataDir, { recursive: true, force: true }));
  const server = await buildServer({ dataDir, apiKey: null, allowedHosts: [], timeZone: 'UTC', ...options });
  let stopped = false;
  const stop = async () => {
    if (!stopped) await server.close();
    stopped = true;
  };
  cleanups.push(stop);
  return {
    dir: dataDir,
    stop,
    async call(method, url, body) {
      const isFile = typeof body === 'string';
      const response = await server.inject({
        method,
        url,
        ...(body !== undefined && { payload: isFile ? body : JSON.stringify(body), headers: { 'content-type': isFile ? 'application/x-ndjson' : 'application/json' } }),
      });
      let parsed: any = null;
      try {
        parsed = JSON.parse(response.body);
      } catch {
        // Not JSON, such as an export.
      }
      return { status: response.statusCode, body: parsed, text: response.body };
    },
  };
}

/** The repair shop from the design. */
export const STOCK = [
  { from: 'pump-P9', type: 'fits', to: 'dishwasher-X200' },
  { from: 'pump-P9', type: 'supplied by', to: 'acme', since: '2024-03-01', note: 'Contract 118' },
  { from: 'pump-Q1', type: 'fits', to: 'dishwasher-X200' },
  { from: 'pump-Q1', type: 'fits', to: 'washer-W7' },
  { from: 'pump-Q1', type: 'supplied by', to: 'bolt' },
];

export async function shop(options?: Options): Promise<Service> {
  const service = await startService(options);
  await service.call('PUT', '/collections/shop/sources/stock-list', { links: STOCK, allow_new_types: true });
  await service.call('PUT', '/collections/shop/things', {
    things: [
      { id: 'dishwasher-X200', name: 'Dishwasher X200', labels: { kind: 'machine' } },
      { id: 'washer-W7', labels: { kind: 'machine' } },
      { id: 'acme', name: 'Acme', labels: { kind: 'supplier' } },
    ],
  });
  return service;
}

export const ids = (answer: { body: any }): string[] => answer.body.results.map((result: { id: string }) => result.id);
