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
import type { ChatMessage } from '../../types/course';

interface AiChatWidgetProps {
  activeCourseId: string | null;
}

interface TextPopupState {
  text: string;
  top: number;
  left: number;
}

const TEXT_TARGET_SELECTOR =
  'p, h1, h2, h3, li, pre, blockquote, td, .panel-subtitle, .empty-state-desc, .alert span';

function canUseHover(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches
  );
}

function clampPopupPosition(x: number, y: number): { top: number; left: number } {
  const top = Math.max(8, Math.min(window.innerHeight - 40, y - 34));
  const left = Math.max(8, Math.min(window.innerWidth - 40, x + 10));
  return { top, left };
}

function isIgnoredElement(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return true;
  return Boolean(
    target.closest(
      '.ai-widget-root, .ai-text-popup, button, input, textarea, select, label, [role="tab"], [role="button"]'
    )
  );
}

export function AiChatWidget({ activeCourseId }: AiChatWidgetProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [textPopup, setTextPopup] = useState<TextPopupState | null>(null);

  const sendLockRef = useRef(false);
  const messagesRef = useRef<ChatMessage[]>([]);
  messagesRef.current = messages;

  const hoverCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverOpenedAtRef = useRef<number>(0);
  const textShowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoveredElRef = useRef<Element | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, messages]);

  const sendTextToChat = useCallback(
    async (rawText: string) => {
      if (sendLockRef.current) return;
      const text = rawText.trim();
      if (!text) return;

      sendLockRef.current = true;
      setIsOpen(true);
      setIsPinned(true);
      setIsSending(true);
      setTextPopup(null);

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
        const { reply } = await api.sendAiChat({
          message: text,
          history: historySnapshot,
          courseId: activeCourseId,
        });
        setMessages((prev) => [
          ...prev,
          { id: `a_${Date.now()}`, role: 'assistant', content: reply },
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

  // Global text-hover and text-selection listener that pops up the black-orange dot
  useEffect(() => {
    const clearShowTimer = () => {
      if (textShowTimerRef.current) {
        clearTimeout(textShowTimerRef.current);
        textShowTimerRef.current = null;
      }
    };
    const clearHideTimer = () => {
      if (textHideTimerRef.current) {
        clearTimeout(textHideTimerRef.current);
        textHideTimerRef.current = null;
      }
    };

    const scheduleHidePopup = () => {
      clearShowTimer();
      clearHideTimer();
      textHideTimerRef.current = setTimeout(() => {
        hoveredElRef.current = null;
        setTextPopup(null);
      }, 320);
    };

    const onPointerOver = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !canUseHover()) return;
      if (e.target instanceof Element && e.target.closest('.ai-text-popup')) {
        clearHideTimer();
        return;
      }
      if (isIgnoredElement(e.target)) {
        scheduleHidePopup();
        return;
      }

      const targetEl = (e.target as Element).closest(TEXT_TARGET_SELECTOR);
      if (!targetEl) {
        scheduleHidePopup();
        return;
      }

      const selected = window.getSelection()?.toString().trim() || '';
      const rawText = selected || (targetEl as HTMLElement).innerText?.trim() || '';
      if (rawText.length < 3) {
        scheduleHidePopup();
        return;
      }

      clearHideTimer();
      if (hoveredElRef.current === targetEl) return;

      clearShowTimer();
      const { clientX, clientY } = e;
      textShowTimerRef.current = setTimeout(() => {
        hoveredElRef.current = targetEl;
        const pos = clampPopupPosition(clientX, clientY);
        setTextPopup({ text: rawText.slice(0, 4000), ...pos });
      }, 150);
    };

    const onSelectionChange = () => {
      const sel = window.getSelection();
      const selectedText = sel?.toString().trim() || '';
      if (!selectedText || sel?.rangeCount === 0) return;

      const anchor = sel?.anchorNode?.parentElement;
      if (!anchor || isIgnoredElement(anchor)) return;

      const rect = sel?.getRangeAt(0).getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) return;

      clearShowTimer();
      clearHideTimer();
      const pos = clampPopupPosition(rect.right, rect.top);
      setTextPopup({ text: selectedText.slice(0, 4000), ...pos });
    };

    const onScrollOrKey = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Escape') return;
      clearShowTimer();
      clearHideTimer();
      hoveredElRef.current = null;
      setTextPopup(null);
    };

    document.addEventListener('pointerover', onPointerOver);
    document.addEventListener('selectionchange', onSelectionChange);
    window.addEventListener('scroll', onScrollOrKey, true);
    window.addEventListener('keydown', onScrollOrKey);
    return () => {
      clearShowTimer();
      clearHideTimer();
      document.removeEventListener('pointerover', onPointerOver);
      document.removeEventListener('selectionchange', onSelectionChange);
      window.removeEventListener('scroll', onScrollOrKey, true);
      window.removeEventListener('keydown', onScrollOrKey);
      if (hoverCloseTimerRef.current) clearTimeout(hoverCloseTimerRef.current);
    };
  }, []);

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
    await sendTextToChat(text);
  }

  return (
    <>
      {textPopup && (
        <button
          type="button"
          className="ai-dot-btn ai-dot-btn--sm ai-text-popup"
          style={{ top: `${textPopup.top}px`, left: `${textPopup.left}px` }}
          aria-label="Send hovered text to AI chat"
          onPointerEnter={() => {
            if (textHideTimerRef.current) {
              clearTimeout(textHideTimerRef.current);
              textHideTimerRef.current = null;
            }
          }}
          onClick={() => void sendTextToChat(textPopup.text)}
        >
          <span className="ai-dot-core" aria-hidden="true" />
        </button>
      )}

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
          >
            <div className="ai-chat-header">
              <div className="ai-chat-title-wrap">
                <span
                  className="ai-dot-btn ai-dot-btn--sm"
                  aria-hidden="true"
                  style={{ cursor: 'default', boxShadow: 'none' }}
                >
                  <span className="ai-dot-core" />
                </span>
                <h2 className="ai-chat-title">AI Chat</h2>
              </div>

              <div className="ai-chat-actions">
                {messages.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label="Clear chat messages"
                    disabled={isSending}
                    onClick={() => setMessages([])}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label={isExpanded ? 'Collapse chat' : 'Expand chat'}
                  onClick={() => setIsExpanded((v) => !v)}
                >
                  {isExpanded ? (
                    <Minimize2 size={14} aria-hidden="true" />
                  ) : (
                    <Maximize2 size={14} aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label="Close AI chat"
                  onClick={() => {
                    setIsOpen(false);
                    setIsPinned(false);
                  }}
                >
                  <X size={15} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="ai-chat-messages" role="log" aria-live="polite">
              {messages.length === 0 ? (
                <div className="ai-chat-empty">
                  Ask a question or click the dot on any text to send it here.
                </div>
              ) : (
                messages.map((msg) => (
                  <div key={msg.id} className={`ai-msg ai-msg--${msg.role}`}>
                    {msg.role === 'assistant' ? (
                      <Markdown remarkPlugins={[remarkGfm]}>
                        {msg.content}
                      </Markdown>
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
                className="ai-chat-input"
                rows={1}
                aria-label="Message AI chat"
                placeholder="Type a message..."
                value={input}
                disabled={isSending}
                onFocus={() => setIsPinned(true)}
                onChange={(e) => setInput(e.target.value)}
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
