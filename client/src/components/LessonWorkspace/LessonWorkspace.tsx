import { CheckCircle2, Eye, Loader2, RefreshCw, Repeat, Send } from 'lucide-react';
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
        <div className="empty-state" style={{ border: 0, padding: '1.5rem 1rem' }}>
          <h3 className="empty-state-title">No daily lessons yet</h3>
          <p className="empty-state-desc" style={{ marginBottom: 0 }}>
            Click <strong>Generate &amp; Start</strong> above to build lessons.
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
              <th scope="col" style={{ width: '52px' }}>Day</th>
              <th scope="col">Lesson</th>
              <th scope="col" style={{ width: '130px' }}>Topic</th>
              <th scope="col" style={{ width: '120px' }}>Reading</th>
              <th scope="col" style={{ width: '122px' }}>Status</th>
              <th scope="col" style={{ width: '156px', textAlign: 'right' }}>Actions</th>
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

              const sentCount = sentCounts.get(lesson.id) || (lesson.status === 'delivered' ? 1 : 0);

              return (
                <tr key={lesson.id}>
                  <td className="mono" style={{ fontWeight: 600, fontSize: '0.8125rem' }}>
                    D{lesson.study_day}
                  </td>

                  <td style={{ maxWidth: '340px' }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.45rem', flexWrap: 'wrap' }}>
                      <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--accent-primary)', fontWeight: 600 }}>
                        {lesson.filename}
                      </span>
                      {canPreview ? (
                        <button
                          type="button"
                          className="lesson-link-btn"
                          onClick={() => onPreview(lesson)}
                          title={lesson.title}
                        >
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '240px' }}>
                            {lesson.title}
                          </span>
                        </button>
                      ) : (
                        <span style={{ fontSize: '0.8125rem', fontWeight: 500 }}>
                          {lesson.title}
                        </span>
                      )}
                      {pagesText && (
                        <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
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

                  <td style={{ fontSize: '0.78rem' }}>
                    <span>{lesson.course_topic_name}</span>
                    {lesson.message_thread_id ? (
                      <span className="mono" style={{ color: 'var(--text-muted)', fontSize: '0.72rem', marginLeft: '0.25rem' }}>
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
                            <span className="mono" style={{ fontSize: '0.74rem', fontWeight: 600 }}>
                              {formatHoursMinutes(secs)}
                            </span>
                            {subHint ? (
                              <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                                ({subHint})
                              </span>
                            ) : null}
                          </div>
                          <div className="lesson-reading-row">
                            <div className="progress-track" style={{ flex: 1, height: '4px' }}>
                              <div
                                className={`progress-fill ${
                                  prog >= 100 ? 'progress-fill--complete' : ''
                                }`}
                                style={{ width: `${prog}%` }}
                              />
                            </div>
                            <span
                              className="mono"
                              style={{
                                fontSize: '0.68rem',
                                color: prog >= 100 ? 'var(--success-text)' : 'var(--text-muted)',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '2px',
                              }}
                            >
                              {prog >= 100 && <CheckCircle2 size={10} aria-hidden="true" />}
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
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                      <LessonStatusBadge
                        status={lesson.status}
                        deliveryMode={lesson.delivery_mode}
                      />
                      {sentCount > 1 && (
                        <span
                          className="mono"
                          style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}
                          title={`Sent ${sentCount} times total`}
                        >
                          {sentCount}x
                        </span>
                      )}
                    </div>
                  </td>

                  <td>
                    <div style={{ display: 'flex', gap: '0.25rem', justifyContent: 'flex-end', alignItems: 'center' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs btn-icon"
                        disabled={!canPreview}
                        onClick={() => onPreview(lesson)}
                        title={`Preview ${lesson.filename}`}
                        aria-label={`Preview ${lesson.filename}`}
                      >
                        <Eye size={12} aria-hidden="true" />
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
                          <Loader2 size={12} className="spin" aria-hidden="true" />
                        ) : (
                          <RefreshCw size={12} aria-hidden="true" />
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
                            <Loader2 size={11} className="spin" aria-hidden="true" />
                          ) : (
                            <Repeat size={11} aria-hidden="true" />
                          )}
                          <span>{isSending ? 'Sending...' : 'Resend'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary btn-xs"
                          disabled={!canSendFirst}
                          aria-busy={isSending}
                          onClick={() => onSendNow(lesson)}
                          title={`Send ${lesson.filename} to Telegram now`}
                          aria-label={`Send ${lesson.filename} now`}
                        >
                          {isSending ? (
                            <Loader2 size={11} className="spin" aria-hidden="true" />
                          ) : (
                            <Send size={11} aria-hidden="true" />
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
