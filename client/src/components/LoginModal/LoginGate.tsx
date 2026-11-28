import { useState } from 'react';
import { Eye, EyeOff, Loader2, LockKeyhole, LogIn } from 'lucide-react';

interface LoginGateProps {
  authConfigured: boolean;
  onLogin: (username: string, password: string) => Promise<unknown>;
}

export function LoginGate({ authConfigured, onLogin }: LoginGateProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);
    setIsSubmitting(true);
    try {
      await onLogin(username, password);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form
      className="card auth-lock-card"
      onSubmit={handleSubmit}
      aria-labelledby="gate-login-title"
    >
      <div className="auth-lock-header">
        <div className="empty-state-icon" aria-hidden="true">
          <LockKeyhole size={20} />
        </div>
        <div>
          <h2 id="gate-login-title" className="panel-title">
            {authConfigured ? 'Login' : 'Create Master Login'}
          </h2>
          {!authConfigured && (
            <p className="panel-subtitle">Set username &amp; master password</p>
          )}
        </div>
      </div>

      <div className="field">
        <label htmlFor="gate-login-username" className="field-label">
          Username
        </label>
        <input
          id="gate-login-username"
          type="text"
          autoComplete="username"
          className="field-input"
          value={username}
          placeholder="admin"
          disabled={isSubmitting}
          required
          autoFocus
          onChange={(e) => setUsername(e.target.value)}
        />
      </div>

      <div className="field">
        <label htmlFor="gate-login-password" className="field-label">
          Master Password
        </label>
        <div className="field-input-group">
          <input
            id="gate-login-password"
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

      <button
        type="submit"
        className="btn btn-primary"
        style={{ width: '100%' }}
        disabled={isSubmitting || !username.trim() || !password}
        aria-busy={isSubmitting}
      >
        {isSubmitting ? (
          <Loader2 size={16} className="spin" aria-hidden="true" />
        ) : (
          <LogIn size={16} aria-hidden="true" />
        )}
        <span>{isSubmitting ? '...' : authConfigured ? 'Login' : 'Set & Login'}</span>
      </button>
    </form>
  );
}
