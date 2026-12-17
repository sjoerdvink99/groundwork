import type { ColorScale } from "./attributes";
import type { PanelConfig } from "./types";

interface Props {
  scale: ColorScale;
  filter: string | null;
  onFilterChange: (key: string | null) => void;
  labelPosition: PanelConfig["labelPosition"];
}

export function ColorLegend({ scale, filter, onFilterChange, labelPosition }: Props) {
  return (
    <div
      className={`absolute right-2 z-20 flex max-w-[48%] flex-col gap-0.5 rounded-md border bg-card/90 px-1.5 py-1 shadow-sm backdrop-blur ${
        labelPosition === "bottom" ? "bottom-9" : "top-9"
      }`}
    >
      {scale.continuous ? (
        <div className="flex items-center gap-1">
          <span className="text-[8px] tabular-nums text-muted-foreground">
            {scale.legend[0].label}
          </span>
          <span
            className="h-1.5 w-14 rounded-full"
            style={{
              background: `linear-gradient(to right, ${scale.legend[0].color}, ${scale.legend[scale.legend.length - 1].color})`,
            }}
          />
          <span className="text-[8px] tabular-nums text-muted-foreground">
            {scale.legend[scale.legend.length - 1].label}
          </span>
        </div>
      ) : (
        <>
          {scale.legend.slice(0, 7).map((entry) => {
            const active = filter === entry.key;
            const dim = filter !== null && !active;
            return (
              <button
                key={entry.key}
                onClick={() => onFilterChange(active ? null : entry.key)}
                title={`Filter to ${entry.label}`}
                className={`flex items-center gap-1 rounded px-0.5 text-left text-[9px] transition-opacity hover:bg-accent ${
                  dim ? "opacity-40" : ""
                }`}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{
                    backgroundColor: entry.color,
                    outline: active ? `1.5px solid ${entry.color}` : "none",
                    outlineOffset: 1,
                  }}
                />
                <span className="truncate text-foreground/80">{entry.label}</span>
              </button>
            );
          })}
          {scale.legend.length > 7 && (
            <span className="px-0.5 text-[8px] text-muted-foreground">
              +{scale.legend.length - 7} more
            </span>
          )}
        </>
      )}
    </div>
  );
}
