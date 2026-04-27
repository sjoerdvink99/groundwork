import { KindMark } from "@/components/KindMark";
import type {
  CompareArgumentProfile,
  ComparePair,
  Robustness,
  ToulminComponentType,
} from "@/lib/types";
import { Card, HandleChip } from "./primitives";

const ROBUSTNESS_STYLE: Record<Robustness, { label: string; v: string }> = {
  supported: { label: "Supported", v: "--color-backing" },
  thin: { label: "Thin", v: "--color-warrant" },
  exposed: { label: "Exposed", v: "--color-rebuttal" },
};

function RobustnessTag({ robustness }: { robustness: Robustness | null }) {
  if (!robustness) return null;
  const { label, v } = ROBUSTNESS_STYLE[robustness];
  return (
    <span
      className="inline-flex items-center rounded-full px-1.5 py-0.5 text-[8.5px] font-medium"
      style={{ color: `var(${v})`, background: `color-mix(in oklch, var(${v}) 14%, transparent)` }}
    >
      {label}
    </span>
  );
}

const COUNTS: { key: keyof CompareArgumentProfile; type: ToulminComponentType }[] = [
  { key: "grounds_count", type: "grounds" },
  { key: "warrant_count", type: "warrant" },
  { key: "backing_count", type: "backing" },
  { key: "qualifier_count", type: "qualifier" },
  { key: "rebuttal_count", type: "rebuttal" },
];

function StructureCounts({ p }: { p: CompareArgumentProfile }) {
  return (
    <div className="flex items-center gap-1.5">
      {COUNTS.map(({ key, type }) => {
        const n = p[key] as number;
        return (
          <span
            key={type}
            className="inline-flex items-center gap-0.5 text-[9px] tabular-nums"
            style={{ opacity: n > 0 ? 1 : 0.3 }}
            title={`${n} ${type}`}
          >
            <KindMark type={type} size={10} />
            <span className="text-muted-foreground">{n}</span>
          </span>
        );
      })}
    </div>
  );
}

export function CompareCard({
  argumentsProfiles,
  pairs,
  argTags,
}: {
  argumentsProfiles?: CompareArgumentProfile[];
  pairs: ComparePair[];
  argTags?: Record<string, string>;
}) {
  const profiles = argumentsProfiles ?? [];
  if (profiles.length === 0 && pairs.length === 0) {
    return (
      <Card title="Argument Comparison" accent="--color-primary">
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          Nothing to compare — select at least two claim-bearing arguments.
        </p>
      </Card>
    );
  }

  return (
    <Card
      title="Argument Comparison"
      accent="--color-primary"
      count={profiles.length > 1 ? profiles.length : undefined}
    >
      {profiles.map((p) => (
        <div key={p.argument_id} className="rounded-md border px-2 py-1.5">
          <div className="flex items-center gap-1.5">
            <HandleChip
              handle={p.handle || argTags?.[p.argument_id] || "arg"}
              argumentId={p.argument_id}
            />
            {p.claim_type && (
              <span className="rounded-sm bg-muted px-1 py-px text-[8px] font-medium uppercase tracking-wide text-muted-foreground">
                {p.claim_type}
              </span>
            )}
            <span className="ml-auto">
              <StructureCounts p={p} />
            </span>
          </div>
          <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-foreground/85">
            {p.claim_text}
          </p>
          <div className="mt-1.5 flex items-center gap-2">
            <RobustnessTag robustness={p.robustness} />
            <span className="text-[9px] uppercase tracking-wide text-muted-foreground/60">
              {p.roles_present} of 4 roles
            </span>
          </div>
          {p.most_critical_type && (
            <p className="mt-1 text-[9px] text-muted-foreground/70">
              Hinges on its {p.most_critical_type}.
            </p>
          )}
        </div>
      ))}

      {pairs.length > 0 && (
        <div className="space-y-1 border-t pt-1.5">
          <p className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground/70">
            Shared reasoning
          </p>
          {pairs.slice(0, 6).map((p, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <HandleChip
                handle={argTags?.[p.argument_id_a] ?? "arg"}
                argumentId={p.argument_id_a}
              />
              <span className="text-[9px] text-muted-foreground/50">↔</span>
              <HandleChip
                handle={argTags?.[p.argument_id_b] ?? "arg"}
                argumentId={p.argument_id_b}
              />
              <span className="text-[9px] text-muted-foreground/60">shared warrant</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
