import { BookOpenCheck, KeyRound, Menu, Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../../hooks/useTheme';
import type { HealthStatus } from '../../types/course';

interface TopBarProps {
  health: HealthStatus | null;
  onOpenKeysModal: () => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
  onOpenMobileSidebar?: () => void;
}

export function TopBar({
  health,
  onOpenKeysModal,
  theme = 'light',
  onToggleTheme,
  onOpenMobileSidebar,
}: TopBarProps) {
  const providerList = health
    ? [
        health.geminiConfigured ? 'Gemini' : null,
        health.groqConfigured ? 'Groq' : null,
      ].filter((v): v is string => Boolean(v))
    : [];

  const needsSetup = health !== null && providerList.length === 0;
  const providerSummary = needsSetup ? 'No AI key' : providerList.join(' · ');

  return (
    <header className="topbar">
      <div className="topbar-brand">
        {onOpenMobileSidebar && (
          <button
            type="button"
            className="btn btn-secondary btn-icon sidebar-close-btn"
            onClick={onOpenMobileSidebar}
            aria-label="Open courses"
            title="Open courses"
          >
            <Menu size={18} aria-hidden="true" />
          </button>
        )}
        <div className="topbar-logo" aria-hidden="true">
          <BookOpenCheck size={17} />
        </div>
        <div className="topbar-title-group">
          <h1 className="topbar-title">Course to Telegram</h1>
        </div>
      </div>

      <div className="topbar-actions">
        {providerSummary && (
          <span
            className="provider-chip"
            title={
              needsSetup
                ? 'Configure AI API keys'
                : `AI providers: ${providerSummary}`
            }
          >
            <span
              className={`provider-chip-dot ${needsSetup ? 'provider-chip-dot--warn' : ''}`}
              aria-hidden="true"
            />
            <span>{providerSummary}</span>
          </span>
        )}

        {onToggleTheme && (
          <button
            type="button"
            className="btn btn-secondary btn-icon"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
            aria-pressed={theme === 'dark'}
          >
            {theme === 'dark' ? (
              <Sun size={16} aria-hidden="true" />
            ) : (
              <Moon size={16} aria-hidden="true" />
            )}
          </button>
        )}

        <button
          type="button"
          className="btn btn-secondary btn-icon"
          onClick={onOpenKeysModal}
          aria-label="Models & API Keys"
          title={
            health?.chatSetting && health?.generationSetting
              ? `Models & Keys · Chat: ${health.chatSetting.model} · Gen: ${health.generationSetting.model}`
              : 'Models & API Keys'
          }
        >
          <KeyRound size={16} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
