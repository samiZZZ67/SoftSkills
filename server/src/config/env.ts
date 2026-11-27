import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '../../..');
dotenv.config({ path: path.join(ROOT_DIR, '.env') });

export function parseEnvApiKeys(
  sourceEnv: NodeJS.ProcessEnv = process.env
): string[] {
  const keys: string[] = [];
  const addKey = (candidate: string) => {
    const trimmed = candidate.trim();
    if (trimmed && !keys.includes(trimmed)) {
      keys.push(trimmed);
    }
  };

  if (sourceEnv.GEMINI_API_KEY) {
    addKey(sourceEnv.GEMINI_API_KEY);
  }

  const numberedVars = Object.entries(sourceEnv)
    .filter(([name, value]) => /^GEMINI_API_KEY_(\d+)$/i.test(name) && Boolean(value?.trim()))
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));

  for (const [, value] of numberedVars) {
    if (value) addKey(value);
  }

  const extra = (sourceEnv.GEMINI_API_KEYS || '').trim();
  if (extra) {
    for (const part of extra.split(/[\s,;]+/)) {
      addKey(part);
    }
  }
  return keys;
}

export function normalizeCorsOrigin(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  if (trimmed === '*') return '*';

  if (trimmed.includes('*.')) {
    const withScheme = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const match = withScheme.match(/^(https?):\/\/([^/]+)/i);
    if (!match) return null;
    return `${match[1].toLowerCase()}://${match[2].toLowerCase()}`;
  }

  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(trimmed)
      ? `http://${trimmed}`
      : `https://${trimmed}`;

  try {
    return new URL(withScheme).origin;
  } catch {
    return null;
  }
}

export function parseOrigins(raw: string): string[] {
  const origins: string[] = [];
  for (const item of raw.split(',')) {
    const normalized = normalizeCorsOrigin(item);
    if (normalized && !origins.includes(normalized)) {
      origins.push(normalized);
    }
  }
  return origins;
}

const databaseUrl = (process.env.DATABASE_URL || '').trim();
const databaseDirectUrl =
  (process.env.DATABASE_DIRECT_URL || '').trim() || databaseUrl;

export const env = {
  nodeEnv: (process.env.NODE_ENV || 'development').trim(),
  port: Number(process.env.PORT || 3001),
  host: '0.0.0.0',

  // Neon PostgreSQL
  databaseUrl,
  databaseDirectUrl,

  // Gemini AI
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiApiKeys: parseEnvApiKeys(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash').trim(),
  geminiKeyEncryptionSecret: (
    process.env.GEMINI_KEY_ENCRYPTION_SECRET || ''
  ).trim(),

  // Telegram
  telegramBotToken: (process.env.TELEGRAM_BOT_TOKEN || '').trim(),

  // Cloudinary Storage
  cloudinaryCloudName: (process.env.CLOUDINARY_CLOUD_NAME || '').trim(),
  cloudinaryApiKey: (process.env.CLOUDINARY_API_KEY || '').trim(),
  cloudinaryApiSecret: (process.env.CLOUDINARY_API_SECRET || '').trim(),
  cloudinaryBaseFolder: (
    process.env.CLOUDINARY_BASE_FOLDER || 'course-delivery'
  )
    .trim()
    .replace(/^\/+|\/+$/g, ''),

  // CORS & Cron Auth
  corsAllowedOrigins: parseOrigins(
    process.env.CORS_ALLOWED_ORIGINS || process.env.FRONTEND_URL || ''
  ),
  cronSecret: (process.env.CRON_SECRET || '').trim(),

  // Extraction & Scheduling
  pythonBin: (process.env.PYTHON_BIN || '').trim(),
  defaultTimezone:
    (process.env.DEFAULT_TIMEZONE || '').trim() ||
    Intl.DateTimeFormat().resolvedOptions().timeZone ||
    'UTC',
  rootDir: ROOT_DIR,
  extractScriptPath: path.join(ROOT_DIR, 'extract.py'),
};
