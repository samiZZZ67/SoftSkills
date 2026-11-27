import { AlertCircle, CheckCircle2 } from 'lucide-react';
import type { DeliveryLog } from '../../types/course';

interface DeliveryHistoryProps {
  logs: DeliveryLog[];
}

export function DeliveryHistory({ logs }: DeliveryHistoryProps) {
  if (logs.length === 0) {
    return (
      <section className="panel" aria-label="Delivery history">
        <div className="empty-state" style={{ border: 0 }}>
          <h3 className="empty-state-title">No deliveries yet</h3>
          <p className="empty-state-desc">
            Scheduled and manual deliveries appear here with their thread ID and outcome.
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
        <table className="data-table data-table--wide">
          <thead>
            <tr>
              <th scope="col">Timestamp</th>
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
                <td style={{ whiteSpace: 'nowrap', fontSize: '0.8125rem' }}>
                  {new Date(entry.attempted_at).toLocaleString()}
                </td>
                <td className="mono">Day {entry.study_day}</td>
                <td className="mono" style={{ fontWeight: 500 }}>
                  {entry.filename}
                </td>
                <td className="mono" style={{ fontSize: '0.8125rem' }}>
                  {entry.telegram_chat_id} / #{entry.message_thread_id}
                </td>
                <td style={{ textTransform: 'capitalize' }}>
                  {entry.trigger_type.replace('_', ' ')}
                </td>
                <td>
                  {entry.status === 'delivered' ? (
                    <span className="status-badge status-badge--success">
                      <CheckCircle2 size={13} aria-hidden="true" />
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
                        <AlertCircle size={13} aria-hidden="true" />
                        <span>Failed</span>
                      </span>
                      {entry.error_message && (
                        <div className="field-error" style={{ marginTop: '0.25rem' }}>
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
