import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { enforceNoImagesMarkdown } from '../src/ai/lessonGenerator.js';
import { setDbExecutorForTest } from '../src/db/connection.js';
import {
  createCourse,
  replaceCourseTopics,
  slugifyTopic,
} from '../src/db/courseRepo.js';
import {
  claimLessonForDelivery,
  insertPlannedLessons,
  listLessonsByCourse,
  markLessonDelivered,
  updateLessonContentMeta,
} from '../src/db/lessonRepo.js';
import {
  extractPdfRange,
  inspectPdf,
  parseMarkdownPages,
  resolvePythonWithPyMuPdf,
  sliceMarkdownByPageRange,
} from '../src/extractor/pdfExtractor.js';
import {
  computeInitialScheduleIso,
  computeNextDaySlotIso,
  getLocalDateParts,
} from '../src/scheduler/scheduleMath.js';
import {
  assertValidTopicThreadId,
  sendLessonDocument,
} from '../src/telegram/telegramClient.js';
import {
  normalizeTelegramGroupChatId,
  parseTelegramIdentifier,
} from '../src/telegram/telegramIdentifier.js';
import { InMemoryPgExecutor } from './testDoubles.js';

test('slugifyTopic generates clean snake_case slugs for filename convention', () => {
  assert.equal(slugifyTopic('CSS'), 'css');
  assert.equal(slugifyTopic('HTML'), 'html');
  assert.equal(slugifyTopic('JavaScript'), 'javascript');
  assert.equal(slugifyTopic('Responsive Design'), 'responsive_design');
  assert.equal(`${slugifyTopic('Responsive Design')}1.md`, 'responsive_design1.md');
});

