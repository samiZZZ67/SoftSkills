import { useState } from 'react';
import { Check, ChevronDown, Loader2, Save } from 'lucide-react';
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
  isDirty?: boolean;
  onChangeName: (value: string) => void;
  onChangeStartPage: (value: number) => void;
  onChangeEndPage: (value: number) => void;
  onChangeTotalDays: (value: number) => void;
  onChangeNextDeliveryDate: (value: string) => void;
  onChangeDailySendTime: (value: string) => void;
  onChangeTimezone: (value: string) => void;
  onChangeDayNumberingMode: (value: DayNumberingMode) => void;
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
  isDirty = true,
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

  const saveDisabled = isLocked || isSaving || !isDirty;

  return (
    <section className="panel" aria-labelledby="course-params-heading">
      <div className={`accordion-header ${!isOpen ? 'accordion-header--collapsed' : ''}`}>
        <button
          type="button"
          className="accordion-trigger"
          aria-expanded={isOpen}
          aria-controls="course-params-body"
          onClick={() => setIsOpen((v) => !v)}
        >
          <div className="accordion-trigger-text">
            <h2 id="course-params-heading" className="panel-title">
              Study Plan &amp; Schedule
            </h2>
            <p className="panel-subtitle">
              <span className="mono">{course.original_filename}</span>
              {' · '}
              <span className="tabular">
                p.{startPage}-{endPage}/{course.total_pages} · {totalDays}d
              </span>
              {' · '}
              <span className="mono">{dailySendTime}</span> {timezone}
            </p>
          </div>

          <div className="accordion-trigger-right">
            {isDirty ? (
              <span className="status-chip status-chip--warning">
                <span className="status-dot" aria-hidden="true" />
                <span>Unsaved edits</span>
              </span>
            ) : (
              <span className="status-chip status-chip--success">
                <span className="status-dot" aria-hidden="true" />
                <span>Synced</span>
              </span>
            )}
            <ChevronDown
              size={18}
              className={`accordion-chevron ${isOpen ? 'accordion-chevron--open' : ''}`}
              aria-hidden="true"
            />
          </div>
        </button>

        <div className="accordion-actions">
          <button
            type="submit"
            className={`btn btn-sm ${isDirty ? 'btn-primary' : 'btn-secondary'}`}
            disabled={saveDisabled}
            aria-busy={isSaving}
            title={
              isDirty
                ? 'Save course parameters and Telegram routing'
                : 'No unsaved changes'
            }
          >
            {isSaving ? (
              <Loader2 size={14} className="spin" aria-hidden="true" />
            ) : isDirty ? (
              <Save size={14} aria-hidden="true" />
            ) : (
              <Check size={14} aria-hidden="true" />
            )}
            <span>{isSaving ? 'Saving...' : 'Save'}</span>
          </button>
        </div>
      </div>

      {isOpen && (
        <div id="course-params-body" className="panel-body">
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
                className="field-input tabular"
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
                className="field-input tabular"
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
                className="field-input tabular"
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
                className="field-input field-input--mono"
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
                className="field-input field-input--mono"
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
                className="field-input"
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
