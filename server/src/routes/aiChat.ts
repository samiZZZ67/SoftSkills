import { Router } from 'express';
import { chatWithAi, type ChatTurn } from '../ai/geminiClient.js';
import { getCourseById } from '../db/courseRepo.js';
import { sanitizeErrorMessage } from '../db/geminiKeyRepo.js';
import { listLessonsByCourse } from '../db/lessonRepo.js';

export const aiChatRouter = Router();

aiChatRouter.post('/chat', async (req, res) => {
  try {
    const body = (req.body || {}) as {
      message?: unknown;
      history?: unknown;
      courseId?: unknown;
    };

    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }

    const history: ChatTurn[] = Array.isArray(body.history)
      ? body.history
          .filter(
            (item): item is ChatTurn =>
              Boolean(item) &&
              typeof item === 'object' &&
              ((item as ChatTurn).role === 'user' ||
                (item as ChatTurn).role === 'assistant') &&
              typeof (item as ChatTurn).content === 'string'
          )
          .slice(-12)
      : [];

    let courseContext = '';
    if (typeof body.courseId === 'string' && body.courseId.trim()) {
      const courseId = body.courseId.trim();
      const [course, lessons] = await Promise.all([
        getCourseById(courseId),
        listLessonsByCourse(courseId),
      ]);
      if (course) {
        const topicsText =
          course.topics.length > 0
            ? course.topics
                .map(
                  (t) =>
                    `  - ${t.course_topic_name} (slug: ${t.topic_slug}, thread_id: ${
                      t.message_thread_id ?? 'unmapped'
                    })`
                )
                .join('\n')
            : '  (none mapped yet)';
        const lessonsText =
          lessons.length > 0
            ? lessons
                .slice(0, 30)
                .map(
                  (l) =>
                    `  - Day ${l.study_day}: ${l.filename} ("${l.title}", status: ${l.status})`
                )
                .join('\n')
            : '  (none generated yet)';

        courseContext = [
          `Course: ${course.name} (${course.original_filename}, ${course.source_type.toUpperCase()})`,
          `Pages: ${course.start_page}-${course.end_page} of ${course.total_pages}`,
          `Study Days: ${course.total_days} | Daily Time: ${course.daily_send_time} (${course.timezone})`,
          `Status: ${course.status}${
            course.next_due_day ? ` | Next due: Day ${course.next_due_day}` : ''
          }`,
          `Topics:\n${topicsText}`,
          `Lessons:\n${lessonsText}`,
        ].join('\n');
      }
    }

    const result = await chatWithAi({
      message,
      history,
      courseContext,
    });
    res.json(result);
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'AI chat request failed.';
    const safeMsg = sanitizeErrorMessage(rawMsg);
    const lower = safeMsg.toLowerCase();
    const statusCode =
      lower.includes('database') ||
      lower.includes('encryption_secret') ||
      lower.includes('connect')
        ? 503
        : 502;
    res.status(statusCode).json({ error: safeMsg });
  }
});