test('parseMarkdownPages & sliceMarkdownByPageRange respect page markers and strip image embeds', () => {
  const sampleMd = [
    '<!-- page 1 -->',
    '# Introduction',
    'Overview text.',
    '![figure p1](images/fig_p0001_01.png)',
    '',
    '<!-- page 2 -->',
    '## CSS Box Model',
    'Padding, border, and margin.',
    '> *Text in figure:* content -> padding -> border -> margin',
    '',
    '<!-- page 3 -->',
    '## Flexbox',
    'Flex container and items.',
  ].join('\n');

  const parsed = parseMarkdownPages(sampleMd);
  assert.equal(parsed.hasPageMarkers, true);
  assert.equal(parsed.minPage, 1);
  assert.equal(parsed.maxPage, 3);
  assert.deepEqual(parsed.pageNumbers, [1, 2, 3]);

  const sliced = sliceMarkdownByPageRange(sampleMd, 2, 3);
  assert.deepEqual(sliced.includedPages, [2, 3]);
  assert.match(sliced.slicedMarkdown, /## CSS Box Model/);
  assert.match(sliced.slicedMarkdown, /## Flexbox/);
  assert.doesNotMatch(sliced.slicedMarkdown, /# Introduction/);
});

test('enforceNoImagesMarkdown removes Markdown image syntax while keeping documentation links', () => {
  const md = [
    '# CSS Grid',
    '![diagram](https://example.com/grid.png)',
    'Read [MDN CSS Grid Layout](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout).',
  ].join('\n\n');

  const cleaned = enforceNoImagesMarkdown(md);
  assert.doesNotMatch(cleaned, /!\[/);
  assert.match(
    cleaned,
    /\[MDN CSS Grid Layout\]\(https:\/\/developer\.mozilla\.org\/en-US\/docs\/Web\/CSS\/CSS_grid_layout\)/
  );
});

test('assertValidTopicThreadId rejects general discussion and non-integer IDs', () => {
  assert.throws(() => assertValidTopicThreadId(null, 'CSS'));
  assert.throws(() => assertValidTopicThreadId(0, 'CSS'));
  assert.throws(() => assertValidTopicThreadId(1, 'General'));
  assert.throws(() => assertValidTopicThreadId('abc', 'CSS'));
  assert.equal(assertValidTopicThreadId(42, 'CSS'), 42);
  assert.equal(assertValidTopicThreadId('108', 'HTML'), 108);
});

test('parseTelegramIdentifier parses 6082520260/5 and bare supergroup IDs into Bot API chat_id and message_thread_id', () => {
  assert.deepEqual(parseTelegramIdentifier('6082520260/5'), {
    internalGroupId: '6082520260',
    chatId: '-1006082520260',
    messageThreadId: 5,
  });

  assert.deepEqual(parseTelegramIdentifier('-1006082520260/5'), {
    internalGroupId: '6082520260',
    chatId: '-1006082520260',
    messageThreadId: 5,
  });

  assert.deepEqual(parseTelegramIdentifier('https://t.me/c/6082520260/5'), {
    internalGroupId: '6082520260',
    chatId: '-1006082520260',
    messageThreadId: 5,
  });

  assert.deepEqual(parseTelegramIdentifier('6082520260'), {
    internalGroupId: '6082520260',
    chatId: '-1006082520260',
    messageThreadId: null,
  });

  assert.equal(normalizeTelegramGroupChatId('6082520260'), '-1006082520260');
  assert.equal(normalizeTelegramGroupChatId('-1006082520260'), '-1006082520260');

  assert.throws(() => parseTelegramIdentifier('6082520260/1'));
  assert.throws(() => parseTelegramIdentifier('6082520260/0'));
  assert.throws(() => parseTelegramIdentifier('6082520260/abc'));
  assert.throws(() => parseTelegramIdentifier('6082520260/'));
  assert.throws(() => parseTelegramIdentifier('/5'));
  assert.throws(() => parseTelegramIdentifier('abc/5'));
});

test('sendLessonDocument normalizes chat_id with -100 prefix and sends chat_id and message_thread_id separately', async () => {
  const originalFetch = globalThis.fetch;
  const { env } = await import('../src/config/env.js');
  const prevToken = env.telegramBotToken;
  env.telegramBotToken = 'test-bot-token';

  let capturedForm: FormData | null = null;
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    capturedForm = init?.body as FormData;
    return new Response(
      JSON.stringify({ ok: true, result: { message_id: 777 } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const res = await sendLessonDocument({
      chatId: '6082520260',
      messageThreadId: 5,
      filename: 'css1.md',
      markdownContent: '# CSS Day 1\nContent.',
    });
    assert.equal(res.messageId, 777);
    assert.ok(capturedForm);
    assert.equal(capturedForm.get('chat_id'), '-1006082520260');
    assert.equal(capturedForm.get('message_thread_id'), '5');
    assert.equal(capturedForm.get('caption'), null);
  } finally {
    globalThis.fetch = originalFetch;
    env.telegramBotToken = prevToken;
  }
});

test('scheduleMath manual override on Day 1 schedules Day 2 for the next day (no 2-day gap)', () => {
  const sentAt = new Date('2026-11-27T21:40:00.000Z');
  const nextIso = computeNextDaySlotIso('09:00', 'UTC', sentAt);
  assert.equal(nextIso, '2026-11-28T09:00:00.000Z');

  const earlyOverride = new Date('2026-11-27T08:00:00.000Z');
  const nextFromEarly = computeNextDaySlotIso('18:00', 'UTC', earlyOverride);
  assert.equal(nextFromEarly, '2026-11-28T18:00:00.000Z');

  const beforeSlot = computeInitialScheduleIso(
    '15:00',
    'UTC',
    false,
    new Date('2026-11-27T10:00:00.000Z')
  );
  assert.equal(beforeSlot, '2026-11-27T15:00:00.000Z');

  const afterSlot = computeInitialScheduleIso(
    '09:00',
    'UTC',
    false,
    new Date('2026-11-27T10:00:00.000Z')
  );
  assert.equal(afterSlot, '2026-11-28T09:00:00.000Z');

  const parts = getLocalDateParts(
    new Date('2026-11-27T22:00:00.000Z'),
    'Asia/Riyadh'
  );
  assert.equal(parts.ymd, '2026-11-28');
  assert.equal(parts.hour, 1);
});

test('PostgreSQL lesson repo prevents duplicate delivery via atomic lock and preserves delivered lessons', async () => {
  const db = new InMemoryPgExecutor();
  setDbExecutorForTest(db);

  try {
    const course = await createCourse(
      {
        name: 'Web Dev',
        source_type: 'md',
        original_filename: 'outline.md',
        source_public_id: 'course-delivery/courses/test/outline.md',
        source_url: 'https://res.cloudinary.com/test/raw/authenticated/outline.md',
        total_pages: 5,
        start_page: 1,
        end_page: 5,
        total_days: 2,
        daily_send_time: '09:00',
        timezone: 'UTC',
        telegram_chat_id: '-1001234567890',
        telegram_group_name: 'Web Dev Cohort',
      },
      db
    );

    const topics = await replaceCourseTopics(course.id, [
      {
        course_topic_name: 'CSS',
        topic_slug: 'css',
        telegram_topic_name: 'CSS Topic',
        message_thread_id: 24,
      },
    ]);

    const inserted = await insertPlannedLessons(
      course.id,
      [
        {
          topic_id: topics[0].id,
          study_day: 1,
          topic_day_number: 1,
          filename: 'css1.md',
          title: 'CSS Selectors',
          source_pages: [1, 2],
          outline_sections: ['Selectors'],
          learning_objectives: 'Understand selectors',
          prerequisite_summary: '',
        },
      ],
      true
    );

    assert.equal(inserted.length, 1);
    const lessonId = inserted[0].id;

    // Cannot claim before lesson is stored in Cloudinary (has_content = false)
    assert.equal(await claimLessonForDelivery(lessonId, db), false);

    await updateLessonContentMeta(
      lessonId,
      {
        cloudinary_public_id: 'course-delivery/lessons/test/css1.md',
        cloudinary_url: 'https://res.cloudinary.com/test/raw/authenticated/css1.md',
        has_content: true,
        status: 'ready',
      },
      db
    );

    // First atomic claim succeeds, second concurrent claim fails
    assert.equal(await claimLessonForDelivery(lessonId, db), true);
    assert.equal(await claimLessonForDelivery(lessonId, db), false);

    await markLessonDelivered(
      lessonId,
      {
        delivery_mode: 'scheduled',
        telegram_message_id: 999,
        delivered_at: new Date().toISOString(),
      },
      db
    );

    // Delivered lesson cannot be claimed again
    assert.equal(await claimLessonForDelivery(lessonId, db), false);

    await insertPlannedLessons(
      course.id,
      [
        {
          topic_id: topics[0].id,
          study_day: 1,
          topic_day_number: 1,
          filename: 'css1.md',
          title: 'CSS Selectors',
          source_pages: [1, 2],
          outline_sections: ['Selectors'],
          learning_objectives: 'Understand selectors',
          prerequisite_summary: '',
        },
        {
          topic_id: topics[0].id,
          study_day: 2,
          topic_day_number: 2,
          filename: 'css2.md',
          title: 'CSS Specificity',
          source_pages: [3, 4],
          outline_sections: ['Specificity'],
          learning_objectives: 'Understand specificity',
          prerequisite_summary: 'Selectors',
        },
      ],
      true
    );

    const after = await listLessonsByCourse(course.id, db);
    assert.equal(after.length, 2);
    assert.equal(after[0].status, 'delivered');
    assert.equal(after[1].filename, 'css2.md');
  } finally {
    setDbExecutorForTest(null);
  }
});

test('extract.py integration inspects and extracts a selected PDF page range unchanged', async () => {
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const execFileAsync = promisify(execFile);

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'course-extract-test-'));
  const pdfPath = path.join(tmpRoot, 'sample.pdf');
  const outDir = path.join(tmpRoot, 'out');

  try {
    const py = await resolvePythonWithPyMuPdf();
    const createPdfPy = [
      'import sys, pymupdf',
      'doc = pymupdf.open()',
      'p1 = doc.new_page(); p1.insert_text((72, 72), "Page One Topic")',
      'p2 = doc.new_page(); p2.insert_text((72, 72), "Page Two CSS Specificity")',
      'p3 = doc.new_page(); p3.insert_text((72, 72), "Page Three End")',
      'doc.save(sys.argv[1])',
    ].join('; ');
    await execFileAsync(py.bin, [...py.baseArgs, '-c', createPdfPy, pdfPath]);

    const scan = await inspectPdf(pdfPath);
    assert.equal(scan.pages, 3);

    const extracted = await extractPdfRange(pdfPath, outDir, 2, 2);
    assert.match(extracted.markdown, /<!-- page 2 -->/);
    assert.match(extracted.markdown, /Page Two CSS Specificity/);
    assert.doesNotMatch(extracted.markdown, /Page One Topic/);
    assert.doesNotMatch(extracted.markdown, /Page Three End/);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
