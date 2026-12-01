import type { ReactNode } from 'react';
import { useRef } from 'react';
import { Loader2, Trash2, X } from 'lucide-react';
import { useDialogFocus } from '../../hooks/useDialogFocus';

interface ConfirmDialogProps {
  isOpen: boolean;
  titleId: string;
  descId: string;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  isBusy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDialog({
  isOpen,
  titleId,
  descId,
  title,
  description,
  confirmLabel = 'Delete',
  isBusy = false,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);

  useDialogFocus(isOpen, dialogRef, cancelBtnRef, onCancel, !isBusy);

  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) {
          onCancel();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="modal-dialog modal-dialog--sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
      >
        <div className="modal-header">
          <h2 id={titleId} className="modal-title">
            {title}
          </h2>
        </div>

        <div className="modal-body">
          <div id={descId} style={{ margin: 0, color: 'var(--text-2)' }}>
            {description}
          </div>
        </div>

        <div className="modal-footer">
          <button
            ref={cancelBtnRef}
            type="button"
            className="btn btn-secondary btn-icon"
            disabled={isBusy}
            onClick={onCancel}
            aria-label="Cancel"
            title="Cancel"
          >
            <X size={16} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="btn btn-danger"
            disabled={isBusy}
            aria-busy={isBusy}
            onClick={onConfirm}
          >
            {isBusy ? (
              <Loader2 size={15} className="spin" aria-hidden="true" />
            ) : (
              <Trash2 size={15} aria-hidden="true" />
            )}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
