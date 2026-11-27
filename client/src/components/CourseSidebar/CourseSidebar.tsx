import { FileUp, FolderOpen } from 'lucide-react';
import type { Course } from '../../types/course';
import { CourseStatusBadge } from '../StatusBadge/StatusBadge';

interface CourseSidebarProps {
  courses: Course[];
  selectedCourseId: string | null;
  isLoading: boolean;
  onSelectCourse: (courseId: string) => void;
  onOpenUpload: () => void;
}

export function CourseSidebar({
  courses,
  selectedCourseId,
  isLoading,
  onSelectCourse,
  onOpenUpload,
}: CourseSidebarProps) {
  return (
    <aside className="sidebar" aria-label="Courses">
      <div className="sidebar-header">
        <h2 className="sidebar-heading">Courses</h2>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={onOpenUpload}
        >
          <FileUp size={14} aria-hidden="true" />
          <span>Upload</span>
        </button>
      </div>

      {isLoading ? (
        <div
          className="course-list"
          role="status"
          aria-busy="true"
          aria-label="Loading courses"
        >
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="skeleton"
              style={{ height: '64px' }}
            />
          ))}
        </div>
      ) : courses.length === 0 ? (
        <div
          style={{
            padding: '1rem 0.75rem',
            border: '1px dashed var(--border-strong)',
            borderRadius: 'var(--radius-md)',
            textAlign: 'center',
            color: 'var(--text-muted)',
          }}
        >
          <FolderOpen
            size={20}
            aria-hidden="true"
            style={{ marginBottom: '0.25rem' }}
          />
          <p style={{ margin: 0, fontSize: '0.8125rem' }}>
            No courses uploaded yet.
          </p>
        </div>
      ) : (
        <nav aria-label="Uploaded courses">
          <ul className="course-list">
            {courses.map((course) => {
              const isSelected = course.id === selectedCourseId;
              return (
                <li key={course.id}>
                  <button
                    type="button"
                    className="course-item-btn"
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => onSelectCourse(course.id)}
                  >
                    <div className="course-item-name">{course.name}</div>
                    <div className="course-item-meta">
                      <span className="mono">
                        p.{course.start_page}-{course.end_page} · {course.total_days}d
                      </span>
                      <CourseStatusBadge status={course.status} />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </aside>
  );
}
