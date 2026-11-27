import type {
  ChatMessage,
  Course,
  CourseTopic,
  DayNumberingMode,
  DeliveryLog,
  DetectedTopic,
  GeminiApiKeyInfo,
  HealthStatus,
  Lesson,
  TelegramGroupVerification,
} from '../types/course';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '')
  .trim()
  .replace(/\/+$/, '');

function apiUrl(endpointPath: string): string {
  return `${API_BASE_URL}${endpointPath}`;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function requestJson<T>(
  endpointPath: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(apiUrl(endpointPath), init);
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const errMsg =
      (payload as { error?: string } | null)?.error ||
      `Request failed with HTTP ${response.status}`;
    throw new ApiError(errMsg, response.status);
  }

  return payload as T;
}

export const api = {
  getHealth(): Promise<HealthStatus> {
    return requestJson<HealthStatus>('/api/health');
  },

  listCourses(): Promise<{ courses: Course[] }> {
    return requestJson<{ courses: Course[] }>('/api/courses');
  },

  async uploadCourse(file: File, name?: string): Promise<{ course: Course }> {
    const form = new FormData();
    form.append('file', file);
    if (name && name.trim()) {
      form.append('name', name.trim());
    }
    return requestJson<{ course: Course }>('/api/courses/upload', {
      method: 'POST',
      body: form,
    });
  },

  getCourseDetail(courseId: string): Promise<{
    course: Course;
    lessons: Lesson[];
    deliveryLogs: DeliveryLog[];
  }> {
    return requestJson(`/api/courses/${encodeURIComponent(courseId)}`);
  },

  updateCourseConfig(
    courseId: string,
    payload: {
      name: string;
      start_page: number;
      end_page: number;
      total_days: number;
      daily_send_time: string;
      timezone: string;
      day_numbering_mode: DayNumberingMode;
      telegram_chat_id: string;
      telegram_group_name: string;
      topics: CourseTopic[];
    }
  ): Promise<{ course: Course }> {
    return requestJson<{ course: Course }>(
      `/api/courses/${encodeURIComponent(courseId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
  },

  detectTopics(courseId: string): Promise<{ topics: DetectedTopic[] }> {
    return requestJson<{ topics: DetectedTopic[] }>(
      `/api/courses/${encodeURIComponent(courseId)}/detect-topics`,
      { method: 'POST' }
    );
  },

  startCourse(
    courseId: string,
    options: { sendFirstDayImmediately: boolean; regenerateAll?: boolean }
  ): Promise<{ course: Course; generating: boolean }> {
    return requestJson<{ course: Course; generating: boolean }>(
      `/api/courses/${encodeURIComponent(courseId)}/start`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(options),
      }
    );
  },

  pauseCourse(courseId: string): Promise<{ course: Course }> {
    return requestJson<{ course: Course }>(
      `/api/courses/${encodeURIComponent(courseId)}/pause`,
      { method: 'POST' }
    );
  },

  resumeCourse(courseId: string): Promise<{ course: Course }> {
    return requestJson<{ course: Course }>(
      `/api/courses/${encodeURIComponent(courseId)}/resume`,
      { method: 'POST' }
    );
  },

  deleteCourse(courseId: string): Promise<{ deleted: boolean }> {
    return requestJson<{ deleted: boolean }>(
      `/api/courses/${encodeURIComponent(courseId)}`,
      { method: 'DELETE' }
    );
  },

  regenerateLesson(lessonId: string): Promise<{ lesson: Lesson }> {
    return requestJson<{ lesson: Lesson }>(
      `/api/lessons/${encodeURIComponent(lessonId)}/regenerate`,
      { method: 'POST' }
    );
  },

  getLessonContent(
    lessonId: string
  ): Promise<{ lesson: Lesson; markdown_content: string }> {
    return requestJson(
      `/api/lessons/${encodeURIComponent(lessonId)}/content`
    );
  },

  getLessonMarkdownUrl(lessonId: string): string {
    return apiUrl(`/api/lessons/${encodeURIComponent(lessonId)}/markdown`);
  },

  sendLessonNow(lessonId: string): Promise<{
    ok: boolean;
    lesson: Lesson;
    course: Course;
    deliveryLogs: DeliveryLog[];
  }> {
    return requestJson(`/api/lessons/${encodeURIComponent(lessonId)}/send-now`, {
      method: 'POST',
    });
  },

  sendDayNow(
    courseId: string,
    studyDay: number
  ): Promise<{
    course: Course;
    lessons: Lesson[];
    deliveryLogs: DeliveryLog[];
  }> {
    return requestJson(
      `/api/lessons/course/${encodeURIComponent(courseId)}/send-day/${studyDay}`,
      { method: 'POST' }
    );
  },

  verifyTelegramGroup(
    chatId: string
  ): Promise<{ verification: TelegramGroupVerification }> {
    return requestJson('/api/telegram/verify-group', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId }),
    });
  },

  listGeminiKeys(): Promise<{ keys: GeminiApiKeyInfo[]; model: string }> {
    return requestJson('/api/gemini-keys');
  },

  addGeminiKey(
    apiKey: string,
    label?: string
  ): Promise<{ key: GeminiApiKeyInfo; warning: string | null }> {
    return requestJson('/api/gemini-keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey, label }),
    });
  },

  testGeminiKey(
    id: string
  ): Promise<{ key: GeminiApiKeyInfo | null; warning: string | null }> {
    return requestJson(`/api/gemini-keys/${encodeURIComponent(id)}/test`, {
      method: 'POST',
    });
  },

  deleteGeminiKey(id: string): Promise<{ deleted: boolean }> {
    return requestJson(`/api/gemini-keys/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  sendAiChat(params: {
    message: string;
    history: Array<Pick<ChatMessage, 'role' | 'content'>>;
    courseId?: string | null;
  }): Promise<{ reply: string }> {
    return requestJson('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
  },
};
