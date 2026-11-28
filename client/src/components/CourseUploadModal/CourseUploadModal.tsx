import { useRef, useState } from 'react';
import { FileText, Loader2, Upload, X } from 'lucide-react';
import { api } from '../../api/client';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import type { Course } from '../../types/course';

interface CourseUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUploaded: (course: Course) => void;
}

export function CourseUploadModal({
  isOpen,
  onClose,
  onUploaded,
}: CourseUploadModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [courseName, setCourseName] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const uploadLockRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLFormElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useDialogFocus(isOpen, dialogRef, closeBtnRef, onClose, !isUploading);

  if (!isOpen) return null;

  function handleSelectFile(selected: File | null) {
    if (!selected) return;
    const lower = selected.name.toLowerCase();
    if (!lower.endsWith('.pdf') && !lower.endsWith('.md') && !lower.endsWith('.markdown')) {
      setError('Only PDF (.pdf) or Markdown (.md) files are supported.');
      return;
    }
    setError(null);
    setFile(selected);
    if (!courseName.trim()) {
      setCourseName(
        selected.name.replace(/\.(pdf|md|markdown)$/i, '').replace(/[_-]+/g, ' ')
      );
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (uploadLockRef.current) return;
    if (!file) {
      setError('Choose a PDF or Markdown (.md) file first.');
      return;
    }

    uploadLockRef.current = true;
    setIsUploading(true);
    setError(null);
    try {
      const { course } = await api.uploadCourse(file, courseName);
      setFile(null);
      setCourseName('');
      onUploaded(course);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      uploadLockRef.current = false;
      setIsUploading(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isUploading) onClose();
      }}
    >
      <form ref={dialogRef} className="modal-card" onSubmit={handleSubmit}>
        <div className="modal-header">
          <h2 id="upload-modal-title" className="panel-title">
            Upload Course Outline
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="Close upload dialog"
            onClick={onClose}
            disabled={isUploading}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div className="field">
            <label htmlFor="upload-course-name" className="field-label">
              Course Name
            </label>
            <input
              id="upload-course-name"
              type="text"
              className="field-input"
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              placeholder="e.g., Frontend Foundations"
              disabled={isUploading}
            />
          </div>

          <div className="field">
            <span className="field-label">Outline File (.pdf or .md)</span>
            <div
              role="button"
              tabIndex={0}
              className={`dropzone ${isDragging ? 'dropzone--active' : ''}`}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                handleSelectFile(e.dataTransfer.files[0] || null);
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.md,.markdown"
                className="sr-only"
                aria-label="Select PDF or Markdown course outline"
                onChange={(e) => handleSelectFile(e.target.files?.[0] || null)}
                disabled={isUploading}
              />
              {file ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                  <FileText size={18} aria-hidden="true" />
                  <span style={{ fontWeight: 500 }}>{file.name}</span>
                  <span className="tabular" style={{ color: 'var(--text-2)', fontSize: '13px' }}>
                    ({Math.max(1, Math.round(file.size / 1024))} KB)
                  </span>
                </div>
              ) : (
                <>
                  <Upload size={22} aria-hidden="true" style={{ color: 'var(--accent)' }} />
                  <p style={{ margin: '6px 0 0', fontWeight: 500, fontSize: '13px', color: 'var(--text-2)' }}>
                    Drop PDF or Markdown file
                  </p>
                </>
              )}
            </div>
          </div>

          {error && (
            <div className="alert alert--error" role="alert">
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={isUploading}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!file || isUploading}
            aria-busy={isUploading}
          >
            {isUploading && <Loader2 size={15} className="spin" aria-hidden="true" />}
            <span>{isUploading ? 'Uploading...' : 'Create Course'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
