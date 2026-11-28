import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { api } from '../../api/client';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import type {
  AiProvider,
  GeminiApiKeyInfo,
  GroqModelOption,
  ProviderSummary,
} from '../../types/course';
import { GeminiKeyRow } from './GeminiKeyRow';

interface GeminiKeysModalProps {
  isOpen: boolean;
  onClose: () => void;
  onKeysChanged?: () => void;
}

export function GeminiKeysModal({
  isOpen,
  onClose,
  onKeysChanged,
}: GeminiKeysModalProps) {
  const [providerTab, setProviderTab] = useState<AiProvider>('gemini');
  const [keys, setKeys] = useState<GeminiApiKeyInfo[]>([]);
  const [geminiModel, setGeminiModel] = useState('gemini-3.5-flash');
  const [groqModel, setGroqModel] = useState('llama-3.3-70b-versatile');
  const [supportedGroqModels, setSupportedGroqModels] = useState<GroqModelOption[]>([
    { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile' },
    { id: 'openai/gpt-oss-120b', label: 'OpenAI GPT-OSS 120B' },
    { id: 'openai/gpt-oss-20b', label: 'OpenAI GPT-OSS 20B' },
    { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant' },
  ]);
  const [providers, setProviders] = useState<{
    gemini: ProviderSummary;
    groq: ProviderSummary;
  } | null>(null);

  const [apiKeyInput, setApiKeyInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [isSavingModel, setIsSavingModel] = useState(false);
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
  const modelLockRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useDialogFocus(isOpen, dialogRef, closeBtnRef, onClose, !isAdding);

  const loadKeys = useCallback(async () => {
    setIsLoading(true);
    setNotice(null);
    try {
      const res = await api.listGeminiKeys();
      setKeys(res.keys);
      setGeminiModel(res.model);
      if (res.groqModel) setGroqModel(res.groqModel);
      if (res.supportedGroqModels?.length) {
        setSupportedGroqModels(res.supportedGroqModels);
      }
      if (res.providers) setProviders(res.providers);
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

  const filteredKeys = keys.filter(
    (k) => (k.provider || 'gemini') === providerTab
  );
  const geminiReadyCount = keys.filter(
    (k) => (k.provider || 'gemini') === 'gemini' && k.status === 'active'
  ).length;
  const groqReadyCount = keys.filter(
    (k) => k.provider === 'groq' && k.status === 'active'
  ).length;

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (addLockRef.current) return;
    const raw = apiKeyInput.trim();
    if (!raw) {
      setNotice({
        kind: 'error',
        text: `Enter a ${providerTab === 'groq' ? 'Groq' : 'Gemini'} API key.`,
      });
      return;
    }

    addLockRef.current = true;
    setIsAdding(true);
    setNotice(null);
    try {
      const res = await api.addGeminiKey(raw, labelInput.trim(), providerTab);
      setKeys((prev) => [...prev, res.key]);
      setApiKeyInput('');
      setLabelInput('');
      onKeysChanged?.();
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

  async function handleGroqModelChange(nextModel: string) {
    if (modelLockRef.current) return;
    modelLockRef.current = true;
    setIsSavingModel(true);
    setNotice(null);
    try {
      const res = await api.updateAiSettings(nextModel);
      setGroqModel(res.groqModel);
      if (res.providers) setProviders(res.providers);
      onKeysChanged?.();
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to update Groq model.',
      });
    } finally {
      modelLockRef.current = false;
      setIsSavingModel(false);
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
      onKeysChanged?.();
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
      onKeysChanged?.();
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
      aria-labelledby="ai-keys-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isAdding) onClose();
      }}
    >
      <div ref={dialogRef} className="modal-card modal-card--wide">
        <div className="modal-header">
          <div>
            <h2 id="ai-keys-title" className="panel-title">
              AI Providers &amp; API Keys
            </h2>
            <p className="panel-subtitle mono">
              Primary: {geminiModel} · Fallback: {groqModel}
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-ghost btn-xs btn-icon"
            aria-label="Close API keys dialog"
            onClick={onClose}
            disabled={isAdding}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div className="provider-tabs">
            <div className="segmented" role="tablist" aria-label="AI Provider">
              <button
                type="button"
                role="tab"
                aria-selected={providerTab === 'gemini'}
                className={`segmented-btn ${providerTab === 'gemini' ? 'segmented-btn--active' : ''}`}
                onClick={() => {
                  setProviderTab('gemini');
                  setNotice(null);
                }}
              >
                <span>Gemini</span>
                <span className="mono">({geminiReadyCount})</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={providerTab === 'groq'}
                className={`segmented-btn ${providerTab === 'groq' ? 'segmented-btn--active' : ''}`}
                onClick={() => {
                  setProviderTab('groq');
                  setNotice(null);
                }}
              >
                <span>Groq</span>
                <span className="mono">({groqReadyCount})</span>
              </button>
            </div>

            {providerTab === 'groq' ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <label htmlFor="groq-model-select" className="field-label">
                  Model
                </label>
                <select
                  id="groq-model-select"
                  className="field-select mono"
                  style={{ width: 'auto', minWidth: '190px' }}
                  value={groqModel}
                  disabled={isSavingModel || isLoading}
                  onChange={(e) => void handleGroqModelChange(e.target.value)}
                >
                  {supportedGroqModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <span className="env-pill mono" title="Primary model with automatic fallback to Groq">
                {providers ? `${providers.gemini.active}/${providers.gemini.total} active` : geminiModel}
              </span>
            )}
          </div>

          <form onSubmit={handleAdd} className="form-grid form-grid--three" style={{ alignItems: 'end' }}>
            <div className="field">
              <label htmlFor="new-ai-key" className="field-label">
                {providerTab === 'groq' ? 'Groq API Key' : 'Gemini API Key'}
              </label>
              <input
                id="new-ai-key"
                type="password"
                autoComplete="off"
                className="field-input mono"
                placeholder={providerTab === 'groq' ? 'gsk_...' : 'AIza... or AQ....'}
                value={apiKeyInput}
                disabled={isAdding}
                onChange={(e) => setApiKeyInput(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="new-ai-label" className="field-label">
                Label
              </label>
              <input
                id="new-ai-label"
                type="text"
                className="field-input"
                placeholder={providerTab === 'groq' ? 'e.g., Groq Backup' : 'e.g., Primary Key'}
                value={labelInput}
                disabled={isAdding}
                onChange={(e) => setLabelInput(e.target.value)}
              />
            </div>

            <div>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                style={{ width: '100%' }}
                disabled={isAdding || !apiKeyInput.trim()}
                aria-busy={isAdding}
              >
                {isAdding ? (
                  <Loader2 size={13} className="spin" aria-hidden="true" />
                ) : (
                  <Plus size={13} aria-hidden="true" />
                )}
                <span>{isAdding ? 'Checking...' : `Add ${providerTab === 'groq' ? 'Groq' : 'Gemini'} Key`}</span>
              </button>
            </div>
          </form>

          {notice && (
            <div
              className={`alert ${notice.kind === 'error' ? 'alert--error' : 'alert--warning'}`}
              style={{ padding: '0.45rem 0.65rem', fontSize: '0.78rem' }}
              role="alert"
            >
              <span>{notice.text}</span>
            </div>
          )}

          {isLoading ? (
            <div className="skeleton" style={{ height: '72px' }} />
          ) : filteredKeys.length === 0 ? (
            <div
              role="status"
              style={{
                padding: '0.75rem',
                border: '1px dashed var(--border-strong)',
                borderRadius: 'var(--radius-md)',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: '0.8125rem',
              }}
            >
              No {providerTab === 'groq' ? 'Groq' : 'Gemini'} keys saved.
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table data-table--compact">
                <thead>
                  <tr>
                    <th scope="col">Label</th>
                    <th scope="col">Provider</th>
                    <th scope="col">Key</th>
                    <th scope="col">Status</th>
                    <th scope="col">Reqs</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredKeys.map((item) => (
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
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
