import { useEffect, useState } from 'react';
import { Check, ChevronDown, Copy, Loader2, ShieldCheck } from 'lucide-react';
import type { CourseTopic } from '../../types/course';
import { parseTelegramIdentifier } from '../../utils/telegramIdentifier';
import { TopicMappingTable } from './TopicMappingTable';

interface TelegramGroupCardProps {
  telegramChatId: string;
  telegramGroupName: string;
  topics: CourseTopic[];
  isVerifying: boolean;
  isDetecting: boolean;
  isLocked: boolean;
  onChangeChatId: (v: string) => void;
  onChangeGroupName: (v: string) => void;
  onVerifyGroup: () => void;
  onDetectTopics: () => void;
  onChangeTopics: (topics: CourseTopic[]) => void;
}

export function TelegramGroupCard({
  telegramChatId,
  telegramGroupName,
  topics,
  isVerifying,
  isDetecting,
  isLocked,
  onChangeChatId,
  onChangeGroupName,
  onVerifyGroup,
  onDetectTopics,
  onChangeTopics,
}: TelegramGroupCardProps) {
  const [isOpen, setIsOpen] = useState(true);
  const [copiedChatId, setCopiedChatId] = useState(false);

  const trimmed = telegramChatId.trim();
  const parsedGroup = trimmed ? parseTelegramIdentifier(trimmed) : null;
  const mappedCount = topics.filter(
    (t) => t.message_thread_id && t.message_thread_id > 1
  ).length;
  const allMapped = topics.length > 0 && mappedCount === topics.length;

  useEffect(() => {
    if (!copiedChatId) return;
    const t = setTimeout(() => setCopiedChatId(false), 1800);
    return () => clearTimeout(t);
  }, [copiedChatId]);

  async function handleCopyChatId() {
    if (!parsedGroup || !parsedGroup.ok) return;
    try {
      await navigator.clipboard.writeText(parsedGroup.value.chatId);
      setCopiedChatId(true);
    } catch {
      // Ignore if clipboard unavailable
    }
  }

  return (
    <section className="panel" aria-labelledby="tg-group-heading">
      <div className={`accordion-header ${!isOpen ? 'accordion-header--collapsed' : ''}`}>
        <button
          type="button"
          className="accordion-trigger"
          aria-expanded={isOpen}
          aria-controls="tg-group-body"
          onClick={() => setIsOpen((v) => !v)}
        >
          <div className="accordion-trigger-text">
            <h2 id="tg-group-heading" className="panel-title">
              Telegram Routing
            </h2>
            <p className="panel-subtitle">
              {parsedGroup && parsedGroup.ok ? (
                <span className="mono">{parsedGroup.value.chatId}</span>
              ) : (
                <span>No group</span>
              )}
              {' · '}
              <span className="tabular">
                {mappedCount}/{topics.length}
              </span>
            </p>
          </div>

          <div className="accordion-trigger-right">
            {topics.length > 0 && (
              <span
                className={`status-chip ${
                  allMapped ? 'status-chip--success' : 'status-chip--warning'
                }`}
              >
                <span className="status-dot" aria-hidden="true" />
                <span>
                  {mappedCount}/{topics.length}
                </span>
              </span>
            )}
            <ChevronDown
              size={18}
              className={`accordion-chevron ${isOpen ? 'accordion-chevron--open' : ''}`}
              aria-hidden="true"
            />
          </div>
        </button>

        <div className="accordion-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm btn-icon"
            onClick={onVerifyGroup}
            disabled={isVerifying || isLocked}
            aria-busy={isVerifying}
            aria-label="Verify Telegram group"
            title="Check Telegram group"
          >
            {isVerifying ? (
              <Loader2 size={15} className="spin" aria-hidden="true" />
            ) : (
              <ShieldCheck size={15} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {isOpen && (
        <div id="tg-group-body" className="panel-body">
          {parsedGroup && parsedGroup.ok && (
            <div className="routing-chat-row">
              <div className="routing-chat-meta">
                <code className="mono" style={{ fontSize: '13px', fontWeight: 600 }}>
                  {parsedGroup.value.chatId}
                </code>
                {parsedGroup.value.messageThreadId !== null && (
                  <span className="status-chip status-chip--accent mono">
                    #{parsedGroup.value.messageThreadId}
                  </span>
                )}
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-xs btn-icon"
                onClick={handleCopyChatId}
                aria-label="Copy chat ID"
                title={copiedChatId ? 'Copied' : 'Copy chat ID'}
              >
                {copiedChatId ? (
                  <Check size={13} aria-hidden="true" />
                ) : (
                  <Copy size={13} aria-hidden="true" />
                )}
              </button>
            </div>
          )}

          <div
            className="form-grid form-grid--two"
            style={{ marginBottom: '20px' }}
          >
            <div className="field">
              <label htmlFor="cfg-tg-chat-id" className="field-label">
                Group ID
              </label>
              <input
                id="cfg-tg-chat-id"
                type="text"
                className="field-input field-input--mono"
                value={telegramChatId}
                placeholder="6082520260"
                disabled={isLocked}
                onChange={(e) => onChangeChatId(e.target.value)}
              />
              {parsedGroup && !parsedGroup.ok && (
                <span className="field-error" role="alert">
                  {parsedGroup.error}
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="cfg-tg-group-name" className="field-label">
                Label
              </label>
              <input
                id="cfg-tg-group-name"
                type="text"
                className="field-input"
                value={telegramGroupName}
                placeholder="Study group"
                disabled={isLocked}
                onChange={(e) => onChangeGroupName(e.target.value)}
              />
            </div>
          </div>

          <TopicMappingTable
            topics={topics}
            isDetecting={isDetecting}
            disabled={isLocked}
            onDetectTopics={onDetectTopics}
            onChangeTopics={onChangeTopics}
          />
        </div>
      )}
    </section>
  );
}
