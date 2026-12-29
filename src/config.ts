import { homedir } from 'node:os';
import { join } from 'node:path';
import { readKeys } from './access-level.js';
import { checkAppKeys, readAppKeys, type AppKey } from './app-keys.js';

export interface Config {
  port: number;
  host: string;
  dataDir: string;
  allowedHosts: string[];
  /** If set, every request except for the page and /health needs it. */
  apiKey: string | null;
  /** If set, this key can use only the requests that change nothing. */
  readApiKey: string | null;
  /** Keys that local-ai-kit shares between its services. They work beside the two above. */
  sharedApiKey?: string | null;
  sharedReadApiKey?: string | null;
  /** Keys that can only use some collections. With any, every request needs a key. */
  appKeys?: AppKey[];
  /** Where the day starts and ends, for links with dates. */
  timeZone: string;
  /** Largest ordinary request, in MB. */
  maxRequestMb: number;
  /** Largest file accepted by an import, in MB. */
  maxImportMb: number;
}

function wholeNumber(env: NodeJS.ProcessEnv, name: string, fallback: number, max: number): number {
  const value = env[name];
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > max) throw new Error(`${name} must be a whole number from 1 to ${max}, not "${value}"`);
  return n;
}

function timeZone(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name] || 'UTC';
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
  } catch {
    throw new Error(`${name} must be a time zone such as Europe/London, not "${value}"`);
  }
  return value;
}

/** Throws if a setting is invalid, so a mistake stops the service instead of being ignored. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const keys = { ...readKeys(env), appKeys: readAppKeys(env, 'graph') };
  checkAppKeys(keys);
  return {
    port: wholeNumber(env, 'PORT', 9875, 65535),
    host: env['HOST'] || '127.0.0.1',
    dataDir: env['GRAPH_DATA_DIR'] || join(homedir(), '.local-graph'),
    allowedHosts: (env['ALLOWED_HOSTS'] ?? '').split(',').map(h => h.trim()).filter(Boolean),
    ...keys,
    timeZone: timeZone(env, 'GRAPH_TIME_ZONE'),
    maxRequestMb: wholeNumber(env, 'GRAPH_MAX_REQUEST_MB', 50, 1024),
    maxImportMb: wholeNumber(env, 'GRAPH_MAX_IMPORT_MB', 256, 1024),
  };
}
