import { CheckCircle2, Eye, ListChecks, Loader2, RefreshCw, Repeat, Send } from 'lucide-react';
import type { BusyLessonAction } from '../../hooks/useCourseWorkspace';
import type { DeliveryLog, Lesson } from '../../types/course';
import {
  formatHoursMinutes,
  formatSubMinuteHint,
} from '../../utils/readingTime';
import { LessonStatusBadge } from '../StatusBadge/StatusBadge';

interface LessonWorkspaceProps {
  lessons: Lesson[];
  deliveryLogs: DeliveryLog[];
  busyLesson: BusyLessonAction | null;
  isCourseGenerating: boolean;
  onPreview: (lesson: Lesson) => void;
  onRegenerate: (lesson: Lesson) => void;
  onSendNow: (lesson: Lesson) => void;
  onResend: (lesson: Lesson) => void;
}

export function LessonWorkspace({
  lessons,
  deliveryLogs,
  busyLesson,
  isCourseGenerating,
  onPreview,
  onRegenerate,
  onSendNow,
  onResend,
}: LessonWorkspaceProps) {
  if (lessons.length === 0) {
    return (
      <section className="panel" aria-label="Generated lessons">
        <div className="empty-state">
          <div className="empty-state-icon" aria-hidden="true">
            <ListChecks size={20} />
          </div>
          <h3 className="empty-state-title">No daily lessons yet</h3>
          <p className="empty-state-desc">
            Click <strong>Generate &amp; Start</strong> in the course header to build your daily Markdown lessons.
          </p>
        </div>
      </section>
    );
  }

  const sentCounts = new Map<string, number>();
  for (const log of deliveryLogs) {
    if (log.lesson_id && log.status === 'delivered') {
      sentCounts.set(log.lesson_id, (sentCounts.get(log.lesson_id) || 0) + 1);
    }
  }

  return (
    <section className="panel" aria-labelledby="lessons-table-heading">
      <div className="panel-header">
        <h2 id="lessons-table-heading" className="panel-title">
          Lessons ({lessons.length})
        </h2>
      </div>

      <div className="table-wrap">
        <table className="data-table data-table--compact">
          <thead>
            <tr>
              <th scope="col" style={{ width: '56px' }}>Day</th>
              <th scope="col">Lesson</th>
              <th scope="col" style={{ width: '150px' }}>Topic</th>
              <th scope="col" style={{ width: '132px' }}>Reading</th>
              <th scope="col" style={{ width: '128px' }}>Status</th>
              <th scope="col" style={{ width: '164px', textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {lessons.map((lesson) => {
              const isRowBusy = busyLesson?.lessonId === lesson.id;
              const isRegenerating =
                lesson.status === 'generating' ||
                (isRowBusy && busyLesson?.action === 'regenerate');
              const isSending =
                lesson.status === 'sending' ||
                (isRowBusy &&
                  (busyLesson?.action === 'send' || busyLesson?.action === 'resend'));
              const anyBusy = busyLesson !== null;
              const hasContent = Boolean(
                lesson.has_content || lesson.markdown_content
              );
              const canPreview = hasContent;
              const canSendFirst =
                !anyBusy &&
                !isCourseGenerating &&
                hasContent &&
                (lesson.status === 'ready' || lesson.status === 'failed');
              const canResend =
                !anyBusy &&
                !isCourseGenerating &&
                hasContent &&
                lesson.status === 'delivered';

              const pagesText =
                lesson.source_pages.length > 0
                  ? `p.${lesson.source_pages[0]}${
                      lesson.source_pages.length > 1
                        ? `-${lesson.source_pages[lesson.source_pages.length - 1]}`
                        : ''
                    }`
                  : '';

              const sentCount =
                sentCounts.get(lesson.id) || (lesson.status === 'delivered' ? 1 : 0);

              return (
                <tr key={lesson.id}>
                  <td className="tabular" style={{ fontWeight: 600 }}>
                    D{lesson.study_day}
                  </td>

                  <td style={{ maxWidth: '340px' }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
                      <span
                        className="mono"
                        style={{
                          fontSize: '12px',
                          color: 'var(--accent-ink)',
                          fontWeight: 600,
                        }}
                      >
                        {lesson.filename}
                      </span>
                      {canPreview ? (
                        <button
                          type="button"
                          className="lesson-link-btn"
                          onClick={() => onPreview(lesson)}
                          title={lesson.title}
                        >
                          <span
                            style={{
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              maxWidth: '240px',
                            }}
                          >
                            {lesson.title}
                          </span>
                        </button>
                      ) : (
                        <span style={{ fontWeight: 500 }}>{lesson.title}</span>
                      )}
                      {pagesText && (
                        <span
                          className="tabular"
                          style={{ fontSize: '12px', color: 'var(--text-2)' }}
                        >
                          {pagesText}
                        </span>
                      )}
                    </div>
                    {lesson.last_error && (
                      <div className="field-error" role="alert">
                        {lesson.last_error}
                      </div>
                    )}
                  </td>

                  <td style={{ fontSize: '13px', color: 'var(--text-2)' }}>
                    <span style={{ color: 'var(--text)' }}>{lesson.course_topic_name}</span>
                    {lesson.message_thread_id ? (
                      <span className="mono" style={{ fontSize: '12px', marginLeft: '6px' }}>
                        #{lesson.message_thread_id}
                      </span>
                    ) : null}
                  </td>

                  <td>
                    {(() => {
                      const prog = Math.min(100, Math.max(0, lesson.read_progress || 0));
                      const secs = Math.max(0, lesson.reading_seconds || 0);
                      const subHint = formatSubMinuteHint(secs);
                      return (
                        <div className="lesson-reading-cell">
                          <div className="lesson-reading-row">
                            {secs > 0 ? (
                              <>
                                <span className="mono" style={{ fontSize: '13px', fontWeight: 600 }}>
                                  {formatHoursMinutes(secs)}
                                </span>
                                {subHint ? (
                                  <span style={{ fontSize: '12px', color: 'var(--text-2)' }}>
                                    ({subHint})
                                  </span>
                                ) : null}
                              </>
                            ) : (
                              <span style={{ fontSize: '13px', color: 'var(--text-3)' }}>
                                Not read
                              </span>
                            )}
                          </div>
                          <div className="lesson-reading-row">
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
                                color: prog >= 100 ? 'var(--success-ink)' : 'var(--text-2)',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '2px',
                                minWidth: '34px',
                                justifyContent: 'flex-end',
                              }}
                            >
                              {prog >= 100 && <CheckCircle2 size={11} aria-hidden="true" />}
                              <span>{prog}%</span>
                            </span>
                          </div>
                        </div>
                      );
                    })()}
                  </td>

                  <td
                    title={
                      lesson.delivered_at
                        ? `Last sent ${new Date(lesson.delivered_at).toLocaleString()}`
                        : undefined
                    }
                  >
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <LessonStatusBadge
                        status={lesson.status}
                        deliveryMode={lesson.delivery_mode}
                      />
                      {sentCount > 1 && (
                        <span
                          className="tabular"
                          style={{ fontSize: '12px', color: 'var(--text-2)', fontWeight: 600 }}
                          title={`Sent ${sentCount} times total`}
                        >
                          {sentCount}x
                        </span>
                      )}
                    </div>
                  </td>

                  <td>
                    <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end', alignItems: 'center' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs btn-icon"
                        disabled={!canPreview}
                        onClick={() => onPreview(lesson)}
                        title={`Preview ${lesson.filename}`}
                        aria-label={`Preview ${lesson.filename}`}
                      >
                        <Eye size={14} aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        className="btn btn-secondary btn-xs btn-icon"
                        disabled={anyBusy || isCourseGenerating || lesson.status === 'sending'}
                        aria-busy={isRegenerating}
                        onClick={() => onRegenerate(lesson)}
                        title={`Regenerate ${lesson.filename}`}
                        aria-label={`Regenerate ${lesson.filename}`}
                      >
                        {isRegenerating ? (
                          <Loader2 size={14} className="spin" aria-hidden="true" />
                        ) : (
                          <RefreshCw size={14} aria-hidden="true" />
                        )}
                      </button>

                      {lesson.status === 'delivered' ||
                      (isRowBusy && busyLesson?.action === 'resend') ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-xs"
                          disabled={!canResend || isSending}
                          aria-busy={isSending}
                          onClick={() => onResend(lesson)}
                          title={`Manually resend ${lesson.filename} to Telegram`}
                          aria-label={`Resend ${lesson.filename}`}
                        >
                          {isSending ? (
                            <Loader2 size={13} className="spin" aria-hidden="true" />
                          ) : (
                            <Repeat size={13} aria-hidden="true" />
                          )}
                          <span>{isSending ? 'Sending...' : 'Resend'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary btn-xs"
                          disabled={!canSendFirst}
                          aria-busy={isSending}
                          onClick={() => onSendNow(lesson)}
                          title={`Send ${lesson.filename} to Telegram now`}
                          aria-label={`Send ${lesson.filename} now`}
                        >
                          {isSending ? (
                            <Loader2 size={13} className="spin" aria-hidden="true" />
                          ) : (
                            <Send size={13} aria-hidden="true" />
                          )}
                          <span>
                            {isSending ? 'Sending...' : lesson.status === 'failed' ? 'Retry' : 'Send'}
                          </span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
