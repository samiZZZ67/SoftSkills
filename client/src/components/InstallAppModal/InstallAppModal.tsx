import { useRef } from 'react';
import { MonitorDown, PlusSquare, Share, X } from 'lucide-react';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import type { BrowserInstallGuide } from '../../hooks/usePwaInstall';

interface InstallAppModalProps {
  isOpen: boolean;
  guide: BrowserInstallGuide;
  onClose: () => void;
}

export function InstallAppModal({
  isOpen,
  guide,
  onClose,
}: InstallAppModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useDialogFocus(isOpen, dialogRef, closeBtnRef, onClose, true);

  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={dialogRef} className="modal-dialog modal-dialog--sm">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <MonitorDown size={18} aria-hidden="true" style={{ color: 'var(--accent-ink)' }} />
            <h2 id="pwa-install-title" className="modal-title">
              Install App
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-secondary btn-xs btn-icon"
            onClick={onClose}
            aria-label="Close"
            title="Close (Esc)"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-body">
          <div className="shortcuts-list">
            {guide === 'ios' ? (
              <>
                <div className="shortcut-row">
                  <span className="shortcut-row-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <Share size={15} aria-hidden="true" />
                    <span>1. Tap Safari Share</span>
                  </span>
                </div>
                <div className="shortcut-row">
                  <span className="shortcut-row-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <PlusSquare size={15} aria-hidden="true" />
                    <span>2. Add to Home Screen</span>
                  </span>
                </div>
              </>
            ) : guide === 'macos-safari' ? (
              <div className="shortcut-row">
                <span className="shortcut-row-label">
                  Menu: File → Add to Dock
                </span>
              </div>
            ) : guide === 'firefox' ? (
              <div className="shortcut-row">
                <span className="shortcut-row-label">
                  Mobile menu → Install / Desktop requires Chromium or Safari
                </span>
              </div>
            ) : (
              <div className="shortcut-row">
                <span className="shortcut-row-label">
                  Address bar → Install icon (or Browser Menu → Install app)
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
