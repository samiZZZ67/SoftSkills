import { useCallback, useEffect, useRef, useState } from 'react';

interface CopilotHoverAnchorProps {
  onTransferText: (text: string) => void;
}

type AnchorSource =
  | { kind: 'element'; element: Element; text: string }
  | { kind: 'selection'; range: Range; text: string };

interface AnchorLayout {
  top: number;
  left: number;
  text: string;
}

const TEXT_TARGET_SELECTOR =
  'p, h1, h2, h3, h4, li, pre, blockquote, td, .panel-subtitle, .empty-state-desc, .alert span';

const IGNORED_ANCESTOR_SELECTOR =
  '.ai-widget-root, .ai-copilot-anchor, button, input, textarea, select, label, [role="tab"], [role="button"]';

const DOT_SIZE = 10;

function canUseHover(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches
  );
}

function isIgnoredElement(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return true;
  return Boolean(target.closest(IGNORED_ANCESTOR_SELECTOR));
}

function measureElementTextRect(el: Element): DOMRect | null {
  if (!el.isConnected) return null;
  const elRect = el.getBoundingClientRect();
  if (elRect.width === 0 && elRect.height === 0) return null;

  try {
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = Array.from(range.getClientRects()).filter(
      (r) => r.width > 0 && r.height > 0
    );
    if (rects.length > 0) {
      let minTop = Infinity;
      let minLeft = Infinity;
      let maxRight = -Infinity;
      let maxBottom = -Infinity;
      for (const r of rects) {
        if (r.top < minTop) minTop = r.top;
        if (r.left < minLeft) minLeft = r.left;
        if (r.right > maxRight) maxRight = r.right;
        if (r.bottom > maxBottom) maxBottom = r.bottom;
      }
      return new DOMRect(
        Math.max(elRect.left, minLeft),
        Math.max(elRect.top, minTop),
        Math.min(elRect.right, maxRight) - Math.max(elRect.left, minLeft),
        Math.min(elRect.bottom, maxBottom) - Math.max(elRect.top, minTop)
      );
    }
  } catch {
    // Fallback to element box
  }

  return elRect;
}

function measureSelectionRect(range: Range): DOMRect | null {
  try {
    const rects = Array.from(range.getClientRects()).filter(
      (r) => r.width > 0 && r.height > 0
    );
    if (rects.length > 0) {
      let minTop = Infinity;
      let minLeft = Infinity;
      let maxRight = -Infinity;
      let maxBottom = -Infinity;
      for (const r of rects) {
        if (r.top < minTop) minTop = r.top;
        if (r.left < minLeft) minLeft = r.left;
        if (r.right > maxRight) maxRight = r.right;
        if (r.bottom > maxBottom) maxBottom = r.bottom;
      }
      return new DOMRect(
        minLeft,
        minTop,
        maxRight - minLeft,
        maxBottom - minTop
      );
    }
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return null;
    return rect;
  } catch {
    return null;
  }
}

function computeAnchorLayout(source: AnchorSource): AnchorLayout | null {
  const rect =
    source.kind === 'selection'
      ? measureSelectionRect(source.range)
      : measureElementTextRect(source.element);

  if (!rect) return null;
  if (rect.bottom < 4 || rect.top > window.innerHeight - 4) return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const top = Math.max(8, Math.min(vh - DOT_SIZE - 8, rect.top + 2));

  let left = rect.right + 8;
  if (left > vw - 18) {
    left = rect.left >= 20 ? rect.left - 16 : vw - 18;
  }
  left = Math.max(6, Math.min(vw - 16, left));

  return {
    top,
    left,
    text: source.text,
  };
}

