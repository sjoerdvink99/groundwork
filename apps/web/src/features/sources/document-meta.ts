import type { Document } from "@/lib/types";

const CHARS_PER_TOKEN = 4;

export function approximateTokens(charCount: number): number {
  return Math.round(charCount / CHARS_PER_TOKEN);
}

export function formatCompact(value: number): string {
  if (value < 1000) return value.toLocaleString();
  if (value < 1_000_000) {
    const thousands = value / 1000;
    return `${thousands < 10 ? thousands.toFixed(1) : Math.round(thousands)}k`;
  }
  return `${(value / 1_000_000).toFixed(1)}M`;
}

export function documentMeta(doc: Document): string[] {
  const parts = [`${formatCompact(doc.sentence_count)} sentences`];
  const argumentCount = doc.argument_spans.length;
  parts.push(`${formatCompact(argumentCount)} argument${argumentCount === 1 ? "" : "s"}`);
  if (doc.char_count > 0) {
    parts.push(`~${formatCompact(approximateTokens(doc.char_count))} tokens`);
  }
  return parts;
}
