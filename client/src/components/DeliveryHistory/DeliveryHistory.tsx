import { History } from 'lucide-react';
import type { DeliveryLog, DeliveryMode } from '../../types/course';

interface DeliveryHistoryProps {
  logs: DeliveryLog[];
}

const TRIGGER_LABELS: Record<DeliveryMode, string> = {
  scheduled: 'Scheduled',
  manual_override: 'Manual send',
  manual_resend: 'Manual resend',
  retry: 'Auto retry',
};

export function DeliveryHistory({ logs }: DeliveryHistoryProps) {
  if (logs.length === 0) {
    return (
      <section className="panel" aria-label="Delivery history">
        <div className="empty-state">
          <div className="empty-state-icon" aria-hidden="true">
            <History size={20} />
          </div>
          <h3 className="empty-state-title">No deliveries yet</h3>
          <p className="empty-state-desc">
            Scheduled sends and manual resends appear here after your first lesson is delivered to Telegram.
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
        <table className="data-table data-table--compact">
          <thead>
            <tr>
              <th scope="col">Time</th>
              <th scope="col">Day</th>
              <th scope="col">File</th>
              <th scope="col">Target Chat / Thread</th>
              <th scope="col">Trigger</th>
              <th scope="col">Outcome</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((entry) => (
              <tr key={entry.id}>
                <td className="mono" style={{ whiteSpace: 'nowrap', fontSize: '13px', color: 'var(--text-2)' }}>
                  {new Date(entry.attempted_at).toLocaleString()}
                </td>
                <td className="tabular" style={{ fontWeight: 600 }}>
                  D{entry.study_day}
                </td>
                <td className="mono" style={{ fontWeight: 500, fontSize: '13px' }}>
                  {entry.filename}
                </td>
                <td className="mono" style={{ fontSize: '13px', color: 'var(--text-2)' }}>
                  {entry.telegram_chat_id} / #{entry.message_thread_id}
                </td>
                <td>
                  <span
                    className={`status-chip ${
                      entry.trigger_type === 'manual_resend'
                        ? 'status-chip--accent'
                        : 'status-chip--neutral'
                    }`}
                  >
                    <span className="status-dot" aria-hidden="true" />
                    <span>{TRIGGER_LABELS[entry.trigger_type] || entry.trigger_type}</span>
                  </span>
                </td>
                <td>
                  {entry.status === 'delivered' ? (
                    <span className="status-chip status-chip--success">
                      <span className="status-dot" aria-hidden="true" />
                      <span>
                        Delivered
                        {entry.telegram_message_id
                          ? ` (#${entry.telegram_message_id})`
                          : ''}
                      </span>
                    </span>
                  ) : (
                    <div>
                      <span className="status-chip status-chip--danger">
                        <span className="status-dot" aria-hidden="true" />
                        <span>Failed</span>
                      </span>
                      {entry.error_message && (
                        <div className="field-error" style={{ marginTop: '4px' }}>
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
