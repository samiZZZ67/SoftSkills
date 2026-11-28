import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpenCheck,
  Calendar,
  CalendarClock,
  Clock,
  FileText,
  Loader2,
  MoreHorizontal,
  Pause,
  Play,
  RefreshCw,
  Send,
  Timer,
  Trash2,
} from 'lucide-react';
import type { PendingCourseAction } from '../../hooks/useCourseWorkspace';
import { useDialogFocus } from '../../hooks/useDialogFocus';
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

function formatNextStripDate(iso: string | null | undefined, timeZone: string): string {
  if (!iso || !Number.isFinite(Date.parse(iso))) {
    return 'Not scheduled';
  }
  const date = new Date(iso);
  try {
    const dayPart = new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone,
    }).format(date);
    const timePart = new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      timeZone,
    }).format(date);
    return `${dayPart} · ${timePart}`;
  } catch {
    return formatDateTimeInZone(iso, timeZone);
  }
}

function formatAccessibleMinuteCountdown(
  targetIso: string | null | undefined,
  minuteBucket: number
): string {
  if (!targetIso || !Number.isFinite(Date.parse(targetIso))) {
    return 'Next delivery not scheduled';
  }
  const diffMs = Date.parse(targetIso) - minuteBucket * 60000;
  if (diffMs <= 0) return 'Next delivery due now';
  const totalMinutes = Math.max(1, Math.round(diffMs / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const mins = totalMinutes % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} ${days === 1 ? 'day' : 'days'}`);
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? 'hour' : 'hours'}`);
  if (mins > 0 || parts.length === 0) parts.push(`${mins} ${mins === 1 ? 'minute' : 'minutes'}`);
  return `Next delivery in ${parts.join(', ')}`;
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
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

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
  const menuWrapRef = useRef<HTMLDivElement>(null);
  const deleteDialogRef = useRef<HTMLDivElement>(null);
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);

  useDialogFocus(
    isDeleteDialogOpen,
    deleteDialogRef,
    cancelDeleteRef,
    () => setIsDeleteDialogOpen(false),
    pendingAction !== 'delete'
  );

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
    setIsMenuOpen(false);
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

  useEffect(() => {
    if (!isMenuOpen) return;
    function onDocClick(e: MouseEvent) {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setIsMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [isMenuOpen]);

  const countdown = formatCountdown(course.next_delivery_at, nowMs);
  const minuteBucket = Math.floor(nowMs / 60000);
  const accessibleMinuteLabel = useMemo(
    () => formatAccessibleMinuteCountdown(course.next_delivery_at, minuteBucket),
    [course.next_delivery_at, minuteBucket]
  );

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

  const readPct = Math.min(100, Math.max(0, Math.round(course.reading_progress || 0)));
  const totalSecs = Math.max(0, course.total_reading_seconds || 0);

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

  function handleConfirmDelete() {
    setIsDeleteDialogOpen(false);
    onDeleteCourse();
  }

  // Determine the ONE Primary CTA per view ("Send Day N", or "Start" / "Generate & Start" when draft/ready/error)
  function renderPrimaryAction(fullWidthMobile = false) {
    if (canStart) {
      return (
        <button
          type="button"
          className={`btn btn-primary ${fullWidthMobile ? '' : 'btn-primary--desktop'}`}
          disabled={isActionPending || isGenerating}
          aria-busy={pendingAction === 'start'}
          onClick={() => onStart(sendFirstNow, false)}
        >
          {pendingAction === 'start' ? (
            <Loader2 size={15} className="spin" aria-hidden="true" />
          ) : (
            <Play size={15} aria-hidden="true" />
          )}
          <span>
            {pendingAction === 'start'
              ? 'Starting...'
              : lessonCount > 0
                ? 'Start'
                : 'Generate & Start'}
          </span>
        </button>
      );
    }

    const canSendDueDay =
      (course.status === 'active' || course.status === 'paused') &&
      course.next_due_day !== null;
    const primaryLabel =
      pendingAction === 'send-day'
        ? 'Sending...'
        : course.status === 'completed'
          ? 'All lessons sent'
          : course.status === 'generating'
            ? 'Generating...'
            : course.next_due_day !== null
              ? `Send Day ${course.next_due_day}`
              : 'Send Day';

    return (
      <button
        type="button"
        className={`btn btn-primary ${fullWidthMobile ? '' : 'btn-primary--desktop'}`}
        disabled={isActionPending || !canSendDueDay}
        aria-busy={pendingAction === 'send-day'}
        onClick={() => {
          if (course.next_due_day !== null) {
            onSendDueDayNow(course.next_due_day);
          }
        }}
        title={
          canSendDueDay
            ? `Deliver Day ${course.next_due_day} now and advance schedule`
            : 'No pending day is queued to send'
        }
      >
        {pendingAction === 'send-day' || isGenerating ? (
          <Loader2 size={15} className="spin" aria-hidden="true" />
        ) : (
          <Send size={15} aria-hidden="true" />
        )}
        <span>{primaryLabel}</span>
      </button>
    );
  }

  return (
    <>
      <section className="card course-header-card" aria-label="Course schedule and controls">
        <div className="course-header-top">
          <div className="course-header-identity">
            <div className="course-header-title-row">
              <h2 className="course-title">{course.name}</h2>
              <CourseStatusBadge status={course.status} />
            </div>

            <div className="course-meta-list">
              <span className="course-meta-item" title="Selected pages">
                <FileText size={14} aria-hidden="true" />
                <span>
                  p.{course.start_page}-{course.end_page}/{course.total_pages}
                </span>
              </span>

              <span className="course-meta-item" title="Study plan duration">
                <Calendar size={14} aria-hidden="true" />
                <span>{course.total_days}d plan</span>
              </span>

              <span className="course-meta-item" title="Delivered lessons">
                <Send size={14} aria-hidden="true" />
                <span>
                  {deliveredCount}/{lessonCount || course.total_days} sent
                </span>
              </span>

              <span className="course-meta-item" title="Daily delivery time and timezone">
                <Clock size={14} aria-hidden="true" />
                <span>
                  <span className="mono">{course.daily_send_time}</span> {course.timezone}
                </span>
              </span>

              <span className="course-meta-item" title="Course reading progress">
                <BookOpenCheck size={14} aria-hidden="true" />
                <span>{readPct}% read</span>
              </span>

              <span className="course-meta-item" title="Total accumulated reading time">
                <Timer size={14} aria-hidden="true" />
                {totalSecs > 0 ? (
                  <span className="mono">{formatHoursMinutes(totalSecs)}</span>
                ) : (
                  <span>No reading time yet</span>
                )}
              </span>
            </div>
          </div>

          <div className="course-header-actions">
            {canStart && (
              <label
                className="checkbox-inline checkbox-inline--desktop"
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
            )}

            {renderPrimaryAction(false)}

            {canStart && lessonCount > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-secondary--desktop"
                disabled={isActionPending || isGenerating}
                aria-busy={pendingAction === 'rebuild'}
                onClick={() => onStart(sendFirstNow, true)}
                title="Rebuild study plan and regenerate pending lessons"
              >
                <RefreshCw
                  size={15}
                  className={pendingAction === 'rebuild' ? 'spin' : undefined}
                  aria-hidden="true"
                />
                <span>{pendingAction === 'rebuild' ? 'Rebuilding...' : 'Rebuild'}</span>
              </button>
            )}

            {course.status === 'active' && (
              <button
                type="button"
                className="btn btn-secondary btn-secondary--desktop"
                disabled={isActionPending}
                aria-busy={pendingAction === 'pause'}
                onClick={onPause}
              >
                {pendingAction === 'pause' ? (
                  <Loader2 size={15} className="spin" aria-hidden="true" />
                ) : (
                  <Pause size={15} aria-hidden="true" />
                )}
                <span>{pendingAction === 'pause' ? 'Pausing...' : 'Pause'}</span>
              </button>
            )}

            {course.status === 'paused' && (
              <button
                type="button"
                className="btn btn-secondary btn-secondary--desktop"
                disabled={isActionPending}
                aria-busy={pendingAction === 'resume'}
                onClick={onResume}
              >
                {pendingAction === 'resume' ? (
                  <Loader2 size={15} className="spin" aria-hidden="true" />
                ) : (
                  <Play size={15} aria-hidden="true" />
                )}
                <span>{pendingAction === 'resume' ? 'Resuming...' : 'Resume'}</span>
              </button>
            )}

            {course.status !== 'completed' && (
              <button
                type="button"
                className="btn btn-secondary btn-secondary--desktop"
                disabled={isActionPending || isGenerating}
                onClick={() => setIsEditingSchedule((v) => !v)}
                aria-expanded={isEditingSchedule}
                title="Edit or override next scheduled delivery date and time"
              >
                <CalendarClock size={15} aria-hidden="true" />
                <span>{isEditingSchedule ? 'Close' : 'Schedule'}</span>
              </button>
            )}

            {/* Overflow menu ("⋯") — holds Delete on desktop and all secondary actions on <640px */}
            <div className="overflow-menu-wrap" ref={menuWrapRef}>
              <button
                type="button"
                className="btn btn-secondary btn-icon"
                aria-haspopup="menu"
                aria-expanded={isMenuOpen}
                aria-label="More course actions"
                onClick={() => setIsMenuOpen((v) => !v)}
              >
                <MoreHorizontal size={17} aria-hidden="true" />
              </button>

              {isMenuOpen && (
                <div className="overflow-menu" role="menu" aria-label="Course actions">
                  {canStart && (
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={sendFirstNow}
                      className="overflow-menu-item overflow-menu-mobile-only"
                      disabled={isActionPending || isGenerating}
                      onClick={() => {
                        setSendFirstNow((v) => !v);
                        setIsMenuOpen(false);
                      }}
                    >
                      <Send size={15} aria-hidden="true" />
                      <span>{sendFirstNow ? '✓ Send D1 immediately' : 'Send D1 immediately'}</span>
                    </button>
                  )}

                  {canStart && lessonCount > 0 && (
                    <button
                      type="button"
                      role="menuitem"
                      className="overflow-menu-item overflow-menu-mobile-only"
                      disabled={isActionPending || isGenerating}
                      onClick={() => {
                        setIsMenuOpen(false);
                        onStart(sendFirstNow, true);
                      }}
                    >
                      <RefreshCw size={15} aria-hidden="true" />
                      <span>Rebuild study plan</span>
                    </button>
                  )}

                  {course.status === 'active' && (
                    <button
                      type="button"
                      role="menuitem"
                      className="overflow-menu-item overflow-menu-mobile-only"
                      disabled={isActionPending}
                      onClick={() => {
                        setIsMenuOpen(false);
                        onPause();
                      }}
                    >
                      <Pause size={15} aria-hidden="true" />
                      <span>Pause course</span>
                    </button>
                  )}

                  {course.status === 'paused' && (
                    <button
                      type="button"
                      role="menuitem"
                      className="overflow-menu-item overflow-menu-mobile-only"
                      disabled={isActionPending}
                      onClick={() => {
                        setIsMenuOpen(false);
                        onResume();
                      }}
                    >
                      <Play size={15} aria-hidden="true" />
                      <span>Resume course</span>
                    </button>
                  )}

                  {course.status !== 'completed' && (
                    <button
                      type="button"
                      role="menuitem"
                      className="overflow-menu-item overflow-menu-mobile-only"
                      disabled={isActionPending || isGenerating}
                      onClick={() => {
                        setIsMenuOpen(false);
                        setIsEditingSchedule((v) => !v);
                      }}
                    >
                      <CalendarClock size={15} aria-hidden="true" />
                      <span>{isEditingSchedule ? 'Close schedule' : 'Schedule override'}</span>
                    </button>
                  )}

                  <div className="overflow-menu-divider overflow-menu-mobile-only" />

                  <button
                    type="button"
                    role="menuitem"
                    className="overflow-menu-item overflow-menu-item--danger"
                    disabled={isActionPending || isGenerating}
                    onClick={() => {
                      setIsMenuOpen(false);
                      setIsDeleteDialogOpen(true);
                    }}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    <span>Delete course…</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Next Delivery Strip */}
        {course.status !== 'completed' && (course.next_delivery_at || course.next_due_day !== null) && (
          <div className="next-strip">
            <div className="next-strip-left">
              <span className="next-strip-label">
                <Clock size={15} aria-hidden="true" />
                <span>
                  {course.next_due_day !== null ? `Next: Day ${course.next_due_day}` : 'Next delivery'}
                  {course.next_delivery_at
                    ? ` · ${formatNextStripDate(course.next_delivery_at, course.timezone)}`
                    : ''}
                </span>
              </span>

              {course.next_delivery_at && (
                <>
                  <span
                    className={`countdown-pill ${countdown.isDue ? 'countdown-pill--due' : ''}`}
                    aria-hidden="true"
                    title="Countdown until next scheduled lesson"
                  >
                    {course.status === 'paused' ? `Paused · ${countdown.label}` : countdown.label}
                  </span>
                  <span className="sr-only" aria-live="polite">
                    {course.status === 'paused'
                      ? `Course paused. ${accessibleMinuteLabel}`
                      : accessibleMinuteLabel}
                  </span>
                </>
              )}
            </div>

            {!isEditingSchedule && (
              <button
                type="button"
                className="btn btn-link"
                disabled={isActionPending || isGenerating}
                onClick={() => setIsEditingSchedule(true)}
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
                className="field-input field-input--mono"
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
                className="field-input field-input--mono"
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
                className="field-input"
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
                className="field-input tabular"
                value={editDueDay}
                placeholder="Auto"
                disabled={isActionPending}
                onChange={(e) => setEditDueDay(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={isActionPending}
                aria-busy={pendingAction === 'schedule'}
              >
                {pendingAction === 'schedule' ? (
                  <Loader2 size={14} className="spin" aria-hidden="true" />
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
          <div className="alert alert--info" role="status" aria-live="polite">
            <div className="alert-content">
              <Loader2 size={15} className="spin" aria-hidden="true" />
              <span>{course.generation_progress || 'Generating daily lessons...'}</span>
            </div>
          </div>
        )}

        {course.last_error && (
          <div className="alert alert--error" role="alert">
            <span>{course.last_error}</span>
          </div>
        )}
      </section>

      {/* Sticky mobile primary action bar (<640px) */}
      <div className="mobile-sticky-cta" aria-label="Quick primary action">
        {renderPrimaryAction(true)}
      </div>

      {/* Labelled accessible Confirm Delete Dialog (danger styling ONLY inside dialog) */}
      {isDeleteDialogOpen && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && pendingAction !== 'delete') {
              setIsDeleteDialogOpen(false);
            }
          }}
        >
          <div
            ref={deleteDialogRef}
            className="modal-dialog modal-dialog--sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-course-dialog-title"
            aria-describedby="delete-course-dialog-desc"
          >
            <div className="modal-header">
              <h2 id="delete-course-dialog-title" className="modal-title">
                Delete course?
              </h2>
            </div>
            <div className="modal-body">
              <p id="delete-course-dialog-desc" style={{ margin: 0, color: 'var(--text-2)' }}>
                This will permanently remove <strong style={{ color: 'var(--text)' }}>{course.name}</strong>,
                all generated Markdown lessons, reading progress, and delivery history. This action cannot be undone.
              </p>
            </div>
            <div className="modal-footer">
              <button
                ref={cancelDeleteRef}
                type="button"
                className="btn btn-secondary"
                disabled={pendingAction === 'delete'}
                onClick={() => setIsDeleteDialogOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={pendingAction === 'delete'}
                aria-busy={pendingAction === 'delete'}
                onClick={handleConfirmDelete}
              >
                {pendingAction === 'delete' ? (
                  <Loader2 size={15} className="spin" aria-hidden="true" />
                ) : (
                  <Trash2 size={15} aria-hidden="true" />
                )}
                <span>{pendingAction === 'delete' ? 'Deleting...' : 'Delete course'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
