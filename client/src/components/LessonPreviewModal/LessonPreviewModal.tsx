import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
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
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="preview-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={dialogRef} className="modal-card modal-card--wide">
        <div className="modal-header">
          <div>
            <h2 id="preview-modal-title" className="panel-title">
              Day {lesson.study_day}: {lesson.title}
            </h2>
            <p className="panel-subtitle mono">
              {lesson.filename} · Topic: {lesson.course_topic_name} (#
              {lesson.message_thread_id ?? 'unmapped'})
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="Close lesson preview"
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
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
              <Markdown remarkPlugins={[remarkGfm]}>
                {content || '_Lesson content is empty._'}
              </Markdown>
            </article>
          )}
        </div>

        <div className="modal-footer">
          <a
            className="btn btn-secondary"
            href={api.getLessonMarkdownUrl(lesson.id)}
            download={lesson.filename}
            style={{ textDecoration: 'none' }}
          >
            <Download size={15} aria-hidden="true" />
            <span>Download {lesson.filename}</span>
          </a>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
