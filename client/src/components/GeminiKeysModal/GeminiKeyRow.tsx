import { Loader2, RefreshCw, Trash2 } from 'lucide-react';
import type { GeminiApiKeyInfo, GeminiKeyStatus } from '../../types/course';

const STATUS_STYLE: Record<GeminiKeyStatus, { label: string; cls: string }> = {
  active: { label: 'Active', cls: 'status-badge--success' },
  rate_limited: { label: 'Cooldown', cls: 'status-badge--warning' },
  invalid: { label: 'Invalid', cls: 'status-badge--danger' },
  disabled: { label: 'Disabled', cls: 'status-badge--neutral' },
};

interface GeminiKeyRowProps {
  item: GeminiApiKeyInfo;
  busyOp: { id: string; op: 'test' | 'remove' } | null;
  onTest: (id: string) => void;
  onRemove: (id: string) => void;
}

export function GeminiKeyRow({
  item,
  busyOp,
  onTest,
  onRemove,
}: GeminiKeyRowProps) {
  const meta = STATUS_STYLE[item.status];
  const anyBusy = busyOp !== null;
  const isTesting = busyOp?.id === item.id && busyOp.op === 'test';
  const isRemoving = busyOp?.id === item.id && busyOp.op === 'remove';

  return (
    <tr>
      <td style={{ fontWeight: 500 }}>{item.label}</td>
      <td className="mono">{item.masked_key}</td>
      <td>
        <span className={`status-badge ${meta.cls}`}>{meta.label}</span>
        {item.last_error && (
          <div className="field-error" style={{ marginTop: '0.25rem' }}>
            {item.last_error}
          </div>
        )}
      </td>
      <td className="mono">{item.total_requests}</td>
      <td>
        <div style={{ display: 'flex', gap: '0.25rem' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={anyBusy}
            aria-busy={isTesting}
            onClick={() => onTest(item.id)}
            aria-label={`Test ${item.label}`}
          >
            {isTesting ? (
              <Loader2 size={13} className="spin" aria-hidden="true" />
            ) : (
              <RefreshCw size={13} aria-hidden="true" />
            )}
            <span>{isTesting ? 'Testing...' : 'Test'}</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={anyBusy}
            aria-busy={isRemoving}
            onClick={() => onRemove(item.id)}
            aria-label={`Remove ${item.label}`}
          >
            {isRemoving ? (
              <Loader2 size={14} className="spin" aria-hidden="true" />
            ) : (
              <Trash2 size={14} aria-hidden="true" />
            )}
          </button>
        </div>
      </td>
    </tr>
  );
}
