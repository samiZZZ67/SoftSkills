import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setGeminiExecutorForTest } from '../src/ai/geminiClient.js';
import {
  buildCourseLessonPlan,
  enforceNoImagesMarkdown,
  generateSingleLessonMarkdown,
  inspectLessonCompleteness,
} from '../src/ai/lessonGenerator.js';
import { env } from '../src/config/env.js';
import { setDbExecutorForTest } from '../src/db/connection.js';
import {
  createCourse,
  getCourseById,
  replaceCourseTopics,
  slugifyTopic,
} from '../src/db/courseRepo.js';
import { addGeminiKey } from '../src/db/geminiKeyRepo.js';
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

test('inspectLessonCompleteness detects missing later sections and unclosed code fences', () => {
  const truncated = [
    '# CSS Grid Basics',
    '',
    '## 1. Concept Introduction',
    'Intro text.',
    '## 2. Simple Explanation (Beginner Level)',
    'Simple text.',
    '## 3. Detailed Technical Explanation',
    'Deep explanation.',
    '## 4. Why the Concept Exists and How It Works',
    '```',
    'A -> B',
    '```',
    '## 5. Practical Examples and Demonstrations',
    '```css',
    '.grid { display: grid;',
  ].join('\n');

  const partialCheck = inspectLessonCompleteness(truncated);
  assert.equal(partialCheck.isComplete, false);
  assert.equal(partialCheck.hasUnclosedCodeFence, true);
  assert.ok(partialCheck.missingSections.some((s) => s.num === 6));
  assert.ok(partialCheck.missingSections.some((s) => s.num === 10));

  const complete = [
    '# CSS Grid Basics',
    '## 1. Concept Introduction',
    'Intro.',
    '## 2. Simple Explanation (Beginner Level)',
    'Simple.',
    '## 3. Detailed Technical Explanation',
    'Detailed.',
    '## 4. Why the Concept Exists and How It Works',
    'Why and how.',
    '## 5. Practical Examples and Demonstrations',
    '```css',
    '.grid { display: grid; }',
    '```',
    '## 6. Step-by-Step Breakdowns',
    'Breakdown.',
    '## 7. Comparisons with Related Concepts',
    'Comparisons.',
    '## 8. Exam-Style Questions (Easy, Intermediate, and Advanced)',
    'Questions.',
    '## 9. Common Mistakes and Misconceptions',
    'Mistakes.',
    '## 10. Important Revision Points',
    '- Point 1.',
  ].join('\n');

  const fullCheck = inspectLessonCompleteness(complete);
  assert.equal(fullCheck.isComplete, true);
  assert.equal(fullCheck.hasUnclosedCodeFence, false);
  assert.equal(fullCheck.missingSections.length, 0);
});

test('buildCourseLessonPlan fills missing late days (8-14) with source pages and outline headings', async () => {
  const db = new InMemoryPgExecutor();
  const prevSecret = env.geminiKeyEncryptionSecret;
  env.geminiKeyEncryptionSecret = 'test-encryption-secret-32-chars-minimum';
  setDbExecutorForTest(db);

  try {
    await addGeminiKey({
      apiKey: 'AIzaSyPlanCompletenessTestKey1111111',
      label: 'Plan Test',
    });

    const created = await createCourse(
      {
        name: '14 Day Long Course',
        source_type: 'md',
        original_filename: 'long-course.md',
        source_public_id: 'course-delivery/courses/test/long.md',
        source_url: 'https://res.cloudinary.com/test/raw/authenticated/long.md',
        total_pages: 28,
        start_page: 1,
        end_page: 28,
        total_days: 14,
        daily_send_time: '09:00',
        timezone: 'UTC',
        telegram_chat_id: '-1001234567890',
        telegram_group_name: 'Long Course Group',
      },
      db
    );

    const topics = await replaceCourseTopics(
      created.id,
      [
        {
          course_topic_name: 'Foundations',
          topic_slug: 'foundations',
          telegram_topic_name: 'Foundations',
          message_thread_id: 101,
        },
        {
          course_topic_name: 'Advanced',
          topic_slug: 'advanced',
          telegram_topic_name: 'Advanced',
          message_thread_id: 102,
        },
      ],
      db
    );

    const course = await getCourseById(created.id, db);
    assert.ok(course);

    const pageMap = new Map<number, string>();
    const includedPages: number[] = [];
    const mdParts: string[] = [];
    for (let p = 1; p <= 28; p++) {
      includedPages.push(p);
      const pageText = `## Page ${p} Heading\nDetailed material for page ${p}.`;
      pageMap.set(p, pageText);
      mdParts.push(`<!-- page ${p} -->\n${pageText}`);
    }

    let plannerCalls = 0;
    setGeminiExecutorForTest(async () => {
      plannerCalls++;
      if (plannerCalls === 1) {
        return JSON.stringify({
          lessons: Array.from({ length: 7 }, (_, i) => ({
            study_day: i + 1,
            topic_slug: 'foundations',
            title: `Foundations Day ${i + 1}`,
            source_pages: [i * 2 + 1, i * 2 + 2],
            outline_sections: [`Page ${i * 2 + 1} Heading`],
            learning_objectives: `Learn day ${i + 1}`,
            prerequisite_summary: '',
          })),
        });
      }
      return JSON.stringify({
        lessons: [8, 9, 10, 11].map((day) => ({
          study_day: day,
          topic_slug: 'advanced',
          title: `Advanced Day ${day}`,
          source_pages: [day * 2 - 1, day * 2],
          outline_sections: [`Page ${day * 2 - 1} Heading`],
          learning_objectives: `Learn day ${day}`,
          prerequisite_summary: `Day ${day - 1}`,
        })),
      });
    });

    const plan = await buildCourseLessonPlan(course, {
      slicedMarkdown: mdParts.join('\n\n'),
      pageMap,
      includedPages,
    });

    assert.equal(plannerCalls, 2);
    assert.equal(plan.length, 14);
    assert.deepEqual(
      plan.map((item) => item.study_day),
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]
    );
    for (const item of plan) {
      assert.ok(item.source_pages.length > 0, `day ${item.study_day} should have pages`);
      assert.ok(
        item.outline_sections.length > 0,
        `day ${item.study_day} should have outline_sections`
      );
      assert.ok(
        item.topic_id === topics[0].id || item.topic_id === topics[1].id,
        `day ${item.study_day} should map to a valid topic`
      );
    }
  } finally {
    setGeminiExecutorForTest(null);
    setDbExecutorForTest(null);
    env.geminiKeyEncryptionSecret = prevSecret;
  }
});

