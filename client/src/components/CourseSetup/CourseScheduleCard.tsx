import { useState } from 'react';
import { ChevronDown, ChevronRight, Loader2, Save } from 'lucide-react';
import type { Course, DayNumberingMode } from '../../types/course';

interface CourseScheduleCardProps {
  course: Course;
  name: string;
  startPage: number;
  endPage: number;
  totalDays: number;
  nextDeliveryDate: string;
  dailySendTime: string;
  timezone: string;
  dayNumberingMode: DayNumberingMode;
  isLocked: boolean;
  isSaving: boolean;
  onChangeName: (v: string) => void;
  onChangeStartPage: (v: number) => void;
  onChangeEndPage: (v: number) => void;
  onChangeTotalDays: (v: number) => void;
  onChangeNextDeliveryDate: (v: string) => void;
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
  nextDeliveryDate,
  dailySendTime,
  timezone,
  dayNumberingMode,
  isLocked,
  isSaving,
  onChangeName,
  onChangeStartPage,
  onChangeEndPage,
  onChangeTotalDays,
  onChangeNextDeliveryDate,
  onChangeDailySendTime,
  onChangeTimezone,
  onChangeDayNumberingMode,
}: CourseScheduleCardProps) {
  const [isOpen, setIsOpen] = useState(true);

  return (
    <section className="panel" aria-labelledby="course-params-heading">
      <div className={`panel-header ${!isOpen ? 'panel-header--collapsed' : ''}`}>
        <button
          type="button"
          className="panel-toggle"
          aria-expanded={isOpen}
          onClick={() => setIsOpen((v) => !v)}
        >
          {isOpen ? (
            <ChevronDown size={15} aria-hidden="true" />
          ) : (
            <ChevronRight size={15} aria-hidden="true" />
          )}
          <div>
            <h2 id="course-params-heading" className="panel-title">
              Study Plan &amp; Schedule
            </h2>
            <p className="panel-subtitle mono">
              {course.original_filename} · p.{startPage}-{endPage}/{course.total_pages} · {totalDays}d · {dailySendTime} {timezone}
            </p>
          </div>
        </button>

        <button
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={isLocked || isSaving}
          aria-busy={isSaving}
          title="Save course parameters and Telegram routing"
        >
          {isSaving ? (
            <Loader2 size={13} className="spin" aria-hidden="true" />
          ) : (
            <Save size={13} aria-hidden="true" />
          )}
          <span>{isSaving ? 'Saving...' : 'Save'}</span>
        </button>
      </div>

      {isOpen && (
        <div className="panel-body">
          <div className="form-grid form-grid--four">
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
              <label
                htmlFor="cfg-start-page"
                className="field-label"
                title={`First PDF page to include (1-${course.total_pages})`}
              >
                Start Page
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
              <label
                htmlFor="cfg-end-page"
                className="field-label"
                title={`Last page to include (max ${course.total_pages})`}
              >
                End Page (/{course.total_pages})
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
              <label
                htmlFor="cfg-total-days"
                className="field-label"
                title="Total number of daily study modules"
              >
                Study Days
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
              <label
                htmlFor="cfg-next-date"
                className="field-label"
                title="Scheduled calendar date for next pending lesson"
              >
                Scheduled Date
              </label>
              <input
                id="cfg-next-date"
                type="date"
                className="field-input mono"
                value={nextDeliveryDate}
                disabled={isLocked || isSaving}
                onChange={(e) => onChangeNextDeliveryDate(e.target.value)}
              />
            </div>

            <div className="field">
              <label
                htmlFor="cfg-send-time"
                className="field-label"
                title="24-hour daily delivery time"
              >
                Delivery Time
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
              <label
                htmlFor="cfg-timezone"
                className="field-label"
                title="IANA timezone identifier (e.g., UTC, Africa/Nairobi)"
              >
                Timezone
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
              <label
                htmlFor="cfg-numbering"
                className="field-label"
                title="Markdown filename numbering mode"
              >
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
                <option value="topic">Per-topic (css1.md)</option>
                <option value="course">Per-day (css3.md)</option>
              </select>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
