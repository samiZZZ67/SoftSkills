import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Maximize2, Minimize2, RefreshCw, X } from 'lucide-react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api } from '../../api/client';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import type { Lesson } from '../../types/course';

interface LessonPreviewModalProps {
  lesson: Lesson | null;
  onClose: () => void;
}

export function LessonPreviewModal({ lesson, onClose }: LessonPreviewModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const [content, setContent] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);

  useDialogFocus(Boolean(lesson), dialogRef, closeBtnRef, onClose, true);

  const loadContent = useCallback(async (lessonId: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await api.getLessonContent(lessonId);
      setContent(res.markdown_content || '');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load lesson content.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!lesson) {
      setContent('');
      setError(null);
      setIsExpanded(false);
      return;
    }
    if (lesson.markdown_content) {
      setContent(lesson.markdown_content);
      return;
    }
    void loadContent(lesson.id);
  }, [lesson, loadContent]);

  if (!lesson) return null;

  return (
    <div
      className={`modal-backdrop ${isExpanded ? 'modal-backdrop--expanded' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="preview-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`modal-card ${
          isExpanded ? 'modal-card--fullscreen' : 'modal-card--wide'
        }`}
      >
        <div className="modal-header">
          <div style={{ minWidth: 0 }}>
            <h2 id="preview-modal-title" className="panel-title">
              Day {lesson.study_day}: {lesson.title}
            </h2>
            <p className="panel-subtitle mono">
              {lesson.filename} · {lesson.course_topic_name} (#
              {lesson.message_thread_id ?? 'unmapped'})
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', flexShrink: 0 }}>
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              aria-label={isExpanded ? 'Collapse Markdown reader' : 'Expand Markdown reader'}
              aria-pressed={isExpanded}
              title={isExpanded ? 'Collapse view' : 'Expand to full screen'}
              onClick={() => setIsExpanded((v) => !v)}
            >
              {isExpanded ? (
                <Minimize2 size={13} aria-hidden="true" />
              ) : (
                <Maximize2 size={13} aria-hidden="true" />
              )}
              <span>{isExpanded ? 'Collapse' : 'Expand'}</span>
            </button>
            <button
              ref={closeBtnRef}
              type="button"
              className="btn btn-ghost btn-xs btn-icon"
              aria-label="Close lesson preview"
              title="Close"
              onClick={onClose}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="modal-body">
          {isLoading ? (
            <div
              role="status"
              aria-busy="true"
              style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}
            >
              <div className="skeleton" style={{ height: '24px', width: '55%' }} />
              <div className="skeleton" style={{ height: '140px' }} />
              <div className="skeleton" style={{ height: '90px' }} />
            </div>
          ) : error ? (
            <div className="alert alert--error" role="alert">
              <span>{error}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void loadContent(lesson.id)}
              >
                <RefreshCw size={13} aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          ) : (
            <article className="markdown-body">
              <Markdown
                remarkPlugins={[remarkGfm]}
                components={{
                  table: ({ children, ...props }) => (
                    <div className="markdown-body-table-wrap">
                      <table {...props}>{children}</table>
                    </div>
                  ),
                }}
              >
                {content || '_Lesson content is empty._'}
              </Markdown>
            </article>
          )}
        </div>

        <div className="modal-footer">
          <a
            className="btn btn-secondary btn-sm"
            href={api.getLessonMarkdownUrl(lesson.id)}
            download={lesson.filename}
            style={{ textDecoration: 'none' }}
          >
            <Download size={14} aria-hidden="true" />
            <span>Download</span>
          </a>
          {isExpanded && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setIsExpanded(false)}
            >
              <Minimize2 size={13} aria-hidden="true" />
              <span>Collapse</span>
            </button>
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
