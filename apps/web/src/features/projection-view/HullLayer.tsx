import { HULL_LABEL_FONT, HULL_LABEL_HIT_HEIGHT, type PanelHull } from "./hull-layout";

const GROUP_HUE = "var(--color-primary)";

interface Props {
  hulls: PanelHull[];
  hoveredId: string | null;
  dimmed: boolean;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onRename: (hull: PanelHull) => void;
  onContextMenu: (id: string, clientX: number, clientY: number) => void;
}

export function HullLayer({
  hulls,
  hoveredId,
  dimmed,
  onSelect,
  onRemove,
  onRename,
  onContextMenu,
}: Props) {
  return (
    <>
      {hulls.map((hull) => {
        const active = hoveredId === hull.id;
        return (
          <g key={hull.id} style={{ transition: "opacity 0.2s ease" }} opacity={dimmed ? 0.3 : 1}>
            <path
              d={hull.path}
              fill={`color-mix(in oklch, ${GROUP_HUE} ${active ? 12 : 6}%, transparent)`}
              stroke={`color-mix(in oklch, ${GROUP_HUE} ${active ? 70 : 40}%, transparent)`}
              strokeWidth={active ? 1.5 : 1}
              strokeDasharray="5 3"
              style={{ pointerEvents: "none" }}
            />
            <g
              style={{ cursor: "pointer" }}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(hull.id);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onRename(hull);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onContextMenu(hull.id, e.clientX, e.clientY);
              }}
            >
              <title>{`${hull.label} — ${hull.count} node${hull.count === 1 ? "" : "s"} · click to select, double-click to rename, right-click for more`}</title>
              <rect
                x={hull.labelX - hull.labelWidth}
                y={hull.labelY - HULL_LABEL_HIT_HEIGHT / 2}
                width={hull.labelWidth + 4}
                height={HULL_LABEL_HIT_HEIGHT}
                fill="transparent"
              />
              <text
                x={hull.labelX}
                y={hull.labelY}
                textAnchor="end"
                dominantBaseline="central"
                fontSize={HULL_LABEL_FONT}
                fontWeight={600}
                paintOrder="stroke"
                stroke="var(--color-card)"
                strokeWidth={3.5}
                strokeLinejoin="round"
                fill={GROUP_HUE}
              >
                {hull.label}
                <tspan dx={4} fontSize={8.5} fontWeight={400} fillOpacity={0.6}>
                  {hull.count}
                </tspan>
              </text>
            </g>
            <g
              style={{ cursor: "pointer" }}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onRemove(hull.id);
              }}
            >
              <title>{`Dissolve the "${hull.label}" theme`}</title>
              <circle
                cx={hull.labelX + 9}
                cy={hull.labelY}
                r={5.5}
                fill="var(--color-card)"
                stroke={`color-mix(in oklch, ${GROUP_HUE} ${active ? 70 : 35}%, transparent)`}
                strokeWidth={1}
              />
              <path
                d={`M ${hull.labelX + 6.6} ${hull.labelY - 2.4} l 4.8 4.8 M ${hull.labelX + 11.4} ${hull.labelY - 2.4} l -4.8 4.8`}
                stroke={GROUP_HUE}
                strokeWidth={1.3}
                strokeLinecap="round"
                opacity={active ? 1 : 0.6}
              />
            </g>
          </g>
        );
      })}
    </>
  );
}
