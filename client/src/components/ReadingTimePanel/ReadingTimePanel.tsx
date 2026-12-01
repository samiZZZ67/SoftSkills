import { useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  ListChecks,
  ListOrdered,
  Loader2,
  Trash2,
} from 'lucide-react';
import type { BusyLessonAction } from '../../hooks/useCourseWorkspace';
import type { Course, Lesson } from '../../types/course';
import {
  computeCourseReadingStats,
  formatHoursMinutes,
  formatSubMinuteHint,
} from '../../utils/readingTime';
import { formatEthiopianDateTime } from '../../utils/schedule';
import { ConfirmDialog } from '../ConfirmDialog/ConfirmDialog';

interface ReadingTimePanelProps {
  course: Course;
  lessons: Lesson[];
  busyLesson?: BusyLessonAction | null;
  isClearing?: boolean;
  onPreviewLesson: (lesson: Lesson) => void;
  onOpenPdfPreview?: () => void;
  onGoToLessons?: () => void;
  onClearPdfReading?: () => Promise<boolean>;
  onClearLessonReading?: (lesson: Lesson) => Promise<boolean>;
  onClearAllReading?: () => Promise<boolean>;
}

type SortMode = 'most-time' | 'day-order';

export function ReadingTimePanel({
  course,
  lessons,
  busyLesson = null,
  isClearing = false,
  onPreviewLesson,
  onOpenPdfPreview,
  onGoToLessons,
  onClearPdfReading,
  onClearLessonReading,
  onClearAllReading,
}: ReadingTimePanelProps) {
  const [sortMode, setSortMode] = useState<SortMode>('most-time');
  const [confirmTarget, setConfirmTarget] = useState<
    | { kind: 'pdf' }
    | { kind: 'lesson'; lesson: Lesson }
    | { kind: 'all' }
    | null
  >(null);
  const summary = computeCourseReadingStats(lessons, course);

  const hasPdf = course.source_type === 'pdf';
  const pdfSeconds = summary.pdfReadingSeconds;

  type BreakdownEntry =
    | { kind: 'pdf'; key: string; seconds: number }
    | { kind: 'lesson'; key: string; seconds: number; lesson: Lesson };

  const entries: BreakdownEntry[] = [
    ...(hasPdf
      ? [
          {
            kind: 'pdf' as const,
            key: `pdf::${course.id}`,
            seconds: pdfSeconds,
          },
        ]
      : []),
    ...lessons.map((lesson) => ({
      kind: 'lesson' as const,
      key: lesson.id,
      seconds: Math.max(0, lesson.reading_seconds || 0),
      lesson,
    })),
  ];

  const sortedEntries = [...entries].sort((a, b) => {
    if (sortMode === 'most-time') {
      const diff = b.seconds - a.seconds;
      if (diff !== 0) return diff;
      if (a.kind === 'lesson' && b.kind === 'lesson') {
        const progDiff =
          (b.lesson.read_progress || 0) - (a.lesson.read_progress || 0);
        if (progDiff !== 0) return progDiff;
      }
    }
    if (a.kind === 'pdf' && b.kind !== 'pdf') return -1;
    if (b.kind === 'pdf' && a.kind !== 'pdf') return 1;
    if (a.kind === 'lesson' && b.kind === 'lesson') {
      return (
        a.lesson.study_day - b.lesson.study_day ||
        a.lesson.filename.localeCompare(b.lesson.filename)
      );
    }
    return 0;
  });

  const maxEntrySeconds = entries.reduce(
    (max, item) => Math.max(max, item.seconds),
    0
  );
  const topLessonSeconds = summary.mostSpentLesson?.reading_seconds || 0;
  const isPdfMostSpent = hasPdf && pdfSeconds > 0 && pdfSeconds >= topLessonSeconds;
  const totalSubMinute = formatSubMinuteHint(summary.totalReadingSeconds);
  const mostSpentSeconds = isPdfMostSpent ? pdfSeconds : topLessonSeconds;
  const mostSpentSubMinute = formatSubMinuteHint(mostSpentSeconds);
  const hasAnyReadingActivity =
    summary.totalReadingSeconds > 0 ||
    lessons.some((l) => (l.read_progress || 0) > 0);
  const showActionCol = Boolean(onClearPdfReading || onClearLessonReading);

  async function handleConfirmClear() {
    if (!confirmTarget) return;
    if (confirmTarget.kind === 'pdf' && onClearPdfReading) {
      await onClearPdfReading();
    } else if (confirmTarget.kind === 'lesson' && onClearLessonReading) {
      await onClearLessonReading(confirmTarget.lesson);
    } else if (confirmTarget.kind === 'all' && onClearAllReading) {
      await onClearAllReading();
    }
    setConfirmTarget(null);
  }

  if (summary.totalReadingSeconds === 0 && lessons.length === 0) {
    return (
      <section className="panel" aria-label="Reading time">
        <div className="empty-state">
          <div className="empty-state-icon" aria-hidden="true">
            <Clock size={20} />
          </div>
          <h3 className="empty-state-title">No reading time</h3>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
            {onOpenPdfPreview && (
              <button
                type="button"
                className="btn btn-secondary btn-sm btn-icon"
                onClick={onOpenPdfPreview}
                aria-label="Open PDF preview"
                title="Open PDF preview"
              >
                <FileText size={15} aria-hidden="true" />
              </button>
            )}
            {onGoToLessons && (
              <button
                type="button"
                className="btn btn-secondary btn-sm btn-icon"
                onClick={onGoToLessons}
                aria-label="Open lessons"
                title="Open lessons"
              >
                <ListChecks size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="panel-stack">
      <section className="reading-summary-grid" aria-label="Reading summary">
        <div className="metric-card">
          <div className="metric-label">
            <Clock size={14} aria-hidden="true" />
            <span>Total</span>
          </div>
          <div className="metric-value">
            {summary.totalReadingSeconds > 0 ? (
              <span className="mono">
                {formatHoursMinutes(summary.totalReadingSeconds)}
              </span>
            ) : (
              <span style={{ color: 'var(--text-3)' }}>—</span>
            )}
            {totalSubMinute && (
              <span className="metric-sub" style={{ marginLeft: '8px', fontWeight: 400 }}>
                {totalSubMinute}
              </span>
            )}
          </div>
          {hasPdf && (
            <div className="metric-sub">
              MD: {summary.lessonReadingSeconds > 0 ? formatHoursMinutes(summary.lessonReadingSeconds) : '—'} · PDF: {pdfSeconds > 0 ? formatHoursMinutes(pdfSeconds) : '—'}
            </div>
          )}
        </div>

        <div className="metric-card">
          <div className="metric-label">
            <CheckCircle2 size={14} aria-hidden="true" />
            <span>Progress</span>
          </div>
          <div className="metric-value tabular">{summary.progressPercent}%</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div
              className="progress-track"
              role="progressbar"
              aria-label="Overall course reading progress"
              aria-valuenow={summary.progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`progress-fill ${
                  summary.progressPercent >= 100 ? 'progress-fill--complete' : ''
                }`}
                style={{ width: `${summary.progressPercent}%` }}
              />
            </div>
            <span className="metric-sub tabular">
              {summary.lessonsReadCount}/{summary.lessonsCount}
            </span>
          </div>
        </div>

        <div className="metric-card">
          <div className="metric-label">
            <Award size={14} aria-hidden="true" />
            <span>Top Item</span>
          </div>
          {isPdfMostSpent ? (
            <>
              <div className="metric-value mono">
                {formatHoursMinutes(pdfSeconds)}
                {mostSpentSubMinute && (
                  <span className="metric-sub" style={{ marginLeft: '8px', fontWeight: 400 }}>
                    {mostSpentSubMinute}
                  </span>
                )}
              </div>
              <div
                className="metric-sub"
                style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              >
                PDF · <span className="mono">{course.original_filename}</span>
              </div>
            </>
          ) : summary.mostSpentLesson ? (
            <>
              <div className="metric-value mono">
                {formatHoursMinutes(summary.mostSpentLesson.reading_seconds)}
                {mostSpentSubMinute && (
                  <span className="metric-sub" style={{ marginLeft: '8px', fontWeight: 400 }}>
                    {mostSpentSubMinute}
                  </span>
                )}
              </div>
              <div
                className="metric-sub"
                style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              >
                <span className="tabular" style={{ fontWeight: 600 }}>
                  D{summary.mostSpentLesson.study_day}
                </span>{' '}
                · {summary.mostSpentLesson.title}
              </div>
            </>
          ) : (
            <div className="metric-value" style={{ color: 'var(--text-3)' }}>
              —
            </div>
          )}
        </div>
      </section>

      <section className="panel" aria-labelledby="reading-breakdown-heading">
        <div className="panel-header" style={{ flexWrap: 'wrap' }}>
          <h2 id="reading-breakdown-heading" className="panel-title">
            Breakdown ({entries.length})
          </h2>

          {entries.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div className="segmented" role="group" aria-label="Sort reading breakdown">
                <button
                  type="button"
                  className={`segmented-btn ${
                    sortMode === 'most-time' ? 'segmented-btn--active' : ''
                  }`}
                  onClick={() => setSortMode('most-time')}
                  title="Most time spent"
                  aria-label="Sort by most time spent"
                >
                  <Clock size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={`segmented-btn ${
                    sortMode === 'day-order' ? 'segmented-btn--active' : ''
                  }`}
                  onClick={() => setSortMode('day-order')}
                  title="Course order"
                  aria-label="Sort by course order"
                >
                  <ListOrdered size={14} aria-hidden="true" />
                </button>
              </div>

              {onClearAllReading && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm btn-icon"
                  disabled={
                    !hasAnyReadingActivity || isClearing || busyLesson !== null
                  }
                  aria-busy={isClearing}
                  onClick={() => setConfirmTarget({ kind: 'all' })}
                  aria-label="Clear all course reading activity"
                  title="Clear all reading activity"
                >
                  {isClearing ? (
                    <Loader2 size={14} className="spin" aria-hidden="true" />
                  ) : (
                    <Trash2 size={14} aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="table-wrap">
          <table className="data-table data-table--compact">
            <thead>
              <tr>
                <th scope="col" style={{ width: '60px' }}>Source</th>
                <th scope="col">Item</th>
                <th scope="col" style={{ width: '132px' }}>Progress</th>
                <th scope="col" style={{ width: '200px' }}>Time</th>
                <th scope="col" style={{ width: '160px' }}>Last Read</th>
                {showActionCol && (
                  <th scope="col" style={{ width: '56px', textAlign: 'right' }}>
                    <span className="sr-only">Delete</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {sortedEntries.map((entry) => {
                const secs = entry.seconds;
                const subMinute = formatSubMinuteHint(secs);
                const sharePct =
                  summary.totalReadingSeconds > 0
                    ? Math.round((secs / summary.totalReadingSeconds) * 100)
                    : 0;
                const relativeWidth =
                  maxEntrySeconds > 0
                    ? Math.round((secs / maxEntrySeconds) * 100)
                    : 0;
                const isTopEntry = maxEntrySeconds > 0 && secs === maxEntrySeconds;

                if (entry.kind === 'pdf') {
                  return (
                    <tr key={entry.key}>
                      <td style={{ fontWeight: 600 }}>PDF</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span
                            className="mono"
                            style={{ fontSize: '12px', color: 'var(--accent-ink)', fontWeight: 600 }}
                          >
                            {course.original_filename}
                          </span>
                          {onOpenPdfPreview && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-xs btn-icon"
                              onClick={onOpenPdfPreview}
                              aria-label="Open PDF preview"
                              title="Open PDF"
                            >
                              <FileText size={13} aria-hidden="true" />
                            </button>
                          )}
                          {isTopEntry && (
                            <span className="status-chip status-chip--accent">
                              <span className="status-dot" aria-hidden="true" />
                              <span>Top</span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <span className="tabular" style={{ fontSize: '13px', color: 'var(--text-2)' }}>
                          p.{course.start_page}-{course.end_page}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px' }}>
                            {secs > 0 ? (
                              <span className="mono" style={{ fontWeight: 600, fontSize: '13px' }}>
                                {formatHoursMinutes(secs)}
                                {subMinute && (
                                  <span style={{ color: 'var(--text-2)', fontWeight: 400, marginLeft: '6px', fontSize: '12px' }}>
                                    ({subMinute})
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span style={{ color: 'var(--text-3)', fontSize: '13px' }}>—</span>
                            )}
                            {secs > 0 && (
                              <span className="tabular" style={{ fontSize: '12px', color: 'var(--text-2)' }}>
                                {sharePct}%
                              </span>
                            )}
                          </div>
                          <div className="progress-track" style={{ height: '4px' }}>
                            <div
                              className="progress-fill"
                              style={{ width: `${relativeWidth}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="mono" style={{ fontSize: '12px', color: 'var(--text-2)', whiteSpace: 'nowrap' }}>
                        {course.pdf_last_read_at
                          ? formatEthiopianDateTime(course.pdf_last_read_at)
                          : '—'}
                      </td>
                      {showActionCol && (
                        <td style={{ textAlign: 'right' }}>
                          {onClearPdfReading && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-xs btn-icon"
                              disabled={secs === 0 || isClearing || busyLesson !== null}
                              onClick={() => setConfirmTarget({ kind: 'pdf' })}
                              aria-label="Clear PDF reading activity"
                              title="Clear PDF reading activity"
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                }

                const { lesson } = entry;
                const prog = Math.min(100, Math.max(0, lesson.read_progress || 0));
                const canPreview = Boolean(
                  lesson.has_content || lesson.markdown_content
                );

                return (
                  <tr key={entry.key}>
                    <td className="tabular" style={{ fontWeight: 600 }}>
                      D{lesson.study_day}
                    </td>

                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span
                          className="mono"
                          style={{ fontSize: '12px', color: 'var(--accent-ink)', fontWeight: 600 }}
                        >
                          {lesson.filename}
                        </span>
                        {canPreview ? (
                          <button
                            type="button"
                            className="lesson-link-btn"
                            onClick={() => onPreviewLesson(lesson)}
                            title={lesson.title}
                          >
                            <span>{lesson.title}</span>
                            <Eye size={13} aria-hidden="true" style={{ color: 'var(--text-2)' }} />
                          </button>
                        ) : (
                          <span style={{ fontWeight: 500 }}>{lesson.title}</span>
                        )}
                        {isTopEntry && (
                          <span className="status-chip status-chip--accent">
                            <span className="status-dot" aria-hidden="true" />
                            <span>Top</span>
                          </span>
                        )}
                      </div>
                    </td>

                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <div className="progress-track" style={{ flex: 1 }}>
                          <div
                            className={`progress-fill ${
                              prog >= 100 ? 'progress-fill--complete' : ''
                            }`}
                            style={{ width: `${prog}%` }}
                          />
                        </div>
                        <span
                          className="tabular"
                          style={{
                            fontSize: '12px',
                            fontWeight: 600,
                            minWidth: '34px',
                            textAlign: 'right',
                            color: prog >= 100 ? 'var(--success-ink)' : 'var(--text-2)',
                          }}
                        >
                          {prog}%
                        </span>
                      </div>
                    </td>

                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px' }}>
                          {secs > 0 ? (
                            <span className="mono" style={{ fontWeight: 600, fontSize: '13px' }}>
                              {formatHoursMinutes(secs)}
                              {subMinute && (
                                <span style={{ color: 'var(--text-2)', fontWeight: 400, marginLeft: '6px', fontSize: '12px' }}>
                                  ({subMinute})
                                </span>
                              )}
                            </span>
                          ) : (
                            <span style={{ color: 'var(--text-3)', fontSize: '13px' }}>—</span>
                          )}
                          {secs > 0 && (
                            <span className="tabular" style={{ fontSize: '12px', color: 'var(--text-2)' }}>
                              {sharePct}%
                            </span>
                          )}
                        </div>
                        <div className="progress-track" style={{ height: '4px' }}>
                          <div
                            className="progress-fill"
                            style={{ width: `${relativeWidth}%` }}
                          />
                        </div>
                      </div>
                    </td>

                    <td className="mono" style={{ fontSize: '12px', color: 'var(--text-2)', whiteSpace: 'nowrap' }}>
                      {lesson.last_read_at
                        ? formatEthiopianDateTime(lesson.last_read_at)
                        : '—'}
                    </td>
                    {showActionCol && (
                      <td style={{ textAlign: 'right' }}>
                        {onClearLessonReading && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-xs btn-icon"
                            disabled={
                              (secs === 0 && prog === 0) ||
                              isClearing ||
                              busyLesson !== null
                            }
                            aria-busy={
                              busyLesson?.lessonId === lesson.id &&
                              busyLesson.action === 'clear-reading'
                            }
                            onClick={() =>
                              setConfirmTarget({ kind: 'lesson', lesson })
                            }
                            aria-label={`Clear reading activity for ${lesson.filename}`}
                            title={`Clear reading activity for ${lesson.filename}`}
                          >
                            {busyLesson?.lessonId === lesson.id &&
                            busyLesson.action === 'clear-reading' ? (
                              <Loader2 size={13} className="spin" aria-hidden="true" />
                            ) : (
                              <Trash2 size={13} aria-hidden="true" />
                            )}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmDialog
        isOpen={Boolean(confirmTarget)}
        titleId="clear-reading-dialog-title"
        descId="clear-reading-dialog-desc"
        title={
          confirmTarget?.kind === 'all'
            ? 'Clear all reading activity?'
            : confirmTarget?.kind === 'pdf'
              ? 'Clear PDF reading activity?'
              : 'Clear lesson reading activity?'
        }
        description={
          confirmTarget?.kind === 'all' ? (
            <p style={{ margin: 0 }}>
              Reset tracked PDF and lesson reading time and progress for{' '}
              <strong style={{ color: 'var(--text)' }}>{course.name}</strong>?
            </p>
          ) : confirmTarget?.kind === 'pdf' ? (
            <p style={{ margin: 0 }}>
              Reset tracked PDF reading time for{' '}
              <strong className="mono" style={{ color: 'var(--text)' }}>
                {course.original_filename}
              </strong>
              ?
            </p>
          ) : confirmTarget?.kind === 'lesson' ? (
            <p style={{ margin: 0 }}>
              Reset reading time and progress for{' '}
              <strong style={{ color: 'var(--text)' }}>
                D{confirmTarget.lesson.study_day} ·{' '}
                <span className="mono">{confirmTarget.lesson.filename}</span>
              </strong>
              ?
            </p>
          ) : null
        }
        confirmLabel="Clear"
        isBusy={
          confirmTarget?.kind === 'lesson'
            ? busyLesson?.action === 'clear-reading'
            : isClearing
        }
        onCancel={() => setConfirmTarget(null)}
        onConfirm={() => void handleConfirmClear()}
      />
    </div>
  );
}
