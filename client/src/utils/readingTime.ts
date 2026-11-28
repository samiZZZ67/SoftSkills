import type { Course, Lesson } from '../types/course';

export function formatHoursMinutes(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

export function formatLiveReadingClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
}

export function formatSubMinuteHint(totalSeconds: number): string | null {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  if (safe > 0 && safe < 60) {
    return `${safe}s`;
  }
  return null;
}

export interface CourseReadingSummary {
  progressPercent: number;
  lessonReadingSeconds: number;
  pdfReadingSeconds: number;
  totalReadingSeconds: number;
  lessonsCount: number;
  lessonsReadCount: number;
  mostSpentLesson: Lesson | null;
}

export function computeCourseReadingStats(
  lessons: Lesson[],
  fallbackCourse?: Course | null
): CourseReadingSummary {
  const pdfReadingSeconds = Math.max(
    0,
    Number(fallbackCourse?.pdf_reading_seconds || 0)
  );

  if (lessons.length === 0) {
    const totalFromCourse = Math.max(
      pdfReadingSeconds,
      Number(fallbackCourse?.total_reading_seconds || 0)
    );
    return {
      progressPercent: Math.min(100, Math.max(0, Number(fallbackCourse?.reading_progress || 0))),
      lessonReadingSeconds: Math.max(0, totalFromCourse - pdfReadingSeconds),
      pdfReadingSeconds,
      totalReadingSeconds: totalFromCourse,
      lessonsCount: Math.max(0, Number(fallbackCourse?.lessons_count || 0)),
      lessonsReadCount: Math.max(0, Number(fallbackCourse?.lessons_read_count || 0)),
      mostSpentLesson: null,
    };
  }

  let sumProgress = 0;
  let lessonReadingSeconds = 0;
  let lessonsReadCount = 0;
  let mostSpentLesson: Lesson | null = null;

  for (const lesson of lessons) {
    const prog = Math.min(100, Math.max(0, Number(lesson.read_progress || 0)));
    const secs = Math.max(0, Number(lesson.reading_seconds || 0));
    sumProgress += prog;
    lessonReadingSeconds += secs;
    if (prog >= 100) {
      lessonsReadCount += 1;
    }
    if (
      secs > 0 &&
      (!mostSpentLesson || secs > Number(mostSpentLesson.reading_seconds || 0))
    ) {
      mostSpentLesson = lesson;
    }
  }

  return {
    progressPercent: Math.min(
      100,
      Math.max(0, Math.round(sumProgress / lessons.length))
    ),
    lessonReadingSeconds,
    pdfReadingSeconds,
    totalReadingSeconds: lessonReadingSeconds + pdfReadingSeconds,
    lessonsCount: lessons.length,
    lessonsReadCount,
    mostSpentLesson,
  };
}
