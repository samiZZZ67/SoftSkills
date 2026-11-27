import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { setGeminiExecutorForTest } from '../src/ai/geminiClient.js';
import { createApp } from '../src/app.js';
import { env, parseEnvApiKeys } from '../src/config/env.js';
import { setDbExecutorForTest } from '../src/db/connection.js';
import {
  addGeminiKey,
  decryptApiKey,
  getGeminiKeyById,
  listGeminiKeys,
  removeGeminiKey,
  sanitizeErrorMessage,
  selectCandidateGeminiKeys,
} from '../src/db/geminiKeyRepo.js';
import { generateWithGemini } from '../src/ai/geminiClient.js';
import { setStorageForTest } from '../src/storage/cloudinaryStorage.js';
import { InMemoryPgExecutor, InMemoryStorageBackend } from './testDoubles.js';

const db = new InMemoryPgExecutor();
const storage = new InMemoryStorageBackend();

env.geminiApiKey = '';
env.geminiApiKeys = [];
env.geminiKeyEncryptionSecret = 'test-encryption-secret-32-chars-minimum';
env.nodeEnv = 'test';

setDbExecutorForTest(db);
setStorageForTest(storage);

const app = createApp();
const server = app.listen(0);
const port = (server.address() as AddressInfo).port;
const baseUrl = `http://127.0.0.1:${port}`;

test.after(() => {
  setGeminiExecutorForTest(null);
  server.closeAllConnections?.();
  server.close();
  setDbExecutorForTest(null);
  setStorageForTest(null);
});

test('API keys are encrypted at rest, masked in views, deduplicated, and redacted in errors', async () => {
  const rawKey = 'AIzaSyTestSecretKeyValue1234567890';
  const created = await addGeminiKey({ apiKey: rawKey, label: 'Primary' });

  assert.equal(created.masked_key, 'AIza••••7890');
  assert.equal('api_key_encrypted' in created, false);

  const stored = await getGeminiKeyById(created.id);
  assert.ok(stored);
  assert.notEqual(stored.api_key_encrypted, rawKey);
  assert.equal(decryptApiKey(stored.api_key_encrypted), rawKey);

  await assert.rejects(() => addGeminiKey({ apiKey: rawKey, label: 'Dup' }));

  const redacted = sanitizeErrorMessage(
    `Failed using ${rawKey} and AQ.Abcdefghijklmnopqrstuvwxyz123456 on endpoint`,
    rawKey
  );
  assert.doesNotMatch(redacted, /AIzaSy/);
  assert.doesNotMatch(redacted, /AQ\.Abcdef/);

  const jsonRedacted = sanitizeErrorMessage(
    '{"error":{"code":429,"message":"You exceeded your current quota.\\n* Extra details here"}}'
  );
  assert.equal(jsonRedacted, 'You exceeded your current quota.');

  assert.equal(await removeGeminiKey(created.id), true);
});

test('Multi-key quota fallback seamlessly rotates to healthy keys without failing and skips cooldown/invalid keys', async () => {
  const k1Raw = 'AIzaSyKeyOneQuotaHit1111111111111';
  const k2Raw = 'AIzaSyKeyTwoInvalid22222222222222';
  const k3Raw = 'AIzaSyKeyThreeHealthy333333333333';

  const k1 = await addGeminiKey({ apiKey: k1Raw, label: 'Key 1' });
  const k2 = await addGeminiKey({ apiKey: k2Raw, label: 'Key 2' });
  const k3 = await addGeminiKey({ apiKey: k3Raw, label: 'Key 3' });

  const calls: string[] = [];
  setGeminiExecutorForTest(async ({ apiKey, model }) => {
    calls.push(apiKey);
    assert.equal(model, 'gemini-3.5-flash');
    if (apiKey === k1Raw) {
      throw new Error('429 RESOURCE_EXHAUSTED: Quota exceeded');
    }
    if (apiKey === k2Raw) {
      throw new Error('400 API_KEY_INVALID: API key not valid');
    }
    return 'Lesson content succeeded from fallback key';
  });

  const result1 = await generateWithGemini({
    systemInstruction: 'sys',
    prompt: 'hello',
  });
  assert.equal(result1, 'Lesson content succeeded from fallback key');
  assert.deepEqual(calls, [k1Raw, k2Raw, k3Raw]);

  const updated = await listGeminiKeys();
  const s1 = updated.find((k) => k.id === k1.id)!;
  const s2 = updated.find((k) => k.id === k2.id)!;
  const s3 = updated.find((k) => k.id === k3.id)!;
  assert.equal(s1.status, 'rate_limited');
  assert.ok(s1.cooldown_until);
  assert.equal(s2.status, 'invalid');
  assert.equal(s3.status, 'active');
  assert.equal(s3.total_requests, 1);

  calls.length = 0;
  const { candidates } = await selectCandidateGeminiKeys();
  assert.deepEqual(
    candidates.map((c) => c.id),
    [k3.id]
  );

  const result2 = await generateWithGemini({
    systemInstruction: 'sys',
    prompt: 'second',
  });
  assert.equal(result2, 'Lesson content succeeded from fallback key');
  assert.deepEqual(calls, [k3Raw]);

  await removeGeminiKey(k1.id);
  await removeGeminiKey(k2.id);
  await removeGeminiKey(k3.id);
});

test('HTTP /api/gemini-keys and /api/ai/chat endpoints validate, mask, and remove keys cleanly', async () => {
  const kA = await addGeminiKey({
    apiKey: 'AIzaSyChatEndpointKeyAAAA111111111',
    label: 'Chat Key A',
  });

  const listRes = await fetch(`${baseUrl}/api/gemini-keys`);
  assert.equal(listRes.status, 200);
  const listJson = (await listRes.json()) as {
    keys: Array<Record<string, unknown>>;
    model: string;
  };
  assert.equal(listJson.model, 'gemini-3.5-flash');
  assert.equal(listJson.keys.length, 1);
  assert.equal('api_key_encrypted' in listJson.keys[0], false);
  assert.equal(JSON.stringify(listJson).includes('AAAA111111111'), false);

  const badChat = await fetch(`${baseUrl}/api/ai/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '   ' }),
  });
  assert.equal(badChat.status, 400);

  setGeminiExecutorForTest(async ({ options }) => {
    assert.match(options.prompt, /How many days\?/);
    return 'Here is your 7-day study pacing suggestion.';
  });

  const chatRes = await fetch(`${baseUrl}/api/ai/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'How many days?', history: [] }),
  });
  assert.equal(chatRes.status, 200);
  const chatJson = (await chatRes.json()) as { reply: string };
  assert.match(chatJson.reply, /7-day study pacing/);

  const delRes = await fetch(`${baseUrl}/api/gemini-keys/${kA.id}`, {
    method: 'DELETE',
  });
  assert.equal(delRes.status, 200);
  assert.equal((await listGeminiKeys()).length, 0);
});

test('parseEnvApiKeys collects GEMINI_API_KEY, GEMINI_API_KEY_1..N, and GEMINI_API_KEYS in numeric order', () => {
  const parsed = parseEnvApiKeys({
    GEMINI_API_KEY: 'key-primary',
    GEMINI_API_KEY_10: 'key-ten',
    GEMINI_API_KEY_2: 'key-two',
    GEMINI_API_KEY_1: 'key-one',
    GEMINI_API_KEYS: 'key-two, key-extra',
    GEMINI_KEY_ENCRYPTION_SECRET: 'must-not-be-treated-as-api-key',
  });

  assert.deepEqual(parsed, [
    'key-primary',
    'key-one',
    'key-two',
    'key-ten',
    'key-extra',
  ]);
});
