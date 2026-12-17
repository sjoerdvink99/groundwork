import type { AxisScale } from "./attributes";
import type { PlotRect } from "./labels";
import type { PanelConfig } from "./types";

interface Props {
  xScale: AxisScale | null;
  yScale: AxisScale | null;
  toSx: (nx: number) => number;
  toSy: (ny: number) => number;
  plot: PlotRect;
  labelPosition: PanelConfig["labelPosition"];
}

export function AxisTicks({ xScale, yScale, toSx, toSy, plot, labelPosition }: Props) {
  return (
    <>
      {xScale && xScale.attr.kind !== "semantic" && (
        <g style={{ pointerEvents: "none" }}>
          {xScale.ticks.map((t, i) => {
            const sx = toSx(t.pos);
            if (sx < plot.left - 2 || sx > plot.right + 2) return null;
            return (
              <g key={`xt-${i}`}>
                <line
                  x1={sx}
                  y1={plot.top}
                  x2={sx}
                  y2={plot.bottom}
                  stroke="var(--color-border)"
                  strokeWidth={1}
                />
                {xScale.ticks.length <= 10 && (
                  <text
                    x={sx}
                    y={labelPosition === "bottom" ? plot.top + 4 : plot.bottom - 3}
                    textAnchor="middle"
                    dominantBaseline={labelPosition === "bottom" ? "hanging" : "auto"}
                    fontSize={8}
                    paintOrder="stroke"
                    stroke="var(--color-card)"
                    strokeWidth={2.5}
                    strokeLinejoin="round"
                    fill="var(--color-muted-foreground)"
                  >
                    {t.label}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      )}
      {yScale && yScale.attr.kind !== "semantic" && (
        <g style={{ pointerEvents: "none" }}>
          {yScale.ticks.map((t, i) => {
            const sy = toSy(t.pos);
            if (sy < plot.top - 2 || sy > plot.bottom + 2) return null;
            return (
              <g key={`yt-${i}`}>
                <line
                  x1={plot.left}
                  y1={sy}
                  x2={plot.right}
                  y2={sy}
                  stroke="var(--color-border)"
                  strokeWidth={1}
                />
                {yScale.ticks.length <= 12 && (
                  <text
                    x={plot.left + 9}
                    y={sy}
                    textAnchor="middle"
                    dominantBaseline="central"
                    transform={`rotate(-90 ${plot.left + 9} ${sy})`}
                    fontSize={8}
                    paintOrder="stroke"
                    stroke="var(--color-card)"
                    strokeWidth={2.5}
                    strokeLinejoin="round"
                    fill="var(--color-muted-foreground)"
                  >
                    {t.label}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      )}
    </>
  );
}
