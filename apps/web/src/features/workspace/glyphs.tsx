import { KindMark } from "@/components/KindMark";
import type { ToulminComponentType } from "@/lib/types";
import type { LensStance } from "@/stores/lens-store";
import { gist } from "./zoom-tier";

export function SupportTally({
  supportCount,
  attackCount,
  size = 22,
}: {
  supportCount: number;
  attackCount: number;
  size?: number;
}) {
  const hasBearing = supportCount > 0 || attackCount > 0;
  const label = hasBearing
    ? `${supportCount} supporting, ${attackCount} opposing`
    : "No bearing evidence";
  return (
    <span
      className="inline-flex items-baseline justify-center gap-1.5 font-bold leading-none tabular-nums"
      style={{ fontSize: size }}
      role="img"
      aria-label={label}
      title={label}
    >
      {hasBearing ? (
        <>
          <span style={{ color: "var(--color-backing)" }}>+{supportCount}</span>
          <span className="text-muted-foreground/40" style={{ fontSize: size * 0.7 }}>
            /
          </span>
          <span style={{ color: "var(--color-rebuttal)" }}>−{attackCount}</span>
        </>
      ) : (
        <span className="text-muted-foreground/50">—</span>
      )}
    </span>
  );
}

export function StanceCounts({
  support,
  oppose,
  size = 9,
}: {
  support: number;
  oppose: number;
  size?: number;
}) {
  return (
    <span
      className="inline-flex items-center gap-1 tabular-nums"
      style={{ fontSize: size }}
      title={`${support} supporting · ${oppose} opposing`}
    >
      <span className="font-semibold" style={{ color: "var(--color-backing)" }}>
        +{support}
      </span>
      <span className="font-semibold" style={{ color: "var(--color-rebuttal)" }}>
        −{oppose}
      </span>
    </span>
  );
}

const LENS_CHIP: Record<LensStance, { label: string; color: string }> = {
  support: { label: "supports", color: "var(--color-backing)" },
  attack: { label: "opposes", color: "var(--color-rebuttal)" },
  mixed: { label: "contested", color: "var(--color-warrant)" },
};

const GLYPH_SIZE = 46;

export function GlyphToken({
  componentType,
  label,
  keyword,
  scale,
  stance,
}: {
  componentType: ToulminComponentType;
  label?: string | null;
  keyword: string | null;
  scale: number;
  stance?: LensStance | null;
}) {
  const stanceColor = stance ? LENS_CHIP[stance].color : null;
  return (
    <div className="flex flex-col items-center">
      <div
        className="relative origin-center transition-transform duration-200"
        style={{ width: GLYPH_SIZE, height: GLYPH_SIZE, transform: `scale(${scale})` }}
      >
        <KindMark
          type={componentType}
          size={GLYPH_SIZE}
          letter
          className="drop-shadow-sm"
          title={componentType}
        />
        {stanceColor && (
          <span
            className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full ring-2 ring-card"
            style={{ backgroundColor: stanceColor }}
            aria-hidden
          />
        )}
      </div>
      <div
        className="origin-top mt-1 flex flex-col items-center gap-1 transition-transform duration-200"
        style={{ transform: `scale(${Math.min(scale, 2)})` }}
      >
        {(label || keyword) && (
          <span className="flex max-w-[148px] items-center gap-1 rounded-full bg-card/85 px-1.5 py-px shadow-sm ring-1 ring-border/60 backdrop-blur-sm">
            {label && (
              <span className="text-[11px] font-bold tabular-nums text-foreground/70">{label}</span>
            )}
            {keyword && (
              <span className="truncate text-[11px] font-semibold leading-tight text-foreground">
                {keyword}
              </span>
            )}
          </span>
        )}
      </div>
    </div>
  );
}

export function StanceChip({ stance, size = 8 }: { stance: LensStance; size?: number }) {
  const chip = LENS_CHIP[stance];
  return (
    <span
      className="rounded px-1 py-px font-semibold uppercase tracking-wide"
      style={{
        fontSize: size,
        color: chip.color,
        background: `color-mix(in oklch, ${chip.color} 14%, transparent)`,
      }}
      title={`This argument ${chip.label === "contested" ? "is contested across the claims under test" : `${chip.label} the claim under test`}`}
    >
      {chip.label}
    </span>
  );
}

export function ClaimTallies({
  claims,
  width = 220,
}: {
  claims: { id: string; text: string; supportCount: number; attackCount: number }[];
  width?: number;
}) {
  if (claims.length === 0) return null;
  const margin = (c: { supportCount: number; attackCount: number }) =>
    c.supportCount - c.attackCount;
  const ranked = [...claims].sort((a, b) => margin(b) - margin(a));
  const lead = margin(ranked[0]);
  const runnerUp = ranked[1] ? margin(ranked[1]) : 0;
  const leaderId = lead > 0 && lead > runnerUp ? ranked[0].id : null;
  return (
    <div className="space-y-1" style={{ width }} role="img" aria-label="Claim support comparison">
      {ranked.map((claim) => {
        const bearing = claim.supportCount > 0 || claim.attackCount > 0;
        return (
          <div
            key={claim.id}
            className="flex items-center gap-1.5"
            title={`${claim.text} — ${claim.supportCount} supporting, ${claim.attackCount} opposing`}
            style={{ opacity: leaderId === null || claim.id === leaderId ? 1 : 0.55 }}
          >
            <span className="w-[92px] truncate text-[10px] leading-tight text-foreground/80">
              {gist(claim.text, 3)}
            </span>
            <span className="flex-1" />
            {bearing ? (
              <StanceCounts support={claim.supportCount} oppose={claim.attackCount} size={10} />
            ) : (
              <span className="text-[10px] text-muted-foreground/50">—</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
