import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface DraggableBottomSheetProps {
  /** Children rendered inside the flex-col sheet beneath the drag handle */
  children: React.ReactNode;
  /** Compact snapped ratio of container height (0..1), default 0.38 */
  compactRatio?: number;
  /** Expanded snapped ratio of container height (0..1), default 0.82 */
  expandedRatio?: number;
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

/**
 * Reusable Editorial bottom sheet with a flat top handle draggable by BOTH touch and mouse.
 * Snaps cleanly between compact (~38-42%) and expanded (~82%) heights.
 * Never dismisses accidentally when pulled downward (gentle elastic floor).
 */
export const DraggableBottomSheet: React.FC<DraggableBottomSheetProps> = ({
  children,
  compactRatio = 0.38,
  expandedRatio = 0.82,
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

  // Reset to compact when switching items (e.g. selecting a new upgrade, facility, or region)
  const prevResetKeyRef = useRef<string | number | undefined>(resetKey);
  useEffect(() => {
    if (prevResetKeyRef.current === resetKey) return;
    prevResetKeyRef.current = resetKey;
    commitSnap('compact');
    setDragHeightPx(null);
  }, [resetKey, commitSnap]);

  const safeParentH = Math.max(300, parentHeight);
  const compactPx = Math.round(clamp(safeParentH * compactRatio, 180, safeParentH * 0.52));
  const expandedPx = Math.round(clamp(safeParentH * expandedRatio, compactPx + 120, safeParentH - 12));
  const targetHeightPx = dragHeightPx !== null ? dragHeightPx : snap === 'expanded' ? expandedPx : compactPx;

  useEffect(() => {
    onHeightChange?.(Math.round(targetHeightPx));
  }, [targetHeightPx, onHeightChange]);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      const currentH =
        sheetRef.current?.getBoundingClientRect().height ??
        (snap === 'expanded' ? expandedPx : compactPx);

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
    [snap, expandedPx, compactPx]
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
        commitSnap(snap === 'compact' ? 'expanded' : 'compact');
        setDragHeightPx(null);
        return;
      }

      const finalHeight = d.currentHeight;
      const deltaFromStart = finalHeight - d.startHeight;
      const midpoint = (compactPx + expandedPx) / 2;

      if (d.velocityY > 0.25 || (snap === 'compact' && deltaFromStart > 45)) {
        commitSnap('expanded');
      } else if (d.velocityY < -0.25 || (snap === 'expanded' && deltaFromStart < -45)) {
        commitSnap('compact');
      } else {
        commitSnap(finalHeight >= midpoint ? 'expanded' : 'compact');
      }
      setDragHeightPx(null);
    },
    [compactPx, expandedPx, snap, commitSnap]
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
      {/* Interactive flat drag handle — generous hit target for touch & mouse */}
      <div
        role="slider"
        tabIndex={0}
        aria-label="Fensterhöhe anpassen"
        aria-valuemin={Math.round(compactRatio * 100)}
        aria-valuemax={Math.round(expandedRatio * 100)}
        aria-valuenow={Math.round((snap === 'expanded' ? expandedRatio : compactRatio) * 100)}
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

      {children}
    </div>
  );
};

export default DraggableBottomSheet;
