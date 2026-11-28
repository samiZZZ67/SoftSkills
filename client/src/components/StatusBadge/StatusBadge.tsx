import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  PauseCircle,
  PlayCircle,
  Repeat,
  Send,
} from 'lucide-react';
import type { CourseStatus, DeliveryMode, LessonStatus } from '../../types/course';

type Variant = 'success' | 'info' | 'warning' | 'danger' | 'neutral';

const COURSE_META: Record<
  CourseStatus,
  { label: string; variant: Variant; Icon: typeof Clock }
> = {
  draft: { label: 'Draft', variant: 'neutral', Icon: Clock },
  generating: { label: 'Generating', variant: 'info', Icon: Loader2 },
  ready: { label: 'Ready', variant: 'info', Icon: CheckCircle2 },
  active: { label: 'Active', variant: 'success', Icon: PlayCircle },
  paused: { label: 'Paused', variant: 'warning', Icon: PauseCircle },
  completed: { label: 'Completed', variant: 'success', Icon: CheckCircle2 },
  error: { label: 'Needs Attention', variant: 'danger', Icon: AlertCircle },
};

const LESSON_META: Record<
  LessonStatus,
  { label: string; variant: Variant; Icon: typeof Clock }
> = {
  planned: { label: 'Planned', variant: 'neutral', Icon: Clock },
  generating: { label: 'Generating', variant: 'info', Icon: Loader2 },
  ready: { label: 'Scheduled', variant: 'info', Icon: Clock },
  sending: { label: 'Sending', variant: 'info', Icon: Send },
  delivered: { label: 'Delivered', variant: 'success', Icon: CheckCircle2 },
  failed: { label: 'Failed', variant: 'danger', Icon: AlertCircle },
};

export function CourseStatusBadge({ status }: { status: CourseStatus }) {
  const { label, variant, Icon } = COURSE_META[status];
  return (
    <span className={`status-badge status-badge--${variant}`}>
      <Icon
        size={12}
        aria-hidden="true"
        className={status === 'generating' ? 'spin' : undefined}
      />
      <span>{label}</span>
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
        className="status-badge status-badge--info"
        title="Delivered earlier and manually resent"
      >
        <Repeat size={12} aria-hidden="true" />
        <span>Resent</span>
      </span>
    );
  }

  const { label, variant, Icon } = LESSON_META[status];
  const tip =
    status === 'delivered' && deliveryMode === 'manual_override'
      ? 'First-time delivery (manual)'
      : status === 'delivered' && deliveryMode === 'scheduled'
        ? 'First-time delivery (scheduled)'
        : undefined;

  return (
    <span className={`status-badge status-badge--${variant}`} title={tip}>
      <Icon
        size={12}
        aria-hidden="true"
        className={status === 'generating' ? 'spin' : undefined}
      />
      <span>{label}</span>
    </span>
  );
}
