import { useState } from 'react';
import { Check, ChevronDown, Loader2, Save } from 'lucide-react';
import type { Course, DayNumberingMode } from '../../types/course';
import { formatEthiopianYmd } from '../../utils/schedule';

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
              <span className="tabular">
                p.{startPage}-{endPage}/{course.total_pages} · {totalDays}d
              </span>
              {' · '}
              <span className="mono">{dailySendTime}</span> {timezone}
            </p>
          </div>

          <div className="accordion-trigger-right">
            {isDirty ? (
              <span className="status-chip status-chip--warning" title="Unsaved edits">
                <span className="status-dot" aria-hidden="true" />
                <span>Edited</span>
              </span>
            ) : (
              <span className="status-chip status-chip--success" title="Saved">
                <span className="status-dot" aria-hidden="true" />
                <span>Saved</span>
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
            className={`btn btn-sm btn-icon ${isDirty ? 'btn-primary' : 'btn-secondary'}`}
            disabled={saveDisabled}
            aria-busy={isSaving}
            aria-label="Save study plan"
            title={isDirty ? 'Save changes' : 'Saved'}
          >
            {isSaving ? (
              <Loader2 size={15} className="spin" aria-hidden="true" />
            ) : isDirty ? (
              <Save size={15} aria-hidden="true" />
            ) : (
              <Check size={15} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {isOpen && (
        <div id="course-params-body" className="panel-body">
          <div className="form-grid form-grid--four">
            <div className="field">
              <label htmlFor="cfg-course-name" className="field-label">
                Name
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
              <label htmlFor="cfg-end-page" className="field-label">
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
              <label htmlFor="cfg-total-days" className="field-label">
                Days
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
              <label htmlFor="cfg-next-date" className="field-label">
                Date
              </label>
              <input
                id="cfg-next-date"
                type="date"
                className="field-input field-input--mono"
                value={nextDeliveryDate}
                disabled={isLocked || isSaving}
                onChange={(e) => onChangeNextDeliveryDate(e.target.value)}
              />
              {nextDeliveryDate && (
                <span className="field-hint">{formatEthiopianYmd(nextDeliveryDate)}</span>
              )}
            </div>

            <div className="field">
              <label htmlFor="cfg-send-time" className="field-label">
                Time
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
              <label htmlFor="cfg-timezone" className="field-label">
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
              <label htmlFor="cfg-numbering" className="field-label">
                Numbering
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
