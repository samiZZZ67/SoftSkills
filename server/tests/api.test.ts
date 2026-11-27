import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { setDbExecutorForTest } from '../src/db/connection.js';
import { updateCourseConfig } from '../src/db/courseRepo.js';
import {
  insertPlannedLessons,
  updateLessonContentMeta,
} from '../src/db/lessonRepo.js';
import { setStorageForTest } from '../src/storage/cloudinaryStorage.js';
import { InMemoryPgExecutor, InMemoryStorageBackend } from './testDoubles.js';

const db = new InMemoryPgExecutor();
const storage = new InMemoryStorageBackend();

setDbExecutorForTest(db);
setStorageForTest(storage);

env.cronSecret = 'test-cron-secret-value-123';
env.corsAllowedOrigins = ['https://frontend.example.vercel.app'];
env.nodeEnv = 'production';
env.telegramBotToken = 'test-tg-token';

const app = createApp();
const server = app.listen(0);
const port = (server.address() as AddressInfo).port;
const baseUrl = `http://127.0.0.1:${port}`;

test.after(() => {
  server.closeAllConnections?.();
  server.close();
  setDbExecutorForTest(null);
  setStorageForTest(null);
});

test('HTTP API health, CORS, Cloudinary upload/preview, 6082520260/5 mapping, protected cron tick, and cleanup', async () => {
  // 0. Root GET / returns clean API metadata JSON instead of "Cannot GET /"
  const rootRes = await fetch(`${baseUrl}/`);
  assert.equal(rootRes.status, 200);
  const rootJson = (await rootRes.json()) as Record<string, unknown>;
  assert.equal(rootJson.ok, true);
  assert.equal(rootJson.service, 'course-to-telegram-api');

  // 1. /health and /api/health return DB + service status without leaking secrets
  const healthRes = await fetch(`${baseUrl}/health`);
  assert.equal(healthRes.status, 200);
  const health = (await healthRes.json()) as Record<string, unknown>;
  assert.equal(health.ok, true);
  assert.equal(health.database, 'connected');
  assert.equal(health.cloudinaryConfigured, true);
  assert.equal('geminiApiKey' in health, false);
  assert.equal('telegramBotToken' in health, false);

  // 2. CORS allows configured Vercel origin and rejects unknown origins in production
  const okCors = await fetch(`${baseUrl}/health`, {
    headers: { Origin: 'https://frontend.example.vercel.app' },
  });
  assert.equal(
    okCors.headers.get('access-control-allow-origin'),
    'https://frontend.example.vercel.app'
  );

  const badCors = await fetch(`${baseUrl}/health`, {
    headers: { Origin: 'https://evil.example.com' },
  });
  assert.equal(badCors.status, 403);

  // 3. Upload Markdown outline -> stored in Cloudinary courses/ without DB file blob
  const mdOutline = [
    '<!-- page 1 -->',
    '# Intro',
    'Welcome.',
    '<!-- page 2 -->',
    '## CSS Box Model',
    'Margin and padding.',
    '<!-- page 3 -->',
    '## CSS Flexbox',
    'Main axis and cross axis.',
  ].join('\n');

  const form = new FormData();
  form.append('name', 'CSS Foundations');
  form.append(
    'file',
    new Blob([mdOutline], { type: 'text/markdown' }),
    'css_outline.md'
  );

  const uploadRes = await fetch(`${baseUrl}/api/courses/upload`, {
    method: 'POST',
    body: form,
  });
  assert.equal(uploadRes.status, 201);
  const uploaded = (await uploadRes.json()) as {
    course: {
      id: string;
      total_pages: number;
      source_public_id: string;
      source_url: string;
    };
  };
  assert.equal(uploaded.course.total_pages, 3);
  assert.match(uploaded.course.source_public_id, /courses\/.*css_outline\.md/);
  assert.equal(storage.files.has(uploaded.course.source_public_id), true);

  const courseId = uploaded.course.id;

  // 4. Reject General topic thread ID = 1
  const badPatchRes = await fetch(`${baseUrl}/api/courses/${courseId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'CSS Foundations',
      start_page: 2,
      end_page: 3,
      total_days: 2,
      daily_send_time: '09:00',
      timezone: 'UTC',
      day_numbering_mode: 'topic',
      telegram_chat_id: '6082520260',
      telegram_group_name: 'CSS Cohort',
      topics: [
        {
          course_topic_name: 'CSS',
          topic_slug: 'css',
          telegram_topic_name: 'General',
          telegram_identifier: '6082520260/1',
        },
      ],
    }),
  });
  assert.equal(badPatchRes.status, 400);

  // 5. Custom 6082520260/5 format resolves -1006082520260 + thread_id 5
  const goodPatchRes = await fetch(`${baseUrl}/api/courses/${courseId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'CSS Foundations',
      start_page: 2,
      end_page: 3,
      total_days: 2,
      daily_send_time: '09:00',
      timezone: 'UTC',
      day_numbering_mode: 'topic',
      telegram_chat_id: '6082520260',
      telegram_group_name: 'CSS Cohort',
      topics: [
        {
          course_topic_name: 'CSS',
          topic_slug: 'css',
          telegram_topic_name: 'CSS Lessons',
          telegram_identifier: '6082520260/5',
        },
      ],
    }),
  });
  assert.equal(goodPatchRes.status, 200);
  const patched = (await goodPatchRes.json()) as {
    course: {
      telegram_chat_id: string;
      topics: Array<{ id: string; message_thread_id: number }>;
    };
  };
  assert.equal(patched.course.telegram_chat_id, '-1006082520260');
  assert.equal(patched.course.topics[0].message_thread_id, 5);

  // 6. Store generated lesson in Cloudinary & verify preview/download endpoints
  const [lesson] = await insertPlannedLessons(courseId, [
    {
      topic_id: patched.course.topics[0].id,
      study_day: 1,
      topic_day_number: 1,
      filename: 'css1.md',
      title: 'CSS Box Model',
      source_pages: [2],
      outline_sections: ['CSS Box Model'],
      learning_objectives: 'Master box model',
      prerequisite_summary: '',
    },
  ]);

  const storedLesson = await storage.uploadRawBuffer({
    content: '# CSS Box Model\n\nContent box vs border box.\n',
    folder: `lessons/${courseId}`,
    filename: 'css1.md',
  });
  await updateLessonContentMeta(lesson.id, {
    cloudinary_public_id: storedLesson.publicId,
    cloudinary_resource_type: 'raw',
    cloudinary_url: storedLesson.url,
    has_content: true,
    status: 'ready',
  });

  const contentRes = await fetch(`${baseUrl}/api/lessons/${lesson.id}/content`);
  assert.equal(contentRes.status, 200);
  const contentJson = (await contentRes.json()) as { markdown_content: string };
  assert.match(contentJson.markdown_content, /# CSS Box Model/);

  const dlRes = await fetch(`${baseUrl}/api/lessons/${lesson.id}/markdown`);
  assert.equal(dlRes.status, 200);
  assert.match(dlRes.headers.get('content-disposition') || '', /css1\.md/);

  // 7. Protected /api/internal/cron/tick validates CRON_SECRET and executes idempotently
  const unauthCron = await fetch(`${baseUrl}/api/internal/cron/tick`, {
    method: 'POST',
  });
  assert.equal(unauthCron.status, 401);

  await updateCourseConfig(courseId, {
    status: 'active',
    next_due_day: 1,
    next_delivery_at: new Date(Date.now() - 60_000).toISOString(),
  });

  const originalFetch = globalThis.fetch;
  let telegramSendCount = 0;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const urlStr = typeof url === 'string' ? url : url.toString();
    if (urlStr.startsWith('https://api.telegram.org/')) {
      telegramSendCount += 1;
      const tgForm = init?.body as FormData;
      assert.equal(tgForm.get('chat_id'), '-1006082520260');
      assert.equal(tgForm.get('message_thread_id'), '5');
      return new Response(
        JSON.stringify({ ok: true, result: { message_id: 505 } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return originalFetch(url, init);
  }) as typeof fetch;

  try {
    const cronRes1 = await fetch(`${baseUrl}/api/internal/cron/tick`, {
      method: 'POST',
      headers: { Authorization: 'Bearer test-cron-secret-value-123' },
    });
    assert.equal(cronRes1.status, 200);
    const cronJson1 = (await cronRes1.json()) as { deliveredCount: number };
    assert.equal(cronJson1.deliveredCount, 1);

    // Repeating cron tick must NOT re-send the already-delivered lesson
    const cronRes2 = await fetch(`${baseUrl}/api/internal/cron/tick`, {
      method: 'POST',
      headers: { Authorization: 'Bearer test-cron-secret-value-123' },
    });
    assert.equal(cronRes2.status, 200);
    const cronJson2 = (await cronRes2.json()) as { deliveredCount: number };
    assert.equal(cronJson2.deliveredCount, 0);
    assert.equal(telegramSendCount, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }

  // 8. Delete course removes both DB rows and Cloudinary assets
  const delRes = await fetch(`${baseUrl}/api/courses/${courseId}`, {
    method: 'DELETE',
  });
  assert.equal(delRes.status, 200);
  assert.equal(storage.files.has(uploaded.course.source_public_id), false);
  assert.equal(storage.files.has(storedLesson.publicId), false);
});

test('CORS supports Vercel preview deployments, normalized entries, and safe empty-origin fallback', async () => {
  const prevOrigins = [...env.corsAllowedOrigins];
  const prevNodeEnv = env.nodeEnv;

  try {
    env.nodeEnv = 'production';
    env.corsAllowedOrigins = ['https://my-course-ui.vercel.app/'];

    const previewOk = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'https://my-course-ui-git-main-team.vercel.app' },
    });
    assert.equal(previewOk.status, 200);
    assert.equal(
      previewOk.headers.get('access-control-allow-origin'),
      'https://my-course-ui-git-main-team.vercel.app'
    );

    const otherAppBlocked = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'https://other-app.vercel.app' },
    });
    assert.equal(otherAppBlocked.status, 403);

    env.corsAllowedOrigins = [];
    const fallbackVercelOk = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'https://deployed-frontend.vercel.app' },
    });
    assert.equal(fallbackVercelOk.status, 200);

    const fallbackEvilBlocked = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(fallbackEvilBlocked.status, 403);
  } finally {
    env.corsAllowedOrigins = prevOrigins;
    env.nodeEnv = prevNodeEnv;
  }
});
