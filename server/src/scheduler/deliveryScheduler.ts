import { tryWithAdvisoryLock } from '../db/connection.js';
import {
  getCourseById,
  listActiveCoursesDue,
  updateCourseConfig,
  type CourseWithTopics,
} from '../db/courseRepo.js';
import {
  claimLessonForDelivery,
  claimLessonForResend,
  findNextPendingStudyDay,
  getLessonById,
  listLessonsByCourse,
  listLessonsDueForRetry,
  markLessonDelivered,
  markLessonFailed,
  recordDeliveryLog,
  restoreLessonDeliveredState,
  type DeliveryMode,
  type LessonView,
} from '../db/lessonRepo.js';
import { getStorage } from '../storage/cloudinaryStorage.js';
import {
  assertValidTopicThreadId,
  sendLessonDocument,
  TelegramDeliveryError,
} from '../telegram/telegramClient.js';
import {
  computeNextDaySlotIso,
  computeRetryAtIso,
} from './scheduleMath.js';

const MAX_RETRIES = 5;
const SCHEDULER_ADVISORY_LOCK_ID = 8842019;

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let tickRunning = false;

export interface SchedulerTickSummary {
  processedAt: string;
  skippedDueToLock: boolean;
  dueCoursesChecked: number;
  retryLessonsChecked: number;
  deliveredCount: number;
  failedCount: number;
}

