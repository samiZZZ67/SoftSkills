import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Loader2, LockKeyhole, LogIn, X } from 'lucide-react';
import { useDialogFocus } from '../../hooks/useDialogFocus';

interface LoginModalProps {
  isOpen: boolean;
  authConfigured: boolean;
  isBlocking?: boolean;
  onClose: () => void;
  onLogin: (username: string, password: string) => Promise<unknown>;
}

export function LoginModal({
  isOpen,
  authConfigured,
  isBlocking = false,
  onClose,
  onLogin,
}: LoginModalProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLFormElement>(null);
  const userInputRef = useRef<HTMLInputElement>(null);

  useDialogFocus(
    isOpen,
    dialogRef,
    userInputRef,
    onClose,
    !isSubmitting && !isBlocking
  );

  useEffect(() => {
    if (isOpen) {
      setError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);
    setIsSubmitting(true);
    try {
      await onLogin(username, password);
      setPassword('');
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Login failed.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting && !isBlocking) {
          onClose();
        }
      }}
    >
      <form
        ref={dialogRef}
        className="modal-dialog modal-dialog--sm"
        onSubmit={handleSubmit}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <LockKeyhole size={18} aria-hidden="true" style={{ color: 'var(--accent-ink)' }} />
            <h2 id="login-modal-title" className="modal-title">
              {authConfigured ? 'Login' : 'Set Master Login'}
            </h2>
          </div>

          {!isBlocking && (
            <button
              type="button"
              className="btn btn-secondary btn-xs btn-icon"
              onClick={onClose}
              disabled={isSubmitting}
              aria-label="Close"
              title="Close (Esc)"
            >
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="field">
            <label htmlFor="login-username" className="field-label">
              Username
            </label>
            <input
              ref={userInputRef}
              id="login-username"
              type="text"
              autoComplete="username"
              className="field-input"
              value={username}
              placeholder="admin"
              disabled={isSubmitting}
              required
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="login-master-password" className="field-label">
              Master Password
            </label>
            <div className="field-input-group">
              <input
                id="login-master-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={authConfigured ? 'current-password' : 'new-password'}
                className="field-input"
                value={password}
                placeholder="••••••••"
                disabled={isSubmitting}
                required
                minLength={authConfigured ? 1 : 4}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-secondary btn-icon"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide' : 'Show'}
              >
                {showPassword ? (
                  <EyeOff size={16} aria-hidden="true" />
                ) : (
                  <Eye size={16} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <div className="alert alert--error" role="alert">
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="modal-footer">
          {!isBlocking && (
            <button
              type="button"
              className="btn btn-secondary btn-icon"
              onClick={onClose}
              disabled={isSubmitting}
              aria-label="Cancel"
              title="Cancel"
            >
              <X size={15} aria-hidden="true" />
            </button>
          )}
          <button
            type="submit"
            className="btn btn-primary"
            disabled={isSubmitting || !username.trim() || !password}
            aria-busy={isSubmitting}
          >
            {isSubmitting ? (
              <Loader2 size={15} className="spin" aria-hidden="true" />
            ) : (
              <LogIn size={15} aria-hidden="true" />
            )}
            <span>{isSubmitting ? '...' : authConfigured ? 'Login' : 'Lock & Login'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
