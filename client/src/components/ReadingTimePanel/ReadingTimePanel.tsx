import { useState } from 'react';
import { Award, CheckCircle2, Clock, Eye, FileText } from 'lucide-react';
import type { Course, Lesson } from '../../types/course';
import {
  computeCourseReadingStats,
  formatHoursMinutes,
  formatSubMinuteHint,
} from '../../utils/readingTime';

interface ReadingTimePanelProps {
  course: Course;
  lessons: Lesson[];
  onPreviewLesson: (lesson: Lesson) => void;
  onOpenPdfPreview?: () => void;
  onGoToLessons?: () => void;
}

type SortMode = 'most-time' | 'day-order';

export function ReadingTimePanel({
  course,
  lessons,
  onPreviewLesson,
  onOpenPdfPreview,
  onGoToLessons,
}: ReadingTimePanelProps) {
  const [sortMode, setSortMode] = useState<SortMode>('most-time');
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

  // Clean empty state when neither PDF nor Markdown reading has happened yet
  if (summary.totalReadingSeconds === 0 && lessons.length === 0) {
    return (
      <section className="panel" aria-label="Reading time summary">
        <div className="empty-state">
          <div className="empty-state-icon" aria-hidden="true">
            <Clock size={20} />
          </div>
          <h3 className="empty-state-title">No reading time yet</h3>
          <p className="empty-state-desc">
            It appears after the first lesson is marked read or you review pages in PDF Preview.
          </p>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
            {onOpenPdfPreview && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onOpenPdfPreview}
              >
                <FileText size={14} aria-hidden="true" />
                <span>Open PDF Preview</span>
              </button>
            )}
            {onGoToLessons && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onGoToLessons}
              >
                <span>View Lessons</span>
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="panel-stack">
      <section className="reading-summary-grid" aria-label="Course reading summary">
        <div className="metric-card">
          <div className="metric-label">
            <Clock size={14} aria-hidden="true" />
            <span>Total Reading Time</span>
          </div>
          <div className="metric-value">
            {summary.totalReadingSeconds > 0 ? (
              <span className="mono">
                {formatHoursMinutes(summary.totalReadingSeconds)}
              </span>
            ) : (
              <span>No time logged</span>
            )}
            {totalSubMinute && (
              <span className="metric-sub" style={{ marginLeft: '8px', fontWeight: 400 }}>
                {totalSubMinute}
              </span>
            )}
          </div>
          <div className="metric-sub">
            {hasPdf
              ? `Lessons: ${summary.lessonReadingSeconds > 0 ? formatHoursMinutes(summary.lessonReadingSeconds) : '—'} · PDF: ${pdfSeconds > 0 ? formatHoursMinutes(pdfSeconds) : '—'}`
              : 'Tracked automatically during active reading sessions'}
          </div>
        </div>

        <div className="metric-card">
          <div className="metric-label">
            <CheckCircle2 size={14} aria-hidden="true" />
            <span>Course Completion</span>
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
            <span className="metric-sub">
              {summary.lessonsReadCount} of {summary.lessonsCount} lessons completed
            </span>
          </div>
        </div>

        <div className="metric-card">
          <div className="metric-label">
            <Award size={14} aria-hidden="true" />
            <span>Most Time Spent</span>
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
            <>
              <div className="metric-value" style={{ fontSize: '16px', color: 'var(--text-2)' }}>
                Not started yet
              </div>
              <div className="metric-sub">
                Open any Markdown lesson or PDF Preview to begin tracking.
              </div>
            </>
          )}
        </div>
      </section>

      {summary.totalReadingSeconds === 0 && (
        <div className="card empty-state" style={{ padding: '24px' }}>
          <div className="empty-state-icon" aria-hidden="true">
            <Clock size={18} />
          </div>
          <h3 className="empty-state-title">No reading time yet</h3>
          <p className="empty-state-desc">
            It appears after the first lesson is marked read or you review pages in PDF Preview.
          </p>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
            {onGoToLessons && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onGoToLessons}
              >
                <span>Open Lessons</span>
              </button>
            )}
            {onOpenPdfPreview && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onOpenPdfPreview}
              >
                <FileText size={14} aria-hidden="true" />
                <span>Open PDF Preview</span>
              </button>
            )}
          </div>
        </div>
      )}

      <section className="panel" aria-labelledby="reading-breakdown-heading">
        <div className="panel-header" style={{ flexWrap: 'wrap' }}>
          <div style={{ minWidth: 0 }}>
            <h2 id="reading-breakdown-heading" className="panel-title">
              Reading Time Breakdown ({entries.length})
            </h2>
            <p className="panel-subtitle">
              Pauses automatically when inactive or when the tab loses focus.
            </p>
          </div>

          {entries.length > 0 && (
            <div className="segmented" role="group" aria-label="Sort reading breakdown">
              <button
                type="button"
                className={`segmented-btn ${
                  sortMode === 'most-time' ? 'segmented-btn--active' : ''
                }`}
                onClick={() => setSortMode('most-time')}
              >
                Most Time Spent
              </button>
              <button
                type="button"
                className={`segmented-btn ${
                  sortMode === 'day-order' ? 'segmented-btn--active' : ''
                }`}
                onClick={() => setSortMode('day-order')}
              >
                Course Order
              </button>
            </div>
          )}
        </div>

        <div className="table-wrap">
          <table className="data-table data-table--compact">
            <thead>
              <tr>
                <th scope="col" style={{ width: '64px' }}>Source</th>
                <th scope="col">Item</th>
                <th scope="col" style={{ width: '132px' }}>Progress</th>
                <th scope="col" style={{ width: '210px' }}>Time Spent</th>
                <th scope="col" style={{ width: '160px' }}>Last Read</th>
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
                          {onOpenPdfPreview ? (
                            <button
                              type="button"
                              className="lesson-link-btn"
                              onClick={onOpenPdfPreview}
                              title="Open Original PDF Preview"
                            >
                              <span>Original PDF Review</span>
                              <FileText size={13} aria-hidden="true" style={{ color: 'var(--text-2)' }} />
                            </button>
                          ) : (
                            <span style={{ fontWeight: 500 }}>Original PDF Review</span>
                          )}
                          {isTopEntry && (
                            <span className="status-chip status-chip--accent">
                              <span className="status-dot" aria-hidden="true" />
                              <span>Most spent</span>
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--text-2)' }}>
                          {course.total_pages} pages · Selected p.{course.start_page}-{course.end_page}
                        </div>
                      </td>
                      <td>
                        <span style={{ fontSize: '13px', color: 'var(--text-2)' }}>
                          Original PDF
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
                          ? new Date(course.pdf_last_read_at).toLocaleString()
                          : '—'}
                      </td>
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
                            title={`Open ${lesson.title}`}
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
                            <span>Most spent</span>
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-2)' }}>
                        {lesson.course_topic_name}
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
                        ? new Date(lesson.last_read_at).toLocaleString()
                        : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
