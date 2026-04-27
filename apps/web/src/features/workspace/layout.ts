import type { ToulminComponentType } from "@/lib/types";

export interface LayoutInputNode {
  componentId: string;
  componentType: ToulminComponentType;
}

const COLUMN_LEFT = 0;
const COLUMN_RIGHT = 300;
const ROW_STEP = 116;

const LEFT_ORDER: ToulminComponentType[] = ["grounds", "warrant", "backing"];
const RIGHT_ORDER: ToulminComponentType[] = ["qualifier", "claim", "rebuttal"];

function placeColumn(
  nodes: LayoutInputNode[],
  order: ToulminComponentType[],
  x: number,
  positions: Map<string, { x: number; y: number }>,
) {
  let row = 0;
  for (const type of order) {
    for (const node of nodes.filter((n) => n.componentType === type)) {
      positions.set(node.componentId, { x, y: row * ROW_STEP });
      row += 1;
    }
  }
}

export function layoutArgument(nodes: LayoutInputNode[]): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  placeColumn(nodes, LEFT_ORDER, COLUMN_LEFT, positions);
  placeColumn(nodes, RIGHT_ORDER, COLUMN_RIGHT, positions);
  return positions;
}

const CONTEXT_OFFSET_X = -252;
const CONTEXT_ROW_STEP = 96;
const CONTEXT_ORDER: ToulminComponentType[] = [
  "grounds",
  "warrant",
  "backing",
  "qualifier",
  "rebuttal",
  "claim",
];

export function layoutArgumentContext(
  anchor: { x: number; y: number },
  nodes: LayoutInputNode[],
): Map<string, { x: number; y: number }> {
  const ordered = CONTEXT_ORDER.flatMap((type) => nodes.filter((n) => n.componentType === type));
  const totalHeight = (ordered.length - 1) * CONTEXT_ROW_STEP;
  const positions = new Map<string, { x: number; y: number }>();
  ordered.forEach((node, index) => {
    positions.set(node.componentId, {
      x: anchor.x + CONTEXT_OFFSET_X,
      y: anchor.y - totalHeight / 2 + index * CONTEXT_ROW_STEP,
    });
  });
  return positions;
}
