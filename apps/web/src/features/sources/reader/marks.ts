import type { Mark, MarkedText, ReaderElement } from "@/lib/types";

export interface Run {
  text: string;
  start: number;
  componentIds: string[];
}

function length(mark: Mark): number {
  return mark.end - mark.start;
}

export function runsOf({ text, marks }: MarkedText): Run[] {
  const edges = new Set([0, text.length]);
  for (const mark of marks) edges.add(mark.start).add(mark.end);
  const bounds = [...edges].sort((a, b) => a - b);
  const shortestFirst = [...marks].sort((a, b) => length(a) - length(b));

  return bounds.slice(0, -1).map((start, index) => ({
    text: text.slice(start, bounds[index + 1]),
    start,
    componentIds: shortestFirst
      .filter((mark) => mark.start <= start && mark.end > start)
      .map((mark) => mark.component_id),
  }));
}

function textsOf(element: ReaderElement): MarkedText[] {
  switch (element.kind) {
    case "list":
    case "footnotes":
      return element.items;
    case "table":
      return [
        ...(element.caption ? [element.caption] : []),
        ...[...element.header, ...element.rows].flatMap((row) =>
          row.cells.map((cell) => cell.content),
        ),
      ];
    case "figure":
      return [element.caption];
    default:
      return [element.content];
  }
}

export function componentIdsIn(element: ReaderElement): string[] {
  const marked = textsOf(element).flatMap((text) => text.marks.map((mark) => mark.component_id));
  const whole = element.kind === "table" || element.kind === "figure" ? element.component_ids : [];
  return [...new Set([...whole, ...marked])];
}
