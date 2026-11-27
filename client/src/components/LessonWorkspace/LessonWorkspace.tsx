import { Eye, Loader2, RefreshCw, Send } from 'lucide-react';
import type { BusyLessonAction } from '../../hooks/useCourseWorkspace';
import type { Lesson } from '../../types/course';
import { LessonStatusBadge } from '../StatusBadge/StatusBadge';

interface LessonWorkspaceProps {
  lessons: Lesson[];
  busyLesson: BusyLessonAction | null;
  isCourseGenerating: boolean;
  onPreview: (lesson: Lesson) => void;
  onRegenerate: (lesson: Lesson) => void;
  onSendNow: (lesson: Lesson) => void;
}

export function LessonWorkspace({
  lessons,
  busyLesson,
  isCourseGenerating,
  onPreview,
  onRegenerate,
  onSendNow,
}: LessonWorkspaceProps) {
  if (lessons.length === 0) {
    return (
      <section className="panel" aria-label="Generated lessons">
        <div className="empty-state" style={{ border: 0, padding: '2rem 1rem' }}>
          <h3 className="empty-state-title">No daily lessons yet</h3>
          <p className="empty-state-desc" style={{ marginBottom: 0 }}>
            Click <strong>Generate &amp; Start</strong> to create your daily lessons.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="panel" aria-labelledby="lessons-table-heading">
      <div className="panel-header" style={{ padding: '0.625rem 0.875rem' }}>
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
              <th scope="col" style={{ width: '130px' }}>Topic</th>
              <th scope="col" style={{ width: '110px' }}>Status</th>
              <th scope="col" style={{ width: '148px', textAlign: 'right' }}>Actions</th>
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
                (isRowBusy && busyLesson?.action === 'send');
              const anyBusy = busyLesson !== null;
              const hasContent = Boolean(
                lesson.has_content || lesson.markdown_content
              );
              const canPreview = hasContent;
              const canSend =
                !anyBusy &&
                !isCourseGenerating &&
                hasContent &&
                (lesson.status === 'ready' || lesson.status === 'failed');

              const pagesText =
                lesson.source_pages.length > 0
                  ? `p.${lesson.source_pages[0]}${
                      lesson.source_pages.length > 1
                        ? `-${lesson.source_pages[lesson.source_pages.length - 1]}`
                        : ''
                    }`
                  : '';

              return (
                <tr key={lesson.id}>
                  <td className="mono" style={{ fontWeight: 600, fontSize: '0.8125rem' }}>
                    D{lesson.study_day}
                  </td>

                  <td style={{ maxWidth: '340px' }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem', flexWrap: 'wrap' }}>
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

                  <td style={{ fontSize: '0.8125rem' }}>
                    <span>{lesson.course_topic_name}</span>
                    {lesson.message_thread_id ? (
                      <span className="mono" style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginLeft: '0.25rem' }}>
                        #{lesson.message_thread_id}
                      </span>
                    ) : null}
                  </td>

                  <td title={lesson.delivered_at ? `Delivered ${new Date(lesson.delivered_at).toLocaleString()}` : undefined}>
                    <LessonStatusBadge status={lesson.status} />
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
                        <Eye size={13} aria-hidden="true" />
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
                          <Loader2 size={13} className="spin" aria-hidden="true" />
                        ) : (
                          <RefreshCw size={13} aria-hidden="true" />
                        )}
                      </button>

                      {lesson.status !== 'delivered' && (
                        <button
                          type="button"
                          className="btn btn-primary btn-xs"
                          disabled={!canSend}
                          aria-busy={isSending}
                          onClick={() => onSendNow(lesson)}
                          aria-label={`Send ${lesson.filename} now`}
                        >
                          {isSending ? (
                            <Loader2 size={12} className="spin" aria-hidden="true" />
                          ) : (
                            <Send size={12} aria-hidden="true" />
                          )}
                          <span>
                            {isSending ? '...' : lesson.status === 'failed' ? 'Retry' : 'Send'}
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
