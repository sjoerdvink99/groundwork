import type { RunMetrics } from "@/lib/types";

interface ReportLine {
  label: string;
  value: string;
  hint?: string;
}

function sum(group: Record<string, number> | undefined): number {
  if (!group) return 0;
  return Object.values(group).reduce((total, value) => total + value, 0);
}

function percent(part: number, whole: number): string {
  if (whole <= 0) return "—";
  return `${Math.round((part / whole) * 100)}%`;
}

export function hasReport(metrics: RunMetrics | undefined): boolean {
  return Boolean(metrics && Object.keys(metrics).length > 0);
}

export function buildReport(metrics: RunMetrics): ReportLine[] {
  const lines: ReportLine[] = [];

  const segments = metrics.segments?.total ?? 0;
  const argumentative = metrics.passages?.argumentative ?? 0;
  const classified = sum(metrics.passages);
  const argumentCount = metrics.arguments?.total ?? 0;

  if (segments) {
    lines.push({
      label: "Segments",
      value: String(segments),
      hint: metrics.segments?.evidence
        ? `${metrics.segments.evidence} tables or figures`
        : undefined,
    });
  }
  if (classified) {
    lines.push({
      label: "Argumentative",
      value: percent(argumentative, classified),
      hint: `${argumentative} of ${classified} passages`,
    });
  }
  if (argumentCount) {
    lines.push({ label: "Arguments", value: String(argumentCount) });
  }

  const located = metrics.quotes?.located ?? 0;
  const unlocatable = metrics.quotes?.unlocatable ?? 0;
  if (located || unlocatable) {
    lines.push({
      label: "Quotes anchored",
      value: percent(located, located + unlocatable),
      hint: unlocatable ? `${unlocatable} could not be located` : "every quote located",
    });
  }

  const grounded = metrics.grounds?.grounded ?? 0;
  const ungrounded = metrics.grounds?.ungrounded ?? 0;
  if (grounded || ungrounded) {
    lines.push({
      label: "Grounds verified",
      value: percent(grounded, grounded + ungrounded),
      hint: ungrounded ? `${ungrounded} not grounded in source` : undefined,
    });
  }

  const rejected = metrics.warrants?.rejected ?? 0;
  const confirmed = metrics.warrants?.confirmed ?? 0;
  const modified = metrics.warrants?.modified ?? 0;
  if (confirmed || modified || rejected) {
    lines.push({
      label: "Warrants confirmed",
      value: percent(confirmed, confirmed + modified + rejected),
      hint: `${modified} refined · ${rejected} rejected`,
    });
  }

  const tablesTotal = metrics.blocks?.tables ?? 0;
  if (tablesTotal) {
    const native = metrics.tables?.native_arguments ?? 0;
    const attached = metrics.tables?.attached_grounds ?? 0;
    lines.push({
      label: "Tables used",
      value: String(attached + native),
      hint: `${attached} as evidence · ${native} as their own argument`,
    });
  }

  const merged = metrics.claims?.merged ?? 0;
  if (merged) {
    lines.push({ label: "Repeated claims merged", value: String(merged) });
  }

  const skipped = metrics.blocks?.skipped_boilerplate ?? 0;
  if (skipped) {
    lines.push({ label: "Boilerplate skipped", value: `${skipped} blocks` });
  }

  const answers = Object.entries(metrics.models ?? {}).sort(([, a], [, b]) => b - a);
  const [main, ...others] = answers;
  if (main) {
    lines.push({
      label: "Model",
      value: main[0],
      hint: others.length
        ? others.map(([name, count]) => `${count} answers by ${name}`).join(" · ")
        : undefined,
    });
  }

  return lines;
}
