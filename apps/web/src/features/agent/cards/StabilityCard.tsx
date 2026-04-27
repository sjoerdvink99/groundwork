import type { Robustness, StabilityResult } from "@/lib/types";
import { Card, HandleChip } from "./primitives";

const ROBUSTNESS_STYLE: Record<Robustness, { label: string; v: string }> = {
  supported: { label: "Supported", v: "--color-backing" },
  thin: { label: "Thin", v: "--color-warrant" },
  exposed: { label: "Exposed", v: "--color-rebuttal" },
};

function RobustnessTag({ robustness }: { robustness: Robustness }) {
  const { label, v } = ROBUSTNESS_STYLE[robustness] ?? {
    label: robustness ?? "Unknown",
    v: "--color-qualifier",
  };
  return (
    <span
      className="inline-flex items-center rounded-full px-1.5 py-0.5 text-[9px] font-medium"
      style={{ color: `var(${v})`, background: `color-mix(in oklch, var(${v}) 14%, transparent)` }}
    >
      {label}
    </span>
  );
}

export function StabilityCard({
  results,
  argTags,
}: {
  results: StabilityResult[];
  argTags?: Record<string, string>;
}) {
  if (results.length === 0) {
    return (
      <Card title="Structural Robustness" accent="--color-grounds">
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          No claim-bearing arguments in the selection to check.
        </p>
      </Card>
    );
  }
  return (
    <Card
      title="Structural Robustness"
      accent="--color-grounds"
      count={results.length > 1 ? results.length : undefined}
    >
      {results.map((r) => {
        const loadBearing = r.load_bearing ?? [];
        return (
          <div key={r.argument_id} className="space-y-2">
            {results.length > 1 && (
              <HandleChip handle={argTags?.[r.argument_id] ?? "arg"} argumentId={r.argument_id} />
            )}
            <RobustnessTag robustness={r.robustness} />
            {loadBearing.length > 0 && (
              <div className="space-y-1 border-t pt-1.5">
                <span className="text-[9px] uppercase tracking-wide text-muted-foreground/60">
                  Load-bearing components
                </span>
                {loadBearing.map((item, i) => (
                  <p key={i} className="text-[10px] leading-relaxed text-muted-foreground">
                    <span className="font-semibold text-foreground/80">{item.type}</span> —{" "}
                    {item.reason}
                  </p>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </Card>
  );
}
