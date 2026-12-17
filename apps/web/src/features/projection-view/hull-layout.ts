import type { PanelGroupView } from "./groups";
import { hullRegion, hullTop, regionArea, regionPath, type HullRegion } from "./hull";
import type { PlotRect } from "./labels";

const HULL_PAD = 16;
export const HULL_LABEL_FONT = 9.5;
const HULL_LABEL_CHAR_WIDTH = 0.55;
const HULL_LABEL_COUNT_WIDTH = 14;
export const HULL_LABEL_HIT_HEIGHT = 15;
export const HULL_LABEL_DISSOLVE_GAP = 18;

export interface PanelHull {
  id: string;
  label: string;
  count: number;
  region: HullRegion;
  area: number;
  path: string;
  labelWidth: number;
  labelX: number;
  labelY: number;
}

export function layoutHulls(
  groups: PanelGroupView[],
  toSx: (nx: number) => number,
  toSy: (ny: number) => number,
  plot: PlotRect,
): PanelHull[] {
  return groups.flatMap((group) => {
    const points = group.members.map((n) => ({ x: toSx(n.x), y: toSy(n.y) }));
    const anchor = hullTop(points);
    const region = hullRegion(points, HULL_PAD);
    if (!anchor || !region) return [];
    const labelWidth =
      group.label.length * HULL_LABEL_FONT * HULL_LABEL_CHAR_WIDTH + HULL_LABEL_COUNT_WIDTH;
    const labelY = Math.max(plot.top + HULL_LABEL_HIT_HEIGHT / 2 + 1, anchor.y - HULL_PAD - 7);
    const labelX = Math.min(
      plot.right - HULL_LABEL_DISSOLVE_GAP,
      Math.max(plot.left + labelWidth, anchor.x),
    );
    return [
      {
        id: group.id,
        label: group.label,
        count: group.members.length,
        region,
        area: regionArea(region),
        path: regionPath(region),
        labelWidth,
        labelX,
        labelY,
      },
    ];
  });
}
