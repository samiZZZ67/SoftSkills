import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { env } from '../config/env.js';
import { getDb, type DbExecutor } from './connection.js';

export type GeminiKeyStatus = 'active' | 'rate_limited' | 'invalid' | 'disabled';

export interface GeminiKeyRecord {
  id: string;
  label: string;
  api_key_encrypted: string;
  masked_key: string;
  key_fingerprint: string;
  source: 'env' | 'ui';
  status: GeminiKeyStatus;
  cooldown_until: string | null;
  consecutive_failures: number;
  total_requests: number;
  last_used_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface GeminiKeyView {
  id: string;
  label: string;
  masked_key: string;
  source: 'env' | 'ui';
  status: GeminiKeyStatus;
  cooldown_until: string | null;
  consecutive_failures: number;
  total_requests: number;
  last_used_at: string | null;
  last_error: string | null;
  created_at: string;
}

let devFallbackSecret: Buffer | null = null;

function getEncryptionSecret(): Buffer {
  if (env.geminiKeyEncryptionSecret) {
    return crypto
      .createHash('sha256')
      .update(env.geminiKeyEncryptionSecret)
      .digest();
  }

  if (env.nodeEnv === 'production') {
    throw new Error(
      'GEMINI_KEY_ENCRYPTION_SECRET is required in production to encrypt Gemini API keys.'
    );
  }

  if (!devFallbackSecret) {
    const devSecretFile = path.join(os.tmpdir(), '.course_delivery_dev_secret');
    if (fs.existsSync(devSecretFile)) {
      const hex = fs.readFileSync(devSecretFile, 'utf-8').trim();
      if (/^[0-9a-f]{64}$/i.test(hex)) {
        devFallbackSecret = Buffer.from(hex, 'hex');
        return devFallbackSecret;
      }
    }
    devFallbackSecret = crypto.randomBytes(32);
    fs.writeFileSync(devSecretFile, devFallbackSecret.toString('hex'), {
      encoding: 'utf-8',
      mode: 0o600,
    });
  }

  return devFallbackSecret;
}

export function encryptApiKey(rawKey: string): string {
  const secret = getEncryptionSecret();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', secret, iv);
  const encrypted = Buffer.concat([cipher.update(rawKey, 'utf-8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptApiKey(payload: string): string {
  const parts = payload.split(':');
  if (parts.length !== 3) {
    throw new Error('Stored API key payload is malformed.');
  }
  const [ivHex, tagHex, dataHex] = parts;
  const secret = getEncryptionSecret();
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    secret,
    Buffer.from(ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf-8');
}

export function maskApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.length <= 8) {
    return `${trimmed.slice(0, 2)}••••`;
  }
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export function fingerprintApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey.trim()).digest('hex');
}

export function sanitizeErrorMessage(message: string, rawKey?: string): string {
  let cleaned = message;
  if (rawKey && rawKey.trim().length > 6) {
    cleaned = cleaned.split(rawKey.trim()).join('[REDACTED]');
  }
  cleaned = cleaned
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
    .replace(/AQ\.[0-9A-Za-z._-]{20,}/g, '[REDACTED_KEY]');

  const jsonStart = cleaned.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(cleaned.slice(jsonStart)) as {
        error?: { message?: string };
      };
      if (parsed?.error?.message) {
        const firstLine = parsed.error.message.split('\n')[0].trim();
        const prefix = cleaned.slice(0, jsonStart).trim();
        cleaned = prefix ? `${prefix} ${firstLine}` : firstLine;
      }
    } catch {
      // Keep original text if not pure JSON
    }
  }

  return cleaned.length > 220 ? `${cleaned.slice(0, 217)}...` : cleaned;
}

