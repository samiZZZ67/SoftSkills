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
}

type SortMode = 'most-time' | 'day-order';

export function ReadingTimePanel({
  course,
  lessons,
  onPreviewLesson,
  onOpenPdfPreview,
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <section className="reading-summary-grid" aria-label="Course reading summary">
        <div className="panel reading-stat-card">
          <div className="reading-stat-label">
            <Clock size={13} aria-hidden="true" />
            <span>Total Course Reading Time</span>
          </div>
          <div className="reading-stat-value mono">
            {formatHoursMinutes(summary.totalReadingSeconds)}
            {totalSubMinute && (
              <span className="reading-stat-sub">{totalSubMinute}</span>
            )}
          </div>
          <div className="reading-stat-meta">
            {hasPdf
              ? `Lessons: ${formatHoursMinutes(summary.lessonReadingSeconds)} · PDF: ${formatHoursMinutes(pdfSeconds)}`
              : 'Recorded across active Markdown lesson sessions'}
          </div>
        </div>

        <div className="panel reading-stat-card">
          <div className="reading-stat-label">
            <CheckCircle2 size={13} aria-hidden="true" />
            <span>Course Completion</span>
          </div>
          <div className="reading-stat-value mono">{summary.progressPercent}%</div>
          <div className="reading-stat-progress-wrap">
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
            <span className="reading-stat-meta">
              {summary.lessonsReadCount} of {summary.lessonsCount} lessons completed
            </span>
          </div>
        </div>

        <div className="panel reading-stat-card">
          <div className="reading-stat-label">
            <Award size={13} aria-hidden="true" />
            <span>Most Time Spent</span>
          </div>
          {isPdfMostSpent ? (
            <>
              <div className="reading-stat-value mono">
                {formatHoursMinutes(pdfSeconds)}
                {mostSpentSubMinute && (
                  <span className="reading-stat-sub">{mostSpentSubMinute}</span>
                )}
              </div>
              <div
                className="reading-stat-meta"
                style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              >
                <span className="mono" style={{ fontWeight: 600 }}>
                  PDF
                </span>{' '}
                · {course.original_filename}
              </div>
            </>
          ) : summary.mostSpentLesson ? (
            <>
              <div className="reading-stat-value mono">
                {formatHoursMinutes(summary.mostSpentLesson.reading_seconds)}
                {mostSpentSubMinute && (
                  <span className="reading-stat-sub">{mostSpentSubMinute}</span>
                )}
              </div>
              <div
                className="reading-stat-meta"
                style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              >
                <span className="mono" style={{ fontWeight: 600 }}>
                  D{summary.mostSpentLesson.study_day}
                </span>{' '}
                · {summary.mostSpentLesson.title}
              </div>
            </>
          ) : (
            <>
              <div className="reading-stat-value mono">0h 00m</div>
              <div className="reading-stat-meta">
                Open a Markdown lesson or PDF Preview to start tracking
              </div>
            </>
          )}
        </div>
      </section>

      <section className="panel" aria-labelledby="reading-breakdown-heading">
        <div className="panel-header">
          <div>
            <h2 id="reading-breakdown-heading" className="panel-title">
              Reading Time Breakdown ({entries.length})
            </h2>
            <p className="panel-subtitle">
              Time spent across Markdown lessons and Original PDF review (automatically pauses when inactive or hidden)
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

        {entries.length === 0 ? (
          <div className="empty-state" style={{ border: 0, padding: '1.5rem 1rem' }}>
            <h3 className="empty-state-title">No lessons generated yet</h3>
            <p className="empty-state-desc" style={{ marginBottom: 0 }}>
              Generate daily lessons first, then open any Markdown lesson to track reading time.
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table data-table--compact">
              <thead>
                <tr>
                  <th scope="col" style={{ width: '56px' }}>Source</th>
                  <th scope="col">Item</th>
                  <th scope="col" style={{ width: '130px' }}>Read Progress</th>
                  <th scope="col" style={{ width: '220px' }}>Time Spent</th>
                  <th scope="col" style={{ width: '150px' }}>Last Read</th>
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
                        <td className="mono" style={{ fontWeight: 600, fontSize: '0.8125rem' }}>
                          PDF
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                            <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--accent-primary)', fontWeight: 600 }}>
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
                                <FileText size={12} aria-hidden="true" style={{ color: 'var(--text-muted)' }} />
                              </button>
                            ) : (
                              <span style={{ fontSize: '0.8125rem', fontWeight: 500 }}>
                                Original PDF Review
                              </span>
                            )}
                            {isTopEntry && (
                              <span className="status-badge status-badge--info" style={{ fontSize: '0.68rem', padding: '0.05rem 0.4rem' }}>
                                Most spent
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            {course.total_pages} pages · Selected p.{course.start_page}-{course.end_page}
                          </div>
                        </td>
                        <td>
                          <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            Original PDF
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.4rem' }}>
                              <span className="mono" style={{ fontWeight: 600, fontSize: '0.8125rem' }}>
                                {formatHoursMinutes(secs)}
                                {subMinute && (
                                  <span style={{ color: 'var(--text-muted)', fontWeight: 400, marginLeft: '0.3rem', fontSize: '0.72rem' }}>
                                    ({subMinute})
                                  </span>
                                )}
                              </span>
                              {secs > 0 && (
                                <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                  {sharePct}% of course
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
                        <td style={{ fontSize: '0.75rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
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
                      <td className="mono" style={{ fontWeight: 600, fontSize: '0.8125rem' }}>
                        D{lesson.study_day}
                      </td>

                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--accent-primary)', fontWeight: 600 }}>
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
                              <Eye size={12} aria-hidden="true" style={{ color: 'var(--text-muted)' }} />
                            </button>
                          ) : (
                            <span style={{ fontSize: '0.8125rem', fontWeight: 500 }}>
                              {lesson.title}
                            </span>
                          )}
                          {isTopEntry && (
                            <span className="status-badge status-badge--info" style={{ fontSize: '0.68rem', padding: '0.05rem 0.4rem' }}>
                              Most spent
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          {lesson.course_topic_name}
                        </div>
                      </td>

                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <div className="progress-track" style={{ flex: 1 }}>
                            <div
                              className={`progress-fill ${
                                prog >= 100 ? 'progress-fill--complete' : ''
                              }`}
                              style={{ width: `${prog}%` }}
                            />
                          </div>
                          <span className="mono" style={{ fontSize: '0.72rem', minWidth: '2.2rem', textAlign: 'right' }}>
                            {prog}%
                          </span>
                        </div>
                      </td>

                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.4rem' }}>
                            <span className="mono" style={{ fontWeight: 600, fontSize: '0.8125rem' }}>
                              {formatHoursMinutes(secs)}
                              {subMinute && (
                                <span style={{ color: 'var(--text-muted)', fontWeight: 400, marginLeft: '0.3rem', fontSize: '0.72rem' }}>
                                  ({subMinute})
                                </span>
                              )}
                            </span>
                            {secs > 0 && (
                              <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                {sharePct}% of course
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

                      <td style={{ fontSize: '0.75rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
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
        )}
      </section>
    </div>
  );
}
