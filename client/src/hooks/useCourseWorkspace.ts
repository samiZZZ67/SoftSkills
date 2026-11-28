import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import type { Course, DeliveryLog, Lesson } from '../types/course';

export interface BannerNotice {
  kind: 'success' | 'error' | 'info';
  message: string;
}

export type PendingCourseAction =
  | 'start'
  | 'rebuild'
  | 'pause'
  | 'resume'
  | 'schedule'
  | 'send-day'
  | 'delete'
  | null;

export interface BusyLessonAction {
  lessonId: string;
  action: 'regenerate' | 'send' | 'resend';
}

export function useCourseWorkspace() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [deliveryLogs, setDeliveryLogs] = useState<DeliveryLog[]>([]);

  const [isLoadingCourses, setIsLoadingCourses] = useState(true);
  const [busyLesson, setBusyLesson] = useState<BusyLessonAction | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingCourseAction>(null);
  const [banner, setBanner] = useState<BannerNotice | null>(null);

  const courseActionLockRef = useRef(false);
  const lessonLockRef = useRef(false);
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearBanner = useCallback(() => {
    if (bannerTimerRef.current) {
      clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
    setBanner(null);
  }, []);

  const notify = useCallback(
    (kind: BannerNotice['kind'], message: string) => {
      if (bannerTimerRef.current) {
        clearTimeout(bannerTimerRef.current);
        bannerTimerRef.current = null;
      }
      setBanner({ kind, message });
      if (kind !== 'error') {
        bannerTimerRef.current = setTimeout(() => {
          setBanner(null);
          bannerTimerRef.current = null;
        }, 4000);
      }
    },
    []
  );

  const refreshCourseDetail = useCallback(async (courseId: string) => {
    const detail = await api.getCourseDetail(courseId);
    setSelectedCourse(detail.course);
    setLessons(detail.lessons);
    setDeliveryLogs(detail.deliveryLogs);
    setCourses((prev) =>
      prev.map((c) => (c.id === detail.course.id ? detail.course : c))
    );
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const coursesRes = await api.listCourses();
        if (cancelled) return;
        setCourses(coursesRes.courses);
        if (coursesRes.courses.length > 0) {
          const firstId = coursesRes.courses[0].id;
          setSelectedCourseId(firstId);
          await refreshCourseDetail(firstId);
        }
      } catch (err) {
        if (!cancelled) {
          notify(
            'error',
            err instanceof Error ? err.message : 'Failed to load courses.'
          );
        }
      } finally {
        if (!cancelled) setIsLoadingCourses(false);
      }
    }
    void boot();
    return () => {
      cancelled = true;
      if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    };
  }, [notify, refreshCourseDetail]);

  useEffect(() => {
    if (!selectedCourse) return;
    if (
      selectedCourse.status !== 'generating' &&
      selectedCourse.status !== 'active'
    ) {
      return;
    }

    const intervalMs = selectedCourse.status === 'generating' ? 2500 : 12000;
    const timer = setInterval(() => {
      void refreshCourseDetail(selectedCourse.id).catch(() => {});
    }, intervalMs);

    return () => clearInterval(timer);
  }, [selectedCourse, refreshCourseDetail]);

  const selectCourse = useCallback(
    async (courseId: string) => {
      setSelectedCourseId(courseId);
      clearBanner();
      try {
        await refreshCourseDetail(courseId);
      } catch (err) {
        notify(
          'error',
          err instanceof Error ? err.message : 'Failed to load course.'
        );
      }
    },
    [clearBanner, notify, refreshCourseDetail]
  );

  const registerUploadedCourse = useCallback(
    (course: Course) => {
      setCourses((prev) => [course, ...prev]);
      setSelectedCourseId(course.id);
      setSelectedCourse(course);
      setLessons([]);
      setDeliveryLogs([]);
      notify(
        'success',
        `Uploaded "${course.original_filename}" (${course.total_pages} pages).`
      );
    },
    [notify]
  );

  const updateSelectedCourse = useCallback((updated: Course) => {
    setSelectedCourse(updated);
    setCourses((prev) =>
      prev.map((c) => (c.id === updated.id ? updated : c))
    );
  }, []);

  const startCourse = useCallback(
    async (sendFirstDayImmediately: boolean, regenerateAll?: boolean) => {
      if (!selectedCourse || courseActionLockRef.current) return false;
      courseActionLockRef.current = true;
      setPendingAction(regenerateAll ? 'rebuild' : 'start');

      try {
        const res = await api.startCourse(selectedCourse.id, {
          sendFirstDayImmediately,
          regenerateAll,
        });
        updateSelectedCourse(res.course);
        await refreshCourseDetail(selectedCourse.id);
        notify(
          'info',
          res.generating
            ? 'Generating daily lessons...'
            : 'Course schedule started.'
        );
        return true;
      } catch (err) {
        notify(
          'error',
          err instanceof Error ? err.message : 'Failed to start course.'
        );
        return false;
      } finally {
        courseActionLockRef.current = false;
        setPendingAction(null);
      }
    },
    [notify, refreshCourseDetail, selectedCourse, updateSelectedCourse]
  );

  const pauseCourse = useCallback(async () => {
    if (!selectedCourse || courseActionLockRef.current) return;
    courseActionLockRef.current = true;
    setPendingAction('pause');
    try {
      const { course } = await api.pauseCourse(selectedCourse.id);
      updateSelectedCourse(course);
      notify('info', 'Course paused.');
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Failed to pause course.'
      );
    } finally {
      courseActionLockRef.current = false;
      setPendingAction(null);
    }
  }, [notify, selectedCourse, updateSelectedCourse]);

  const resumeCourse = useCallback(async () => {
    if (!selectedCourse || courseActionLockRef.current) return;
    courseActionLockRef.current = true;
    setPendingAction('resume');
    try {
      const { course } = await api.resumeCourse(selectedCourse.id);
      updateSelectedCourse(course);
      notify('success', 'Course resumed.');
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Failed to resume course.'
      );
    } finally {
      courseActionLockRef.current = false;
      setPendingAction(null);
    }
  }, [notify, selectedCourse, updateSelectedCourse]);

  const sendDueDayNow = useCallback(
    async (studyDay: number) => {
      if (!selectedCourse || courseActionLockRef.current) return;
      courseActionLockRef.current = true;
      setPendingAction('send-day');
      try {
        const res = await api.sendDayNow(selectedCourse.id, studyDay);
        updateSelectedCourse(res.course);
        setLessons(res.lessons);
        setDeliveryLogs(res.deliveryLogs);
        notify('success', `Day ${studyDay} delivered to Telegram.`);
      } catch (err) {
        notify(
          'error',
          err instanceof Error ? err.message : 'Failed to deliver day.'
        );
        await refreshCourseDetail(selectedCourse.id).catch(() => {});
      } finally {
        courseActionLockRef.current = false;
        setPendingAction(null);
      }
    },
    [notify, refreshCourseDetail, selectedCourse, updateSelectedCourse]
  );

  const deleteSelectedCourse = useCallback(async () => {
    if (!selectedCourse || courseActionLockRef.current) return;
    if (
      !window.confirm(
        `Delete "${selectedCourse.name}" and all generated lesson files?`
      )
    ) {
      return;
    }
    courseActionLockRef.current = true;
    setPendingAction('delete');
    const deletedId = selectedCourse.id;
    try {
      await api.deleteCourse(deletedId);
      const remaining = courses.filter((c) => c.id !== deletedId);
      setCourses(remaining);
      if (remaining.length > 0) {
        setSelectedCourseId(remaining[0].id);
        await refreshCourseDetail(remaining[0].id);
      } else {
        setSelectedCourseId(null);
        setSelectedCourse(null);
        setLessons([]);
        setDeliveryLogs([]);
      }
      notify('info', 'Course deleted.');
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Failed to delete course.'
      );
    } finally {
      courseActionLockRef.current = false;
      setPendingAction(null);
    }
  }, [courses, notify, refreshCourseDetail, selectedCourse]);

  const regenerateLesson = useCallback(
    async (lesson: Lesson) => {
      if (lessonLockRef.current) return;
      if (
        lesson.status === 'delivered' &&
        !window.confirm(
          `${lesson.filename} was already delivered. Regenerate its content?`
        )
      ) {
        return;
      }
      lessonLockRef.current = true;
      setBusyLesson({ lessonId: lesson.id, action: 'regenerate' });
      try {
        const { lesson: updated } = await api.regenerateLesson(lesson.id);
        setLessons((prev) =>
          prev.map((l) => (l.id === updated.id ? updated : l))
        );
        notify('success', `Regenerated ${updated.filename}.`);
      } catch (err) {
        notify(
          'error',
          err instanceof Error ? err.message : 'Failed to regenerate lesson.'
        );
      } finally {
        lessonLockRef.current = false;
        setBusyLesson(null);
      }
    },
    [notify]
  );

  const sendLessonNow = useCallback(
    async (lesson: Lesson) => {
      if (lessonLockRef.current) return;
      lessonLockRef.current = true;
      setBusyLesson({ lessonId: lesson.id, action: 'send' });
      try {
        const res = await api.sendLessonNow(lesson.id);
        setLessons((prev) =>
          prev.map((l) => (l.id === res.lesson.id ? res.lesson : l))
        );
        setSelectedCourse(res.course);
        setDeliveryLogs(res.deliveryLogs);
        notify('success', `Delivered ${lesson.filename}.`);
      } catch (err) {
        notify(
          'error',
          err instanceof Error ? err.message : 'Failed to deliver lesson.'
        );
        if (selectedCourse) {
          await refreshCourseDetail(selectedCourse.id).catch(() => {});
        }
      } finally {
        lessonLockRef.current = false;
        setBusyLesson(null);
      }
    },
    [notify, refreshCourseDetail, selectedCourse]
  );

  const resendLesson = useCallback(
    async (lesson: Lesson) => {
      if (lessonLockRef.current) return;
      lessonLockRef.current = true;
      setBusyLesson({ lessonId: lesson.id, action: 'resend' });
      try {
        const res = await api.resendLesson(lesson.id);
        setLessons((prev) =>
          prev.map((l) => (l.id === res.lesson.id ? res.lesson : l))
        );
        setSelectedCourse(res.course);
        setDeliveryLogs(res.deliveryLogs);
        notify('success', `Resent ${lesson.filename} to Telegram.`);
      } catch (err) {
        notify(
          'error',
          err instanceof Error ? err.message : 'Failed to resend lesson.'
        );
        if (selectedCourse) {
          await refreshCourseDetail(selectedCourse.id).catch(() => {});
        }
      } finally {
        lessonLockRef.current = false;
        setBusyLesson(null);
      }
    },
    [notify, refreshCourseDetail, selectedCourse]
  );

  const overrideCourseSchedule = useCallback(
    async (payload: {
      next_delivery_date?: string;
      next_delivery_time?: string;
      daily_send_time?: string;
      timezone?: string;
      next_due_day?: number | null;
    }) => {
      if (!selectedCourse || courseActionLockRef.current) return false;
      courseActionLockRef.current = true;
      setPendingAction('schedule');
      try {
        const { course } = await api.overrideCourseSchedule(
          selectedCourse.id,
          payload
        );
        updateSelectedCourse(course);
        notify('success', 'Delivery schedule updated.');
        return true;
      } catch (err) {
        notify(
          'error',
          err instanceof Error ? err.message : 'Failed to update schedule.'
        );
        return false;
      } finally {
        courseActionLockRef.current = false;
        setPendingAction(null);
      }
    },
    [notify, selectedCourse, updateSelectedCourse]
  );

  return {
    courses,
    selectedCourseId,
    selectedCourse,
    lessons,
    deliveryLogs,
    isLoadingCourses,
    busyLesson,
    pendingAction,
    banner,
    clearBanner,
    notify,
    selectCourse,
    registerUploadedCourse,
    updateSelectedCourse,
    startCourse,
    pauseCourse,
    resumeCourse,
    sendDueDayNow,
    overrideCourseSchedule,
    deleteSelectedCourse,
    regenerateLesson,
    sendLessonNow,
    resendLesson,
    refreshCourseDetail,
  };
}
