import { BookOpenCheck, KeyRound } from 'lucide-react';
import type { HealthStatus } from '../../types/course';

interface TopBarProps {
  health: HealthStatus | null;
  onOpenKeysModal: () => void;
}

export function TopBar({ health, onOpenKeysModal }: TopBarProps) {
  const providerSummary = health
    ? [
        health.geminiConfigured ? 'Gemini' : null,
        health.groqConfigured ? 'Groq' : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  return (
    <header className="topbar" style={{ padding: '0.5rem 1rem' }}>
      <div className="topbar-brand">
        <div className="topbar-logo" style={{ width: '28px', height: '28px' }} aria-hidden="true">
          <BookOpenCheck size={16} />
        </div>
        <h1 className="topbar-title">Course to Telegram</h1>
      </div>

      <div className="topbar-actions">
        {providerSummary && (
          <span
            className="env-pill mono"
            title={`Active AI providers: ${providerSummary}`}
          >
            {providerSummary}
          </span>
        )}
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onOpenKeysModal}
          title={
            health?.chatSetting && health?.generationSetting
              ? `AI Models & API Keys (Chat: ${health.chatSetting.model} · Generation: ${health.generationSetting.model})`
              : 'Manage AI models for chat & generation and API keys'
          }
        >
          <KeyRound size={13} aria-hidden="true" />
          <span>Models &amp; Keys</span>
        </button>
      </div>
    </header>
  );
}
