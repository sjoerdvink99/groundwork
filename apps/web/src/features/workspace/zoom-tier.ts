import { useStore } from "@xyflow/react";
import { useUIStore, type ZoomDensity } from "@/stores/ui-store";

export type ZoomTier = "full" | "mid" | "min" | "overview";

const MID_BELOW = 0.8;
const MIN_BELOW = 0.55;
const OVERVIEW_BELOW = 0.32;

const DENSITY_FACTOR: Record<ZoomDensity, number> = {
  detailed: 0.68,
  standard: 1,
  compact: 1.5,
};

export function tierFor(zoom: number, density: ZoomDensity): ZoomTier {
  const f = DENSITY_FACTOR[density];
  if (zoom < OVERVIEW_BELOW * f) return "overview";
  if (zoom < MIN_BELOW * f) return "min";
  if (zoom < MID_BELOW * f) return "mid";
  return "full";
}

export function useZoomTier(): ZoomTier {
  const density = useUIStore((s) => s.zoomDensity);
  return useStore((s) => tierFor(s.transform[2], density));
}

const SCALE_STEP = 0.1;

export function useCounterScale(targetPx: number, basePx: number, maxScale = 3.2): number {
  return useStore((s) => {
    const zoom = s.transform[2];
    if (zoom <= 0) return 1;
    const raw = Math.min(Math.max(targetPx / (basePx * zoom), 1), maxScale);
    return Math.round(raw / SCALE_STEP) * SCALE_STEP;
  });
}

export function gist(text: string, maxWords = 7): string {
  const words = text.trim().split(/\s+/);
  if (words.length <= maxWords) return text.trim();
  return `${words.slice(0, maxWords).join(" ")}…`;
}
