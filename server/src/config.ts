export type TrustProxy = boolean | number | string;

export type ServerConfig = {
  databaseUrl: string;
  port: number;
  cookieSecure: boolean;
  sessionDays: number;
  maxWorldBytes: number;
  maxStateBytes: number;
  databaseSsl: boolean;
  trustProxy: TrustProxy;
  authRateWindowMs: number;
  authRateMax: number;
};

const MIB = 1024 * 1024;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const databaseUrl = env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error(
      'DATABASE_URL is required (for example postgres://gfd:gfd@localhost:5432/gfd)',
    );
  }

  return {
    databaseUrl,
    port: readInt(env, 'PORT', 3001),
    cookieSecure: env.COOKIE_SECURE === 'true',
    sessionDays: readInt(env, 'SESSION_DAYS', 30),
    maxWorldBytes: readInt(env, 'MAX_WORLD_BYTES', 64 * MIB),
    maxStateBytes: readInt(env, 'MAX_STATE_BYTES', 512 * MIB),
    databaseSsl: env.DATABASE_SSL === 'true',
    trustProxy: readTrustProxy(env.TRUST_PROXY),
    authRateWindowMs: readInt(env, 'AUTH_RATE_WINDOW_MS', 600_000),
    authRateMax: readInt(env, 'AUTH_RATE_MAX', 20),
  };
}

function readInt(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer, got "${raw}"`);
  }
  return value;
}

function readTrustProxy(raw: string | undefined): TrustProxy {
  if (raw === undefined || raw === '') return false;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  const hops = Number(raw);
  return Number.isInteger(hops) && hops >= 0 ? hops : raw;
}
