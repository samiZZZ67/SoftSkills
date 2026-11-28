import { Router } from 'express';
import { regenerateSingleLesson } from '../ai/lessonGenerator.js';
import { getCourseById } from '../db/courseRepo.js';
import {
  getLessonById,
  listDeliveryLogs,
  listLessonsByCourse,
  recordLessonReadingActivity,
} from '../db/lessonRepo.js';
import {
  deliverLessonManually,
  deliverStudyDayNow,
  resendDeliveredLessonManually,
} from '../scheduler/deliveryScheduler.js';
import { getStorage } from '../storage/cloudinaryStorage.js';

export const lessonsRouter = Router();

lessonsRouter.get('/:id/content', async (req, res) => {
  const lesson = await getLessonById(req.params.id);
  if (!lesson) {
    res.status(404).json({ error: 'Lesson not found.' });
    return;
  }
  if (!lesson.has_content || !lesson.cloudinary_public_id) {
    res.json({ lesson, markdown_content: '' });
    return;
  }

  try {
    const markdown = await getStorage().fetchRawText({
      publicId: lesson.cloudinary_public_id,
      resourceType: 'raw',
    });
    res.json({ lesson, markdown_content: markdown });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(502).json({ error: `Failed to load lesson from storage: ${message}` });
  }
});

lessonsRouter.get('/:id/markdown', async (req, res) => {
  const lesson = await getLessonById(req.params.id);
  if (!lesson) {
    res.status(404).json({ error: 'Lesson not found.' });
    return;
  }
  if (!lesson.has_content || !lesson.cloudinary_public_id) {
    res.status(404).json({ error: 'Lesson Markdown file has not been generated yet.' });
    return;
  }

  try {
    const markdown = await getStorage().fetchRawText({
      publicId: lesson.cloudinary_public_id,
      resourceType: 'raw',
    });
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${lesson.filename}"`
    );
    res.send(markdown);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(502).json({ error: `Failed to download lesson: ${message}` });
  }
});

lessonsRouter.post('/:id/reading', async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  let readProgress: number | undefined;
  if (body.read_progress !== undefined && body.read_progress !== null) {
    const parsed = Number(body.read_progress);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
      res
        .status(400)
        .json({ error: 'read_progress must be a number between 0 and 100.' });
      return;
    }
    readProgress = parsed;
  }

  let deltaSeconds: number | undefined;
  if (body.delta_seconds !== undefined && body.delta_seconds !== null) {
    const parsed = Number(body.delta_seconds);
    if (!Number.isFinite(parsed) || parsed < 0) {
      res
        .status(400)
        .json({ error: 'delta_seconds must be a non-negative number.' });
      return;
    }
    deltaSeconds = parsed;
  }

  const updated = await recordLessonReadingActivity(req.params.id, {
    read_progress: readProgress,
    delta_seconds: deltaSeconds,
    allow_decrease: Boolean(body.allow_decrease),
  });
  if (!updated) {
    res.status(404).json({ error: 'Lesson not found.' });
    return;
  }

  const course = await getCourseById(updated.course_id);
  res.json({ lesson: updated, course });
});

lessonsRouter.post('/:id/regenerate', async (req, res) => {
  const lesson = await getLessonById(req.params.id);
  if (!lesson) {
    res.status(404).json({ error: 'Lesson not found.' });
    return;
  }

  try {
    const updated = await regenerateSingleLesson(lesson.id);
    res.json({ lesson: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

lessonsRouter.post('/:id/send-now', async (req, res) => {
  try {
    const result = await deliverLessonManually(req.params.id);
    const lesson = await getLessonById(req.params.id);
    const course = lesson ? await getCourseById(lesson.course_id) : null;
    const deliveryLogs = lesson
      ? await listDeliveryLogs(lesson.course_id, 100)
      : [];

    if (!result.ok) {
      res.status(502).json({
        error: result.error || 'Telegram delivery failed.',
        lesson,
        course,
        deliveryLogs,
      });
      return;
    }

    res.json({ ok: true, lesson, course, deliveryLogs });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: message });
  }
});

lessonsRouter.post('/:id/resend', async (req, res) => {
  try {
    const result = await resendDeliveredLessonManually(req.params.id);
    const lesson = await getLessonById(req.params.id);
    const course = lesson ? await getCourseById(lesson.course_id) : null;
    const deliveryLogs = lesson
      ? await listDeliveryLogs(lesson.course_id, 100)
      : [];

    if (!result.ok) {
      res.status(502).json({
        error: result.error || 'Telegram resend failed.',
        lesson,
        course,
        deliveryLogs,
      });
      return;
    }

    res.json({ ok: true, lesson, course, deliveryLogs });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = message.toLowerCase().includes('already in progress')
      ? 409
      : 400;
    res.status(status).json({ error: message });
  }
});

lessonsRouter.post('/course/:courseId/send-day/:studyDay', async (req, res) => {
  const courseId = req.params.courseId;
  const studyDay = Number(req.params.studyDay);
  if (!Number.isInteger(studyDay) || studyDay < 1) {
    res.status(400).json({ error: 'Invalid study day.' });
    return;
  }

  try {
    const result = await deliverStudyDayNow(
      courseId,
      studyDay,
      'manual_override'
    );
    const [course, lessons, deliveryLogs] = await Promise.all([
      getCourseById(courseId),
      listLessonsByCourse(courseId),
      listDeliveryLogs(courseId, 100),
    ]);

    if (result.failedCount > 0 && result.deliveredCount === 0) {
      res.status(502).json({
        error: result.errors.join('; ') || 'Telegram delivery failed.',
        result,
        course,
        lessons,
        deliveryLogs,
      });
      return;
    }

    res.json({ result, course, lessons, deliveryLogs });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: message });
  }
});
