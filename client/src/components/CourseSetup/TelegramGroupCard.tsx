import { useState } from 'react';
import { ChevronDown, ChevronRight, Loader2, ShieldCheck } from 'lucide-react';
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
  const trimmed = telegramChatId.trim();
  const parsedGroup = trimmed ? parseTelegramIdentifier(trimmed) : null;
  const mappedCount = topics.filter((t) => t.message_thread_id && t.message_thread_id > 1).length;

  return (
    <section className="panel" aria-labelledby="tg-group-heading">
      <div className={`panel-header ${!isOpen ? 'panel-header--collapsed' : ''}`}>
        <button
          type="button"
          className="panel-toggle"
          aria-expanded={isOpen}
          onClick={() => setIsOpen((v) => !v)}
        >
          {isOpen ? (
            <ChevronDown size={15} aria-hidden="true" />
          ) : (
            <ChevronRight size={15} aria-hidden="true" />
          )}
          <div>
            <h2 id="tg-group-heading" className="panel-title">
              Telegram Routing
            </h2>
            <p className="panel-subtitle mono">
              {parsedGroup && parsedGroup.ok ? parsedGroup.value.chatId : 'No group'} · {mappedCount}/{topics.length} topics mapped
            </p>
          </div>
        </button>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onVerifyGroup}
          disabled={isVerifying || isLocked}
          aria-busy={isVerifying}
          title="Check bot permissions and forum topics on this Telegram group"
        >
          {isVerifying ? (
            <Loader2 size={13} className="spin" aria-hidden="true" />
          ) : (
            <ShieldCheck size={13} aria-hidden="true" />
          )}
          <span>{isVerifying ? 'Checking...' : 'Check'}</span>
        </button>
      </div>

      {isOpen && (
        <div
          className="panel-body"
          style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}
        >
          <div className="form-grid form-grid--two">
            <div className="field">
              <label
                htmlFor="cfg-tg-chat-id"
                className="field-label"
                title="Enter internal supergroup ID (6082520260), group/thread (6082520260/5), or t.me/c link"
              >
                Group ID
              </label>
              <input
                id="cfg-tg-chat-id"
                type="text"
                className="field-input mono"
                value={telegramChatId}
                placeholder="6082520260 or 6082520260/5"
                disabled={isLocked}
                onChange={(e) => onChangeChatId(e.target.value)}
              />
              {parsedGroup && parsedGroup.ok && (
                <span className="field-hint mono">
                  chat_id: {parsedGroup.value.chatId}
                  {parsedGroup.value.messageThreadId !== null
                    ? ` · thread: ${parsedGroup.value.messageThreadId}`
                    : ''}
                </span>
              )}
              {parsedGroup && !parsedGroup.ok && (
                <span className="field-error" role="alert">
                  {parsedGroup.error}
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="cfg-tg-group-name" className="field-label">
                Group Label
              </label>
              <input
                id="cfg-tg-group-name"
                type="text"
                className="field-input"
                value={telegramGroupName}
                placeholder="e.g., Web Engineering Cohort"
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