function toIso(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function hydrateKey(row: Record<string, unknown>): GeminiKeyRecord {
  return {
    id: String(row.id),
    label: String(row.label || ''),
    api_key_encrypted: String(row.api_key_encrypted),
    masked_key: String(row.masked_key),
    key_fingerprint: String(row.key_fingerprint),
    source: row.source as 'env' | 'ui',
    status: row.status as GeminiKeyStatus,
    cooldown_until: toIso(row.cooldown_until),
    consecutive_failures: Number(row.consecutive_failures || 0),
    total_requests: Number(row.total_requests || 0),
    last_used_at: toIso(row.last_used_at),
    last_error: row.last_error ? String(row.last_error) : null,
    created_at: toIso(row.created_at) || new Date().toISOString(),
    updated_at: toIso(row.updated_at) || new Date().toISOString(),
  };
}

function toView(row: GeminiKeyRecord): GeminiKeyView {
  return {
    id: row.id,
    label: row.label,
    masked_key: row.masked_key,
    source: row.source,
    status: row.status,
    cooldown_until: row.cooldown_until,
    consecutive_failures: row.consecutive_failures,
    total_requests: row.total_requests,
    last_used_at: row.last_used_at,
    last_error: row.last_error,
    created_at: row.created_at,
  };
}

export async function syncEnvKeysOnce(
  envKeys: string[] = env.geminiApiKeys,
  db: DbExecutor = getDb()
): Promise<void> {
  if (envKeys.length === 0) return;

  const metaRes = await db.query<{ value: string }>(
    `SELECT value FROM app_meta WHERE key = 'seeded_env_key_fps'`
  );

  let seededFps = new Set<string>();
  const rawMeta = metaRes.rows[0]?.value;
  if (rawMeta) {
    try {
      const arr = JSON.parse(rawMeta) as string[];
      if (Array.isArray(arr)) seededFps = new Set(arr);
    } catch {
      seededFps = new Set<string>();
    }
  }

  let changed = false;
  const now = new Date().toISOString();

  for (let idx = 0; idx < envKeys.length; idx += 1) {
    const trimmed = envKeys[idx].trim();
    if (!trimmed) continue;
    const fp = fingerprintApiKey(trimmed);
    if (seededFps.has(fp)) continue;

    const existingRes = await db.query<{ id: string }>(
      'SELECT id FROM gemini_api_keys WHERE key_fingerprint = $1',
      [fp]
    );
    if (existingRes.rows.length === 0) {
      await db.query(
        `INSERT INTO gemini_api_keys (
          id, label, api_key_encrypted, masked_key, key_fingerprint,
          source, status, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, 'env', 'active', $6, $7)
        ON CONFLICT (key_fingerprint) DO NOTHING`,
        [
          crypto.randomUUID(),
          envKeys.length === 1
            ? 'Environment Key (.env)'
            : `Environment Key ${idx + 1}`,
          encryptApiKey(trimmed),
          maskApiKey(trimmed),
          fp,
          now,
          now,
        ]
      );
    }
    seededFps.add(fp);
    changed = true;
  }

  if (changed) {
    await db.query(
      `INSERT INTO app_meta (key, value) VALUES ('seeded_env_key_fps', $1)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [JSON.stringify(Array.from(seededFps))]
    );
  }
}

export async function listGeminiKeys(
  db: DbExecutor = getDb()
): Promise<GeminiKeyView[]> {
  await syncEnvKeysOnce(env.geminiApiKeys, db);
  const res = await db.query<Record<string, unknown>>(
    'SELECT * FROM gemini_api_keys ORDER BY created_at ASC'
  );
  return res.rows.map((r) => toView(hydrateKey(r)));
}

export async function getGeminiKeyById(
  id: string,
  db: DbExecutor = getDb()
): Promise<GeminiKeyRecord | null> {
  const res = await db.query<Record<string, unknown>>(
    'SELECT * FROM gemini_api_keys WHERE id = $1',
    [id]
  );
  return res.rows[0] ? hydrateKey(res.rows[0]) : null;
}

export async function hasGeminiKey(
  rawKey: string,
  db: DbExecutor = getDb()
): Promise<boolean> {
  const fp = fingerprintApiKey(rawKey);
  const res = await db.query<{ id: string }>(
    'SELECT id FROM gemini_api_keys WHERE key_fingerprint = $1',
    [fp]
  );
  return res.rows.length > 0;
}

export async function addGeminiKey(
  input: {
    apiKey: string;
    label?: string;
    status?: GeminiKeyStatus;
    cooldown_until?: string | null;
    last_error?: string | null;
  },
  db: DbExecutor = getDb()
): Promise<GeminiKeyView> {
  const rawKey = input.apiKey.trim();
  if (rawKey.length < 10) {
    throw new Error('Gemini API key appears too short.');
  }

  const fp = fingerprintApiKey(rawKey);
  if (await hasGeminiKey(rawKey, db)) {
    throw new Error('This Gemini API key is already saved.');
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const countRes = await db.query<{ cnt: string }>(
    'SELECT COUNT(*) AS cnt FROM gemini_api_keys'
  );
  const count = Number(countRes.rows[0]?.cnt || 0);
  const label = (input.label || '').trim() || `Gemini Key ${count + 1}`;

  await db.query(
    `INSERT INTO gemini_api_keys (
      id, label, api_key_encrypted, masked_key, key_fingerprint,
      source, status, cooldown_until, last_error, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, 'ui', $6, $7, $8, $9, $10)`,
    [
      id,
      label,
      encryptApiKey(rawKey),
      maskApiKey(rawKey),
      fp,
      input.status ?? 'active',
      input.cooldown_until ?? null,
      input.last_error ?? null,
      now,
      now,
    ]
  );

  return toView((await getGeminiKeyById(id, db))!);
}

export async function removeGeminiKey(
  id: string,
  db: DbExecutor = getDb()
): Promise<boolean> {
  const res = await db.query('DELETE FROM gemini_api_keys WHERE id = $1', [id]);
  return (res.rowCount || 0) > 0;
}

export interface CandidateGeminiKey {
  id: string;
  label: string;
  apiKey: string;
  status: GeminiKeyStatus;
}

export async function selectCandidateGeminiKeys(
  excludeIds: Set<string> = new Set(),
  db: DbExecutor = getDb()
): Promise<{ candidates: CandidateGeminiKey[]; earliestCooldownIso: string | null }> {
  await syncEnvKeysOnce(env.geminiApiKeys, db);
  const nowIso = new Date().toISOString();

  await db.query(
    `UPDATE gemini_api_keys
     SET status = 'active', cooldown_until = NULL, updated_at = $1
     WHERE status = 'rate_limited'
       AND cooldown_until IS NOT NULL
       AND cooldown_until <= $2`,
    [nowIso, nowIso]
  );

  const activeRes = await db.query<Record<string, unknown>>(
    `SELECT * FROM gemini_api_keys
     WHERE status = 'active'
     ORDER BY COALESCE(last_used_at, TIMESTAMPTZ '1970-01-01T00:00:00Z') ASC,
              consecutive_failures ASC,
              created_at ASC`
  );

  const candidates: CandidateGeminiKey[] = [];
  for (const rawRow of activeRes.rows) {
    const row = hydrateKey(rawRow);
    if (excludeIds.has(row.id)) continue;
    try {
      candidates.push({
        id: row.id,
        label: row.label,
        apiKey: decryptApiKey(row.api_key_encrypted),
        status: row.status,
      });
    } catch {
      await markGeminiKeyInvalid(row.id, 'Failed to decrypt stored key.', db);
    }
  }

  const cdRes = await db.query<{ next_cd: unknown }>(
    `SELECT MIN(cooldown_until) AS next_cd
     FROM gemini_api_keys
     WHERE status = 'rate_limited' AND cooldown_until IS NOT NULL`
  );

  return {
    candidates,
    earliestCooldownIso: toIso(cdRes.rows[0]?.next_cd),
  };
}

export async function markGeminiKeySuccess(
  id: string,
  db: DbExecutor = getDb()
): Promise<void> {
  const now = new Date().toISOString();
  await db.query(
    `UPDATE gemini_api_keys
     SET status = 'active',
         cooldown_until = NULL,
         consecutive_failures = 0,
         total_requests = total_requests + 1,
         last_used_at = $1,
         last_error = NULL,
         updated_at = $2
     WHERE id = $3`,
    [now, now, id]
  );
}

export async function markGeminiKeyRateLimited(
  id: string,
  cooldownSeconds: number,
  errorMessage: string,
  db: DbExecutor = getDb()
): Promise<void> {
  const now = new Date();
  const cooldownUntil = new Date(
    now.getTime() + Math.max(15, cooldownSeconds) * 1000
  ).toISOString();
  const nowIso = now.toISOString();

  await db.query(
    `UPDATE gemini_api_keys
     SET status = 'rate_limited',
         cooldown_until = $1,
         consecutive_failures = consecutive_failures + 1,
         last_used_at = $2,
         last_error = $3,
         updated_at = $4
     WHERE id = $5`,
    [cooldownUntil, nowIso, errorMessage, nowIso, id]
  );
}

export async function markGeminiKeyInvalid(
  id: string,
  errorMessage: string,
  db: DbExecutor = getDb()
): Promise<void> {
  const nowIso = new Date().toISOString();
  await db.query(
    `UPDATE gemini_api_keys
     SET status = 'invalid',
         cooldown_until = NULL,
         consecutive_failures = consecutive_failures + 1,
         last_error = $1,
         updated_at = $2
     WHERE id = $3`,
    [errorMessage, nowIso, id]
  );
}

export async function hasAnyConfiguredKey(
  db: DbExecutor = getDb()
): Promise<boolean> {
  try {
    await syncEnvKeysOnce(env.geminiApiKeys, db);
    const res = await db.query<{ cnt: string }>(
      `SELECT COUNT(*) AS cnt FROM gemini_api_keys WHERE status IN ('active', 'rate_limited')`
    );
    return Number(res.rows[0]?.cnt || 0) > 0;
  } catch {
    return env.geminiApiKeys.length > 0;
  }
}
