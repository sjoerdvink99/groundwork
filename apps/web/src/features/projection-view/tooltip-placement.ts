const GAP = 18;
const MARGIN = 8;

export interface Viewport {
  width: number;
  height: number;
}

export interface TooltipPosition {
  left: number;
  top: number;
}

export function placeTooltip(
  clientX: number,
  clientY: number,
  width: number,
  height: number,
  viewport: Viewport = { width: window.innerWidth, height: window.innerHeight },
): TooltipPosition {
  const spaceRight = viewport.width - clientX;
  const spaceBelow = viewport.height - clientY;
  const placeLeft = spaceRight < width + GAP && clientX > spaceRight;
  const placeAbove = spaceBelow < height + GAP && clientY > spaceBelow;

  const rawLeft = placeLeft ? clientX - GAP - width : clientX + GAP;
  const rawTop = placeAbove ? clientY - GAP - height : clientY + GAP;

  return {
    left: Math.max(MARGIN, Math.min(rawLeft, viewport.width - width - MARGIN)),
    top: Math.max(MARGIN, Math.min(rawTop, viewport.height - height - MARGIN)),
  };
}
