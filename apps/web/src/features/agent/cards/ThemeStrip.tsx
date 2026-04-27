import { Group } from "lucide-react";
import type { ThemeContribution } from "@/lib/types";

export function ThemeChip({ label }: { label: string }) {
  return (
    <span
      className="max-w-[96px] shrink-0 truncate rounded-sm px-1 py-px text-[8px] font-medium"
      style={{
        color: "var(--color-primary)",
        background: "color-mix(in oklch, var(--color-primary) 12%, transparent)",
      }}
      title={`From your theme "${label}"`}
    >
      {label}
    </span>
  );
}

export function ThemeStrip({
  themes,
  supportKey = "supporting",
  opposeKey = "opposing",
  supportLabel = "support",
  opposeLabel = "oppose",
}: {
  themes: ThemeContribution[] | undefined;
  supportKey?: "supporting" | "strengthens";
  opposeKey?: "opposing" | "weakens";
  supportLabel?: string;
  opposeLabel?: string;
}) {
  if (!themes || themes.length === 0) return null;
  const total = themes.reduce((sum, t) => sum + t.argument_count, 0);

  return (
    <div className="space-y-1 rounded-lg border border-dashed px-2 py-1.5">
      <div className="flex items-center gap-1.5">
        <Group size={9} className="text-primary" />
        <span className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground/70">
          Your themes shaped this
        </span>
        <span className="ml-auto text-[9px] tabular-nums text-muted-foreground/50">
          {total} of the evidence
        </span>
      </div>
      {themes.map((theme) => {
        const support = theme[supportKey] ?? 0;
        const oppose = theme[opposeKey] ?? 0;
        return (
          <div key={theme.label} className="flex items-center gap-1.5">
            <ThemeChip label={theme.label} />
            <span className="text-[9px] tabular-nums text-muted-foreground/60">
              {theme.argument_count} pulled in
            </span>
            {(support > 0 || oppose > 0) && (
              <span className="ml-auto flex items-center gap-1.5 text-[9px] tabular-nums">
                <span style={{ color: "var(--color-backing)" }}>
                  {support} {supportLabel}
                </span>
                <span style={{ color: "var(--color-rebuttal)" }}>
                  {oppose} {opposeLabel}
                </span>
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
