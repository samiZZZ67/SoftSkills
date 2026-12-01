import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Clock,
  Download,
  ExternalLink,
  Maximize2,
  Minimize2,
  Pause,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { api } from '../../api/client';
import type { Course } from '../../types/course';
import { formatLiveReadingClock } from '../../utils/readingTime';
import { ConfirmDialog } from '../ConfirmDialog/ConfirmDialog';

const IDLE_TIMEOUT_MS = 60_000;
const AUTO_FLUSH_INTERVAL_MS = 10_000;

interface PdfPreviewPanelProps {
  course: Course;
  embedded?: boolean;
  isClearingPdfReading?: boolean;
  onRecordPdfReading?: (courseId: string, deltaSeconds: number) => void;
  onFlushPdfReading?: (courseId: string, useKeepalive?: boolean) => void;
  onClearPdfReading?: () => Promise<boolean>;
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

export function PdfPreviewPanel({
  course,
  embedded = false,
  isClearingPdfReading = false,
  onRecordPdfReading,
  onFlushPdfReading,
  onClearPdfReading,
}: PdfPreviewPanelProps) {
  const cacheKey = `${course.id}:${course.source_public_id || course.original_filename}`;
  const [blobUrl, setBlobUrl] = useState<string | null>(() =>
    getCachedPdfUrl(cacheKey)
  );
  const [isLoading, setIsLoading] = useState(!getCachedPdfUrl(cacheKey));
  const [error, setError] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isConfirmClearOpen, setIsConfirmClearOpen] = useState(false);

  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document !== 'undefined'
      ? document.visibilityState === 'visible'
      : true
  );
  const [isWindowFocused, setIsWindowFocused] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hasFocus() : true
  );
  const [isIdle, setIsIdle] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const onRecordRef = useRef(onRecordPdfReading);
  onRecordRef.current = onRecordPdfReading;
  const onFlushRef = useRef(onFlushPdfReading);
  onFlushRef.current = onFlushPdfReading;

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
          err instanceof Error ? err.message : 'Failed to load PDF preview.'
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

  useEffect(() => {
    let blurCheckTimer: ReturnType<typeof setTimeout> | null = null;

    const handleVisibility = () => {
      const visible = document.visibilityState === 'visible';
      setIsTabVisible(visible);
      if (!visible) {
        void onFlushRef.current?.(course.id, true);
      }
    };

    const handleFocus = () => {
      if (blurCheckTimer) {
        clearTimeout(blurCheckTimer);
        blurCheckTimer = null;
      }
      setIsWindowFocused(true);
      setIsIdle(false);
    };

    const handleBlur = () => {
      if (blurCheckTimer) clearTimeout(blurCheckTimer);
      blurCheckTimer = setTimeout(() => {
        const focused = document.hasFocus();
        setIsWindowFocused(focused);
        if (!focused) {
          void onFlushRef.current?.(course.id, false);
        }
      }, 50);
    };

    const handlePageHide = () => {
      void onFlushRef.current?.(course.id, true);
    };

    setIsTabVisible(document.visibilityState === 'visible');
    setIsWindowFocused(document.hasFocus());
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      if (blurCheckTimer) clearTimeout(blurCheckTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [course.id]);

  useEffect(() => {
    if (!blobUrl || isLoading || error) return;

    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleIdle = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        if (
          document.activeElement === iframeRef.current &&
          document.hasFocus() &&
          document.visibilityState === 'visible'
        ) {
          scheduleIdle();
          return;
        }
        setIsIdle(true);
        void onFlushRef.current?.(course.id, false);
      }, IDLE_TIMEOUT_MS);
    };

    const resetIdle = () => {
      setIsIdle(false);
      scheduleIdle();
    };

    resetIdle();
    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'pointermove',
      'keydown',
      'wheel',
      'touchstart',
    ];
    for (const ev of events) {
      window.addEventListener(ev, resetIdle, { passive: true });
    }

    return () => {
      if (idleTimer) clearTimeout(idleTimer);
      for (const ev of events) {
        window.removeEventListener(ev, resetIdle);
      }
    };
  }, [course.id, blobUrl, isLoading, error]);

  const isTrackingActive = Boolean(
    blobUrl && !isLoading && !error && isTabVisible && isWindowFocused && !isIdle
  );

  useEffect(() => {
    if (!isTrackingActive) return;

    let lastTickMs = Date.now();
    let fractionalMs = 0;

    const tickInterval = setInterval(() => {
      const now = Date.now();
      const deltaMs = Math.min(2000, Math.max(0, now - lastTickMs));
      lastTickMs = now;
      fractionalMs += deltaMs;

      if (fractionalMs >= 1000) {
        const wholeSeconds = Math.floor(fractionalMs / 1000);
        fractionalMs -= wholeSeconds * 1000;
        if (wholeSeconds > 0) {
          onRecordRef.current?.(course.id, wholeSeconds);
        }
      }
    }, 500);

    const flushInterval = setInterval(() => {
      void onFlushRef.current?.(course.id, false);
    }, AUTO_FLUSH_INTERVAL_MS);

    return () => {
      clearInterval(tickInterval);
      clearInterval(flushInterval);
      const remainingMs = Math.min(2000, Math.max(0, Date.now() - lastTickMs));
      fractionalMs += remainingMs;
      const wholeSeconds = Math.floor(fractionalMs / 1000);
      if (wholeSeconds > 0) {
        onRecordRef.current?.(course.id, wholeSeconds);
      }
      void onFlushRef.current?.(course.id, false);
    };
  }, [course.id, isTrackingActive]);

  const directPdfUrl = api.getCoursePdfUrl(course.id);
  const viewerHref = blobUrl || directPdfUrl;
  const pdfSeconds = Math.max(0, course.pdf_reading_seconds || 0);

  return (
    <section
      className={`${embedded ? 'pdf-preview-embedded' : 'panel'} ${
        isExpanded ? 'pdf-preview-panel--expanded' : ''
      }`}
      aria-label="PDF viewer"
    >
      <div className={embedded ? 'pdf-embedded-toolbar' : 'panel-header'}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span
            className={`status-chip mono ${
              isTrackingActive ? 'status-chip--success' : 'status-chip--warning'
            }`}
            title={isTrackingActive ? 'Tracking' : 'Paused'}
          >
            {isTrackingActive ? (
              <Clock size={12} aria-hidden="true" />
            ) : (
              <Pause size={12} aria-hidden="true" />
            )}
            <span>{formatLiveReadingClock(pdfSeconds)}</span>
          </span>

          {onClearPdfReading && pdfSeconds > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-xs btn-icon"
              disabled={isClearingPdfReading}
              onClick={() => setIsConfirmClearOpen(true)}
              aria-label="Clear PDF reading time"
              title="Clear PDF reading time"
            >
              <Trash2 size={13} aria-hidden="true" />
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <a
            className="btn btn-secondary btn-xs btn-icon"
            href={viewerHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open PDF in new tab"
            title="Open in new tab"
          >
            <ExternalLink size={14} aria-hidden="true" />
          </a>

          <a
            className="btn btn-secondary btn-xs btn-icon"
            href={viewerHref}
            download={course.original_filename}
            aria-label={`Download ${course.original_filename}`}
            title="Download PDF"
          >
            <Download size={14} aria-hidden="true" />
          </a>

          <button
            type="button"
            className="btn btn-secondary btn-xs btn-icon"
            aria-pressed={isExpanded}
            onClick={() => setIsExpanded((v) => !v)}
            aria-label={isExpanded ? 'Collapse PDF preview' : 'Expand PDF preview'}
            title={isExpanded ? 'Collapse' : 'Expand'}
          >
            {isExpanded ? (
              <Minimize2 size={14} aria-hidden="true" />
            ) : (
              <Maximize2 size={14} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <div className="pdf-preview-body">
        {isLoading ? (
          <div
            className="pdf-preview-loading"
            role="status"
            aria-busy="true"
            aria-label="Loading PDF"
          >
            <div className="skeleton-block" style={{ height: '24px', width: '42%' }} />
            <div className="skeleton-block" style={{ flex: 1, minHeight: '420px' }} />
          </div>
        ) : error ? (
          <div style={{ padding: '16px' }}>
            <div className="alert alert--error" role="alert">
              <span>{error}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm btn-icon"
                onClick={() => void loadPdf(undefined, true)}
                aria-label="Retry loading PDF"
                title="Retry"
              >
                <RefreshCw size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : blobUrl ? (
          <iframe
            ref={iframeRef}
            className="pdf-preview-frame"
            src={blobUrl}
            title={`PDF preview: ${course.original_filename}`}
          />
        ) : null}
      </div>

      <ConfirmDialog
        isOpen={isConfirmClearOpen}
        titleId="clear-pdf-preview-reading-title"
        descId="clear-pdf-preview-reading-desc"
        title="Clear PDF reading time?"
        description={
          <p style={{ margin: 0 }}>
            Reset tracked reading time for{' '}
            <strong className="mono" style={{ color: 'var(--text)' }}>
              {course.original_filename}
            </strong>
            ?
          </p>
        }
        confirmLabel="Clear"
        isBusy={isClearingPdfReading}
        onCancel={() => setIsConfirmClearOpen(false)}
        onConfirm={() => {
          void onClearPdfReading?.().finally(() => {
            setIsConfirmClearOpen(false);
          });
        }}
      />
    </section>
  );
}
