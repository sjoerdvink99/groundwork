export const VIEWPORT_MARGIN = 8;
export const MIN_POPOVER_HEIGHT = 120;

export interface AnchorRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface Viewport {
  width: number;
  height: number;
}

export interface PopoverLayout {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
  dropDown: boolean;
}

interface Input {
  anchor: AnchorRect;
  viewport: Viewport;
  contentHeight: number;
  width: number;
  align: "left" | "right";
  offset: number;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function computePopoverLayout({
  anchor,
  viewport,
  contentHeight,
  width,
  align,
  offset,
}: Input): PopoverLayout {
  const spaceBelow = viewport.height - anchor.bottom - offset - VIEWPORT_MARGIN;
  const spaceAbove = anchor.top - offset - VIEWPORT_MARGIN;

  const dropDown = contentHeight <= spaceBelow || spaceBelow >= spaceAbove;
  const maxHeight = Math.max(MIN_POPOVER_HEIGHT, dropDown ? spaceBelow : spaceAbove);
  const height = Math.min(contentHeight, maxHeight);

  const rawLeft = align === "left" ? anchor.left : anchor.right - width;

  return {
    left: clamp(
      rawLeft,
      VIEWPORT_MARGIN,
      Math.max(VIEWPORT_MARGIN, viewport.width - width - VIEWPORT_MARGIN),
    ),
    top: dropDown
      ? anchor.bottom + offset
      : Math.max(VIEWPORT_MARGIN, anchor.top - offset - height),
    width,
    maxHeight,
    dropDown,
  };
}