export function CopilotHoverAnchor({ onTransferText }: CopilotHoverAnchorProps) {
  const [anchor, setAnchor] = useState<AnchorLayout | null>(null);

  const sourceRef = useRef<AnchorSource | null>(null);
  const showTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafScrollRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (showTimerRef.current) {
      clearTimeout(showTimerRef.current);
      showTimerRef.current = null;
    }
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const hideImmediately = useCallback(() => {
    clearTimers();
    sourceRef.current = null;
    setAnchor(null);
  }, [clearTimers]);

  useEffect(() => {
    const scheduleHide = () => {
      if (showTimerRef.current) {
        clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }
      if (sourceRef.current?.kind === 'selection') return;
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      hideTimerRef.current = setTimeout(() => {
        if (sourceRef.current?.kind === 'selection') return;
        sourceRef.current = null;
        setAnchor(null);
      }, 220);
    };

    const onPointerOver = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !canUseHover()) return;

      if (e.target instanceof Element && e.target.closest('.ai-copilot-anchor')) {
        if (hideTimerRef.current) {
          clearTimeout(hideTimerRef.current);
          hideTimerRef.current = null;
        }
        return;
      }

      const activeSelText = window.getSelection()?.toString().trim() || '';
      if (activeSelText && sourceRef.current?.kind === 'selection') {
        return;
      }

      if (isIgnoredElement(e.target)) {
        scheduleHide();
        return;
      }

      const targetEl = (e.target as Element).closest(TEXT_TARGET_SELECTOR);
      if (!targetEl) {
        scheduleHide();
        return;
      }

      const rawText = (targetEl as HTMLElement).innerText?.trim() || '';
      if (rawText.length < 3) {
        scheduleHide();
        return;
      }

      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }

      if (
        sourceRef.current?.kind === 'element' &&
        sourceRef.current.element === targetEl
      ) {
        return;
      }

      if (showTimerRef.current) clearTimeout(showTimerRef.current);
      showTimerRef.current = setTimeout(() => {
        const nextSource: AnchorSource = {
          kind: 'element',
          element: targetEl,
          text: rawText.slice(0, 4000),
        };
        const nextLayout = computeAnchorLayout(nextSource);
        if (nextLayout) {
          sourceRef.current = nextSource;
          setAnchor(nextLayout);
        }
      }, 110);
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

      if (!containerEl || isIgnoredElement(containerEl)) return;

      if (showTimerRef.current) clearTimeout(showTimerRef.current);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);

      const nextSource: AnchorSource = {
        kind: 'selection',
        range: range.cloneRange(),
        text: selectedText.slice(0, 4000),
      };
      const nextLayout = computeAnchorLayout(nextSource);
      if (nextLayout) {
        sourceRef.current = nextSource;
        setAnchor(nextLayout);
      }
    };

    const onScrollOrResize = () => {
      if (!sourceRef.current) return;
      if (rafScrollRef.current !== null) return;
      rafScrollRef.current = requestAnimationFrame(() => {
        rafScrollRef.current = null;
        if (!sourceRef.current) return;
        const nextLayout = computeAnchorLayout(sourceRef.current);
        if (!nextLayout) {
          hideImmediately();
        } else {
          setAnchor(nextLayout);
        }
      });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        hideImmediately();
      }
    };

    document.addEventListener('pointerover', onPointerOver);
    document.addEventListener('selectionchange', onSelectionChange);
    document.documentElement.addEventListener('mouseleave', scheduleHide);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      clearTimers();
      if (rafScrollRef.current !== null) {
        cancelAnimationFrame(rafScrollRef.current);
      }
      document.removeEventListener('pointerover', onPointerOver);
      document.removeEventListener('selectionchange', onSelectionChange);
      document.documentElement.removeEventListener('mouseleave', scheduleHide);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [clearTimers, hideImmediately]);

  if (!anchor) return null;

  function handleActivate() {
    if (!anchor) return;
    const text = anchor.text;
    hideImmediately();
    onTransferText(text);
  }

  return (
    <div
      className="ai-copilot-anchor"
      style={{ top: `${anchor.top}px`, left: `${anchor.left}px` }}
      onPointerEnter={() => {
        if (hideTimerRef.current) {
          clearTimeout(hideTimerRef.current);
          hideTimerRef.current = null;
        }
      }}
      onPointerLeave={() => {
        if (sourceRef.current?.kind !== 'selection') {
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
        title="Insert text into AI chat"
        onMouseDown={(e) => e.preventDefault()}
        onClick={handleActivate}
      />
    </div>
  );
}
