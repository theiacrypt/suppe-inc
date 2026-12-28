// Pure geometry helpers for smooth spotlight tours (ported from Pfadfinder Dashboard tourLayout.js).

export interface TourViewport {
  width: number;
  height: number;
}

export interface TourRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface TourCardPosition {
  top: number;
  left: number;
  centered: boolean;
}

export function isElementComfortablyInViewport(
  box: DOMRect | { top: number; left: number; right: number; bottom: number; width: number; height: number } | null,
  viewport: TourViewport = { width: 1024, height: 768 }
): boolean {
  if (!box || (box.width === 0 && box.height === 0)) return false;
  const vh = viewport.height || 768;
  const vw = viewport.width || 1024;
  const isTall = box.height > vh * 0.65;
  if (box.right < 16 || box.left > vw - 16) return false;
  if (isTall) {
    return box.top >= 48 && box.top <= vh * 0.4;
  }
  return box.top >= 48 && box.bottom <= vh - 24;
}

export function computeSpotlightRect(
  box: DOMRect | { top: number; left: number; right: number; bottom: number; width: number; height: number } | null,
  viewport: TourViewport = { width: 1024, height: 768 },
  padding = 8
): TourRect | null {
  if (!box || (box.width === 0 && box.height === 0)) return null;
  const vw = viewport.width || 1024;
  const vh = viewport.height || 768;

  const rawTop = box.top - padding;
  const rawLeft = box.left - padding;
  const rawBottom = box.bottom + padding;
  const rawRight = box.right + padding;

  const top = Math.max(6, Math.min(vh - 24, rawTop));
  const left = Math.max(6, Math.min(vw - 24, rawLeft));
  const bottom = Math.min(vh - 6, Math.max(top + 24, rawBottom));
  const right = Math.min(vw - 6, Math.max(left + 24, rawRight));

  return {
    top: Math.round(top),
    left: Math.round(left),
    width: Math.round(Math.max(24, right - left)),
    height: Math.round(Math.max(24, bottom - top)),
  };
}

export function computeTourCardPosition(
  rect: TourRect | null,
  cardSize: { width: number; height: number } = { width: 360, height: 240 },
  viewport: TourViewport = { width: 1024, height: 768 }
): TourCardPosition {
  const vw = viewport.width || 1024;
  const vh = viewport.height || 768;
  const margin = 16;
  const gap = 14;
  const cardW = Math.min(cardSize.width || 360, vw - margin * 2);
  const cardH = Math.min(cardSize.height || 240, vh - margin * 2);

  if (!rect) {
    return {
      top: Math.max(margin, Math.round((vh - cardH) / 2)),
      left: Math.max(margin, Math.round((vw - cardW) / 2)),
      centered: true,
    };
  }

  // Mobile layout: dock cleanly top or bottom away from spotlight
  if (vw < 640) {
    const targetMidY = rect.top + rect.height / 2;
    const placeTop = targetMidY > vh * 0.55 && rect.top >= cardH + margin + gap;
    const top = placeTop ? margin : Math.max(margin, vh - cardH - margin);
    return {
      top: Math.round(top),
      left: Math.round((vw - cardW) / 2),
      centered: false,
    };
  }

  const clampLeft = (val: number) => Math.round(Math.min(Math.max(margin, val), vw - cardW - margin));
  const clampTop = (val: number) => Math.round(Math.min(Math.max(margin, val), vh - cardH - margin));

  const spaceBelow = vh - (rect.top + rect.height);
  const spaceAbove = rect.top;
  const spaceRight = vw - (rect.left + rect.width);
  const spaceLeft = rect.left;

  // 1. Below target
  if (spaceBelow >= cardH + margin + gap) {
    return {
      top: Math.round(rect.top + rect.height + gap),
      left: clampLeft(rect.left + rect.width / 2 - cardW / 2),
      centered: false,
    };
  }

  // 2. Above target
  if (spaceAbove >= cardH + margin + gap) {
    return {
      top: Math.round(rect.top - cardH - gap),
      left: clampLeft(rect.left + rect.width / 2 - cardW / 2),
      centered: false,
    };
  }

  // 3. Right of target
  if (spaceRight >= cardW + margin + gap) {
    return {
      top: clampTop(rect.top + rect.height / 2 - cardH / 2),
      left: Math.round(rect.left + rect.width + gap),
      centered: false,
    };
  }

  // 4. Left of target
  if (spaceLeft >= cardW + margin + gap) {
    return {
      top: clampTop(rect.top + rect.height / 2 - cardH / 2),
      left: Math.round(rect.left - cardW - gap),
      centered: false,
    };
  }

  // Fallback: centered safely inside viewport
  return {
    top: Math.max(margin, Math.round((vh - cardH) / 2)),
    left: Math.max(margin, Math.round((vw - cardW) / 2)),
    centered: true,
  };
}
