import { FileText, Plus, X } from 'lucide-react';
import type { Course } from '../../types/course';
import { CourseStatusBadge } from '../StatusBadge/StatusBadge';

interface CourseSidebarProps {
  courses: Course[];
  selectedCourseId: string | null;
  isLoading: boolean;
  onSelectCourse: (courseId: string) => void;
  onOpenUpload: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export function CourseSidebar({
  courses,
  selectedCourseId,
  isLoading,
  onSelectCourse,
  onOpenUpload,
  mobileOpen = false,
  onCloseMobile,
}: CourseSidebarProps) {
  function handlePickCourse(courseId: string) {
    onSelectCourse(courseId);
    onCloseMobile?.();
  }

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
        className={`sidebar ${mobileOpen ? 'sidebar--open' : ''}`}
        aria-label="Uploaded courses"
      >
        <div className="sidebar-header">
          <h2 className="sidebar-label">Courses</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onOpenUpload}
            >
              <Plus size={15} aria-hidden="true" />
              <span>Upload</span>
            </button>
            {onCloseMobile && (
              <button
                type="button"
                className="btn btn-secondary btn-sm btn-icon sidebar-close-btn"
                onClick={onCloseMobile}
                aria-label="Close course navigation"
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="sidebar-list">
          {isLoading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }} aria-label="Loading courses">
              {[0, 1, 2].map((item) => (
                <div key={item} className="course-card" aria-hidden="true">
                  <div className="skeleton-block" style={{ height: '18px', width: '78%' }} />
                  <div className="skeleton-block" style={{ height: '14px', width: '52%' }} />
                  <div className="skeleton-block" style={{ height: '6px', width: '100%' }} />
                </div>
              ))}
            </div>
          ) : courses.length === 0 ? (
            <div className="empty-state" style={{ padding: '2rem 1rem' }}>
              <div className="empty-state-icon" aria-hidden="true">
                <FileText size={20} />
              </div>
              <p className="empty-state-title">No courses yet</p>
              <p className="empty-state-desc">
                Upload a course PDF or Markdown file to plan daily Telegram lessons.
              </p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onOpenUpload}
              >
                <Plus size={14} aria-hidden="true" />
                <span>Upload course</span>
              </button>
            </div>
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
                    title={`${progressPct}% of lessons read`}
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
