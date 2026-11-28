import { FileText, Pin, PinOff, Upload } from 'lucide-react';
import type { Course } from '../../types/course';
import { CourseStatusBadge } from '../StatusBadge/StatusBadge';

interface CourseSidebarProps {
  courses: Course[];
  selectedCourseId: string | null;
  isLoading: boolean;
  onSelectCourse: (courseId: string) => void;
  onOpenUpload: () => void;
  isPinned?: boolean;
  isExpanded?: boolean;
  onTogglePin?: () => void;
  onMouseEnterSidebar?: () => void;
  onMouseLeaveSidebar?: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export function CourseSidebar({
  courses,
  selectedCourseId,
  isLoading,
  onSelectCourse,
  onOpenUpload,
  isPinned = false,
  isExpanded = true,
  onTogglePin,
  onMouseEnterSidebar,
  onMouseLeaveSidebar,
  mobileOpen = false,
  onCloseMobile,
}: CourseSidebarProps) {
  function handlePickCourse(courseId: string) {
    onSelectCourse(courseId);
    onCloseMobile?.();
  }

  const showFull = isPinned || isExpanded || mobileOpen;
  const sidebarClass = [
    'sidebar',
    isPinned ? 'sidebar--pinned' : showFull ? 'sidebar--floating' : 'sidebar--collapsed',
    mobileOpen ? 'sidebar--open' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      {mobileOpen && (
        <div
          className="sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        id="course-sidebar"
        className={sidebarClass}
        aria-label="Courses"
        onMouseEnter={onMouseEnterSidebar}
        onMouseLeave={onMouseLeaveSidebar}
      >
        <div className="sidebar-header">
          {showFull && <h2 className="sidebar-label">Courses</h2>}
          <div className="sidebar-header-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm btn-icon"
              onClick={onOpenUpload}
              aria-label="Upload course"
              title="Upload course (U)"
            >
              <Upload size={15} aria-hidden="true" />
            </button>
            {showFull && onTogglePin && (
              <button
                type="button"
                className={`btn btn-sm btn-icon ${isPinned ? 'btn-primary' : 'btn-secondary'}`}
                onClick={onTogglePin}
                aria-pressed={isPinned}
                aria-label={isPinned ? 'Unpin sidebar' : 'Pin sidebar open'}
                title={isPinned ? 'Unpin sidebar (B)' : 'Pin sidebar (B)'}
              >
                {isPinned ? (
                  <PinOff size={15} aria-hidden="true" />
                ) : (
                  <Pin size={15} aria-hidden="true" />
                )}
              </button>
            )}
          </div>
        </div>

        <div className="sidebar-list">
          {isLoading ? (
            showFull ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }} aria-label="Loading courses">
                {[0, 1, 2].map((item) => (
                  <div key={item} className="course-card" aria-hidden="true">
                    <div className="skeleton-block" style={{ height: '18px', width: '78%' }} />
                    <div className="skeleton-block" style={{ height: '14px', width: '52%' }} />
                    <div className="skeleton-block" style={{ height: '6px', width: '100%' }} />
                  </div>
                ))}
              </div>
            ) : (
              [0, 1, 2].map((item) => (
                <div
                  key={item}
                  className="skeleton-block"
                  style={{ width: '38px', height: '38px' }}
                  aria-hidden="true"
                />
              ))
            )
          ) : courses.length === 0 ? (
            showFull ? (
              <div className="empty-state" style={{ padding: '2rem 1rem' }}>
                <div className="empty-state-icon" aria-hidden="true">
                  <FileText size={20} />
                </div>
                <p className="empty-state-title">No courses</p>
                <button
                  type="button"
                  className="btn btn-primary btn-sm btn-icon"
                  onClick={onOpenUpload}
                  aria-label="Upload course"
                  title="Upload course (U)"
                >
                  <Upload size={15} aria-hidden="true" />
                </button>
              </div>
            ) : null
          ) : !showFull ? (
            courses.map((course, idx) => {
              const isSelected = course.id === selectedCourseId;
              const progressPct = Math.min(
                100,
                Math.max(0, Math.round(course.reading_progress || 0))
              );
              const dotClass =
                course.status === 'active'
                  ? 'sidebar-rail-dot--active'
                  : course.status === 'paused'
                    ? 'sidebar-rail-dot--paused'
                    : course.status === 'error'
                      ? 'sidebar-rail-dot--error'
                      : '';
              const labelChar = (course.name.trim()[0] || String(idx + 1)).toUpperCase();

              return (
                <button
                  key={course.id}
                  type="button"
                  onClick={() => handlePickCourse(course.id)}
                  aria-current={isSelected ? 'true' : undefined}
                  aria-label={`${course.name} (${progressPct}% read)`}
                  title={`${course.name} · ${progressPct}%`}
                  className={`sidebar-rail-btn ${isSelected ? 'sidebar-rail-btn--active' : ''}`}
                >
                  <span>{labelChar}</span>
                  <span className={`sidebar-rail-dot ${dotClass}`} aria-hidden="true" />
                </button>
              );
            })
          ) : (
            courses.map((course) => {
              const isSelected = course.id === selectedCourseId;
              const progressPct = Math.min(
                100,
                Math.max(0, Math.round(course.reading_progress || 0))
              );
              const isComplete = progressPct >= 100;

              return (
                <button
                  key={course.id}
                  type="button"
                  onClick={() => handlePickCourse(course.id)}
                  aria-current={isSelected ? 'true' : undefined}
                  className={`course-card ${isSelected ? 'course-card--active' : ''}`}
                >
                  <div className="course-card-top">
                    <div className="sidebar-course-title">{course.name}</div>
                  </div>

                  <div className="course-card-meta">
                    <span className="course-card-metrics">
                      <span>
                        p.{course.start_page}-{course.end_page}
                      </span>
                      <span>{course.total_days}d</span>
                    </span>
                    <CourseStatusBadge status={course.status} />
                  </div>

                  <div
                    className="course-card-progress"
                    title={`${progressPct}% read`}
                  >
                    <div
                      className="progress-track"
                      role="progressbar"
                      aria-valuenow={progressPct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${course.name} reading progress`}
                    >
                      <div
                        className={`progress-fill ${isComplete ? 'progress-fill--complete' : ''}`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <span
                      className={`course-card-pct ${isComplete ? 'course-card-pct--complete' : ''}`}
                    >
                      {progressPct}%
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>
    </>
  );
}
