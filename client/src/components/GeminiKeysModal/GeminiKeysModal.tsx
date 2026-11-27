import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { api } from '../../api/client';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import type { GeminiApiKeyInfo } from '../../types/course';
import { GeminiKeyRow } from './GeminiKeyRow';

interface GeminiKeysModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function GeminiKeysModal({ isOpen, onClose }: GeminiKeysModalProps) {
  const [keys, setKeys] = useState<GeminiApiKeyInfo[]>([]);
  const [modelName, setModelName] = useState('gemini-3.5-flash');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [busyOp, setBusyOp] = useState<{
    id: string;
    op: 'test' | 'remove';
  } | null>(null);
  const [notice, setNotice] = useState<{
    kind: 'error' | 'info';
    text: string;
  } | null>(null);

  const addLockRef = useRef(false);
  const keyOpLockRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useDialogFocus(isOpen, dialogRef, closeBtnRef, onClose, !isAdding);

  const loadKeys = useCallback(async () => {
    setIsLoading(true);
    setNotice(null);
    try {
      const res = await api.listGeminiKeys();
      setKeys(res.keys);
      setModelName(res.model);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load API keys.',
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      void loadKeys();
    }
  }, [isOpen, loadKeys]);

  if (!isOpen) return null;

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (addLockRef.current) return;
    const raw = apiKeyInput.trim();
    if (!raw) {
      setNotice({ kind: 'error', text: 'Enter a Gemini API key.' });
      return;
    }

    addLockRef.current = true;
    setIsAdding(true);
    setNotice(null);
    try {
      const res = await api.addGeminiKey(raw, labelInput.trim());
      setKeys((prev) => [...prev, res.key]);
      setApiKeyInput('');
      setLabelInput('');
      if (res.warning) {
        setNotice({ kind: 'info', text: res.warning });
      }
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to add key.',
      });
    } finally {
      addLockRef.current = false;
      setIsAdding(false);
    }
  }

  async function handleTest(id: string) {
    if (keyOpLockRef.current) return;
    keyOpLockRef.current = true;
    setBusyOp({ id, op: 'test' });
    setNotice(null);
    try {
      const res = await api.testGeminiKey(id);
      if (res.key) {
        setKeys((prev) => prev.map((k) => (k.id === id ? res.key! : k)));
      }
      if (res.warning) {
        setNotice({ kind: 'info', text: res.warning });
      }
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Key test failed.',
      });
      await loadKeys();
    } finally {
      keyOpLockRef.current = false;
      setBusyOp(null);
    }
  }

  async function handleRemove(id: string) {
    if (keyOpLockRef.current) return;
    keyOpLockRef.current = true;
    setBusyOp({ id, op: 'remove' });
    setNotice(null);
    try {
      await api.deleteGeminiKey(id);
      setKeys((prev) => prev.filter((k) => k.id !== id));
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to remove key.',
      });
    } finally {
      keyOpLockRef.current = false;
      setBusyOp(null);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gemini-keys-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isAdding) onClose();
      }}
    >
      <div ref={dialogRef} className="modal-card modal-card--wide">
        <div className="modal-header">
          <div>
            <h2 id="gemini-keys-title" className="panel-title">
              Gemini API Keys
            </h2>
            <p className="panel-subtitle mono">Model: {modelName}</p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="Close API keys dialog"
            onClick={onClose}
            disabled={isAdding}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <form onSubmit={handleAdd} className="form-grid form-grid--three" style={{ alignItems: 'end' }}>
            <div className="field">
              <label htmlFor="new-gemini-key" className="field-label">
                API Key
              </label>
              <input
                id="new-gemini-key"
                type="password"
                autoComplete="off"
                className="field-input mono"
                placeholder="AIza..."
                value={apiKeyInput}
                disabled={isAdding}
                onChange={(e) => setApiKeyInput(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="new-gemini-label" className="field-label">
                Label (optional)
              </label>
              <input
                id="new-gemini-label"
                type="text"
                className="field-input"
                placeholder="e.g., Backup Key"
                value={labelInput}
                disabled={isAdding}
                onChange={(e) => setLabelInput(e.target.value)}
              />
            </div>

            <div>
              <button
                type="submit"
                className="btn btn-primary"
                style={{ width: '100%' }}
                disabled={isAdding || !apiKeyInput.trim()}
                aria-busy={isAdding}
              >
                {isAdding ? (
                  <Loader2 size={15} className="spin" aria-hidden="true" />
                ) : (
                  <Plus size={15} aria-hidden="true" />
                )}
                <span>{isAdding ? 'Validating...' : 'Add Key'}</span>
              </button>
            </div>
          </form>

          {notice && (
            <div
              className={`alert ${notice.kind === 'error' ? 'alert--error' : 'alert--warning'}`}
              role="alert"
            >
              <span>{notice.text}</span>
            </div>
          )}

          {isLoading ? (
            <div className="skeleton" style={{ height: '72px' }} />
          ) : keys.length === 0 ? (
            <div
              role="status"
              style={{
                padding: '1rem',
                border: '1px dashed var(--border-strong)',
                borderRadius: 'var(--radius-md)',
                textAlign: 'center',
                color: 'var(--text-muted)',
              }}
            >
              No Gemini API keys added yet.
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Label</th>
                    <th scope="col">Key</th>
                    <th scope="col">Status</th>
                    <th scope="col">Requests</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {keys.map((item) => (
                    <GeminiKeyRow
                      key={item.id}
                      item={item}
                      busyOp={busyOp}
                      onTest={handleTest}
                      onRemove={handleRemove}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
