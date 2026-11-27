import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '../../..');
dotenv.config({ path: path.join(ROOT_DIR, '.env') });

function parseEnvApiKeys(): string[] {
  const keys: string[] = [];
  const primary = (process.env.GEMINI_API_KEY || '').trim();
  if (primary) keys.push(primary);

  const extra = (process.env.GEMINI_API_KEYS || '').trim();
  if (extra) {
    for (const part of extra.split(/[\s,;]+/)) {
      const k = part.trim();
      if (k && !keys.includes(k)) keys.push(k);
    }
  }
  return keys;
}

function parseOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);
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
