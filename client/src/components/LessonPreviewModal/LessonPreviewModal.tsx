import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Maximize2,
  Minimize2,
  Pause,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api } from '../../api/client';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import type { Lesson } from '../../types/course';
import {
  cacheLessonMarkdownText,
  loadCachedLessonMarkdownText,
} from '../../utils/offlineReadingQueue';
import { formatLiveReadingClock } from '../../utils/readingTime';
import { ConfirmDialog } from '../ConfirmDialog/ConfirmDialog';

const IDLE_TIMEOUT_MS = 60_000;
const AUTO_FLUSH_INTERVAL_MS = 10_000;
const SHORT_LESSON_COMPLETE_MS = 2_000;

interface LessonPreviewModalProps {
  lesson: Lesson | null;
  lessons?: Lesson[];
  isClearingReading?: boolean;
  onSelectLesson?: (lesson: Lesson) => void;
  onRecordReading?: (
    lessonId: string,
    update: {
      readProgress?: number;
      deltaSeconds?: number;
      allowDecrease?: boolean;
    }
  ) => void;
  onFlushReading?: (lessonId: string, useKeepalive?: boolean) => void;
  onClearLessonReading?: (lesson: Lesson) => Promise<boolean>;
  onClose: () => void;
}

export function LessonPreviewModal({
  lesson,
  lessons = [],
  isClearingReading = false,
  onSelectLesson,
  onRecordReading,
  onFlushReading,
  onClearLessonReading,
  onClose,
}: LessonPreviewModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const [content, setContent] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isConfirmClearOpen, setIsConfirmClearOpen] = useState(false);

  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document !== 'undefined'
      ? document.visibilityState === 'visible'
      : true
  );
  const [isIdle, setIsIdle] = useState(false);

  const onRecordReadingRef = useRef(onRecordReading);
  onRecordReadingRef.current = onRecordReading;
  const onFlushReadingRef = useRef(onFlushReading);
  onFlushReadingRef.current = onFlushReading;

  const bestProgressRef = useRef<number>(0);
  const activeLessonIdRef = useRef<string | null>(null);
  const shortLessonViewedMsRef = useRef<number>(0);
  const isShortLessonRef = useRef<boolean>(false);

  useDialogFocus(
    Boolean(lesson),
    dialogRef,
    closeBtnRef,
    onClose,
    !isConfirmClearOpen
  );

  const loadContent = useCallback(async (lessonId: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await api.getLessonContent(lessonId);
      const md = res.markdown_content || '';
      if (md) {
        cacheLessonMarkdownText(lessonId, md);
      }
      setContent(md);
    } catch (err) {
      const cachedMd = loadCachedLessonMarkdownText(lessonId);
      if (cachedMd !== null) {
        setContent(cachedMd);
        setError(null);
      } else {
        setError(
          err instanceof Error ? err.message : 'Failed to load lesson content.'
        );
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  const lessonId = lesson?.id ?? null;
  const inlineMarkdown = lesson?.markdown_content;

  useEffect(() => {
    if (!lessonId) {
      setContent('');
      setError(null);
      setIsExpanded(false);
      activeLessonIdRef.current = null;
      return;
    }

    activeLessonIdRef.current = lessonId;
    bestProgressRef.current = lesson?.read_progress || 0;
    shortLessonViewedMsRef.current = 0;
    isShortLessonRef.current = false;
    setIsIdle(false);

    if (bodyRef.current) {
      bodyRef.current.scrollTop = 0;
    }

    if (inlineMarkdown) {
      cacheLessonMarkdownText(lessonId, inlineMarkdown);
      setContent(inlineMarkdown);
      setIsLoading(false);
      setError(null);
    } else {
      const cachedMd = loadCachedLessonMarkdownText(lessonId);
      if (cachedMd !== null) {
        setContent(cachedMd);
        setIsLoading(false);
        setError(null);
      } else {
        setContent('');
        void loadContent(lessonId);
      }
    }

    return () => {
      void onFlushReadingRef.current?.(lessonId, false);
    };
  }, [lessonId, inlineMarkdown, loadContent]);

  // Keep bestProgressRef synced with manual mark/reset changes
  useEffect(() => {
    if (lesson) {
      bestProgressRef.current = lesson.read_progress || 0;
    }
  }, [lesson?.id, lesson?.read_progress]);

  const emitProgress = useCallback(
    (targetLessonId: string, pct: number, allowDecrease: boolean = false) => {
      const clamped = Math.min(100, Math.max(0, Math.round(pct)));
      if (!allowDecrease && clamped <= bestProgressRef.current) return;
      bestProgressRef.current = clamped;
      onRecordReadingRef.current?.(targetLessonId, {
        readProgress: clamped,
        allowDecrease,
      });
    },
    []
  );

  const measureScrollProgress = useCallback(() => {
    const targetId = activeLessonIdRef.current;
    const container = bodyRef.current;
    if (!targetId || !container || isLoading || error || !content) return;

    const { scrollTop, clientHeight, scrollHeight } = container;
    if (scrollHeight <= 0 || clientHeight <= 0) return;

    if (scrollHeight <= clientHeight + 24) {
      isShortLessonRef.current = true;
      if (bestProgressRef.current < 25) {
        emitProgress(targetId, 25);
      }
      return;
    }

    isShortLessonRef.current = false;
    const ratio = (scrollTop + clientHeight) / scrollHeight;
    let pct = Math.min(100, Math.max(1, Math.round(ratio * 100)));
    if (scrollTop + clientHeight >= scrollHeight - 24 || pct >= 94) {
      pct = 100;
    }
    emitProgress(targetId, pct);
  }, [content, emitProgress, error, isLoading]);

  // Measure initial visible fraction once content renders
  useEffect(() => {
    if (!lessonId || isLoading || error || !content) return;
    const rafId = requestAnimationFrame(() => {
      measureScrollProgress();
    });
    return () => cancelAnimationFrame(rafId);
  }, [lessonId, isLoading, error, content, isExpanded, measureScrollProgress]);

  // Track browser tab visibility & page unload
  useEffect(() => {
    if (!lessonId) return;

    const handleVisibility = () => {
      const visible = document.visibilityState === 'visible';
      setIsTabVisible(visible);
      if (!visible) {
        void onFlushReadingRef.current?.(lessonId, true);
      }
    };

    const handlePageHide = () => {
      void onFlushReadingRef.current?.(lessonId, true);
    };

    setIsTabVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [lessonId]);

  // Track user activity to detect lesson inactivity (idle pause)
  useEffect(() => {
    if (!lessonId || isLoading || error || !content) return;

    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    const resetIdle = () => {
      setIsIdle(false);
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        setIsIdle(true);
        void onFlushReadingRef.current?.(lessonId, false);
      }, IDLE_TIMEOUT_MS);
    };

    resetIdle();
    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'pointermove',
      'keydown',
      'wheel',
      'touchstart',
    ];
    for (const ev of events) {
      window.addEventListener(ev, resetIdle, { passive: true });
    }
    const bodyEl = bodyRef.current;
    bodyEl?.addEventListener('scroll', resetIdle, { passive: true });

    return () => {
      if (idleTimer) clearTimeout(idleTimer);
      for (const ev of events) {
        window.removeEventListener(ev, resetIdle);
      }
      bodyEl?.removeEventListener('scroll', resetIdle);
    };
  }, [lessonId, isLoading, error, content]);

  const isTrackingActive = Boolean(
    lessonId && !isLoading && !error && content && isTabVisible && !isIdle
  );

  // Active time ticker + periodic sync
  useEffect(() => {
    if (!lessonId || !isTrackingActive) return;

    let lastTickMs = Date.now();
    let fractionalMs = 0;

    const tickInterval = setInterval(() => {
      const now = Date.now();
      const deltaMs = Math.min(2000, Math.max(0, now - lastTickMs));
      lastTickMs = now;
      fractionalMs += deltaMs;

      if (isShortLessonRef.current && bestProgressRef.current < 100) {
        shortLessonViewedMsRef.current += deltaMs;
        if (shortLessonViewedMsRef.current >= SHORT_LESSON_COMPLETE_MS) {
          emitProgress(lessonId, 100);
        }
      }

      if (fractionalMs >= 1000) {
        const wholeSeconds = Math.floor(fractionalMs / 1000);
        fractionalMs -= wholeSeconds * 1000;
        if (wholeSeconds > 0) {
          onRecordReadingRef.current?.(lessonId, { deltaSeconds: wholeSeconds });
        }
      }
    }, 500);

    const flushInterval = setInterval(() => {
      void onFlushReadingRef.current?.(lessonId, false);
    }, AUTO_FLUSH_INTERVAL_MS);

    return () => {
      clearInterval(tickInterval);
      clearInterval(flushInterval);
      const remainingMs = Math.min(2000, Math.max(0, Date.now() - lastTickMs));
      fractionalMs += remainingMs;
      const wholeSeconds = Math.floor(fractionalMs / 1000);
      if (wholeSeconds > 0) {
        onRecordReadingRef.current?.(lessonId, { deltaSeconds: wholeSeconds });
      }
      void onFlushReadingRef.current?.(lessonId, false);
    };
  }, [lessonId, isTrackingActive, emitProgress]);

  if (!lesson) return null;

  const readableLessons = lessons.filter((l) =>
    Boolean(l.has_content || l.markdown_content)
  );
  const currentIdx = readableLessons.findIndex((l) => l.id === lesson.id);
  const prevLesson = currentIdx > 0 ? readableLessons[currentIdx - 1] : null;
  const nextLesson =
    currentIdx >= 0 && currentIdx < readableLessons.length - 1
      ? readableLessons[currentIdx + 1]
      : null;

  const liveProgress = Math.min(100, Math.max(0, lesson.read_progress || 0));
  const liveSeconds = Math.max(0, lesson.reading_seconds || 0);
  const isCompleted = liveProgress >= 100;

  return (
    <>
    <div
      className={`modal-backdrop ${isExpanded ? 'modal-backdrop--expanded' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="preview-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isConfirmClearOpen) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`modal-card ${
          isExpanded ? 'modal-card--fullscreen' : 'modal-card--wide'
        }`}
      >
        <div className="modal-header">
          <div style={{ minWidth: 0 }}>
            <h2 id="preview-modal-title" className="panel-title">
              Day {lesson.study_day}: {lesson.title}
            </h2>
            <p className="panel-subtitle mono">
              {lesson.filename} · {lesson.course_topic_name} (#
              {lesson.message_thread_id ?? 'unmapped'})
            </p>
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              flexShrink: 0,
              flexWrap: 'wrap',
              justifyContent: 'flex-end',
            }}
          >
            <span
              className={`status-chip mono ${
                isTrackingActive ? 'status-chip--success' : 'status-chip--warning'
              }`}
              title={
                isTrackingActive
                  ? 'Actively tracking reading time'
                  : 'Tracking paused while lesson is inactive or tab is hidden'
              }
            >
              {isTrackingActive ? (
                <Clock size={12} aria-hidden="true" />
              ) : (
                <Pause size={12} aria-hidden="true" />
              )}
              <span>
                {isTrackingActive ? 'Tracking' : 'Paused'} ·{' '}
                {formatLiveReadingClock(liveSeconds)}
              </span>
            </span>

            <button
              type="button"
              className="btn btn-xs btn-secondary"
              onClick={() => {
                if (isCompleted) {
                  emitProgress(lesson.id, 0, true);
                } else {
                  emitProgress(lesson.id, 100);
                }
                void onFlushReadingRef.current?.(lesson.id, false);
              }}
              title={isCompleted ? 'Reset read status' : 'Mark 100% read'}
            >
              <Check size={13} aria-hidden="true" />
              <span>{isCompleted ? '100%' : `${liveProgress}%`}</span>
            </button>

            {onClearLessonReading && (liveSeconds > 0 || liveProgress > 0) && (
              <button
                type="button"
                className="btn btn-secondary btn-xs btn-icon"
                disabled={isClearingReading}
                onClick={() => setIsConfirmClearOpen(true)}
                aria-label="Clear lesson reading activity"
                title="Clear reading activity"
              >
                <Trash2 size={13} aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              className="btn btn-secondary btn-xs btn-icon"
              aria-label={isExpanded ? 'Collapse reader' : 'Expand reader'}
              aria-pressed={isExpanded}
              title={isExpanded ? 'Collapse' : 'Expand'}
              onClick={() => setIsExpanded((v) => !v)}
            >
              {isExpanded ? (
                <Minimize2 size={14} aria-hidden="true" />
              ) : (
                <Maximize2 size={14} aria-hidden="true" />
              )}
            </button>
            <button
              ref={closeBtnRef}
              type="button"
              className="btn btn-secondary btn-xs btn-icon"
              aria-label="Close"
              title="Close"
              onClick={onClose}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="modal-progress-bar" aria-hidden="true">
          <div
            className={`modal-progress-fill ${
              isCompleted ? 'progress-fill--complete' : ''
            }`}
            style={{ width: `${liveProgress}%` }}
          />
        </div>

        <div
          ref={bodyRef}
          className="modal-body"
          onScroll={measureScrollProgress}
        >
          {isLoading ? (
            <div
              role="status"
              aria-busy="true"
              style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}
            >
              <div className="skeleton-block" style={{ height: '24px', width: '55%' }} />
              <div className="skeleton-block" style={{ height: '140px' }} />
              <div className="skeleton-block" style={{ height: '90px' }} />
            </div>
          ) : error ? (
            <div className="alert alert--error" role="alert">
              <span>{error}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void loadContent(lesson.id)}
              >
                <RefreshCw size={13} aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          ) : (
            <article className="markdown-body">
              <Markdown
                remarkPlugins={[remarkGfm]}
                components={{
                  table: ({ children, ...props }) => (
                    <div className="markdown-body-table-wrap">
                      <table {...props}>{children}</table>
                    </div>
                  ),
                }}
              >
                {content || '_Lesson content is empty._'}
              </Markdown>
            </article>
          )}
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {onSelectLesson && (prevLesson || nextLesson) && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm btn-icon"
                  disabled={!prevLesson}
                  onClick={() => prevLesson && onSelectLesson(prevLesson)}
                  aria-label={prevLesson ? `Previous: Day ${prevLesson.study_day}` : 'Previous lesson'}
                  title={prevLesson ? `Day ${prevLesson.study_day}` : 'Previous'}
                >
                  <ChevronLeft size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm btn-icon"
                  disabled={!nextLesson}
                  onClick={() => nextLesson && onSelectLesson(nextLesson)}
                  aria-label={nextLesson ? `Next: Day ${nextLesson.study_day}` : 'Next lesson'}
                  title={nextLesson ? `Day ${nextLesson.study_day}` : 'Next'}
                >
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              </>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <a
              className="btn btn-secondary btn-sm btn-icon"
              href={api.getLessonMarkdownUrl(lesson.id)}
              download={lesson.filename}
              aria-label={`Download ${lesson.filename}`}
              title="Download Markdown"
            >
              <Download size={15} aria-hidden="true" />
            </a>
            <button
              type="button"
              className="btn btn-secondary btn-sm btn-icon"
              onClick={onClose}
              aria-label="Close"
              title="Close"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>

    <ConfirmDialog
      isOpen={isConfirmClearOpen}
      titleId="clear-lesson-preview-reading-title"
      descId="clear-lesson-preview-reading-desc"
      title="Clear reading activity?"
      description={
        <p style={{ margin: 0 }}>
          Reset reading time and progress for{' '}
          <strong style={{ color: 'var(--text)' }}>
            D{lesson.study_day} ·{' '}
            <span className="mono">{lesson.filename}</span>
          </strong>
          ?
        </p>
      }
      confirmLabel="Clear"
      isBusy={isClearingReading}
      onCancel={() => setIsConfirmClearOpen(false)}
      onConfirm={() => {
        void onClearLessonReading?.(lesson).then((ok) => {
          if (ok) {
            bestProgressRef.current = 0;
            shortLessonViewedMsRef.current = 0;
          }
          setIsConfirmClearOpen(false);
        });
      }}
    />
    </>
  );
}
