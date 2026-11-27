import { Loader2, Save } from 'lucide-react';
import type { Course, DayNumberingMode } from '../../types/course';

interface CourseScheduleCardProps {
  course: Course;
  name: string;
  startPage: number;
  endPage: number;
  totalDays: number;
  dailySendTime: string;
  timezone: string;
  dayNumberingMode: DayNumberingMode;
  isLocked: boolean;
  isSaving: boolean;
  onChangeName: (v: string) => void;
  onChangeStartPage: (v: number) => void;
  onChangeEndPage: (v: number) => void;
  onChangeTotalDays: (v: number) => void;
  onChangeDailySendTime: (v: string) => void;
  onChangeTimezone: (v: string) => void;
  onChangeDayNumberingMode: (v: DayNumberingMode) => void;
}

export function CourseScheduleCard({
  course,
  name,
  startPage,
  endPage,
  totalDays,
  dailySendTime,
  timezone,
  dayNumberingMode,
  isLocked,
  isSaving,
  onChangeName,
  onChangeStartPage,
  onChangeEndPage,
  onChangeTotalDays,
  onChangeDailySendTime,
  onChangeTimezone,
  onChangeDayNumberingMode,
}: CourseScheduleCardProps) {
  return (
    <section className="panel" aria-labelledby="course-params-heading">
      <div className="panel-header">
        <div>
          <h2 id="course-params-heading" className="panel-title">
            Course &amp; Schedule
          </h2>
          <p className="panel-subtitle mono">
            {course.original_filename} · {course.total_pages}{' '}
            {course.total_pages === 1 ? 'page' : 'pages'}
          </p>
        </div>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={isLocked || isSaving}
          aria-busy={isSaving}
        >
          {isSaving ? (
            <Loader2 size={15} className="spin" aria-hidden="true" />
          ) : (
            <Save size={15} aria-hidden="true" />
          )}
          <span>{isSaving ? 'Saving...' : 'Save'}</span>
        </button>
      </div>

      <div className="panel-body">
        <div className="form-grid form-grid--three">
          <div className="field">
            <label htmlFor="cfg-course-name" className="field-label">
              Course Name
            </label>
            <input
              id="cfg-course-name"
              type="text"
              className="field-input"
              value={name}
              disabled={isLocked || isSaving}
              required
              onChange={(e) => onChangeName(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="cfg-start-page" className="field-label">
              Starting Page
            </label>
            <input
              id="cfg-start-page"
              type="number"
              min={1}
              max={course.total_pages}
              className="field-input mono"
              value={startPage}
              disabled={isLocked || isSaving}
              required
              onChange={(e) => onChangeStartPage(Number(e.target.value))}
            />
          </div>

          <div className="field">
            <label htmlFor="cfg-end-page" className="field-label">
              Ending Page (max {course.total_pages})
            </label>
            <input
              id="cfg-end-page"
              type="number"
              min={startPage}
              max={course.total_pages}
              className="field-input mono"
              value={endPage}
              disabled={isLocked || isSaving}
              required
              onChange={(e) => onChangeEndPage(Number(e.target.value))}
            />
          </div>

          <div className="field">
            <label htmlFor="cfg-total-days" className="field-label">
              Total Study Days
            </label>
            <input
              id="cfg-total-days"
              type="number"
              min={1}
              max={365}
              className="field-input mono"
              value={totalDays}
              disabled={isLocked || isSaving}
              required
              onChange={(e) => onChangeTotalDays(Number(e.target.value))}
            />
          </div>

          <div className="field">
            <label htmlFor="cfg-send-time" className="field-label">
              Daily Delivery Time
            </label>
            <input
              id="cfg-send-time"
              type="time"
              className="field-input mono"
              value={dailySendTime}
              disabled={isLocked || isSaving}
              required
              onChange={(e) => onChangeDailySendTime(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="cfg-timezone" className="field-label">
              Timezone (IANA)
            </label>
            <input
              id="cfg-timezone"
              type="text"
              className="field-input mono"
              value={timezone}
              disabled={isLocked || isSaving}
              required
              onChange={(e) => onChangeTimezone(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="cfg-numbering" className="field-label">
              File Numbering
            </label>
            <select
              id="cfg-numbering"
              className="field-select"
              value={dayNumberingMode}
              disabled={isLocked || isSaving}
              onChange={(e) =>
                onChangeDayNumberingMode(e.target.value as DayNumberingMode)
              }
            >
              <option value="topic">Per-topic (css1.md, html1.md)</option>
              <option value="course">Per-day (css3.md, html1.md)</option>
            </select>
          </div>
        </div>
      </div>
    </section>
  );
}
