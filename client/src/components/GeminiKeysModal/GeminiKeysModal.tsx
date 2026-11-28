import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import { api } from '../../api/client';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import type {
  AiProvider,
  GeminiApiKeyInfo,
  GroqModelOption,
  ProviderSummary,
  TaskModelSetting,
} from '../../types/course';
import { GeminiKeyRow } from './GeminiKeyRow';

interface GeminiKeysModalProps {
  isOpen: boolean;
  onClose: () => void;
  onKeysChanged?: () => void;
}

const DEFAULT_GEMINI_MODELS: GroqModelOption[] = [
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Fast)' },
  { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite (Ultra Fast)' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Deep Reasoning)' },
];

const DEFAULT_GROQ_MODELS: GroqModelOption[] = [
  { id: 'openai/gpt-oss-20b', label: 'OpenAI GPT-OSS 20B (Fastest)' },
  { id: 'openai/gpt-oss-120b', label: 'OpenAI GPT-OSS 120B (Balanced)' },
  { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant' },
  { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile' },
];

function encodeChoice(provider: AiProvider, model: string): string {
  return `${provider}::${model}`;
}

function decodeChoice(encoded: string): TaskModelSetting | null {
  const sep = encoded.indexOf('::');
  if (sep === -1) return null;
  const provider = encoded.slice(0, sep) === 'groq' ? 'groq' : 'gemini';
  const model = encoded.slice(sep + 2).trim();
  if (!model) return null;
  return { provider, model };
}

function withCurrentModel(
  options: GroqModelOption[],
  provider: AiProvider,
  setting: TaskModelSetting
): GroqModelOption[] {
  if (setting.provider !== provider || !setting.model) return options;
  if (options.some((m) => m.id === setting.model)) return options;
  return [...options, { id: setting.model, label: `${setting.model} (Custom)` }];
}

export function GeminiKeysModal({
  isOpen,
  onClose,
  onKeysChanged,
}: GeminiKeysModalProps) {
  const [providerTab, setProviderTab] = useState<AiProvider>('gemini');
  const [keys, setKeys] = useState<GeminiApiKeyInfo[]>([]);
  const [geminiModel, setGeminiModel] = useState('gemini-2.5-flash');
  const [groqModel, setGroqModel] = useState('openai/gpt-oss-20b');
  const [chatSetting, setChatSetting] = useState<TaskModelSetting>({
    provider: 'gemini',
    model: 'gemini-2.5-flash',
  });
  const [generationSetting, setGenerationSetting] = useState<TaskModelSetting>({
    provider: 'gemini',
    model: 'gemini-2.5-flash',
  });
  const [supportedGeminiModels, setSupportedGeminiModels] = useState<
    GroqModelOption[]
  >(DEFAULT_GEMINI_MODELS);
  const [supportedGroqModels, setSupportedGroqModels] = useState<
    GroqModelOption[]
  >(DEFAULT_GROQ_MODELS);
  const [providers, setProviders] = useState<{
    gemini: ProviderSummary;
    groq: ProviderSummary;
  } | null>(null);

  const [customTarget, setCustomTarget] = useState<'chat' | 'generation' | null>(
    null
  );
  const [customProvider, setCustomProvider] = useState<AiProvider>('gemini');
  const [customModelInput, setCustomModelInput] = useState('');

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
      if (res.chatSetting) setChatSetting(res.chatSetting);
      if (res.generationSetting) setGenerationSetting(res.generationSetting);
      if (res.supportedGeminiModels?.length) {
        setSupportedGeminiModels(res.supportedGeminiModels);
      }
      if (res.supportedGroqModels?.length) {
        setSupportedGroqModels(res.supportedGroqModels);
      }
      if (res.providers) setProviders(res.providers);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load AI settings.',
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setCustomTarget(null);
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

  async function saveModelPatch(patch: Parameters<typeof api.updateAiSettings>[0]) {
    if (modelLockRef.current) return;
    modelLockRef.current = true;
    setIsSavingModel(true);
    setNotice(null);
    try {
      const res = await api.updateAiSettings(patch);
      setGeminiModel(res.model);
      setGroqModel(res.groqModel);
      setChatSetting(res.chatSetting);
      setGenerationSetting(res.generationSetting);
      if (res.supportedGeminiModels?.length) {
        setSupportedGeminiModels(res.supportedGeminiModels);
      }
      if (res.supportedGroqModels?.length) {
        setSupportedGroqModels(res.supportedGroqModels);
      }
      if (res.providers) setProviders(res.providers);
      onKeysChanged?.();
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to update AI model setting.',
      });
    } finally {
      modelLockRef.current = false;
      setIsSavingModel(false);
    }
  }

  function handleTaskSelectChange(
    task: 'chat' | 'generation',
    rawValue: string
  ) {
    if (rawValue === '__custom__') {
      const current = task === 'chat' ? chatSetting : generationSetting;
      setCustomTarget(task);
      setCustomProvider(current.provider);
      setCustomModelInput(current.model);
      return;
    }
    const decoded = decodeChoice(rawValue);
    if (!decoded) return;
    setCustomTarget(null);
    if (task === 'chat') {
      void saveModelPatch({
        chatProvider: decoded.provider,
        chatModel: decoded.model,
      });
    } else {
      void saveModelPatch({
        generationProvider: decoded.provider,
        generationModel: decoded.model,
      });
    }
  }

  async function handleSaveCustomModel(e: React.FormEvent) {
    e.preventDefault();
    if (!customTarget || !customModelInput.trim()) return;
    const model = customModelInput.trim();
    if (customTarget === 'chat') {
      await saveModelPatch({ chatProvider: customProvider, chatModel: model });
    } else {
      await saveModelPatch({
        generationProvider: customProvider,
        generationModel: model,
      });
    }
    setCustomTarget(null);
  }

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

  const chatGeminiOptions = withCurrentModel(
    supportedGeminiModels,
    'gemini',
    chatSetting
  );
  const chatGroqOptions = withCurrentModel(
    supportedGroqModels,
    'groq',
    chatSetting
  );
  const genGeminiOptions = withCurrentModel(
    supportedGeminiModels,
    'gemini',
    generationSetting
  );
  const genGroqOptions = withCurrentModel(
    supportedGroqModels,
    'groq',
    generationSetting
  );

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
              AI Models &amp; API Keys
            </h2>
            <p className="panel-subtitle mono">
              Chat: {chatSetting.model} · Generation: {generationSetting.model}
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-ghost btn-xs btn-icon"
            aria-label="Close AI models and API keys dialog"
            onClick={onClose}
            disabled={isAdding}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <section className="ai-settings-card" aria-label="AI model selection by task">
            <div className="form-grid form-grid--two">
              <div className="field">
                <label htmlFor="chat-model-select" className="field-label">
                  Chat AI Model
                </label>
                <select
                  id="chat-model-select"
                  className="field-select mono"
                  value={encodeChoice(chatSetting.provider, chatSetting.model)}
                  disabled={isSavingModel || isLoading}
                  onChange={(e) => handleTaskSelectChange('chat', e.target.value)}
                >
                  <optgroup label="Gemini">
                    {chatGeminiOptions.map((m) => (
                      <option key={`chat_g_${m.id}`} value={encodeChoice('gemini', m.id)}>
                        {m.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Groq (Low Latency)">
                    {chatGroqOptions.map((m) => (
                      <option key={`chat_q_${m.id}`} value={encodeChoice('groq', m.id)}>
                        {m.label}
                      </option>
                    ))}
                  </optgroup>
                  <option value="__custom__">Enter custom model ID...</option>
                </select>
                <span className="field-hint">
                  Used in AI Chat (runs {chatSetting.provider === 'groq' ? 'Groq' : 'Gemini'} first, fast non-thinking mode).
                </span>
              </div>

              <div className="field">
                <label htmlFor="generation-model-select" className="field-label">
                  Concept &amp; Lesson Generation Model
                </label>
                <select
                  id="generation-model-select"
                  className="field-select mono"
                  value={encodeChoice(
                    generationSetting.provider,
                    generationSetting.model
                  )}
                  disabled={isSavingModel || isLoading}
                  onChange={(e) =>
                    handleTaskSelectChange('generation', e.target.value)
                  }
                >
                  <optgroup label="Gemini">
                    {genGeminiOptions.map((m) => (
                      <option key={`gen_g_${m.id}`} value={encodeChoice('gemini', m.id)}>
                        {m.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Groq (Low Latency)">
                    {genGroqOptions.map((m) => (
                      <option key={`gen_q_${m.id}`} value={encodeChoice('groq', m.id)}>
                        {m.label}
                      </option>
                    ))}
                  </optgroup>
                  <option value="__custom__">Enter custom model ID...</option>
                </select>
                <span className="field-hint">
                  Used for topic detection, syllabus planning, and lesson generation.
                </span>
              </div>
            </div>

            {customTarget && (
              <form className="ai-custom-model-row" onSubmit={handleSaveCustomModel}>
                <select
                  aria-label="Custom model provider"
                  className="field-select"
                  style={{ width: 'auto' }}
                  value={customProvider}
                  disabled={isSavingModel}
                  onChange={(e) => setCustomProvider(e.target.value as AiProvider)}
                >
                  <option value="gemini">Gemini</option>
                  <option value="groq">Groq</option>
                </select>
                <input
                  type="text"
                  className="field-input mono"
                  aria-label="Custom model ID"
                  placeholder="e.g., gemini-2.5-flash or openai/gpt-oss-20b"
                  value={customModelInput}
                  disabled={isSavingModel}
                  onChange={(e) => setCustomModelInput(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-primary btn-xs"
                  disabled={isSavingModel || !customModelInput.trim()}
                >
                  Apply
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={() => setCustomTarget(null)}
                >
                  Cancel
                </button>
              </form>
            )}
          </section>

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
                  Fallback Model
                </label>
                <select
                  id="groq-model-select"
                  className="field-select mono"
                  style={{ width: 'auto', minWidth: '190px' }}
                  value={groqModel}
                  disabled={isSavingModel || isLoading}
                  onChange={(e) =>
                    void saveModelPatch({ groqModel: e.target.value })
                  }
                >
                  {supportedGroqModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <span className="env-pill mono" title="Default Gemini model and active key count">
                {providers ? `${providers.gemini.active}/${providers.gemini.total} active · ${geminiModel}` : geminiModel}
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
            <div
              className="skeleton-block"
              style={{ height: '72px' }}
              role="status"
              aria-label="Loading saved keys"
            />
          ) : filteredKeys.length === 0 ? (
            <div
              role="status"
              style={{
                padding: '16px',
                border: '1px dashed var(--border-strong)',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--surface-inset)',
                textAlign: 'center',
                color: 'var(--text-2)',
                fontSize: 'var(--text-meta-size)',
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