test('generateSingleLessonMarkdown automatically repairs and completes cut-off later sections', async () => {
  const db = new InMemoryPgExecutor();
  const prevSecret = env.geminiKeyEncryptionSecret;
  env.geminiKeyEncryptionSecret = 'test-encryption-secret-32-chars-minimum';
  setDbExecutorForTest(db);

  try {
    await addGeminiKey({
      apiKey: 'AIzaSyLessonRepairTestKey2222222222',
      label: 'Lesson Repair Test',
    });

    const created = await createCourse(
      {
        name: 'System Design',
        source_type: 'md',
        original_filename: 'sys.md',
        source_public_id: 'course-delivery/courses/test/sys.md',
        source_url: 'https://res.cloudinary.com/test/raw/authenticated/sys.md',
        total_pages: 28,
        start_page: 1,
        end_page: 28,
        total_days: 14,
        daily_send_time: '09:00',
        timezone: 'UTC',
        telegram_chat_id: '-1001234567890',
        telegram_group_name: 'Sys Group',
      },
      db
    );

    const topics = await replaceCourseTopics(
      created.id,
      [
        {
          course_topic_name: 'Core',
          topic_slug: 'core',
          telegram_topic_name: 'Core',
          message_thread_id: 201,
        },
      ],
      db
    );

    await insertPlannedLessons(
      created.id,
      [
        {
          topic_id: topics[0].id,
          study_day: 12,
          topic_day_number: 12,
          filename: 'core12.md',
          title: 'Day 12: Replication & Sharding',
          source_pages: [23, 24],
          outline_sections: ['Leader-Follower Replication', 'Consistent Hashing'],
          learning_objectives: 'Master replication and sharding',
          prerequisite_summary: 'Storage engines',
        },
      ],
      true,
      db
    );

    const course = await getCourseById(created.id, db);
    const lessons = await listLessonsByCourse(created.id, db);
    assert.ok(course);
    assert.equal(lessons.length, 1);

    const pageMap = new Map<number, string>([
      [23, '## Leader-Follower Replication\nWrite-ahead logs stream changes to replicas.'],
      [24, '## Consistent Hashing\nRing partitioning reduces key movement on node changes.'],
    ]);

    let genCalls = 0;
    setGeminiExecutorForTest(async ({ options }) => {
      genCalls++;
      if (genCalls === 1) {
        return [
          '# Day 12: Replication & Sharding',
          '',
          '## 1. Concept Introduction',
          'Replication keeps copies of data across nodes.',
          '## 2. Simple Explanation (Beginner Level)',
          'Think of keeping backup notebooks so work continues if one is lost.',
          '## 3. Detailed Technical Explanation',
          'Leader-follower replication ships WAL entries asynchronously or synchronously.',
          '## 4. Why the Concept Exists and How It Works',
          '```text',
          'Client -> Leader -> Follower A',
          '```',
          '## 5. Practical Examples and Demonstrations',
          'Example: 3-node PostgreSQL streaming cluster.',
          '## 6. Step-by-Step Breakdowns',
          '```ts',
          'function hashRing(key: string) {',
        ].join('\n');
      }

      assert.match(options.prompt, /7\. Comparisons with Related Concepts/);
      assert.match(options.prompt, /10\. Important Revision Points/);
      return [
        '  return key.length % 360;',
        '}',
        '```',
        'Notice how hashing maps keys deterministically.',
        '## 7. Comparisons with Related Concepts',
        'Consistent hashing minimizes key movement compared to modulo-N sharding.',
        '## 8. Exam-Style Questions (Easy, Intermediate, and Advanced)',
        '1. Design a 3-replica quorum with N=3, W=2, R=2.',
        '## 9. Common Mistakes and Misconceptions',
        'Reading from lagging followers right after a write causes stale reads.',
        '## 10. Important Revision Points',
        '- Read-your-writes consistency requires pinning to leader after mutations.',
      ].join('\n');
    });

    const markdown = await generateSingleLessonMarkdown(
      course,
      lessons[0],
      {
        slicedMarkdown: '<!-- page 23 -->\n...\n<!-- page 24 -->\n...',
        pageMap,
        includedPages: [23, 24],
      },
      []
    );

    assert.equal(genCalls, 2);
    const check = inspectLessonCompleteness(markdown);
    assert.equal(check.isComplete, true);
    assert.equal(check.hasUnclosedCodeFence, false);
    assert.equal(check.missingSections.length, 0);
    assert.match(markdown, /## 1\. Concept Introduction/);
    assert.match(markdown, /## 10\. Important Revision Points/);
    assert.match(markdown, /return key\.length % 360;/);
  } finally {
    setGeminiExecutorForTest(null);
    setDbExecutorForTest(null);
    env.geminiKeyEncryptionSecret = prevSecret;
  }
});
