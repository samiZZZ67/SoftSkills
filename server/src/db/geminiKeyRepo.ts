import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { env } from '../config/env.js';
import { getDb, type DbExecutor } from './connection.js';

export type AiProvider = 'gemini' | 'groq';
export type AiTaskKind = 'chat' | 'generation';
export type GeminiKeyStatus = 'active' | 'rate_limited' | 'invalid' | 'disabled';

export interface TaskModelSetting {
  provider: AiProvider;
  model: string;
}

export interface AiModelSettings {
  geminiModel: string;
  groqModel: string;
  chat: TaskModelSetting;
  generation: TaskModelSetting;
}

export interface GeminiKeyRecord {
  id: string;
  provider: AiProvider;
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
  provider: AiProvider;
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
    .replace(/AQ\.[0-9A-Za-z._-]{20,}/g, '[REDACTED_KEY]')
    .replace(/gsk_[0-9A-Za-z_-]{16,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[0-9A-Za-z._-]{16,}/gi, 'Bearer [REDACTED_KEY]');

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
  const providerRaw = String(row.provider || 'gemini').toLowerCase();
  const provider: AiProvider = providerRaw === 'groq' ? 'groq' : 'gemini';
  return {
    id: String(row.id),
    provider,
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
    provider: row.provider,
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

export async function syncProviderEnvKeysOnce(
  provider: AiProvider,
  envKeys: string[],
  db: DbExecutor = getDb()
): Promise<void> {
  if (envKeys.length === 0) return;

  const metaKey =
    provider === 'groq' ? 'seeded_env_groq_key_fps' : 'seeded_env_key_fps';
  const metaRes = await db.query<{ value: string }>(
    `SELECT value FROM app_meta WHERE key = $1`,
    [metaKey]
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
      const defaultLabel =
        provider === 'groq'
          ? envKeys.length === 1
            ? 'Groq Environment Key (.env)'
            : `Groq Env Key ${idx + 1}`
          : envKeys.length === 1
            ? 'Environment Key (.env)'
            : `Environment Key ${idx + 1}`;
      await db.query(
        `INSERT INTO gemini_api_keys (
          id, provider, label, api_key_encrypted, masked_key, key_fingerprint,
          source, status, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, 'env', 'active', $7, $8)
        ON CONFLICT (key_fingerprint) DO NOTHING`,
        [
          crypto.randomUUID(),
          provider,
          defaultLabel,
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
      `INSERT INTO app_meta (key, value) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [metaKey, JSON.stringify(Array.from(seededFps))]
    );
  }
}

const syncedEnvSignaturesByDb = new WeakMap<object, string>();
const modelSettingsCacheByDb = new WeakMap<
  object,
  { expiresAt: number; value: AiModelSettings }
>();
const SETTINGS_CACHE_TTL_MS = 15_000;

export async function syncEnvKeysOnce(
  envKeys: string[] = env.geminiApiKeys,
  db: DbExecutor = getDb()
): Promise<void> {
  const groqKeys = envKeys === env.geminiApiKeys ? env.groqApiKeys : [];
  const signature = `${envKeys.join('|')}::${groqKeys.join('|')}`;
  if (syncedEnvSignaturesByDb.get(db as object) === signature) {
    return;
  }

  await syncProviderEnvKeysOnce('gemini', envKeys, db);
  if (envKeys === env.geminiApiKeys) {
    await syncProviderEnvKeysOnce('groq', groqKeys, db);
  }
  syncedEnvSignaturesByDb.set(db as object, signature);
}

export async function listAiKeys(
  provider?: AiProvider,
  db: DbExecutor = getDb()
): Promise<GeminiKeyView[]> {
  await syncEnvKeysOnce(env.geminiApiKeys, db);
  const res = provider
    ? await db.query<Record<string, unknown>>(
        'SELECT * FROM gemini_api_keys WHERE provider = $1 ORDER BY created_at ASC',
        [provider]
      )
    : await db.query<Record<string, unknown>>(
        'SELECT * FROM gemini_api_keys ORDER BY created_at ASC'
      );
  return res.rows.map((r) => toView(hydrateKey(r)));
}

export async function listGeminiKeys(
  db: DbExecutor = getDb()
): Promise<GeminiKeyView[]> {
  return listAiKeys(undefined, db);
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

export async function addAiKey(
  input: {
    provider?: AiProvider;
    apiKey: string;
    label?: string;
    status?: GeminiKeyStatus;
    cooldown_until?: string | null;
    last_error?: string | null;
  },
  db: DbExecutor = getDb()
): Promise<GeminiKeyView> {
  const provider: AiProvider = input.provider === 'groq' ? 'groq' : 'gemini';
  const rawKey = input.apiKey.trim();
  if (rawKey.length < 10) {
    throw new Error(
      `${provider === 'groq' ? 'Groq' : 'Gemini'} API key appears too short.`
    );
  }

  const fp = fingerprintApiKey(rawKey);
  if (await hasGeminiKey(rawKey, db)) {
    throw new Error(
      `This ${provider === 'groq' ? 'Groq' : 'Gemini'} API key is already saved.`
    );
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const countRes = await db.query<{ cnt: string }>(
    'SELECT COUNT(*) AS cnt FROM gemini_api_keys WHERE provider = $1',
    [provider]
  );
  const count = Number(countRes.rows[0]?.cnt || 0);
  const label =
    (input.label || '').trim() ||
    `${provider === 'groq' ? 'Groq' : 'Gemini'} Key ${count + 1}`;

  await db.query(
    `INSERT INTO gemini_api_keys (
      id, provider, label, api_key_encrypted, masked_key, key_fingerprint,
      source, status, cooldown_until, last_error, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, 'ui', $7, $8, $9, $10, $11)`,
    [
      id,
      provider,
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

export async function addGeminiKey(
  input: {
    provider?: AiProvider;
    apiKey: string;
    label?: string;
    status?: GeminiKeyStatus;
    cooldown_until?: string | null;
    last_error?: string | null;
  },
  db: DbExecutor = getDb()
): Promise<GeminiKeyView> {
  return addAiKey(input, db);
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
  provider: AiProvider;
  label: string;
  apiKey: string;
  status: GeminiKeyStatus;
}

export async function selectCandidateKeysByProvider(
  provider: AiProvider,
  excludeIds: Set<string> = new Set(),
  db: DbExecutor = getDb()
): Promise<{ candidates: CandidateGeminiKey[]; earliestCooldownIso: string | null }> {
  await syncEnvKeysOnce(env.geminiApiKeys, db);
  const nowIso = new Date().toISOString();

  await db.query(
    `UPDATE gemini_api_keys
     SET status = 'active', cooldown_until = NULL, updated_at = $1
     WHERE provider = $2
       AND status = 'rate_limited'
       AND cooldown_until IS NOT NULL
       AND cooldown_until <= $3`,
    [nowIso, provider, nowIso]
  );

  const activeRes = await db.query<Record<string, unknown>>(
    `SELECT * FROM gemini_api_keys
     WHERE provider = $1
       AND status = 'active'
     ORDER BY COALESCE(last_used_at, TIMESTAMPTZ '1970-01-01T00:00:00Z') ASC,
              consecutive_failures ASC,
              created_at ASC`,
    [provider]
  );

  const candidates: CandidateGeminiKey[] = [];
  for (const rawRow of activeRes.rows) {
    const row = hydrateKey(rawRow);
    if (excludeIds.has(row.id)) continue;
    try {
      candidates.push({
        id: row.id,
        provider: row.provider,
        label: row.label,
        apiKey: decryptApiKey(row.api_key_encrypted),
        status: row.status,
      });
    } catch {
      await markGeminiKeyInvalid(row.id, 'Failed to decrypt stored key.', db);
    }
  }

  let earliestCooldownIso: string | null = null;
  if (candidates.length === 0) {
    const cdRes = await db.query<{ next_cd: unknown }>(
      `SELECT MIN(cooldown_until) AS next_cd
       FROM gemini_api_keys
       WHERE provider = $1 AND status = 'rate_limited' AND cooldown_until IS NOT NULL`,
      [provider]
    );
    earliestCooldownIso = toIso(cdRes.rows[0]?.next_cd);
  }

  return {
    candidates,
    earliestCooldownIso,
  };
}

export async function selectCandidateGeminiKeys(
  excludeIds: Set<string> = new Set(),
  db: DbExecutor = getDb()
): Promise<{ candidates: CandidateGeminiKey[]; earliestCooldownIso: string | null }> {
  return selectCandidateKeysByProvider('gemini', excludeIds, db);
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

const VALID_MODEL_ID_RE = /^[A-Za-z0-9._:/-]{2,120}$/;

function assertValidModelId(modelId: string, label: string): string {
  const cleaned = modelId.trim();
  if (!cleaned || !VALID_MODEL_ID_RE.test(cleaned)) {
    throw new Error(`Invalid ${label} model ID: "${modelId}".`);
  }
  return cleaned;
}

async function readAppMetaValue(
  key: string,
  db: DbExecutor = getDb()
): Promise<string | null> {
  const res = await db.query<{ value: string }>(
    'SELECT value FROM app_meta WHERE key = $1',
    [key]
  );
  const val = res.rows[0]?.value?.trim();
  return val || null;
}

async function writeAppMetaValue(
  key: string,
  value: string,
  db: DbExecutor = getDb()
): Promise<void> {
  await db.query(
    `INSERT INTO app_meta (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [key, value]
  );
}

export async function getAiModelSettings(
  db: DbExecutor = getDb()
): Promise<AiModelSettings> {
  const cached = modelSettingsCacheByDb.get(db as object);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  let geminiModel = env.geminiModel;
  let groqModel = env.groqModel;
  let chatProviderRaw: string | null = null;
  let chatModelRaw: string | null = null;
  let genProviderRaw: string | null = null;
  let genModelRaw: string | null = null;

  try {
    const [gm, qm, cp, cm, gp, gmTask] = await Promise.all([
      readAppMetaValue('gemini_model', db),
      readAppMetaValue('groq_model', db),
      readAppMetaValue('chat_provider', db),
      readAppMetaValue('chat_model', db),
      readAppMetaValue('generation_provider', db),
      readAppMetaValue('generation_model', db),
    ]);
    if (gm) geminiModel = gm;
    if (qm) groqModel = qm;
    chatProviderRaw = cp;
    chatModelRaw = cm;
    genProviderRaw = gp;
    genModelRaw = gmTask;
  } catch {
    // Fallback to environment defaults
  }

  const chatProvider: AiProvider = chatProviderRaw === 'groq' ? 'groq' : 'gemini';
  const genProvider: AiProvider = genProviderRaw === 'groq' ? 'groq' : 'gemini';

  const settings: AiModelSettings = {
    geminiModel,
    groqModel,
    chat: {
      provider: chatProvider,
      model:
        chatModelRaw ||
        (chatProvider === 'groq' ? groqModel : geminiModel),
    },
    generation: {
      provider: genProvider,
      model:
        genModelRaw ||
        (genProvider === 'groq' ? groqModel : geminiModel),
    },
  };

  modelSettingsCacheByDb.set(db as object, {
    expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS,
    value: settings,
  });
  return settings;
}

export async function setAiModelSettings(
  patch: {
    geminiModel?: string;
    groqModel?: string;
    chatProvider?: AiProvider;
    chatModel?: string;
    generationProvider?: AiProvider;
    generationModel?: string;
  },
  db: DbExecutor = getDb()
): Promise<AiModelSettings> {
  const current = await getAiModelSettings(db);
  const writes: Array<Promise<void>> = [];

  let nextGeminiModel = current.geminiModel;
  let nextGroqModel = current.groqModel;

  if (patch.geminiModel !== undefined) {
    nextGeminiModel = assertValidModelId(patch.geminiModel, 'Gemini');
    writes.push(writeAppMetaValue('gemini_model', nextGeminiModel, db));
  }
  if (patch.groqModel !== undefined) {
    nextGroqModel = assertValidModelId(patch.groqModel, 'Groq');
    writes.push(writeAppMetaValue('groq_model', nextGroqModel, db));
  }

  if (patch.chatProvider !== undefined || patch.chatModel !== undefined) {
    const provider: AiProvider =
      patch.chatProvider === 'groq' || patch.chatProvider === 'gemini'
        ? patch.chatProvider
        : current.chat.provider;
    const model =
      patch.chatModel !== undefined
        ? assertValidModelId(patch.chatModel, 'Chat')
        : provider === 'groq'
          ? nextGroqModel
          : nextGeminiModel;
    writes.push(writeAppMetaValue('chat_provider', provider, db));
    writes.push(writeAppMetaValue('chat_model', model, db));
    if (provider === 'groq' && patch.groqModel === undefined) {
      nextGroqModel = model;
      writes.push(writeAppMetaValue('groq_model', model, db));
    }
    if (provider === 'gemini' && patch.geminiModel === undefined) {
      nextGeminiModel = model;
      writes.push(writeAppMetaValue('gemini_model', model, db));
    }
  }

  if (
    patch.generationProvider !== undefined ||
    patch.generationModel !== undefined
  ) {
    const provider: AiProvider =
      patch.generationProvider === 'groq' ||
      patch.generationProvider === 'gemini'
        ? patch.generationProvider
        : current.generation.provider;
    const model =
      patch.generationModel !== undefined
        ? assertValidModelId(patch.generationModel, 'Concept generation')
        : provider === 'groq'
          ? nextGroqModel
          : nextGeminiModel;
    writes.push(writeAppMetaValue('generation_provider', provider, db));
    writes.push(writeAppMetaValue('generation_model', model, db));
    if (provider === 'groq' && patch.groqModel === undefined && patch.chatProvider !== 'groq') {
      nextGroqModel = model;
      writes.push(writeAppMetaValue('groq_model', model, db));
    }
    if (provider === 'gemini' && patch.geminiModel === undefined && patch.chatProvider !== 'gemini') {
      nextGeminiModel = model;
      writes.push(writeAppMetaValue('gemini_model', model, db));
    }
  }

  await Promise.all(writes);
  modelSettingsCacheByDb.delete(db as object);
  return getAiModelSettings(db);
}

export async function getSelectedGroqModel(
  db: DbExecutor = getDb()
): Promise<string> {
  const settings = await getAiModelSettings(db);
  return settings.groqModel;
}

export async function setSelectedGroqModel(
  modelId: string,
  db: DbExecutor = getDb()
): Promise<string> {
  const updated = await setAiModelSettings({ groqModel: modelId }, db);
  return updated.groqModel;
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
    return env.geminiApiKeys.length > 0 || env.groqApiKeys.length > 0;
  }
}
