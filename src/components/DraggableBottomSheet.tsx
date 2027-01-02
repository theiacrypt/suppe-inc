import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface DraggableBottomSheetProps {
  /** Children rendered inside the flex-col sheet beneath the drag handle */
  children: React.ReactNode;
  /** Compact snapped ratio of container height (0..1), default 0.38 */
  compactRatio?: number;
  /** Expanded snapped ratio of container height (0..1), default 0.82 */
  expandedRatio?: number;
  /** Force sheet to stay expandable even when current content fits compact view (e.g. WorldMap Details opens on expand) */
  alwaysExpandable?: boolean;
  /** Optional key that resets the sheet back to compact height when changed */
  resetKey?: string | number;
  /** Optional controlled expanded state (keeps external Details/Kompakt buttons in sync) */
  expanded?: boolean;
  /** Called whenever snap changes between compact (false) and expanded (true) */
  onExpandedChange?: (expanded: boolean) => void;
  /** Called whenever the live or snapped height changes (in px) */
  onHeightChange?: (heightPx: number) => void;
  /** Additional classes applied to the outer sheet element */
  className?: string;
  /** ARIA role / label */
  role?: string;
  ariaModal?: boolean;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  testId?: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function measureNaturalSheetHeight(sheetEl: HTMLDivElement): number {
  let total = 2; // top border allowance
  const children = Array.from(sheetEl.children) as HTMLElement[];
  for (const el of children) {
    const cs = getComputedStyle(el);
    if (cs.position === 'absolute' || cs.position === 'fixed' || cs.display === 'none') {
      continue;
    }
    if (cs.overflowY === 'auto' || cs.overflowY === 'scroll') {
      const padTop = parseFloat(cs.paddingTop) || 0;
      const padBottom = parseFloat(cs.paddingBottom) || 0;
      const first = el.firstElementChild as HTMLElement | null;
      const last = el.lastElementChild as HTMLElement | null;
      let innerSpan = 0;
      if (first && last) {
        const firstMarginTop = parseFloat(getComputedStyle(first).marginTop) || 0;
        const lastMarginBottom = parseFloat(getComputedStyle(last).marginBottom) || 0;
        innerSpan =
          Math.max(0, last.getBoundingClientRect().bottom - first.getBoundingClientRect().top) +
          firstMarginTop +
          lastMarginBottom;
      }
      let intrinsic = Math.ceil(innerSpan + padTop + padBottom);
      if (el.scrollHeight > el.clientHeight + 1) {
        intrinsic = Math.max(intrinsic, el.scrollHeight);
      }
      total += intrinsic;
    } else {
      total += Math.ceil(el.getBoundingClientRect().height);
    }
  }
  return Math.ceil(total);
}

/**
 * Reusable Editorial bottom sheet with a flat top handle draggable by BOTH touch and mouse.
 * Snaps cleanly between compact (~38-42%) and expanded (~82-85%) heights capped to content height.
 * Never dismisses accidentally when pulled downward (gentle elastic floor).
 */
export const DraggableBottomSheet: React.FC<DraggableBottomSheetProps> = ({
  children,
  compactRatio = 0.38,
  expandedRatio = 0.82,
  alwaysExpandable = false,
  resetKey,
  expanded,
  onExpandedChange,
  onHeightChange,
  className = '',
  role,
  ariaModal,
  ariaLabel,
  ariaLabelledBy,
  testId,
}) => {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [snap, setSnap] = useState<'compact' | 'expanded'>(expanded ? 'expanded' : 'compact');
  const [dragHeightPx, setDragHeightPx] = useState<number | null>(null);
  const [parentHeight, setParentHeight] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.max(320, window.innerHeight - 80) : 640
  );
  const [naturalHeightPx, setNaturalHeightPx] = useState<number | null>(null);

  const commitSnap = useCallback(
    (next: 'compact' | 'expanded') => {
      setSnap(next);
      onExpandedChange?.(next === 'expanded');
    },
    [onExpandedChange]
  );

  // Keep internal snap synchronized when controlled externally (e.g. Details/Kompakt toggle)
  useEffect(() => {
    if (expanded === undefined) return;
    setSnap(expanded ? 'expanded' : 'compact');
    setDragHeightPx(null);
  }, [expanded]);

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startY: number;
    startHeight: number;
    currentHeight: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: -1,
    startY: 0,
    startHeight: 0,
    currentHeight: 0,
    lastY: 0,
    lastTime: 0,
    velocityY: 0,
    moved: false,
  });

  // Track the real stage container height (avoid observing auto-height absolute wrappers)
  useEffect(() => {
    const directParent = sheetRef.current?.parentElement ?? null;
    if (!directParent) return undefined;
    const directPos = getComputedStyle(directParent).position;
    const stageEl =
      directPos === 'absolute' || directPos === 'fixed'
        ? directParent.offsetParent instanceof HTMLElement
          ? directParent.offsetParent
          : directParent.parentElement
        : directParent;
    if (!stageEl) return undefined;

    const update = () => {
      const h = stageEl.getBoundingClientRect().height;
      if (h > 0) setParentHeight(h);
    };

    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update, { passive: true });
      return () => window.removeEventListener('resize', update);
    }

    const observer = new ResizeObserver(update);
    observer.observe(stageEl);
    return () => observer.disconnect();
  }, []);

  // Measure natural content height so short sheets never stretch into empty space
  const updateNaturalHeight = useCallback(() => {
    if (alwaysExpandable) return;
    const el = sheetRef.current;
    if (!el) return;
    const measured = measureNaturalSheetHeight(el);
    if (measured > 0) {
      setNaturalHeightPx((prev) => (prev !== null && Math.abs(prev - measured) <= 2 ? prev : measured));
    }
  }, [alwaysExpandable]);

  useLayoutEffect(() => {
    updateNaturalHeight();
  }, [children, resetKey, parentHeight, expanded, snap, updateNaturalHeight]);

  useEffect(() => {
    if (alwaysExpandable) return undefined;
    const sheetEl = sheetRef.current;
    if (!sheetEl) return undefined;

    let rafId: number | null = null;
    const scheduleMeasure = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        updateNaturalHeight();
      });
    };

    const mutationObserver = new MutationObserver(scheduleMeasure);
    mutationObserver.observe(sheetEl, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(scheduleMeasure);
      Array.from(sheetEl.children).forEach((child) => {
        resizeObserver?.observe(child);
      });
    }

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      mutationObserver.disconnect();
      resizeObserver?.disconnect();
    };
  }, [alwaysExpandable, updateNaturalHeight, children, resetKey]);

  // Reset to compact when switching items (e.g. selecting a new upgrade, facility, or region)
  const prevResetKeyRef = useRef<string | number | undefined>(resetKey);
  useEffect(() => {
    if (prevResetKeyRef.current === resetKey) return;
    prevResetKeyRef.current = resetKey;
    commitSnap('compact');
    setDragHeightPx(null);
    if (!alwaysExpandable) {
      setNaturalHeightPx(null);
    }
  }, [resetKey, commitSnap, alwaysExpandable]);

  const safeParentH = Math.max(300, parentHeight);
  const compactMaxPx = Math.round(clamp(safeParentH * compactRatio, 180, safeParentH * 0.52));
  const expandedMaxPx = Math.round(clamp(safeParentH * expandedRatio, compactMaxPx + 120, safeParentH - 12));

  let compactPx: number;
  let expandedPx: number;
  let canExpand: boolean;
  if (alwaysExpandable) {
    compactPx = compactMaxPx;
    expandedPx = expandedMaxPx;
    canExpand = true;
  } else {
    const contentH =
      naturalHeightPx !== null && naturalHeightPx > 0 ? naturalHeightPx : expandedMaxPx;
    compactPx = Math.round(Math.min(compactMaxPx, Math.max(120, contentH)));
    expandedPx = Math.round(Math.min(expandedMaxPx, Math.max(compactPx, contentH)));
    canExpand = expandedPx > compactPx + 24;
  }

  useEffect(() => {
    if (!canExpand && (snap !== 'compact' || dragHeightPx !== null)) {
      setSnap('compact');
      setDragHeightPx(null);
      onExpandedChange?.(false);
    }
  }, [canExpand, snap, dragHeightPx, onExpandedChange]);

  const effectiveSnap = canExpand ? snap : 'compact';
  const targetHeightPx =
    dragHeightPx !== null && canExpand
      ? dragHeightPx
      : effectiveSnap === 'expanded'
      ? expandedPx
      : compactPx;

  useEffect(() => {
    onHeightChange?.(Math.round(targetHeightPx));
  }, [targetHeightPx, onHeightChange]);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!canExpand) return;
      e.stopPropagation();
      const currentH =
        sheetRef.current?.getBoundingClientRect().height ??
        (effectiveSnap === 'expanded' ? expandedPx : compactPx);

      dragRef.current = {
        active: true,
        pointerId: e.pointerId,
        startY: e.clientY,
        startHeight: currentH,
        currentHeight: currentH,
        lastY: e.clientY,
        lastTime: performance.now(),
        velocityY: 0,
        moved: false,
      };
      setDragHeightPx(currentH);
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [canExpand, effectiveSnap, expandedPx, compactPx]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const d = dragRef.current;
      if (!d.active || d.pointerId !== e.pointerId) return;
      e.stopPropagation();

      const dy = d.startY - e.clientY; // positive = dragged upward
      if (Math.abs(dy) > 5) d.moved = true;

      const now = performance.now();
      const dt = Math.max(8, now - d.lastTime);
      d.velocityY = (d.lastY - e.clientY) / dt; // positive = moving up (px/ms)
      d.lastY = e.clientY;
      d.lastTime = now;

      const rawHeight = d.startHeight + dy;
      // Gentle elastic resistance past bounds so sheet never vanishes on downward drag
      let nextHeight = rawHeight;
      if (rawHeight < compactPx) {
        nextHeight = compactPx - Math.min(44, (compactPx - rawHeight) * 0.25);
      } else if (rawHeight > expandedPx) {
        nextHeight = expandedPx + Math.min(28, (rawHeight - expandedPx) * 0.2);
      }
      d.currentHeight = nextHeight;
      setDragHeightPx(nextHeight);
    },
    [compactPx, expandedPx]
  );

  const finishDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const d = dragRef.current;
      if (!d.active || d.pointerId !== e.pointerId) return;
      e.stopPropagation();
      d.active = false;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }

      if (!d.moved) {
        // Simple tap on the handle toggles between compact and expanded
        commitSnap(effectiveSnap === 'compact' ? 'expanded' : 'compact');
        setDragHeightPx(null);
        return;
      }

      const finalHeight = d.currentHeight;
      const deltaFromStart = finalHeight - d.startHeight;
      const midpoint = (compactPx + expandedPx) / 2;

      if (d.velocityY > 0.25 || (effectiveSnap === 'compact' && deltaFromStart > 45)) {
        commitSnap('expanded');
      } else if (d.velocityY < -0.25 || (effectiveSnap === 'expanded' && deltaFromStart < -45)) {
        commitSnap('compact');
      } else {
        commitSnap(finalHeight >= midpoint ? 'expanded' : 'compact');
      }
      setDragHeightPx(null);
    },
    [compactPx, expandedPx, effectiveSnap, commitSnap]
  );

  return (
    <div
      ref={sheetRef}
      role={role}
      aria-modal={ariaModal}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      data-testid={testId}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        height: `${Math.round(targetHeightPx)}px`,
        boxShadow: 'var(--shadow-sheet)',
        transition:
          dragHeightPx === null ? 'height 220ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none',
      }}
      className={`flex flex-col overflow-hidden border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] ${className}`}
    >
      {/* Interactive flat drag handle — only shown when content exceeds compact height */}
      {canExpand && (
        <div
          role="slider"
          tabIndex={0}
          aria-label="Fensterhöhe anpassen"
          aria-valuemin={Math.round(compactRatio * 100)}
          aria-valuemax={Math.round(expandedRatio * 100)}
          aria-valuenow={Math.round((effectiveSnap === 'expanded' ? expandedRatio : compactRatio) * 100)}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              commitSnap('expanded');
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              commitSnap('compact');
            }
          }}
          className="flex shrink-0 cursor-grab touch-none select-none items-center justify-center bg-[var(--bg-surface-recessed)] py-2.5 active:cursor-grabbing"
        >
          <span className="h-1 w-10 bg-[var(--border-strong)]" />
        </div>
      )}

      {children}
    </div>
  );
};

export default DraggableBottomSheet;
