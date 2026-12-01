import { useState } from 'react';
import { History, Loader2, Trash2 } from 'lucide-react';
import type { DeliveryLog, DeliveryMode } from '../../types/course';
import { formatEthiopianDateTime } from '../../utils/schedule';
import { ConfirmDialog } from '../ConfirmDialog/ConfirmDialog';

interface DeliveryHistoryProps {
  logs: DeliveryLog[];
  busyLogId?: number | null;
  isClearing?: boolean;
  onDeleteLog?: (logId: number) => Promise<boolean>;
  onClearAll?: () => Promise<boolean>;
}

const TRIGGER_LABELS: Record<DeliveryMode, string> = {
  scheduled: 'Scheduled',
  manual_override: 'Manual',
  manual_resend: 'Resend',
  retry: 'Retry',
};

export function DeliveryHistory({
  logs,
  busyLogId = null,
  isClearing = false,
  onDeleteLog,
  onClearAll,
}: DeliveryHistoryProps) {
  const [confirmTarget, setConfirmTarget] = useState<
    | { kind: 'single'; entry: DeliveryLog }
    | { kind: 'all' }
    | null
  >(null);

  if (logs.length === 0) {
    return (
      <section className="panel" aria-label="Delivery history">
        <div className="empty-state">
          <div className="empty-state-icon" aria-hidden="true">
            <History size={20} />
          </div>
          <h3 className="empty-state-title">No deliveries</h3>
        </div>
      </section>
    );
  }

  async function handleConfirmDelete() {
    if (!confirmTarget) return;
    if (confirmTarget.kind === 'single' && onDeleteLog) {
      await onDeleteLog(confirmTarget.entry.id);
    } else if (confirmTarget.kind === 'all' && onClearAll) {
      await onClearAll();
    }
    setConfirmTarget(null);
  }

  return (
    <section className="panel" aria-labelledby="delivery-history-heading">
      <div className="panel-header">
        <h2 id="delivery-history-heading" className="panel-title">
          History ({logs.length})
        </h2>

        {onClearAll && (
          <button
            type="button"
            className="btn btn-secondary btn-sm btn-icon"
            disabled={isClearing || busyLogId !== null}
            aria-busy={isClearing}
            onClick={() => setConfirmTarget({ kind: 'all' })}
            aria-label="Clear all delivery history"
            title="Clear all history"
          >
            {isClearing ? (
              <Loader2 size={14} className="spin" aria-hidden="true" />
            ) : (
              <Trash2 size={14} aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      <div className="table-wrap">
        <table className="data-table data-table--compact">
          <thead>
            <tr>
              <th scope="col">Time</th>
              <th scope="col">Day</th>
              <th scope="col">File</th>
              <th scope="col">Target</th>
              <th scope="col">Type</th>
              <th scope="col">Outcome</th>
              {onDeleteLog && (
                <th scope="col" style={{ width: '56px', textAlign: 'right' }}>
                  <span className="sr-only">Delete</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {logs.map((entry) => {
              const isDeletingRow = busyLogId === entry.id;
              return (
                <tr key={entry.id}>
                  <td className="mono" style={{ whiteSpace: 'nowrap', fontSize: '13px', color: 'var(--text-2)' }}>
                    {formatEthiopianDateTime(entry.attempted_at)}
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
                  {onDeleteLog && (
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs btn-icon"
                        disabled={isClearing || busyLogId !== null}
                        aria-busy={isDeletingRow}
                        onClick={() => setConfirmTarget({ kind: 'single', entry })}
                        aria-label={`Delete delivery history for D${entry.study_day} ${entry.filename}`}
                        title="Delete history entry"
                      >
                        {isDeletingRow ? (
                          <Loader2 size={13} className="spin" aria-hidden="true" />
                        ) : (
                          <Trash2 size={13} aria-hidden="true" />
                        )}
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        isOpen={Boolean(confirmTarget)}
        titleId="delete-history-dialog-title"
        descId="delete-history-dialog-desc"
        title={
          confirmTarget?.kind === 'all'
            ? 'Clear all history?'
            : 'Delete history entry?'
        }
        description={
          confirmTarget?.kind === 'all' ? (
            <p style={{ margin: 0 }}>
              Delete all <strong style={{ color: 'var(--text)' }}>{logs.length}</strong>{' '}
              delivery history entries for this course?
            </p>
          ) : confirmTarget?.kind === 'single' ? (
            <p style={{ margin: 0 }}>
              Remove history entry for{' '}
              <strong style={{ color: 'var(--text)' }}>
                D{confirmTarget.entry.study_day} ·{' '}
                <span className="mono">{confirmTarget.entry.filename}</span>
              </strong>
              ?
            </p>
          ) : null
        }
        isBusy={confirmTarget?.kind === 'all' ? isClearing : busyLogId !== null}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </section>
  );
}
