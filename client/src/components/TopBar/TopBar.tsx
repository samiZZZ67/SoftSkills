import {
  BookOpenCheck,
  Keyboard,
  KeyRound,
  LogIn,
  LogOut,
  Menu,
  MonitorDown,
  Moon,
  Sun,
} from 'lucide-react';
import type { ThemeMode } from '../../hooks/useTheme';
import type { HealthStatus } from '../../types/course';

interface TopBarProps {
  health: HealthStatus | null;
  onOpenKeysModal: () => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
  onOpenMobileSidebar?: () => void;
  onHamburgerMouseEnter?: () => void;
  onHamburgerMouseLeave?: () => void;
  isSidebarExpanded?: boolean;
  onOpenShortcuts?: () => void;
  isPwaInstalled?: boolean;
  onInstallPwa?: () => void;
  authenticated?: boolean;
  authUsername?: string | null;
  authLocked?: boolean;
  onOpenLogin?: () => void;
  onLogout?: () => void;
}

export function TopBar({
  health,
  onOpenKeysModal,
  theme = 'light',
  onToggleTheme,
  onOpenMobileSidebar,
  onHamburgerMouseEnter,
  onHamburgerMouseLeave,
  isSidebarExpanded = false,
  onOpenShortcuts,
  isPwaInstalled = false,
  onInstallPwa,
  authenticated = false,
  authUsername = null,
  authLocked = false,
  onOpenLogin,
  onLogout,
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
        {!authLocked && onOpenMobileSidebar && (
          <button
            type="button"
            className="btn btn-secondary btn-icon"
            onClick={onOpenMobileSidebar}
            onMouseEnter={onHamburgerMouseEnter}
            onMouseLeave={onHamburgerMouseLeave}
            aria-label="Toggle courses sidebar"
            aria-expanded={isSidebarExpanded}
            aria-controls="course-sidebar"
            title="Hover to expand · Click to pin (B)"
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
        {!authLocked && providerSummary && (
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

        {!isPwaInstalled && onInstallPwa && (
          <button
            type="button"
            className="btn btn-secondary btn-icon"
            onClick={onInstallPwa}
            aria-label="Install app"
            title="Install app"
          >
            <MonitorDown size={16} aria-hidden="true" />
          </button>
        )}

        {!authLocked && onOpenShortcuts && (
          <button
            type="button"
            className="btn btn-secondary btn-icon topbar-shortcuts-btn"
            onClick={onOpenShortcuts}
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
          >
            <Keyboard size={16} aria-hidden="true" />
          </button>
        )}

        {onToggleTheme && (
          <button
            type="button"
            className="btn btn-secondary btn-icon"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light theme (D)' : 'Dark theme (D)'}
            aria-pressed={theme === 'dark'}
          >
            {theme === 'dark' ? (
              <Sun size={16} aria-hidden="true" />
            ) : (
              <Moon size={16} aria-hidden="true" />
            )}
          </button>
        )}

        {!authLocked && (
          <button
            type="button"
            className="btn btn-secondary btn-icon"
            onClick={onOpenKeysModal}
            aria-label="Models & API Keys"
            title={
              health?.chatSetting && health?.generationSetting
                ? `Models & Keys (M) · Chat: ${health.chatSetting.model} · Gen: ${health.generationSetting.model}`
                : 'Models & API Keys (M)'
            }
          >
            <KeyRound size={16} aria-hidden="true" />
          </button>
        )}

        {authenticated ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm topbar-auth-btn"
            onClick={onLogout}
            aria-label={`Log out (${authUsername || 'user'})`}
            title={`Signed in as ${authUsername || 'user'} · Log out`}
          >
            <LogOut size={15} aria-hidden="true" />
            <span className="topbar-auth-label">{authUsername || 'Logout'}</span>
          </button>
        ) : (
          onOpenLogin && (
            <button
              type="button"
              className="btn btn-primary btn-sm topbar-auth-btn"
              onClick={onOpenLogin}
              aria-label="Login"
              title="Login with username and master password"
            >
              <LogIn size={15} aria-hidden="true" />
              <span>Login</span>
            </button>
          )
        )}
      </div>
    </header>
  );
}
