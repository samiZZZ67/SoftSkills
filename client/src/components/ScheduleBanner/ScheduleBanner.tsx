import { useEffect, useRef, useState } from 'react';
import {
  CalendarClock,
  Clock,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import type { PendingCourseAction } from '../../hooks/useCourseWorkspace';
import type { Course } from '../../types/course';
import { formatHoursMinutes } from '../../utils/readingTime';
import {
  extractLocalDateInput,
  extractLocalTimeInput,
  formatCountdown,
  formatDateTimeInZone,
} from '../../utils/schedule';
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
  onOverrideSchedule: (payload: {
    next_delivery_date?: string;
    next_delivery_time?: string;
    daily_send_time?: string;
    timezone?: string;
    next_due_day?: number | null;
  }) => Promise<boolean>;
  onCountdownDue?: () => void;
  onDeleteCourse: () => void;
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
  onOverrideSchedule,
  onCountdownDue,
  onDeleteCourse,
}: ScheduleBannerProps) {
  const [sendFirstNow, setSendFirstNow] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isEditingSchedule, setIsEditingSchedule] = useState(false);
  const [editDate, setEditDate] = useState(() =>
    extractLocalDateInput(course.next_delivery_at, course.timezone)
  );
  const [editTime, setEditTime] = useState(() =>
    extractLocalTimeInput(
      course.next_delivery_at,
      course.timezone,
      course.daily_send_time
    )
  );
  const [editTimezone, setEditTimezone] = useState(course.timezone);
  const [editDueDay, setEditDueDay] = useState<string>(
    course.next_due_day ? String(course.next_due_day) : ''
  );

  const dueNotifiedForRef = useRef<string | null>(null);

  useEffect(() => {
    setEditDate(extractLocalDateInput(course.next_delivery_at, course.timezone));
    setEditTime(
      extractLocalTimeInput(
        course.next_delivery_at,
        course.timezone,
        course.daily_send_time
      )
    );
    setEditTimezone(course.timezone);
    setEditDueDay(course.next_due_day ? String(course.next_due_day) : '');
    dueNotifiedForRef.current = null;
  }, [
    course.id,
    course.next_delivery_at,
    course.daily_send_time,
    course.timezone,
    course.next_due_day,
  ]);

  useEffect(() => {
    if (!course.next_delivery_at || course.status === 'completed') {
      return;
    }
    setNowMs(Date.now());
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [course.next_delivery_at, course.status]);

  const countdown = formatCountdown(course.next_delivery_at, nowMs);

  useEffect(() => {
    if (
      course.status === 'active' &&
      course.next_delivery_at &&
      countdown.isDue &&
      dueNotifiedForRef.current !== course.next_delivery_at
    ) {
      dueNotifiedForRef.current = course.next_delivery_at;
      onCountdownDue?.();
    }
  }, [course.status, course.next_delivery_at, countdown.isDue, onCountdownDue]);

  const isActionPending = pendingAction !== null;
  const isGenerating = course.status === 'generating';
  const canStart =
    course.status === 'draft' ||
    course.status === 'ready' ||
    course.status === 'error';

  async function handleApplySchedule(e: React.FormEvent) {
    e.preventDefault();
    const ok = await onOverrideSchedule({
      next_delivery_date: editDate,
      next_delivery_time: editTime,
      daily_send_time: editTime,
      timezone: editTimezone.trim() || course.timezone,
      next_due_day: editDueDay ? Number(editDueDay) : null,
    });
    if (ok) {
      setIsEditingSchedule(false);
    }
  }

  return (
    <section className="panel" aria-label="Course schedule and controls">
      <div
        className="panel-body"
        style={{
          padding: '0.625rem 0.875rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.625rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: '0.9375rem', fontWeight: 600 }}>
                {course.name}
              </h2>
              <CourseStatusBadge status={course.status} />
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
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
              <span>·</span>
              <span className="mono" title="Daily delivery time and timezone">
                {course.daily_send_time} {course.timezone}
              </span>
              <span>·</span>
              <span className="mono" title="Course reading progress">
                {Math.min(100, Math.max(0, Math.round(course.reading_progress || 0)))}% read
              </span>
              <span>·</span>
              <span className="mono" title="Total accumulated reading time">
                {formatHoursMinutes(course.total_reading_seconds || 0)}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
            {canStart && (
              <>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    fontSize: '0.75rem',
                    color: 'var(--text-secondary)',
                    marginRight: '0.15rem',
                  }}
                  title="Deliver Day 1 immediately after generation"
                >
                  <input
                    type="checkbox"
                    checked={sendFirstNow}
                    disabled={isActionPending || isGenerating}
                    onChange={(e) => setSendFirstNow(e.target.checked)}
                  />
                  <span>Send D1 now</span>
                </label>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={isActionPending || isGenerating}
                  aria-busy={pendingAction === 'start'}
                  onClick={() => onStart(sendFirstNow, false)}
                >
                  {pendingAction === 'start' ? (
                    <Loader2 size={13} className="spin" aria-hidden="true" />
                  ) : (
                    <Play size={13} aria-hidden="true" />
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
                    title="Rebuild study plan and regenerate pending lessons"
                  >
                    <RefreshCw
                      size={13}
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
                    title={`Deliver Day ${course.next_due_day} now and advance schedule`}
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
                    <Loader2 size={13} className="spin" aria-hidden="true" />
                  ) : (
                    <Pause size={13} aria-hidden="true" />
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
                    title={`Deliver Day ${course.next_due_day} now`}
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
                    <Loader2 size={13} className="spin" aria-hidden="true" />
                  ) : (
                    <Play size={13} aria-hidden="true" />
                  )}
                  <span>{pendingAction === 'resume' ? 'Resuming...' : 'Resume'}</span>
                </button>
              </>
            )}

            {course.status !== 'completed' && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={isActionPending || isGenerating}
                onClick={() => setIsEditingSchedule((v) => !v)}
                aria-expanded={isEditingSchedule}
                title="Edit or override next scheduled delivery date and time"
              >
                <CalendarClock size={13} aria-hidden="true" />
                <span>{isEditingSchedule ? 'Close' : 'Schedule'}</span>
              </button>
            )}

            <button
              type="button"
              className="btn btn-danger btn-xs btn-icon"
              disabled={isActionPending || isGenerating}
              aria-busy={pendingAction === 'delete'}
              onClick={onDeleteCourse}
              title={`Delete ${course.name}`}
              aria-label={`Delete course ${course.name}`}
            >
              {pendingAction === 'delete' ? (
                <Loader2 size={13} className="spin" aria-hidden="true" />
              ) : (
                <Trash2 size={13} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {course.status !== 'completed' && (course.next_delivery_at || course.next_due_day !== null) && (
          <div className="countdown-bar" aria-live="off">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontWeight: 500 }}>
                <Clock size={12} aria-hidden="true" />
                <span>
                  {course.next_due_day !== null ? `Next: Day ${course.next_due_day}` : 'Next delivery'}
                </span>
              </span>
              {course.next_delivery_at && (
                <>
                  <span style={{ color: 'var(--text-muted)' }}>
                    ({formatDateTimeInZone(course.next_delivery_at, course.timezone)})
                  </span>
                  <span
                    className={`countdown-pill mono ${countdown.isDue ? 'countdown-pill--due' : ''}`}
                    title="Live countdown until next scheduled lesson"
                  >
                    {course.status === 'paused' ? `Paused · ${countdown.label}` : countdown.label}
                  </span>
                </>
              )}
            </div>

            {!isEditingSchedule && (
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                disabled={isActionPending || isGenerating}
                onClick={() => setIsEditingSchedule(true)}
                title="Override next scheduled date or time"
              >
                Override time
              </button>
            )}
          </div>
        )}

        {isEditingSchedule && (
          <form className="schedule-override-box" onSubmit={handleApplySchedule}>
            <div className="field">
              <label htmlFor="ovr-date" className="field-label">
                Next Date
              </label>
              <input
                id="ovr-date"
                type="date"
                className="field-input mono"
                value={editDate}
                disabled={isActionPending}
                required
                onChange={(e) => setEditDate(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="ovr-time" className="field-label">
                Time (24h)
              </label>
              <input
                id="ovr-time"
                type="time"
                className="field-input mono"
                value={editTime}
                disabled={isActionPending}
                required
                onChange={(e) => setEditTime(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="ovr-tz" className="field-label">
                Timezone
              </label>
              <input
                id="ovr-tz"
                type="text"
                className="field-input mono"
                value={editTimezone}
                disabled={isActionPending}
                required
                onChange={(e) => setEditTimezone(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="ovr-day" className="field-label">
                Due Day
              </label>
              <input
                id="ovr-day"
                type="number"
                min={1}
                max={course.total_days}
                className="field-input mono"
                value={editDueDay}
                placeholder="Auto"
                disabled={isActionPending}
                onChange={(e) => setEditDueDay(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={isActionPending}
                aria-busy={pendingAction === 'schedule'}
              >
                {pendingAction === 'schedule' ? (
                  <Loader2 size={13} className="spin" aria-hidden="true" />
                ) : null}
                <span>{pendingAction === 'schedule' ? 'Saving...' : 'Apply'}</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={isActionPending}
                onClick={() => setIsEditingSchedule(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {isGenerating && (
          <div className="alert alert--info" role="status" aria-live="polite" style={{ padding: '0.45rem 0.65rem', fontSize: '0.75rem' }}>
            <div className="alert-content">
              <Loader2 size={14} className="spin" aria-hidden="true" />
              <span>{course.generation_progress || 'Generating daily lessons...'}</span>
            </div>
          </div>
        )}

        {course.last_error && (
          <div className="alert alert--error" role="alert" style={{ padding: '0.45rem 0.65rem', fontSize: '0.75rem' }}>
            <span>{course.last_error}</span>
          </div>
        )}
      </div>
    </section>
  );
}
