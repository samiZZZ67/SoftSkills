import { useCallback, useEffect, useRef, useState } from 'react';

interface CopilotHoverAnchorProps {
  onTransferText: (text: string) => void;
}

type AnchorSource =
  | { kind: 'element'; element: Element; text: string; box: DOMRect }
  | { kind: 'selection'; range: Range; text: string };

interface AnchorLayout {
  top: number;
  left: number;
  text: string;
}

const READABLE_BLOCK_SELECTOR =
  'p, h1, h2, h3, h4, h5, h6, li, pre, blockquote, td, .panel-subtitle, .empty-state-desc, .alert span, .course-title';

const CONTROL_BLOCK_SELECTOR =
  '.ai-widget-root, .ai-copilot-anchor, button, input, textarea, select, [role="tab"], [role="button"], [role="menuitem"]';

const DOT_HIT_PAD = 18;

function canUseHover(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches
  );
}

function measureSelectionRect(range: Range): DOMRect | null {
  try {
    const rects = Array.from(range.getClientRects()).filter(
      (r) => r.width > 0 && r.height > 0
    );
    if (rects.length > 0) {
      const last = rects[rects.length - 1];
      return last;
    }
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return null;
    return rect;
  } catch {
    return null;
  }
}

function clampCursorAnchor(x: number, y: number, text: string): AnchorLayout {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const left = Math.max(8, Math.min(vw - DOT_HIT_PAD - 8, x + 14));
  const top = Math.max(14, Math.min(vh - DOT_HIT_PAD - 8, y - 10));
  return { top, left, text };
}

function computeSelectionAnchor(range: Range, text: string): AnchorLayout | null {
  const rect = measureSelectionRect(range);
  if (!rect) return null;
  if (rect.bottom < 4 || rect.top > window.innerHeight - 4) return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const top = Math.max(14, Math.min(vh - DOT_HIT_PAD - 8, rect.top + rect.height / 2));
  const left = Math.max(8, Math.min(vw - DOT_HIT_PAD - 8, rect.right + 6));
  return { top, left, text };
}

function findReadableAtPoint(x: number, y: number): { element: Element; text: string; box: DOMRect } | null {
  const hit = document.elementFromPoint(x, y);
  if (!hit) return null;
  if (hit.closest(CONTROL_BLOCK_SELECTOR)) return null;

  const block = hit.closest(READABLE_BLOCK_SELECTOR);
  if (block) {
    const text = (block as HTMLElement).innerText?.trim() || '';
    if (text.length >= 3) {
      return { element: block, text: text.slice(0, 4000), box: block.getBoundingClientRect() };
    }
  }

  // Fallback for multi-node text containers (like direct text inside markdown-body divs)
  const mdParent = hit.closest('.markdown-body');
  if (mdParent) {
    const text = (hit as HTMLElement).innerText?.trim() || '';
    if (text.length >= 3) {
      return { element: hit, text: text.slice(0, 4000), box: hit.getBoundingClientRect() };
    }
  }

  return null;
}

