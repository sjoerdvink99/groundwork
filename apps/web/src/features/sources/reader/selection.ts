import type { MarkedText, ReaderPassage, ToulminComponentType } from "@/lib/types";

export interface SourceSpan {
  start: number;
  end: number;
}

const trackedTexts = new WeakMap<Node, MarkedText>();

export function trackText(element: HTMLElement, content: MarkedText) {
  trackedTexts.set(element, content);
}

function trackedParent(node: Node): Node | null {
  for (let current: Node | null = node; current; current = current.parentNode)
    if (trackedTexts.has(current)) return current;
  return null;
}

function originOf({ source }: MarkedText, index: number): number | null {
  const run = source.filter(({ at }) => at <= index).at(-1);
  return run ? run.offset + index - run.at : null;
}

const WORD = /[\p{L}\p{N}]/u;

function wordStart(text: string, index: number): number {
  let start = index;
  while (start > 0 && WORD.test(text[start]) && WORD.test(text[start - 1])) start -= 1;
  return start;
}

function wordEnd(text: string, index: number): number {
  let end = index;
  while (end < text.length - 1 && WORD.test(text[end]) && WORD.test(text[end + 1])) end += 1;
  return end;
}

export function sourceSpan(content: MarkedText, from: number, to: number): SourceSpan | null {
  const selected = content.text.slice(from, to);
  if (!selected.trim()) return null;
  const first = wordStart(content.text, from + selected.length - selected.trimStart().length);
  const last = wordEnd(content.text, from + selected.trimEnd().length - 1);
  const start = originOf(content, first);
  const end = originOf(content, last);
  if (start === null || end === null || end < start) return null;
  return { start, end: end + 1 };
}

export function selectedSpan(range: Range): SourceSpan | null {
  const parent = trackedParent(range.startContainer);
  const content = parent && trackedTexts.get(parent);
  if (!content) return null;

  const before = document.createRange();
  before.selectNodeContents(parent);
  before.setEnd(range.startContainer, range.startOffset);
  const from = before.toString().length;
  if (parent.contains(range.endContainer))
    return sourceSpan(content, from, from + range.toString().length);

  const endsAtNextText = range.endOffset === 0;
  return endsAtNextText ? sourceSpan(content, from, content.text.length) : null;
}

function distance(passage: ReaderPassage, span: SourceSpan): number {
  return Math.max(passage.start - span.end, span.start - passage.end, 0);
}

export function claimsFor(
  kind: ToulminComponentType,
  passages: ReaderPassage[],
  span: SourceSpan,
): ReaderPassage[] {
  return passages
    .filter((passage) => kind !== "backing" || passage.has_warrant)
    .sort((a, b) => distance(a, span) - distance(b, span));
}
