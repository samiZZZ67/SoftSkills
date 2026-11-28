import { AlertCircle, CheckCircle2, Repeat } from 'lucide-react';
import type { DeliveryLog, DeliveryMode } from '../../types/course';

interface DeliveryHistoryProps {
  logs: DeliveryLog[];
}

const TRIGGER_LABELS: Record<DeliveryMode, string> = {
  scheduled: 'First-time · Scheduled',
  manual_override: 'First-time · Manual',
  manual_resend: 'Manual Resend',
  retry: 'Auto Retry',
};

export function DeliveryHistory({ logs }: DeliveryHistoryProps) {
  if (logs.length === 0) {
    return (
      <section className="panel" aria-label="Delivery history">
        <div className="empty-state" style={{ border: 0, padding: '1.5rem 1rem' }}>
          <h3 className="empty-state-title">No deliveries yet</h3>
          <p className="empty-state-desc" style={{ marginBottom: 0 }}>
            Scheduled sends and manual resends are logged here separately.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="panel" aria-labelledby="delivery-history-heading">
      <div className="panel-header">
        <h2 id="delivery-history-heading" className="panel-title">
          Delivery History ({logs.length})
        </h2>
      </div>

      <div className="table-wrap">
        <table className="data-table data-table--compact data-table--wide">
          <thead>
            <tr>
              <th scope="col">Time</th>
              <th scope="col">Day</th>
              <th scope="col">File</th>
              <th scope="col">Target Chat / Thread</th>
              <th scope="col">Delivery Type</th>
              <th scope="col">Outcome</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((entry) => (
              <tr key={entry.id}>
                <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem' }}>
                  {new Date(entry.attempted_at).toLocaleString()}
                </td>
                <td className="mono" style={{ fontSize: '0.78rem' }}>
                  D{entry.study_day}
                </td>
                <td className="mono" style={{ fontWeight: 500, fontSize: '0.78rem' }}>
                  {entry.filename}
                </td>
                <td className="mono" style={{ fontSize: '0.78rem' }}>
                  {entry.telegram_chat_id} / #{entry.message_thread_id}
                </td>
                <td>
                  <span
                    className={`status-badge ${
                      entry.trigger_type === 'manual_resend'
                        ? 'status-badge--info'
                        : 'status-badge--neutral'
                    }`}
                  >
                    {entry.trigger_type === 'manual_resend' && (
                      <Repeat size={11} aria-hidden="true" />
                    )}
                    <span>{TRIGGER_LABELS[entry.trigger_type] || entry.trigger_type}</span>
                  </span>
                </td>
                <td>
                  {entry.status === 'delivered' ? (
                    <span className="status-badge status-badge--success">
                      <CheckCircle2 size={12} aria-hidden="true" />
                      <span>
                        Delivered
                        {entry.telegram_message_id
                          ? ` (#${entry.telegram_message_id})`
                          : ''}
                      </span>
                    </span>
                  ) : (
                    <div>
                      <span className="status-badge status-badge--danger">
                        <AlertCircle size={12} aria-hidden="true" />
                        <span>Failed</span>
                      </span>
                      {entry.error_message && (
                        <div className="field-error" style={{ marginTop: '0.2rem' }}>
                          {entry.error_message}
                        </div>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
