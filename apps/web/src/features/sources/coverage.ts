import type { ArgumentSpan } from "@/lib/types";

export interface CoverageSegment {
  argumentId: string;
  offset: number;
  size: number;
}

export interface DocumentCoverage {
  segments: CoverageSegment[];
  extent: number;
  coveredFraction: number;
  largestGap: { offset: number; size: number } | null;
}

const MIN_VISIBLE_SIZE = 0.004;

export function documentCoverage(passages: ArgumentSpan[], length: number): DocumentCoverage {
  const ordered = [...passages]
    .filter((p) => p.end > p.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const extent = ordered.reduce((max, p) => Math.max(max, p.end), length);
  if (ordered.length === 0) return { segments: [], extent, coveredFraction: 0, largestGap: null };

  const segments = ordered.map((p) => ({
    argumentId: p.argument_id,
    offset: p.start / extent,
    size: Math.max(MIN_VISIBLE_SIZE, (p.end - p.start) / extent),
  }));

  let covered = 0;
  let cursor = 0;
  let largestGap: { offset: number; size: number } | null = null;
  for (const p of ordered) {
    if (p.start > cursor) {
      const gap = { offset: cursor / extent, size: (p.start - cursor) / extent };
      if (!largestGap || gap.size > largestGap.size) largestGap = gap;
    }
    if (p.end > cursor) {
      covered += p.end - Math.max(cursor, p.start);
      cursor = p.end;
    }
  }

  const remainder = { offset: cursor / extent, size: (extent - cursor) / extent };
  if (remainder.size > (largestGap?.size ?? 0)) largestGap = remainder;

  return { segments, extent, coveredFraction: covered / extent, largestGap };
}
