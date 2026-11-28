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
          gap: '8px',
          flexWrap: 'wrap',
          marginBottom: '12px',
        }}
      >
        <h3 className="panel-title">Topics</h3>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm btn-icon"
            onClick={onDetectTopics}
            disabled={disabled || isDetecting}
            aria-busy={isDetecting}
            aria-label="Detect topics"
            title="Auto-detect topics"
          >
            {isDetecting ? (
              <Loader2 size={14} className="spin" aria-hidden="true" />
            ) : (
              <Sparkles size={14} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm btn-icon"
            onClick={addRow}
            disabled={disabled}
            aria-label="Add topic"
            title="Add topic"
          >
            <Plus size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {topics.length === 0 ? (
        <div
          role="status"
          style={{
            padding: '14px',
            border: '1px dashed var(--border-strong)',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--surface-inset)',
            textAlign: 'center',
            color: 'var(--text-2)',
            fontSize: 'var(--text-meta-size)',
          }}
        >
          No topics
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table data-table--compact">
            <thead>
              <tr>
                <th scope="col">Topic</th>
                <th scope="col">Slug</th>
                <th scope="col">Telegram Name</th>
                <th scope="col">ID</th>
                <th scope="col" style={{ width: '104px' }}>
                  State
                </th>
                <th scope="col" style={{ width: '44px' }}>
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
                const isMapped =
                  Boolean(topic.message_thread_id && topic.message_thread_id > 1) &&
                  !parsed.error;

                return (
                  <tr key={rowKey}>
                    <td>
                      <input
                        type="text"
                        aria-label={`Topic name ${idx + 1}`}
                        className="field-input"
                        value={topic.course_topic_name}
                        placeholder="CSS"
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
                        aria-label={`Slug ${idx + 1}`}
                        className="field-input field-input--mono"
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
                        placeholder="CSS Room"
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
                        aria-label={`Topic ID ${idx + 1}`}
                        className="field-input field-input--mono"
                        value={displayVal}
                        placeholder="5"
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
                      {parsed.error && (
                        <span className="field-error" role="alert">
                          {parsed.error}
                        </span>
                      )}
                    </td>
                    <td>
                      {parsed.error ? (
                        <span className="status-chip status-chip--danger">
                          <span className="status-dot" aria-hidden="true" />
                          <span>Invalid</span>
                        </span>
                      ) : isMapped ? (
                        <span className="status-chip status-chip--success">
                          <span className="status-dot" aria-hidden="true" />
                          <span>Mapped</span>
                        </span>
                      ) : (
                        <span className="status-chip status-chip--warning">
                          <span className="status-dot" aria-hidden="true" />
                          <span>Needs ID</span>
                        </span>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs btn-icon"
                        aria-label={`Remove ${topic.course_topic_name || idx + 1}`}
                        title="Remove"
                        disabled={disabled}
                        onClick={() => removeRow(rowKey)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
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
