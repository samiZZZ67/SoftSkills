import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type express from 'express';
import { env } from '../config/env.js';
import { getDb, type DbExecutor } from '../db/connection.js';

const AUTH_META_KEY = 'auth_master_account';
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

interface StoredAuthAccount {
  username: string;
  salt: string;
  hash: string;
  updatedAt: string;
}

export interface AuthStatusInfo {
  authRequired: boolean;
  authConfigured: boolean;
  authenticated: boolean;
  username: string | null;
  envControlled: boolean;
}

let cachedFallbackAuthSecret: Buffer | null = null;

function getTokenSigningSecret(): Buffer {
  const configured =
    env.authTokenSecret || env.geminiKeyEncryptionSecret || env.cronSecret;
  if (configured) {
    return crypto.createHash('sha256').update(`auth:${configured}`).digest();
  }

  if (!cachedFallbackAuthSecret) {
    const file = path.join(os.tmpdir(), '.course_delivery_auth_secret');
    if (fs.existsSync(file)) {
      const hex = fs.readFileSync(file, 'utf-8').trim();
      if (/^[0-9a-f]{64}$/i.test(hex)) {
        cachedFallbackAuthSecret = Buffer.from(hex, 'hex');
        return cachedFallbackAuthSecret;
      }
    }
    cachedFallbackAuthSecret = crypto.randomBytes(32);
    try {
      fs.writeFileSync(file, cachedFallbackAuthSecret.toString('hex'), {
        encoding: 'utf-8',
        mode: 0o600,
      });
    } catch {
      // Non-fatal in ephemeral containers
    }
  }
  return cachedFallbackAuthSecret;
}

function constantTimeEqualString(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hashPasswordScrypt(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

async function readDbAuthAccount(
  db: DbExecutor = getDb()
): Promise<StoredAuthAccount | null> {
  const res = await db.query<{ value: string }>(
    `SELECT value FROM app_meta WHERE key = $1`,
    [AUTH_META_KEY]
  );
  const raw = res.rows[0]?.value;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredAuthAccount>;
    if (parsed.username && parsed.salt && parsed.hash) {
      return {
        username: String(parsed.username),
        salt: String(parsed.salt),
        hash: String(parsed.hash),
        updatedAt: String(parsed.updatedAt || ''),
      };
    }
  } catch {
    // Ignore malformed record
  }
  return null;
}

async function saveDbAuthAccount(
  username: string,
  password: string,
  db: DbExecutor = getDb()
): Promise<StoredAuthAccount> {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPasswordScrypt(password, salt);
  const record: StoredAuthAccount = {
    username: username.trim(),
    salt,
    hash,
    updatedAt: new Date().toISOString(),
  };
  await db.query(
    `INSERT INTO app_meta (key, value)
     VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [AUTH_META_KEY, JSON.stringify(record)]
  );
  return record;
}

export function issueSessionToken(username: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      u: username,
      exp: Date.now() + TOKEN_TTL_MS,
    }),
    'utf-8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getTokenSigningSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: string,
  expectedUsername?: string
): { valid: boolean; username: string | null } {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return { valid: false, username: null };
  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return { valid: false, username: null };

  const expectedSig = crypto
    .createHmac('sha256', getTokenSigningSecret())
    .update(payloadB64)
    .digest('base64url');

  if (!constantTimeEqualString(sigB64, expectedSig)) {
    return { valid: false, username: null };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf-8')
    ) as { u?: string; exp?: number };
    if (!parsed.u || !parsed.exp || Date.now() > Number(parsed.exp)) {
      return { valid: false, username: null };
    }
    if (
      expectedUsername &&
      parsed.u.trim().toLowerCase() !== expectedUsername.trim().toLowerCase()
    ) {
      return { valid: false, username: null };
    }
    return { valid: true, username: parsed.u };
  } catch {
    return { valid: false, username: null };
  }
}

export function extractRequestToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const queryToken = req.query?.token;
  if (typeof queryToken === 'string' && queryToken.trim()) {
    return queryToken.trim();
  }
  return null;
}

export async function getAuthStatusForRequest(
  req: express.Request,
  db: DbExecutor = getDb()
): Promise<AuthStatusInfo> {
  const envControlled = Boolean(env.authMasterPassword);
  const envUser = env.authUsername || 'admin';
  const dbAccount = envControlled ? null : await readDbAuthAccount(db);

  const authConfigured = envControlled || dbAccount !== null;
  const authRequired = authConfigured;
  const expectedUsername = envControlled ? envUser : dbAccount?.username;

  const token = extractRequestToken(req);
  if (!token) {
    return {
      authRequired,
      authConfigured,
      authenticated: false,
      username: null,
      envControlled,
    };
  }

  const verified = verifySessionToken(token, expectedUsername);
  return {
    authRequired,
    authConfigured,
    authenticated: verified.valid,
    username: verified.valid ? verified.username : null,
    envControlled,
  };
}

export async function loginWithMasterCredentials(
  usernameInput: string,
  passwordInput: string,
  db: DbExecutor = getDb()
): Promise<
  | { ok: true; token: string; username: string; createdInitial: boolean }
  | { ok: false; status: number; error: string }
> {
  const username = usernameInput.trim();
  const password = passwordInput;

  if (!username) {
    return { ok: false, status: 400, error: 'Username is required.' };
  }
  if (!password) {
    return { ok: false, status: 400, error: 'Master password is required.' };
  }

  // Priority 1: Environment master credentials
  if (env.authMasterPassword) {
    const expectedUsername = env.authUsername || 'admin';
    const userOk =
      username.toLowerCase() === expectedUsername.trim().toLowerCase();
    const passOk = constantTimeEqualString(password, env.authMasterPassword);
    if (!userOk || !passOk) {
      return {
        ok: false,
        status: 401,
        error: 'Invalid username or master password.',
      };
    }
    return {
      ok: true,
      token: issueSessionToken(expectedUsername),
      username: expectedUsername,
      createdInitial: false,
    };
  }

  // Priority 2: Persisted master credentials in app_meta
  const dbAccount = await readDbAuthAccount(db);
  if (dbAccount) {
    const userOk =
      username.toLowerCase() === dbAccount.username.trim().toLowerCase();
    const candidateHash = hashPasswordScrypt(password, dbAccount.salt);
    const passOk = constantTimeEqualString(candidateHash, dbAccount.hash);
    if (!userOk || !passOk) {
      return {
        ok: false,
        status: 401,
        error: 'Invalid username or master password.',
      };
    }
    return {
      ok: true,
      token: issueSessionToken(dbAccount.username),
      username: dbAccount.username,
      createdInitial: false,
    };
  }

  // First-time master credential setup when neither env nor DB account exists yet
  if (password.length < 4) {
    return {
      ok: false,
      status: 400,
      error: 'Master password must be at least 4 characters.',
    };
  }

  const saved = await saveDbAuthAccount(username, password, db);
  return {
    ok: true,
    token: issueSessionToken(saved.username),
    username: saved.username,
    createdInitial: true,
  };
}
