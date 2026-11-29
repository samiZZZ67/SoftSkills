import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Loader2,
  Maximize2,
  Minimize2,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api } from '../../api/client';
import type {
  AiProvider,
  ChatMessage,
  GroqModelOption,
  HealthStatus,
  TaskModelSetting,
} from '../../types/course';
import { CopilotHoverAnchor } from './CopilotHoverAnchor';

interface AiChatWidgetProps {
  activeCourseId: string | null;
  health?: HealthStatus | null;
  onSettingsChanged?: () => void;
}

function canUseHover(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches
  );
}

export function AiChatWidget({
  activeCourseId,
  health,
  onSettingsChanged,
}: AiChatWidgetProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  useEffect(() => {
    function onToggleChat() {
      setIsOpen((prev) => {
        const next = !prev;
        setIsPinned(next);
        return next;
      });
    }
    window.addEventListener('ctg:toggle-chat', onToggleChat);
    return () => window.removeEventListener('ctg:toggle-chat', onToggleChat);
  }, []);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isSavingModel, setIsSavingModel] = useState(false);
  const [chatModelOverride, setChatModelOverride] =
    useState<TaskModelSetting | null>(null);

  const activeChatSetting: TaskModelSetting = chatModelOverride ||
    health?.chatSetting || {
      provider: 'gemini',
      model: health?.geminiModel || 'gemini-2.5-flash',
    };

  const geminiModels: GroqModelOption[] = health?.supportedGeminiModels || [
    { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Fast)' },
    { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite (Ultra Fast)' },
    { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
  ];
  const groqModels: GroqModelOption[] = health?.supportedGroqModels || [
    { id: 'openai/gpt-oss-20b', label: 'OpenAI GPT-OSS 20B (Fastest)' },
    { id: 'openai/gpt-oss-120b', label: 'OpenAI GPT-OSS 120B' },
    { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant' },
    { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile' },
  ];

  useEffect(() => {
    if (health?.chatSetting) {
      setChatModelOverride(null);
    }
  }, [health?.chatSetting?.provider, health?.chatSetting?.model]);

  async function handleQuickChatModelChange(encoded: string) {
    const sep = encoded.indexOf('::');
    if (sep === -1) return;
    const provider: AiProvider =
      encoded.slice(0, sep) === 'groq' ? 'groq' : 'gemini';
    const model = encoded.slice(sep + 2).trim();
    if (!model) return;
    setChatModelOverride({ provider, model });
    setIsSavingModel(true);
    try {
      const updated = await api.updateAiSettings({
        chatProvider: provider,
        chatModel: model,
      });
      setChatModelOverride(updated.chatSetting);
      onSettingsChanged?.();
    } catch {
      setChatModelOverride(null);
    } finally {
      setIsSavingModel(false);
    }
  }

  const sendLockRef = useRef(false);
  const messagesRef = useRef<ChatMessage[]>([]);
  messagesRef.current = messages;

  const hoverCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverOpenedAtRef = useRef<number>(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, messages]);

  useEffect(() => {
    return () => {
      if (hoverCloseTimerRef.current) {
        clearTimeout(hoverCloseTimerRef.current);
      }
    };
  }, []);

  const syncTextareaHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(110, Math.max(36, el.scrollHeight))}px`;
  }, []);

  const handleTransferTextToInput = useCallback(
    (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed) return;

      setIsOpen(true);
      setIsPinned(true);
      setInput((prev) => {
        const existing = prev.trim();
        if (!existing) return `${trimmed}\n`;
        return `${prev.replace(/\s+$/, '')}\n\n${trimmed}\n`;
      });

      requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.focus();
        const len = el.value.length;
        el.setSelectionRange(len, len);
        syncTextareaHeight();
      });
    },
    [syncTextareaHeight]
  );

  const submitMessage = useCallback(
    async (rawText: string) => {
      if (sendLockRef.current) return;
      const text = rawText.trim();
      if (!text) return;

      sendLockRef.current = true;
      setIsOpen(true);
      setIsPinned(true);
      setIsSending(true);

      const userMsg: ChatMessage = {
        id: `u_${Date.now()}`,
        role: 'user',
        content: text,
      };
      const historySnapshot = messagesRef.current
        .filter(
          (m): m is ChatMessage & { role: 'user' | 'assistant' } =>
            m.role === 'user' || m.role === 'assistant'
        )
        .map(({ role, content }) => ({ role, content }));

      setMessages((prev) => [...prev, userMsg]);

      try {
        const res = await api.sendAiChat({
          message: text,
          history: historySnapshot,
          courseId: activeCourseId,
        });
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            content: res.reply,
            model: res.model,
          },
        ]);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e_${Date.now()}`,
            role: 'error',
            content: err instanceof Error ? err.message : 'AI request failed.',
          },
        ]);
      } finally {
        sendLockRef.current = false;
        setIsSending(false);
      }
    },
    [activeCourseId]
  );

  function cancelHoverClose() {
    if (hoverCloseTimerRef.current) {
      clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  }

  function handleLauncherMouseEnter(e: React.PointerEvent) {
    if (e.pointerType !== 'mouse' || !canUseHover()) return;
    cancelHoverClose();
    if (!isOpen) {
      hoverOpenedAtRef.current = Date.now();
      setIsOpen(true);
      setIsPinned(false);
    }
  }

  function handleLauncherMouseLeave(e: React.PointerEvent) {
    if (e.pointerType !== 'mouse' || !canUseHover() || isPinned) return;
    cancelHoverClose();
    hoverCloseTimerRef.current = setTimeout(() => {
      setIsOpen(false);
    }, 240);
  }

  function handleLauncherClick() {
    cancelHoverClose();
    if (!isOpen) {
      setIsOpen(true);
      setIsPinned(true);
      return;
    }
    if (!isPinned && Date.now() - hoverOpenedAtRef.current < 450) {
      setIsPinned(true);
      return;
    }
    setIsOpen(false);
    setIsPinned(false);
  }

  async function handleFormSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    const text = input.trim();
    if (!text || sendLockRef.current) return;
    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = '36px';
    }
    await submitMessage(text);
  }

  return (
    <>
      <CopilotHoverAnchor onTransferText={handleTransferTextToInput} />

      <div
        className="ai-widget-root"
        onPointerEnter={handleLauncherMouseEnter}
        onPointerLeave={handleLauncherMouseLeave}
      >
        {isOpen && (
          <section
            className={`ai-chat-panel ${isExpanded ? 'ai-chat-panel--expanded' : ''}`}
            aria-label="AI Course Assistant"
            onMouseDown={() => setIsPinned(true)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                setIsOpen(false);
                setIsPinned(false);
              }
            }}
          >
            <div className="ai-chat-header">
              <div className="ai-chat-title-wrap" style={{ minWidth: 0, flex: 1 }}>
                <span
                  className="ai-dot-btn ai-dot-btn--sm"
                  aria-hidden="true"
                  style={{ cursor: 'default', boxShadow: 'none', flexShrink: 0 }}
                >
                  <span className="ai-dot-core" />
                </span>
                <h2 className="ai-chat-title">AI Chat</h2>
                <select
                  aria-label="Chat AI model"
                  className="ai-chat-model-select mono"
                  value={`${activeChatSetting.provider}::${activeChatSetting.model}`}
                  disabled={isSending || isSavingModel}
                  onChange={(e) => void handleQuickChatModelChange(e.target.value)}
                  title={`Chat AI model: ${activeChatSetting.model}`}
                >
                  <optgroup label="Gemini">
                    {geminiModels.map((m) => (
                      <option key={`qw_g_${m.id}`} value={`gemini::${m.id}`}>
                        {m.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Groq (Fast)">
                    {groqModels.map((m) => (
                      <option key={`qw_q_${m.id}`} value={`groq::${m.id}`}>
                        {m.label}
                      </option>
                    ))}
                  </optgroup>
                  {!geminiModels.some((m) => m.id === activeChatSetting.model) &&
                    !groqModels.some((m) => m.id === activeChatSetting.model) && (
                      <option
                        value={`${activeChatSetting.provider}::${activeChatSetting.model}`}
                      >
                        {activeChatSetting.model}
                      </option>
                    )}
                </select>
              </div>

              <div className="ai-chat-actions">
                {messages.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs btn-icon"
                    aria-label="Clear chat messages"
                    disabled={isSending}
                    onClick={() => setMessages([])}
                    title="Clear messages"
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-xs btn-icon"
                  aria-label={isExpanded ? 'Collapse chat' : 'Expand chat'}
                  onClick={() => setIsExpanded((v) => !v)}
                  title={isExpanded ? 'Collapse' : 'Expand'}
                >
                  {isExpanded ? (
                    <Minimize2 size={13} aria-hidden="true" />
                  ) : (
                    <Maximize2 size={13} aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs btn-icon"
                  aria-label="Close AI chat"
                  onClick={() => {
                    setIsOpen(false);
                    setIsPinned(false);
                  }}
                  title="Close"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="ai-chat-messages" role="log" aria-live="polite">
              {messages.length === 0 ? (
                <div className="ai-chat-empty">
                  Ask a question or click the AI dot on selected text.
                </div>
              ) : (
                messages.map((msg) => (
                  <div key={msg.id} className={`ai-msg ai-msg--${msg.role}`}>
                    {msg.role === 'assistant' ? (
                      <>
                        <Markdown remarkPlugins={[remarkGfm]}>
                          {msg.content}
                        </Markdown>
                        {msg.model && (
                          <div className="ai-msg-model mono">{msg.model}</div>
                        )}
                      </>
                    ) : (
                      msg.content
                    )}
                  </div>
                ))
              )}
              {isSending && (
                <div
                  className="ai-msg ai-msg--assistant"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                  }}
                >
                  <Loader2 size={14} className="spin" aria-hidden="true" />
                  <span>Thinking...</span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            <form className="ai-chat-composer" onSubmit={handleFormSubmit}>
              <textarea
                ref={textareaRef}
                className="ai-chat-input"
                rows={1}
                aria-label="Message AI chat"
                placeholder="Type instructions and press Send..."
                value={input}
                disabled={isSending}
                onFocus={() => setIsPinned(true)}
                onChange={(e) => {
                  setInput(e.target.value);
                  syncTextareaHeight();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleFormSubmit();
                  }
                }}
              />
              <button
                type="submit"
                className="ai-chat-send-btn"
                disabled={isSending || !input.trim()}
                aria-label="Send message"
                aria-busy={isSending}
              >
                {isSending ? (
                  <Loader2 size={14} className="spin" aria-hidden="true" />
                ) : (
                  <Send size={14} aria-hidden="true" />
                )}
              </button>
            </form>
          </section>
        )}

        <button
          type="button"
          className={`ai-dot-btn ${isOpen ? 'ai-dot-btn--open' : ''}`}
          aria-expanded={isOpen}
          aria-label={isOpen ? 'Close AI chat' : 'Open AI chat'}
          onClick={handleLauncherClick}
        >
          <span className="ai-dot-core" aria-hidden="true" />
        </button>
      </div>
    </>
  );
}
