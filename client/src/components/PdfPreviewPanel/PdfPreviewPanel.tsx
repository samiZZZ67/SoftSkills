import { useCallback, useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  FileText,
  Maximize2,
  Minimize2,
  RefreshCw,
} from 'lucide-react';
import { api } from '../../api/client';
import type { Course } from '../../types/course';

interface PdfPreviewPanelProps {
  course: Course;
}

const MAX_CACHED_PDFS = 3;
const pdfBlobUrlCache = new Map<string, string>();

function getCachedPdfUrl(cacheKey: string): string | null {
  const existing = pdfBlobUrlCache.get(cacheKey);
  if (!existing) return null;
  pdfBlobUrlCache.delete(cacheKey);
  pdfBlobUrlCache.set(cacheKey, existing);
  return existing;
}

function setCachedPdfUrl(cacheKey: string, url: string): void {
  const previous = pdfBlobUrlCache.get(cacheKey);
  if (previous && previous !== url) {
    URL.revokeObjectURL(previous);
    pdfBlobUrlCache.delete(cacheKey);
  }
  pdfBlobUrlCache.set(cacheKey, url);
  while (pdfBlobUrlCache.size > MAX_CACHED_PDFS) {
    const oldestKey = pdfBlobUrlCache.keys().next().value;
    if (!oldestKey) break;
    const oldestUrl = pdfBlobUrlCache.get(oldestKey);
    pdfBlobUrlCache.delete(oldestKey);
    if (oldestUrl) URL.revokeObjectURL(oldestUrl);
  }
}

export function PdfPreviewPanel({ course }: PdfPreviewPanelProps) {
  const cacheKey = `${course.id}:${course.source_public_id || course.original_filename}`;
  const [blobUrl, setBlobUrl] = useState<string | null>(() =>
    getCachedPdfUrl(cacheKey)
  );
  const [isLoading, setIsLoading] = useState(!getCachedPdfUrl(cacheKey));
  const [error, setError] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);

  const loadPdf = useCallback(
    async (signal?: AbortSignal, bypassCache: boolean = false) => {
      if (!bypassCache) {
        const cached = getCachedPdfUrl(cacheKey);
        if (cached) {
          setBlobUrl(cached);
          setIsLoading(false);
          setError(null);
          return;
        }
      }

      setIsLoading(true);
      setError(null);
      try {
        const blob = await api.fetchCoursePdfBlob(course.id, signal);
        if (signal?.aborted) return;
        const objectUrl = URL.createObjectURL(blob);
        setCachedPdfUrl(cacheKey, objectUrl);
        setBlobUrl(objectUrl);
      } catch (err) {
        if (signal?.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to load original PDF preview.'
        );
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [cacheKey, course.id]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadPdf(controller.signal);
    return () => {
      controller.abort();
    };
  }, [loadPdf]);

  useEffect(() => {
    if (!isExpanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isExpanded]);

  const directPdfUrl = api.getCoursePdfUrl(course.id);
  const viewerHref = blobUrl || directPdfUrl;

  return (
    <section
      className={`panel pdf-preview-panel ${
        isExpanded ? 'pdf-preview-panel--expanded' : ''
      }`}
      aria-labelledby="pdf-preview-heading"
    >
      <div className="panel-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
          <FileText size={16} aria-hidden="true" style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <h2 id="pdf-preview-heading" className="panel-title">
              Original PDF Preview
            </h2>
            <p className="panel-subtitle mono" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {course.original_filename} · {course.total_pages} pages · Selected p.{course.start_page}-{course.end_page}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
          <a
            className="btn btn-secondary btn-xs"
            href={viewerHref}
            target="_blank"
            rel="noopener noreferrer"
            style={{ textDecoration: 'none' }}
            title="Open original PDF in a new browser tab"
          >
            <ExternalLink size={12} aria-hidden="true" />
            <span>Open Tab</span>
          </a>

          <a
            className="btn btn-secondary btn-xs"
            href={viewerHref}
            download={course.original_filename}
            style={{ textDecoration: 'none' }}
            title={`Download ${course.original_filename}`}
          >
            <Download size={12} aria-hidden="true" />
            <span>Download</span>
          </a>

          <button
            type="button"
            className="btn btn-secondary btn-xs"
            aria-pressed={isExpanded}
            onClick={() => setIsExpanded((v) => !v)}
            title={isExpanded ? 'Exit full screen PDF preview' : 'Expand PDF preview'}
          >
            {isExpanded ? (
              <Minimize2 size={12} aria-hidden="true" />
            ) : (
              <Maximize2 size={12} aria-hidden="true" />
            )}
            <span>{isExpanded ? 'Collapse' : 'Expand'}</span>
          </button>
        </div>
      </div>

      <div className="pdf-preview-body">
        {isLoading ? (
          <div
            className="pdf-preview-loading"
            role="status"
            aria-busy="true"
            aria-label="Loading original PDF"
          >
            <div className="skeleton" style={{ height: '24px', width: '42%' }} />
            <div className="skeleton" style={{ flex: 1, minHeight: '420px' }} />
          </div>
        ) : error ? (
          <div style={{ padding: '1rem' }}>
            <div className="alert alert--error" role="alert">
              <span>{error}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void loadPdf(undefined, true)}
              >
                <RefreshCw size={13} aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          </div>
        ) : blobUrl ? (
          <iframe
            className="pdf-preview-frame"
            src={blobUrl}
            title={`Original PDF preview: ${course.original_filename}`}
          />
        ) : null}
      </div>
    </section>
  );
}
