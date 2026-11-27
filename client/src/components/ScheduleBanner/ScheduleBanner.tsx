import { useState } from 'react';
import {
  CalendarClock,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import type { PendingCourseAction } from '../../hooks/useCourseWorkspace';
import type { Course } from '../../types/course';
import { CourseStatusBadge } from '../StatusBadge/StatusBadge';

interface ScheduleBannerProps {
  course: Course;
  lessonCount: number;
  deliveredCount: number;
  pendingAction: PendingCourseAction;
  onStart: (sendFirstImmediately: boolean, regenerateAll?: boolean) => void;
  onPause: () => void;
  onResume: () => void;
  onSendDueDayNow: (studyDay: number) => void;
  onDeleteCourse: () => void;
}

function formatDateTime(iso: string | null, timeZone: string): string {
  if (!iso) return 'Not scheduled';
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

export function ScheduleBanner({
  course,
  lessonCount,
  deliveredCount,
  pendingAction,
  onStart,
  onPause,
  onResume,
  onSendDueDayNow,
  onDeleteCourse,
}: ScheduleBannerProps) {
  const [sendFirstNow, setSendFirstNow] = useState(false);

  const isActionPending = pendingAction !== null;
  const isGenerating = course.status === 'generating';
  const canStart =
    course.status === 'draft' ||
    course.status === 'ready' ||
    course.status === 'error';

  return (
    <section className="panel" aria-label="Course schedule and controls">
      <div
        className="panel-body"
        style={{
          padding: '0.75rem 1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.625rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>
                {course.name}
              </h2>
              <CourseStatusBadge status={course.status} />
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                flexWrap: 'wrap',
                color: 'var(--text-muted)',
                fontSize: '0.75rem',
              }}
            >
              <span className="mono">
                p.{course.start_page}-{course.end_page}/{course.total_pages}
              </span>
              <span>·</span>
              <span>{course.total_days}d</span>
              <span>·</span>
              <span>
                {deliveredCount}/{lessonCount || course.total_days} sent
              </span>
              {course.next_due_day !== null && (
                <>
                  <span>·</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', color: 'var(--text-primary)', fontWeight: 500 }}>
                    <CalendarClock size={12} aria-hidden="true" />
                    Day {course.next_due_day} ({formatDateTime(course.next_delivery_at, course.timezone)})
                  </span>
                </>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', flexWrap: 'wrap' }}>
            {canStart && (
              <>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    fontSize: '0.75rem',
                    color: 'var(--text-secondary)',
                    marginRight: '0.25rem',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={sendFirstNow}
                    disabled={isActionPending || isGenerating}
                    onChange={(e) => setSendFirstNow(e.target.checked)}
                  />
                  <span>Send Day 1 now</span>
                </label>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={isActionPending || isGenerating}
                  aria-busy={pendingAction === 'start'}
                  onClick={() => onStart(sendFirstNow, false)}
                >
                  {pendingAction === 'start' ? (
                    <Loader2 size={14} className="spin" aria-hidden="true" />
                  ) : (
                    <Play size={14} aria-hidden="true" />
                  )}
                  <span>
                    {pendingAction === 'start'
                      ? 'Starting...'
                      : lessonCount > 0
                        ? 'Start'
                        : 'Generate & Start'}
                  </span>
                </button>
                {lessonCount > 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={isActionPending || isGenerating}
                    aria-busy={pendingAction === 'rebuild'}
                    onClick={() => onStart(sendFirstNow, true)}
                    title="Rebuild study plan"
                  >
                    <RefreshCw
                      size={14}
                      className={pendingAction === 'rebuild' ? 'spin' : undefined}
                      aria-hidden="true"
                    />
                    <span>{pendingAction === 'rebuild' ? 'Rebuilding...' : 'Rebuild'}</span>
                  </button>
                )}
              </>
            )}

            {course.status === 'active' && (
              <>
                {course.next_due_day !== null && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={isActionPending}
                    aria-busy={pendingAction === 'send-day'}
                    onClick={() => onSendDueDayNow(course.next_due_day!)}
                  >
                    {pendingAction === 'send-day' ? (
                      <Loader2 size={13} className="spin" aria-hidden="true" />
                    ) : (
                      <Send size={13} aria-hidden="true" />
                    )}
                    <span>
                      {pendingAction === 'send-day' ? 'Sending...' : `Send Day ${course.next_due_day}`}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={isActionPending}
                  aria-busy={pendingAction === 'pause'}
                  onClick={onPause}
                >
                  {pendingAction === 'pause' ? (
                    <Loader2 size={14} className="spin" aria-hidden="true" />
                  ) : (
                    <Pause size={14} aria-hidden="true" />
                  )}
                  <span>{pendingAction === 'pause' ? 'Pausing...' : 'Pause'}</span>
                </button>
              </>
            )}

            {course.status === 'paused' && (
              <>
                {course.next_due_day !== null && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={isActionPending}
                    aria-busy={pendingAction === 'send-day'}
                    onClick={() => onSendDueDayNow(course.next_due_day!)}
                  >
                    {pendingAction === 'send-day' ? (
                      <Loader2 size={13} className="spin" aria-hidden="true" />
                    ) : (
                      <Send size={13} aria-hidden="true" />
                    )}
                    <span>
                      {pendingAction === 'send-day' ? 'Sending...' : `Send Day ${course.next_due_day}`}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={isActionPending}
                  aria-busy={pendingAction === 'resume'}
                  onClick={onResume}
                >
                  {pendingAction === 'resume' ? (
                    <Loader2 size={14} className="spin" aria-hidden="true" />
                  ) : (
                    <Play size={14} aria-hidden="true" />
                  )}
                  <span>{pendingAction === 'resume' ? 'Resuming...' : 'Resume'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              className="btn btn-danger btn-sm btn-icon"
              disabled={isActionPending || isGenerating}
              aria-busy={pendingAction === 'delete'}
              onClick={onDeleteCourse}
              title={`Delete ${course.name}`}
              aria-label={`Delete course ${course.name}`}
            >
              {pendingAction === 'delete' ? (
                <Loader2 size={14} className="spin" aria-hidden="true" />
              ) : (
                <Trash2 size={14} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {isGenerating && (
          <div className="alert alert--info" role="status" aria-live="polite" style={{ padding: '0.5rem 0.75rem', fontSize: '0.8125rem' }}>
            <div className="alert-content">
              <Loader2 size={15} className="spin" aria-hidden="true" />
              <span>{course.generation_progress || 'Generating daily lessons...'}</span>
            </div>
          </div>
        )}

        {course.last_error && (
          <div className="alert alert--error" role="alert" style={{ padding: '0.5rem 0.75rem', fontSize: '0.8125rem' }}>
            <span>{course.last_error}</span>
          </div>
        )}
      </div>
    </section>
  );
}
