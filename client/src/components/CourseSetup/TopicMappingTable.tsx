import { Loader2, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { CourseTopic } from '../../types/course';
import { parseTopicFieldInput } from '../../utils/telegramIdentifier';

interface TopicMappingTableProps {
  topics: CourseTopic[];
  isDetecting: boolean;
  disabled: boolean;
  onDetectTopics: () => void;
  onChangeTopics: (topics: CourseTopic[]) => void;
}

function toSlug(value: string): string {
  return (
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'topic'
  );
}

function makeRowKey(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `row_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function TopicMappingTable({
  topics,
  isDetecting,
  disabled,
  onDetectTopics,
  onChangeTopics,
}: TopicMappingTableProps) {
  function updateTopic(rowKey: string, patch: Partial<CourseTopic>) {
    onChangeTopics(
      topics.map((item) => {
        const key = item.id || item._key;
        if (key !== rowKey) return item;
        const merged = { ...item, ...patch };
        if (
          patch.course_topic_name !== undefined &&
          (!item.topic_slug || item.topic_slug === toSlug(item.course_topic_name))
        ) {
          merged.topic_slug = toSlug(patch.course_topic_name);
        }
        return merged;
      })
    );
  }

  function addRow() {
    onChangeTopics([
      ...topics,
      {
        _key: makeRowKey(),
        course_topic_name: '',
        topic_slug: '',
        telegram_topic_name: '',
        message_thread_id: null,
        telegram_identifier: '',
      },
    ]);
  }

  function removeRow(rowKey: string) {
    onChangeTopics(topics.filter((item) => (item.id || item._key) !== rowKey));
  }

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          flexWrap: 'wrap',
          marginBottom: '0.5rem',
        }}
      >
        <h3 className="panel-title">Topic Mapping</h3>

        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            onClick={onDetectTopics}
            disabled={disabled || isDetecting}
            aria-busy={isDetecting}
            title="Detect topics automatically from selected pages"
          >
            {isDetecting ? (
              <Loader2 size={12} className="spin" aria-hidden="true" />
            ) : (
              <Sparkles size={12} aria-hidden="true" />
            )}
            <span>{isDetecting ? 'Detecting...' : 'Detect'}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            onClick={addRow}
            disabled={disabled}
            title="Add topic mapping row"
          >
            <Plus size={12} aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>
      </div>

      {topics.length === 0 ? (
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
          No topics mapped. Click <strong>Detect</strong> or <strong>Add</strong>.
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table data-table--compact data-table--wide">
            <thead>
              <tr>
                <th scope="col">Course Topic</th>
                <th scope="col">Slug</th>
                <th scope="col">Telegram Topic</th>
                <th scope="col" title="Enter thread ID (e.g., 5) or group/thread (6082520260/5)">
                  Topic ID
                </th>
                <th scope="col" style={{ width: '40px' }}>
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {topics.map((topic, idx) => {
                const rowKey = topic.id || topic._key || `fallback-${idx}`;
                const displayVal =
                  topic.telegram_identifier !== undefined
                    ? topic.telegram_identifier
                    : topic.message_thread_id !== null
                      ? String(topic.message_thread_id)
                      : '';
                const parsed = parseTopicFieldInput(displayVal);

                return (
                  <tr key={rowKey}>
                    <td>
                      <input
                        type="text"
                        aria-label={`Course topic name ${idx + 1}`}
                        className="field-input"
                        value={topic.course_topic_name}
                        placeholder="e.g., CSS"
                        disabled={disabled}
                        onChange={(e) =>
                          updateTopic(rowKey, {
                            course_topic_name: e.target.value,
                          })
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        aria-label={`Filename slug ${idx + 1}`}
                        className="field-input mono"
                        value={topic.topic_slug}
                        placeholder="css"
                        disabled={disabled}
                        onChange={(e) =>
                          updateTopic(rowKey, {
                            topic_slug: e.target.value
                              .toLowerCase()
                              .replace(/[^a-z0-9_]/g, '_'),
                          })
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        aria-label={`Telegram topic name ${idx + 1}`}
                        className="field-input"
                        value={topic.telegram_topic_name}
                        placeholder="e.g., CSS Study Room"
                        disabled={disabled}
                        onChange={(e) =>
                          updateTopic(rowKey, {
                            telegram_topic_name: e.target.value,
                          })
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        inputMode="text"
                        aria-label={`Telegram topic identifier ${idx + 1}`}
                        className="field-input mono"
                        value={displayVal}
                        placeholder="5 or 6082520260/5"
                        disabled={disabled}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const nextParsed = parseTopicFieldInput(raw);
                          updateTopic(rowKey, {
                            telegram_identifier: raw,
                            message_thread_id: nextParsed.valid
                              ? nextParsed.threadId
                              : null,
                          });
                        }}
                      />
                      {parsed.error ? (
                        <span className="field-error" role="alert">
                          {parsed.error}
                        </span>
                      ) : parsed.chatId && parsed.threadId ? (
                        <span className="field-hint mono">
                          {parsed.chatId} / #{parsed.threadId}
                        </span>
                      ) : null}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label={`Remove topic ${topic.course_topic_name || idx + 1}`}
                        disabled={disabled}
                        onClick={() => removeRow(rowKey)}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
