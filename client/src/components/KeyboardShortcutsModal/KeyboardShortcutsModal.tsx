import { useRef } from 'react';
import { Keyboard, X } from 'lucide-react';
import { useDialogFocus } from '../../hooks/useDialogFocus';

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUTS: Array<{ keys: string[]; label: string }> = [
  { keys: ['B'], label: 'Pin / Unpin sidebar' },
  { keys: ['J', 'K'], label: 'Next / Previous course' },
  { keys: ['1', '2', '3', '4'], label: 'Switch tab (Setup / Lessons / Reading / History)' },
  { keys: ['P'], label: 'Toggle PDF Preview' },
  { keys: ['Shift', 'S'], label: 'Send due day now / Start course' },
  { keys: ['Shift', 'P'], label: 'Pause / Resume course' },
  { keys: ['O'], label: 'Toggle Schedule Override' },
  { keys: ['Ctrl', 'S'], label: 'Save Setup configuration' },
  { keys: ['U'], label: 'Upload course' },
  { keys: ['M'], label: 'Models & API Keys' },
  { keys: ['A'], label: 'Toggle AI Chat' },
  { keys: ['D'], label: 'Toggle Dark / Light theme' },
  { keys: ['?'], label: 'Keyboard shortcuts' },
];

export function KeyboardShortcutsModal({
  isOpen,
  onClose,
}: KeyboardShortcutsModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useDialogFocus(isOpen, dialogRef, closeBtnRef, onClose, true);

  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={dialogRef} className="modal-dialog modal-dialog--sm">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Keyboard size={18} aria-hidden="true" style={{ color: 'var(--accent-ink)' }} />
            <h2 id="shortcuts-modal-title" className="modal-title">
              Shortcuts
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-secondary btn-xs btn-icon"
            onClick={onClose}
            aria-label="Close shortcuts"
            title="Close (Esc)"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-body">
          <div className="shortcuts-list">
            {SHORTCUTS.map((item) => (
              <div key={item.label} className="shortcut-row">
                <span className="shortcut-row-label">{item.label}</span>
                <span className="shortcut-keys">
                  {item.keys.map((key) => (
                    <kbd key={key} className="kbd">
                      {key}
                    </kbd>
                  ))}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
