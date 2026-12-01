import type { Course, DeliveryLog, Lesson } from '../types/course';

const OFFLINE_QUEUE_KEY = 'ctg-offline-reading-v1';
const OFFLINE_COURSES_KEY = 'ctg-offline-courses-v1';
const OFFLINE_DETAILS_PREFIX = 'ctg-offline-detail-v1:';
const OFFLINE_LESSON_MD_PREFIX = 'ctg-offline-md-v1:';

export interface OfflineLessonDelta {
  deltaSeconds: number;
  readProgress?: number;
  allowDecrease?: boolean;
  lastReadAt: string;
}

export interface OfflinePdfDelta {
  deltaSeconds: number;
  lastReadAt: string;
}

export interface OfflineReadingQueue {
  lessons: Record<string, OfflineLessonDelta>;
  pdfs: Record<string, OfflinePdfDelta>;
}

const EMPTY_QUEUE: OfflineReadingQueue = { lessons: {}, pdfs: {} };

export function readOfflineReadingQueue(): OfflineReadingQueue {
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return { lessons: {}, pdfs: {} };
    const parsed = JSON.parse(raw) as Partial<OfflineReadingQueue>;
    return {
      lessons: parsed.lessons && typeof parsed.lessons === 'object' ? { ...parsed.lessons } : {},
      pdfs: parsed.pdfs && typeof parsed.pdfs === 'object' ? { ...parsed.pdfs } : {},
    };
  } catch {
    return { lessons: {}, pdfs: {} };
  }
}

function writeOfflineReadingQueue(queue: OfflineReadingQueue): void {
  try {
    if (
      Object.keys(queue.lessons).length === 0 &&
      Object.keys(queue.pdfs).length === 0
    ) {
      window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
      return;
    }
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // Ignore storage quota errors
  }
}

export function setOfflineLessonQueueEntry(
  lessonId: string,
  entry: OfflineLessonDelta | null
): void {
  const q = readOfflineReadingQueue();
  if (!entry || (entry.deltaSeconds <= 0 && entry.readProgress === undefined)) {
    delete q.lessons[lessonId];
  } else {
    q.lessons[lessonId] = entry;
  }
  writeOfflineReadingQueue(q);
}

export function setOfflinePdfQueueEntry(
  courseId: string,
  entry: OfflinePdfDelta | null
): void {
  const q = readOfflineReadingQueue();
  if (!entry || entry.deltaSeconds <= 0) {
    delete q.pdfs[courseId];
  } else {
    q.pdfs[courseId] = entry;
  }
  writeOfflineReadingQueue(q);
}

export function clearAllOfflineReadingQueue(): void {
  writeOfflineReadingQueue(EMPTY_QUEUE);
}

export function cacheCoursesList(courses: Course[]): void {
  try {
    window.localStorage.setItem(OFFLINE_COURSES_KEY, JSON.stringify(courses));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCachedCoursesList(): Course[] | null {
  try {
    const raw = window.localStorage.getItem(OFFLINE_COURSES_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Course[]) : null;
  } catch {
    return null;
  }
}

export function cacheCourseDetailSnapshot(
  courseId: string,
  detail: { course: Course; lessons: Lesson[]; deliveryLogs: DeliveryLog[] }
): void {
  try {
    window.localStorage.setItem(
      `${OFFLINE_DETAILS_PREFIX}${courseId}`,
      JSON.stringify(detail)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCachedCourseDetailSnapshot(courseId: string): {
  course: Course;
  lessons: Lesson[];
  deliveryLogs: DeliveryLog[];
} | null {
  try {
    const raw = window.localStorage.getItem(`${OFFLINE_DETAILS_PREFIX}${courseId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      course?: Course;
      lessons?: Lesson[];
      deliveryLogs?: DeliveryLog[];
    };
    if (!parsed?.course || !Array.isArray(parsed.lessons)) return null;
    return {
      course: parsed.course,
      lessons: parsed.lessons,
      deliveryLogs: Array.isArray(parsed.deliveryLogs) ? parsed.deliveryLogs : [],
    };
  } catch {
    return null;
  }
}

export function cacheLessonMarkdownText(lessonId: string, markdown: string): void {
  try {
    window.localStorage.setItem(`${OFFLINE_LESSON_MD_PREFIX}${lessonId}`, markdown);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCachedLessonMarkdownText(lessonId: string): string | null {
  try {
    return window.localStorage.getItem(`${OFFLINE_LESSON_MD_PREFIX}${lessonId}`);
  } catch {
    return null;
  }
}

export function removeCachedLessonMarkdownText(lessonId: string): void {
  try {
    window.localStorage.removeItem(`${OFFLINE_LESSON_MD_PREFIX}${lessonId}`);
  } catch {
    // Ignore storage errors
  }
}

export function clearCachedCourseDetailSnapshot(courseId: string): void {
  try {
    window.localStorage.removeItem(`${OFFLINE_DETAILS_PREFIX}${courseId}`);
  } catch {
    // Ignore storage errors
  }
}

export function removeOfflineLessonEntries(lessonIds: string[]): void {
  if (lessonIds.length === 0) return;
  const q = readOfflineReadingQueue();
  let changed = false;
  for (const id of lessonIds) {
    if (id in q.lessons) {
      delete q.lessons[id];
      changed = true;
    }
  }
  if (changed) {
    writeOfflineReadingQueue(q);
  }
}
