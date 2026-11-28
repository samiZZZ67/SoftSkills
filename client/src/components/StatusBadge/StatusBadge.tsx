import type { CourseStatus, DeliveryMode, LessonStatus } from '../../types/course';

type ChipTone = 'success' | 'warning' | 'accent' | 'danger' | 'neutral';

interface StatusMeta {
  label: string;
  tone: ChipTone;
}

const COURSE_META: Record<CourseStatus, StatusMeta> = {
  draft: { label: 'Draft', tone: 'neutral' },
  ready: { label: 'Ready', tone: 'accent' },
  generating: { label: 'Generating', tone: 'accent' },
  active: { label: 'Active', tone: 'success' },
  paused: { label: 'Paused', tone: 'warning' },
  completed: { label: 'Completed', tone: 'accent' },
  error: { label: 'Failed', tone: 'danger' },
};

const LESSON_META: Record<LessonStatus, StatusMeta> = {
  planned: { label: 'Planned', tone: 'neutral' },
  generating: { label: 'Generating', tone: 'accent' },
  ready: { label: 'Scheduled', tone: 'accent' },
  sending: { label: 'Sending', tone: 'accent' },
  delivered: { label: 'Delivered', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
};

export function CourseStatusBadge({ status }: { status: CourseStatus }) {
  const meta = COURSE_META[status] || COURSE_META.draft;
  return (
    <span className={`status-chip status-chip--${meta.tone}`}>
      <span className="status-dot" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

export function LessonStatusBadge({
  status,
  deliveryMode,
}: {
  status: LessonStatus;
  deliveryMode?: DeliveryMode | null;
}) {
  if (status === 'delivered' && deliveryMode === 'manual_resend') {
    return (
      <span
        className="status-chip status-chip--accent"
        title="Delivered earlier and manually resent"
      >
        <span className="status-dot" aria-hidden="true" />
        <span>Resent</span>
      </span>
    );
  }

  const meta = LESSON_META[status] || LESSON_META.planned;
  const tip =
    status === 'delivered' && deliveryMode === 'manual_override'
      ? 'First-time delivery (manual)'
      : status === 'delivered' && deliveryMode === 'scheduled'
        ? 'First-time delivery (scheduled)'
        : undefined;

  return (
    <span className={`status-chip status-chip--${meta.tone}`} title={tip}>
      <span className="status-dot" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}
