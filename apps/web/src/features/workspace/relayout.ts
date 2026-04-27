export interface RelayoutNode {
  id: string;
  width: number;
  height: number;
}

export interface RelayoutEdge {
  source: string;
  target: string;
}

export interface Point {
  x: number;
  y: number;
}

const ORIGIN_X = 48;
const ORIGIN_Y = 48;
const LAYER_GAP_X = 96;
const NODE_GAP_Y = 28;
const COMPONENT_GAP_Y = 96;
const SINGLETON_ROW_WIDTH = 1080;
const ORDERING_SWEEPS = 3;

interface Graph {
  outgoing: Map<string, string[]>;
  incoming: Map<string, string[]>;
  neighbors: Map<string, string[]>;
}

function buildGraph(ids: Set<string>, edges: RelayoutEdge[]): Graph {
  const outgoing = new Map<string, string[]>();
  const incoming = new Map<string, string[]>();
  const neighbors = new Map<string, string[]>();
  for (const id of ids) {
    outgoing.set(id, []);
    incoming.set(id, []);
    neighbors.set(id, []);
  }
  for (const edge of edges) {
    if (!ids.has(edge.source) || !ids.has(edge.target) || edge.source === edge.target) continue;
    outgoing.get(edge.source)!.push(edge.target);
    incoming.get(edge.target)!.push(edge.source);
    neighbors.get(edge.source)!.push(edge.target);
    neighbors.get(edge.target)!.push(edge.source);
  }
  return { outgoing, incoming, neighbors };
}

function connectedComponents(ids: string[], graph: Graph): string[][] {
  const seen = new Set<string>();
  const components: string[][] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    const component: string[] = [];
    const queue = [id];
    seen.add(id);
    while (queue.length > 0) {
      const current = queue.shift()!;
      component.push(current);
      for (const next of graph.neighbors.get(current) ?? []) {
        if (seen.has(next)) continue;
        seen.add(next);
        queue.push(next);
      }
    }
    components.push(component);
  }
  return components;
}

function assignLayers(component: string[], graph: Graph): Map<string, number> {
  const layer = new Map<string, number>();
  const visiting = new Set<string>();
  const depth = (id: string): number => {
    const known = layer.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    let value = 0;
    for (const pred of graph.incoming.get(id) ?? []) {
      value = Math.max(value, depth(pred) + 1);
    }
    visiting.delete(id);
    layer.set(id, value);
    return value;
  };
  for (const id of component) depth(id);
  return layer;
}

function orderLayers(component: string[], layerOf: Map<string, number>, graph: Graph): string[][] {
  const layerCount = Math.max(...component.map((id) => layerOf.get(id) ?? 0)) + 1;
  const layers: string[][] = Array.from({ length: layerCount }, () => []);
  for (const id of component) layers[layerOf.get(id) ?? 0].push(id);

  const indexOf = new Map<string, number>();
  const reindex = (layer: string[]) => layer.forEach((id, i) => indexOf.set(id, i));
  for (const layer of layers) reindex(layer);

  const barycenter = (id: string, adjacent: Map<string, string[]>): number => {
    const positions = (adjacent.get(id) ?? [])
      .map((n) => indexOf.get(n))
      .filter((i): i is number => i !== undefined);
    if (positions.length === 0) return indexOf.get(id) ?? 0;
    return positions.reduce((a, b) => a + b, 0) / positions.length;
  };

  for (let sweep = 0; sweep < ORDERING_SWEEPS; sweep += 1) {
    for (let l = 1; l < layers.length; l += 1) {
      layers[l].sort((a, b) => barycenter(a, graph.incoming) - barycenter(b, graph.incoming));
      reindex(layers[l]);
    }
    for (let l = layers.length - 2; l >= 0; l -= 1) {
      layers[l].sort((a, b) => barycenter(a, graph.outgoing) - barycenter(b, graph.outgoing));
      reindex(layers[l]);
    }
  }
  return layers;
}

function placeComponent(
  layers: string[][],
  sizeOf: Map<string, RelayoutNode>,
  offsetY: number,
  positions: Map<string, Point>,
): number {
  const columnHeights = layers.map(
    (layer) =>
      layer.reduce((acc, id) => acc + (sizeOf.get(id)?.height ?? 0), 0) +
      NODE_GAP_Y * Math.max(0, layer.length - 1),
  );
  const componentHeight = Math.max(...columnHeights, 0);

  let x = ORIGIN_X;
  layers.forEach((layer, l) => {
    let y = offsetY + (componentHeight - columnHeights[l]) / 2;
    for (const id of layer) {
      positions.set(id, { x, y });
      y += (sizeOf.get(id)?.height ?? 0) + NODE_GAP_Y;
    }
    const layerWidth = Math.max(...layer.map((id) => sizeOf.get(id)?.width ?? 0), 0);
    x += layerWidth + LAYER_GAP_X;
  });
  return componentHeight;
}

function placeSingletons(
  singletons: string[],
  sizeOf: Map<string, RelayoutNode>,
  offsetY: number,
  positions: Map<string, Point>,
) {
  let x = ORIGIN_X;
  let y = offsetY;
  let rowHeight = 0;
  for (const id of singletons) {
    const size = sizeOf.get(id)!;
    if (x > ORIGIN_X && x + size.width > SINGLETON_ROW_WIDTH) {
      x = ORIGIN_X;
      y += rowHeight + NODE_GAP_Y;
      rowHeight = 0;
    }
    positions.set(id, { x, y });
    x += size.width + LAYER_GAP_X / 2;
    rowHeight = Math.max(rowHeight, size.height);
  }
}

export function computeRelayout(nodes: RelayoutNode[], edges: RelayoutEdge[]): Map<string, Point> {
  const positions = new Map<string, Point>();
  if (nodes.length === 0) return positions;

  const sizeOf = new Map(nodes.map((n) => [n.id, n]));
  const ids = new Set(sizeOf.keys());
  const graph = buildGraph(ids, edges);
  const components = connectedComponents([...ids], graph);

  const connected = components.filter((c) => c.length > 1);
  const singletons = components.filter((c) => c.length === 1).map((c) => c[0]);

  let offsetY = ORIGIN_Y;
  for (const component of connected) {
    const layerOf = assignLayers(component, graph);
    const layers = orderLayers(component, layerOf, graph);
    const height = placeComponent(layers, sizeOf, offsetY, positions);
    offsetY += height + COMPONENT_GAP_Y;
  }
  if (singletons.length > 0) {
    placeSingletons(singletons, sizeOf, offsetY, positions);
  }
  return positions;
}