export function CopilotHoverAnchor({ onTransferText }: CopilotHoverAnchorProps) {
  const [anchor, setAnchor] = useState<AnchorLayout | null>(null);

  const sourceRef = useRef<AnchorSource | null>(null);
  const pointerOnAnchorRef = useRef(false);
  const lastCursorRef = useRef<{ x: number; y: number } | null>(null);
  const rafMoveRef = useRef<number | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const hideImmediately = useCallback(() => {
    clearHideTimer();
    sourceRef.current = null;
    setAnchor(null);
  }, [clearHideTimer]);

  useEffect(() => {
    const scheduleHide = (delayMs: number = 280) => {
      if (pointerOnAnchorRef.current || sourceRef.current?.kind === 'selection') return;
      clearHideTimer();
      hideTimerRef.current = setTimeout(() => {
        if (pointerOnAnchorRef.current || sourceRef.current?.kind === 'selection') return;
        sourceRef.current = null;
        setAnchor(null);
      }, delayMs);
    };

    const processPointerPosition = (x: number, y: number) => {
      if (pointerOnAnchorRef.current) return;

      const activeSelText = window.getSelection()?.toString().trim() || '';
      if (activeSelText && sourceRef.current?.kind === 'selection') {
        return;
      }

      const hit = document.elementFromPoint(x, y);
      if (hit?.closest('.ai-copilot-anchor')) {
        clearHideTimer();
        return;
      }

      if (hit?.closest(CONTROL_BLOCK_SELECTOR)) {
        scheduleHide(140);
        return;
      }

      const found = findReadableAtPoint(x, y);
      if (found) {
        clearHideTimer();
        sourceRef.current = {
          kind: 'element',
          element: found.element,
          text: found.text,
          box: found.box,
        };
        setAnchor(clampCursorAnchor(x, y, found.text));
        return;
      }

      // If pointer briefly drifted slightly past the right/end edge of a wrapped sentence,
      // keep following cleanly instead of stopping abruptly before sentence end!
      if (sourceRef.current?.kind === 'element' && sourceRef.current.element.isConnected) {
        const box = sourceRef.current.element.getBoundingClientRect();
        const withinCushion =
          x >= box.left - 16 &&
          x <= box.right + 44 &&
          y >= box.top - 10 &&
          y <= box.bottom + 10;
        if (withinCushion) {
          clearHideTimer();
          setAnchor(clampCursorAnchor(x, y, sourceRef.current.text));
          return;
        }
      }

      scheduleHide(260);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !canUseHover()) return;
      lastCursorRef.current = { x: e.clientX, y: e.clientY };
      if (rafMoveRef.current !== null) return;
      rafMoveRef.current = requestAnimationFrame(() => {
        rafMoveRef.current = null;
        if (!lastCursorRef.current) return;
        processPointerPosition(lastCursorRef.current.x, lastCursorRef.current.y);
      });
    };

    const onSelectionChange = () => {
      const sel = window.getSelection();
      const selectedText = sel?.toString().trim() || '';

      if (!selectedText || !sel || sel.rangeCount === 0) {
        if (sourceRef.current?.kind === 'selection') {
          hideImmediately();
        }
        return;
      }

      const range = sel.getRangeAt(0);
      const containerEl =
        range.commonAncestorContainer instanceof Element
          ? range.commonAncestorContainer
          : range.commonAncestorContainer.parentElement;

      if (!containerEl || containerEl.closest(CONTROL_BLOCK_SELECTOR)) return;

      clearHideTimer();
      const text = selectedText.slice(0, 4000);
      const layout = computeSelectionAnchor(range, text);
      if (layout) {
        sourceRef.current = { kind: 'selection', range: range.cloneRange(), text };
        setAnchor(layout);
      }
    };

    const onScrollOrResize = () => {
      if (!sourceRef.current) return;
      if (sourceRef.current.kind === 'selection') {
        const layout = computeSelectionAnchor(
          sourceRef.current.range,
          sourceRef.current.text
        );
        if (!layout) hideImmediately();
        else setAnchor(layout);
      } else if (lastCursorRef.current) {
        processPointerPosition(lastCursorRef.current.x, lastCursorRef.current.y);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        hideImmediately();
      }
    };

    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('selectionchange', onSelectionChange);
    document.documentElement.addEventListener('mouseleave', () => scheduleHide(160));
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      clearHideTimer();
      if (rafMoveRef.current !== null) {
        cancelAnimationFrame(rafMoveRef.current);
      }
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('selectionchange', onSelectionChange);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [clearHideTimer, hideImmediately]);

  if (!anchor) return null;

  function handleActivate() {
    if (!anchor) return;
    const text = anchor.text;
    pointerOnAnchorRef.current = false;
    hideImmediately();
    onTransferText(text);
  }

  return (
    <div
      className="ai-copilot-anchor"
      style={{ top: `${anchor.top}px`, left: `${anchor.left}px` }}
      onPointerEnter={() => {
        pointerOnAnchorRef.current = true;
        clearHideTimer();
      }}
      onPointerLeave={() => {
        pointerOnAnchorRef.current = false;
        if (sourceRef.current?.kind !== 'selection') {
          clearHideTimer();
          hideTimerRef.current = setTimeout(() => {
            sourceRef.current = null;
            setAnchor(null);
          }, 220);
        }
      }}
    >
      <button
        type="button"
        className="ai-copilot-dot"
        aria-label="Insert text into AI chat"
        title="Ask AI about this text"
        onMouseDown={(e) => e.preventDefault()}
        onClick={handleActivate}
      />
    </div>
  );
}
