import { Loader2, ShieldCheck } from 'lucide-react';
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
  const trimmed = telegramChatId.trim();
  const parsedGroup = trimmed ? parseTelegramIdentifier(trimmed) : null;

  return (
    <section className="panel" aria-labelledby="tg-group-heading">
      <div className="panel-header">
        <h2 id="tg-group-heading" className="panel-title">
          Telegram Group &amp; Topic Mapping
        </h2>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onVerifyGroup}
          disabled={isVerifying || isLocked}
          aria-busy={isVerifying}
        >
          {isVerifying ? (
            <Loader2 size={14} className="spin" aria-hidden="true" />
          ) : (
            <ShieldCheck size={14} aria-hidden="true" />
          )}
          <span>{isVerifying ? 'Checking...' : 'Check Group'}</span>
        </button>
      </div>

      <div
        className="panel-body"
        style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}
      >
        <div className="form-grid form-grid--two">
          <div className="field">
            <label htmlFor="cfg-tg-chat-id" className="field-label">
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
                  ? ` · thread_id: ${parsedGroup.value.messageThreadId}`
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
              Group Name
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
    </section>
  );
}
