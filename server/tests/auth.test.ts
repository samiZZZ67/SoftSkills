import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { setDbExecutorForTest } from '../src/db/connection.js';
import { setStorageForTest } from '../src/storage/cloudinaryStorage.js';
import { InMemoryPgExecutor, InMemoryStorageBackend } from './testDoubles.js';

test('Master username + password auth protects workspace endpoints via Bearer and query tokens', async () => {
  const db = new InMemoryPgExecutor();
  const storage = new InMemoryStorageBackend();

  const prevUsername = env.authUsername;
  const prevPass = env.authMasterPassword;
  const prevSecret = env.authTokenSecret;

  setDbExecutorForTest(db);
  setStorageForTest(storage);
  env.authUsername = '';
  env.authMasterPassword = '';
  env.authTokenSecret = 'test-auth-signing-secret-xyz';

  const app = createApp();
  const server = app.listen(0);
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Unconfigured DB + env: open by default, login sets initial DB master account
    let statusRes = await fetch(`${baseUrl}/api/auth/status`);
    assert.equal(statusRes.status, 200);
    let statusJson = (await statusRes.json()) as Record<string, unknown>;
    assert.equal(statusJson.authRequired, false);
    assert.equal(statusJson.authConfigured, false);

    // First login creates DB master user & enables auth lock
    const setupRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'yoseph', password: 'master-pass-123' }),
    });
    assert.equal(setupRes.status, 200);
    const setupJson = (await setupRes.json()) as { token: string; username: string; createdInitial: boolean };
    assert.equal(setupJson.username, 'yoseph');
    assert.equal(setupJson.createdInitial, true);
    assert.ok(setupJson.token.includes('.'));

    // Unauthenticated access to /api/courses is now blocked with 401
    const blockedRes = await fetch(`${baseUrl}/api/courses`);
    assert.equal(blockedRes.status, 401);

    // Wrong password returns 401
    const badLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'yoseph', password: 'wrong-password' }),
    });
    assert.equal(badLoginRes.status, 401);

    // Bearer token grants access
    const allowedRes = await fetch(`${baseUrl}/api/courses`, {
      headers: { Authorization: `Bearer ${setupJson.token}` },
    });
    assert.equal(allowedRes.status, 200);

    // Query token grants access (for direct downloads)
    const queryAllowedRes = await fetch(
      `${baseUrl}/api/courses?token=${encodeURIComponent(setupJson.token)}`
    );
    assert.equal(queryAllowedRes.status, 200);

    // 2. Env master credentials take precedence when configured
    env.authUsername = 'owner';
    env.authMasterPassword = 'env-super-master-password';

    statusRes = await fetch(`${baseUrl}/api/auth/status`);
    statusJson = (await statusRes.json()) as Record<string, unknown>;
    assert.equal(statusJson.authRequired, true);
    assert.equal(statusJson.envControlled, true);

    const envLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'OWNER',
        password: 'env-super-master-password',
      }),
    });
    assert.equal(envLoginRes.status, 200);
    const envLoginJson = (await envLoginRes.json()) as { token: string; username: string };
    assert.equal(envLoginJson.username, 'owner');

    const envAuthedCourses = await fetch(`${baseUrl}/api/courses`, {
      headers: { Authorization: `Bearer ${envLoginJson.token}` },
    });
    assert.equal(envAuthedCourses.status, 200);
  } finally {
    env.authUsername = prevUsername;
    env.authMasterPassword = prevPass;
    env.authTokenSecret = prevSecret;
    server.closeAllConnections?.();
    server.close();
    setDbExecutorForTest(null);
    setStorageForTest(null);
  }
});
