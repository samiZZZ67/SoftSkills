import { BookOpenCheck, KeyRound } from 'lucide-react';

interface TopBarProps {
  onOpenKeysModal: () => void;
}

export function TopBar({ onOpenKeysModal }: TopBarProps) {
  return (
    <header className="topbar">
      <div className="topbar-brand">
        <div className="topbar-logo" aria-hidden="true">
          <BookOpenCheck size={18} />
        </div>
        <h1 className="topbar-title">Course to Telegram</h1>
      </div>

      <div className="topbar-actions">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onOpenKeysModal}
        >
          <KeyRound size={14} aria-hidden="true" />
          <span>API Keys</span>
        </button>
      </div>
    </header>
  );
}