async function deliverSingleLesson(
  course: CourseWithTopics,
  lesson: LessonView,
  triggerType: DeliveryMode,
  allowResend: boolean = false
): Promise<{ ok: boolean; error?: string }> {
  const claimed = allowResend
    ? await claimLessonForResend(lesson.id)
    : await claimLessonForDelivery(lesson.id);
  if (!claimed) {
    const fresh = await getLessonById(lesson.id);
    if (fresh?.status === 'sending') {
      return {
        ok: false,
        error: `Lesson "${lesson.filename}" delivery is already in progress.`,
      };
    }
    if (!allowResend && fresh?.status === 'delivered') {
      return { ok: false, error: 'Lesson has already been delivered.' };
    }
    return {
      ok: false,
      error: `Lesson "${lesson.filename}" is currently ${fresh?.status || 'unavailable'}.`,
    };
  }

  let threadId: number;
  try {
    threadId = assertValidTopicThreadId(
      lesson.message_thread_id,
      `${lesson.course_topic_name} (${lesson.filename})`
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (allowResend) {
      await restoreLessonDeliveredState(lesson.id, `Resend failed: ${msg}`);
    } else {
      await markLessonFailed(lesson.id, {
        error_message: msg,
        next_retry_at: null,
      });
    }
    await recordDeliveryLog({
      course_id: course.id,
      lesson_id: lesson.id,
      study_day: lesson.study_day,
      filename: lesson.filename,
      telegram_chat_id: course.telegram_chat_id,
      message_thread_id: Number(lesson.message_thread_id || 0),
      trigger_type: triggerType,
      status: 'failed',
      error_message: msg,
    });
    return { ok: false, error: msg };
  }

  try {
    if (!lesson.cloudinary_public_id) {
      throw new Error(`Lesson ${lesson.filename} has no Cloudinary reference.`);
    }

    const markdownContent = await getStorage().fetchRawText({
      publicId: lesson.cloudinary_public_id,
      resourceType: 'raw',
    });

    const sent = await sendLessonDocument({
      chatId: course.telegram_chat_id,
      messageThreadId: threadId,
      filename: lesson.filename,
      markdownContent,
    });

    const deliveredAt = new Date().toISOString();
    await markLessonDelivered(lesson.id, {
      delivery_mode: triggerType,
      telegram_message_id: sent.messageId,
      delivered_at: deliveredAt,
    });

    await recordDeliveryLog({
      course_id: course.id,
      lesson_id: lesson.id,
      study_day: lesson.study_day,
      filename: lesson.filename,
      telegram_chat_id: course.telegram_chat_id,
      message_thread_id: threadId,
      trigger_type: triggerType,
      status: 'delivered',
      telegram_message_id: sent.messageId,
    });

    return { ok: true };
  } catch (err) {
    const isTgErr = err instanceof TelegramDeliveryError;
    const message = err instanceof Error ? err.message : String(err);

    if (allowResend) {
      await restoreLessonDeliveredState(lesson.id, `Resend failed: ${message}`);
    } else {
      const retryAfter = isTgErr ? err.retryAfterSeconds : null;
      const retryable = isTgErr ? err.retryable : true;
      const nextRetryAt =
        retryable && lesson.retry_count + 1 < MAX_RETRIES
          ? computeRetryAtIso(lesson.retry_count, retryAfter)
          : null;

      await markLessonFailed(lesson.id, {
        error_message: message,
        next_retry_at: nextRetryAt,
      });
    }

    await recordDeliveryLog({
      course_id: course.id,
      lesson_id: lesson.id,
      study_day: lesson.study_day,
      filename: lesson.filename,
      telegram_chat_id: course.telegram_chat_id,
      message_thread_id: threadId,
      trigger_type: triggerType,
      status: 'failed',
      error_message: message,
    });

    return { ok: false, error: message };
  }
}

async function advanceCourseScheduleIfDayComplete(
  course: CourseWithTopics,
  sentStudyDay: number,
  sentAt: Date
): Promise<void> {
  const lessons = await listLessonsByCourse(course.id);
  const remainingInDay = lessons.some(
    (l) => l.study_day === sentStudyDay && l.status !== 'delivered'
  );
  if (remainingInDay) {
    return;
  }

  const nextDueDay = await findNextPendingStudyDay(course.id);
  if (nextDueDay === null) {
    await updateCourseConfig(course.id, {
      status: 'completed',
      next_due_day: null,
      next_delivery_at: null,
      last_error: null,
    });
    return;
  }

  const shouldAdvanceSchedule =
    course.next_due_day === null ||
    sentStudyDay >= course.next_due_day ||
    nextDueDay > course.next_due_day;

  if (shouldAdvanceSchedule) {
    const nextDeliveryAt = computeNextDaySlotIso(
      course.daily_send_time,
      course.timezone,
      sentAt
    );
    await updateCourseConfig(course.id, {
      next_due_day: nextDueDay,
      next_delivery_at: nextDeliveryAt,
      last_error: null,
    });
  } else {
    await updateCourseConfig(course.id, {
      next_due_day: nextDueDay,
    });
  }
}

export async function deliverStudyDayNow(
  courseId: string,
  studyDay: number,
  triggerType: DeliveryMode = 'manual_override'
): Promise<{
  deliveredCount: number;
  failedCount: number;
  errors: string[];
}> {
  const course = await getCourseById(courseId);
  if (!course) {
    throw new Error('Course not found.');
  }
  const lessons = (await listLessonsByCourse(courseId)).filter(
    (l) => l.study_day === studyDay && l.status !== 'delivered'
  );
  if (lessons.length === 0) {
    throw new Error(`No undelivered lessons found for Study Day ${studyDay}.`);
  }

  let deliveredCount = 0;
  let failedCount = 0;
  const errors: string[] = [];

  for (const lesson of lessons) {
    if (lesson.status === 'planned' || lesson.status === 'generating') {
      failedCount += 1;
      errors.push(`${lesson.filename} is not generated yet.`);
      continue;
    }
    const result = await deliverSingleLesson(course, lesson, triggerType);
    if (result.ok) {
      deliveredCount += 1;
    } else {
      failedCount += 1;
      if (result.error) errors.push(`${lesson.filename}: ${result.error}`);
    }
  }

  const freshCourse = await getCourseById(courseId);
  if (freshCourse && deliveredCount > 0) {
    await advanceCourseScheduleIfDayComplete(freshCourse, studyDay, new Date());
  }

  return { deliveredCount, failedCount, errors };
}

export async function deliverLessonManually(
  lessonId: string
): Promise<{ ok: boolean; error?: string }> {
  const lesson = await getLessonById(lessonId);
  if (!lesson) {
    throw new Error('Lesson not found.');
  }
  if (lesson.status === 'sending') {
    throw new Error('Lesson delivery is already in progress.');
  }
  if (lesson.status === 'delivered') {
    throw new Error('Lesson was already delivered. Use Resend to deliver it again.');
  }
  if (!lesson.has_content || !lesson.cloudinary_public_id) {
    throw new Error('Lesson content has not been generated yet.');
  }

  const course = await getCourseById(lesson.course_id);
  if (!course) {
    throw new Error('Course not found.');
  }

  const triggerType: DeliveryMode =
    lesson.status === 'failed' ? 'retry' : 'manual_override';
  const result = await deliverSingleLesson(course, lesson, triggerType, false);

  if (result.ok) {
    const freshCourse = await getCourseById(course.id);
    if (freshCourse) {
      await advanceCourseScheduleIfDayComplete(
        freshCourse,
        lesson.study_day,
        new Date()
      );
    }
  }

  return result;
}

/**
 * Intentionally resends an already-delivered lesson to its mapped Telegram forum topic,
 * recording a separate `manual_resend` entry in delivery_logs without disturbing future pending days.
 */
export async function resendDeliveredLessonManually(
  lessonId: string
): Promise<{ ok: boolean; error?: string }> {
  const lesson = await getLessonById(lessonId);
  if (!lesson) {
    throw new Error('Lesson not found.');
  }
  if (lesson.status === 'sending') {
    throw new Error('Lesson delivery is already in progress.');
  }
  if (lesson.status !== 'delivered') {
    throw new Error('Only a previously delivered lesson can be resent.');
  }
  if (!lesson.has_content || !lesson.cloudinary_public_id) {
    throw new Error('Lesson content has not been generated yet.');
  }

  const course = await getCourseById(lesson.course_id);
  if (!course) {
    throw new Error('Course not found.');
  }

  return deliverSingleLesson(course, lesson, 'manual_resend', true);
}

export async function runSchedulerTick(): Promise<SchedulerTickSummary> {
  const processedAt = new Date().toISOString();
  if (tickRunning) {
    return {
      processedAt,
      skippedDueToLock: true,
      dueCoursesChecked: 0,
      retryLessonsChecked: 0,
      deliveredCount: 0,
      failedCount: 0,
    };
  }
  tickRunning = true;

  try {
    const lockAttempt = await tryWithAdvisoryLock(
      SCHEDULER_ADVISORY_LOCK_ID,
      async () => {
        const now = new Date();
        const nowIso = now.toISOString();

        let deliveredCount = 0;
        let failedCount = 0;

        const dueCourses = await listActiveCoursesDue(nowIso);
        for (const course of dueCourses) {
          if (course.next_due_day === null) continue;

          const dayLessons = (await listLessonsByCourse(course.id)).filter(
            (l) => l.study_day === course.next_due_day && l.status !== 'delivered'
          );

          if (dayLessons.length === 0) {
            await advanceCourseScheduleIfDayComplete(
              course,
              course.next_due_day,
              now
            );
            continue;
          }

          const readyNow = dayLessons.filter(
            (l) =>
              l.status === 'ready' ||
              (l.status === 'failed' &&
                l.retry_count < MAX_RETRIES &&
                (!l.next_retry_at || l.next_retry_at <= nowIso))
          );

          let anyDelivered = false;
          for (const lesson of readyNow) {
            const mode: DeliveryMode =
              lesson.status === 'failed' ? 'retry' : 'scheduled';
            const res = await deliverSingleLesson(course, lesson, mode);
            if (res.ok) {
              deliveredCount += 1;
              anyDelivered = true;
            } else {
              failedCount += 1;
            }
          }

          const freshCourse = await getCourseById(course.id);
          if (freshCourse && anyDelivered) {
            await advanceCourseScheduleIfDayComplete(
              freshCourse,
              course.next_due_day,
              new Date()
            );
          }
        }

        const retryLessons = await listLessonsDueForRetry(nowIso, MAX_RETRIES);
        for (const lesson of retryLessons) {
          const course = await getCourseById(lesson.course_id);
          if (!course || course.status !== 'active') continue;

          const res = await deliverSingleLesson(course, lesson, 'retry');
          if (res.ok) {
            deliveredCount += 1;
            const freshCourse = await getCourseById(course.id);
            if (freshCourse) {
              await advanceCourseScheduleIfDayComplete(
                freshCourse,
                lesson.study_day,
                new Date()
              );
            }
          } else {
            failedCount += 1;
          }
        }

        return {
          processedAt: nowIso,
          skippedDueToLock: false,
          dueCoursesChecked: dueCourses.length,
          retryLessonsChecked: retryLessons.length,
          deliveredCount,
          failedCount,
        };
      }
    );

    if (!lockAttempt.acquired || !lockAttempt.result) {
      return {
        processedAt,
        skippedDueToLock: true,
        dueCoursesChecked: 0,
        retryLessonsChecked: 0,
        deliveredCount: 0,
        failedCount: 0,
      };
    }

    return lockAttempt.result;
  } catch (err) {
    console.error('[scheduler] Tick error:', err);
    throw err;
  } finally {
    tickRunning = false;
  }
}

export function startScheduler(intervalMs: number = 30000): void {
  if (schedulerTimer) return;
  void runSchedulerTick().catch(() => {});
  schedulerTimer = setInterval(() => {
    void runSchedulerTick().catch(() => {});
  }, intervalMs);
}

export function stopScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
