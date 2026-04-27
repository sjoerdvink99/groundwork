import type { ClusterCentroid } from "./clusters";
import type { ProjectedNode } from "./types";

export interface PlotRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface PlacedGroupLabel {
  key: string;
  text: string;
  count: number;
  fontSize: number;
  sx: number;
  sy: number;
  width: number;
}

export interface PlacedGist {
  id: string;
  text: string;
  sx: number;
  sy: number;
  anchor: "start" | "end";
}

export interface LabelLayout {
  groups: PlacedGroupLabel[];
  gists: PlacedGist[];
  groupOpacity: number;
  gistOpacity: number;
  visibleNodeCount: number;
}

export interface LabelLayoutInput {
  centroids: ClusterCentroid[];
  nodes: ProjectedNode[];
  toSx: (nx: number) => number;
  toSy: (ny: number) => number;
  k: number;
  plot: PlotRect;
  priorityNodeIds: Set<string>;
  nodeLabels?: Map<string, string>;
}

const GROUP_HEIGHT = 14;
const GROUP_CHAR_WIDTH = 0.52;
const GROUP_COUNT_WIDTH = 16;
const MAX_GROUPS = 10;
const GIST_START_K = 1.25;
const GIST_FULL_K = 1.9;
const GIST_BUDGET_FULL_K = 5;
const GIST_MIN_BUDGET = 8;
const GIST_MAX_BUDGET = 48;
const GIST_HEIGHT = 12;
const GIST_CHAR_WIDTH = 4.9;
const GIST_OFFSET = 9;
const MAX_GIST_WORDS = 6;
const SHORT_LABEL_MAX = 36;
const MIN_GROUP_MEMBERS = 2;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function gistBudgetFor(k: number): number {
  const t = clamp01((k - GIST_START_K) / (GIST_BUDGET_FULL_K - GIST_START_K));
  return Math.round(lerp(GIST_MIN_BUDGET, GIST_MAX_BUDGET, t));
}

function gistWordsFor(k: number): number {
  if (k < 1.8) return 3;
  if (k < 2.6) return 4;
  if (k < 3.6) return 5;
  return 7;
}

const DANGLING_WORDS = new Set([
  "&",
  "and",
  "or",
  "of",
  "in",
  "on",
  "for",
  "to",
  "the",
  "a",
  "an",
  "with",
  "vs",
  "versus",
]);

function stripDangling(words: string[]): string[] {
  let end = words.length;
  while (end > 1 && DANGLING_WORDS.has(words[end - 1].toLowerCase())) end -= 1;
  return words.slice(0, end);
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function collides(box: Box, occupied: Box[]): boolean {
  return occupied.some(
    (o) => box.x0 < o.x1 + 3 && box.x1 > o.x0 - 3 && box.y0 < o.y1 + 1.5 && box.y1 > o.y0 - 1.5,
  );
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function shortLabel(label: string, max = SHORT_LABEL_MAX): string {
  const head = label.split(/[:—–]/)[0].trim();
  if (head.length <= max) return head;
  const words: string[] = [];
  let length = 0;
  for (const word of head.split(/\s+/)) {
    if (length + word.length + (words.length > 0 ? 1 : 0) > max) break;
    length += word.length + (words.length > 0 ? 1 : 0);
    words.push(word);
  }
  if (words.length === 0) return `${head.slice(0, max)}…`;
  return `${stripDangling(words).join(" ")}…`;
}

export function gistText(text: string, maxWords = MAX_GIST_WORDS): string {
  const words = text.trim().split(/\s+/);
  if (words.length <= maxWords) return text.trim();
  return `${words.slice(0, maxWords).join(" ")}…`;
}

function inPlot(sx: number, sy: number, plot: PlotRect, inset: number): boolean {
  return (
    sx >= plot.left + inset &&
    sx <= plot.right - inset &&
    sy >= plot.top + inset &&
    sy <= plot.bottom - inset
  );
}

function placeGroups(input: LabelLayoutInput, occupied: Box[]): PlacedGroupLabel[] {
  const { centroids, toSx, toSy, plot } = input;
  const total = Math.max(
    1,
    centroids.reduce((sum, c) => sum + c.memberCount, 0),
  );
  const candidates = centroids
    .filter((c) => c.memberCount >= MIN_GROUP_MEMBERS)
    .sort((a, b) => b.memberCount - a.memberCount);

  const placed: PlacedGroupLabel[] = [];
  for (const c of candidates) {
    if (placed.length >= MAX_GROUPS) break;
    const ax = toSx(c.x);
    const ay = toSy(c.y);
    if (!inPlot(ax, ay, plot, 4)) continue;

    const text = shortLabel(c.label);
    const fontSize = 9.5 + Math.min(3, 5 * Math.sqrt(c.memberCount / total));
    const width = text.length * GROUP_CHAR_WIDTH * fontSize + GROUP_COUNT_WIDTH;
    const halfW = width / 2;
    const sx = Math.max(plot.left + halfW + 2, Math.min(plot.right - halfW - 2, ax));
    const sy = Math.max(plot.top + GROUP_HEIGHT, Math.min(plot.bottom - GROUP_HEIGHT, ay));

    const box: Box = {
      x0: sx - halfW,
      y0: sy - GROUP_HEIGHT / 2,
      x1: sx + halfW,
      y1: sy + GROUP_HEIGHT / 2,
    };
    if (collides(box, occupied)) continue;
    occupied.push(box);
    placed.push({
      key: c.clusterId,
      text,
      count: c.memberCount,
      fontSize,
      sx,
      sy,
      width,
    });
  }
  return placed;
}

function placeGists(input: LabelLayoutInput, occupied: Box[]): PlacedGist[] {
  const { nodes, toSx, toSy, plot, priorityNodeIds, k, nodeLabels } = input;
  const budget = gistBudgetFor(k);
  const maxWords = gistWordsFor(k);

  const visible = nodes
    .map((n) => ({
      n,
      sx: toSx(n.x),
      sy: toSy(n.y),
      text: nodeLabels?.get(n.id) ?? gistText(n.text, maxWords),
    }))
    .filter(({ sx, sy }) => inPlot(sx, sy, plot, 6));

  visible.sort((a, b) => {
    const pa = priorityNodeIds.has(a.n.id) ? 1 : 0;
    const pb = priorityNodeIds.has(b.n.id) ? 1 : 0;
    return pb - pa || a.text.length - b.text.length;
  });

  const placed: PlacedGist[] = [];
  for (const { n, sx, sy, text } of visible) {
    if (placed.length >= budget) break;
    const width = text.length * GIST_CHAR_WIDTH;

    const right: Box = {
      x0: sx + GIST_OFFSET,
      y0: sy - GIST_HEIGHT / 2,
      x1: sx + GIST_OFFSET + width,
      y1: sy + GIST_HEIGHT / 2,
    };
    if (right.x1 <= plot.right - 4 && !collides(right, occupied)) {
      occupied.push(right);
      placed.push({ id: n.id, text, sx: sx + GIST_OFFSET, sy, anchor: "start" });
      continue;
    }

    const left: Box = {
      x0: sx - GIST_OFFSET - width,
      y0: sy - GIST_HEIGHT / 2,
      x1: sx - GIST_OFFSET,
      y1: sy + GIST_HEIGHT / 2,
    };
    if (left.x0 >= plot.left + 4 && !collides(left, occupied)) {
      occupied.push(left);
      placed.push({ id: n.id, text, sx: sx - GIST_OFFSET, sy, anchor: "end" });
    }
  }
  return placed;
}

export function buildLabelLayout(input: LabelLayoutInput): LabelLayout {
  const { nodes, toSx, toSy, k, plot } = input;

  const visibleNodeCount = nodes.reduce(
    (count, n) => (inPlot(toSx(n.x), toSy(n.y), plot, 0) ? count + 1 : count),
    0,
  );

  const gistOpacity = clamp01((k - GIST_START_K) / (GIST_FULL_K - GIST_START_K));
  const groupOpacity = 1 - 0.5 * clamp01((k - 2.2) / 2.8);

  const occupied: Box[] = [];
  const groups = groupOpacity > 0.02 ? placeGroups(input, occupied) : [];
  const gists = gistOpacity > 0.02 ? placeGists(input, occupied) : [];

  return { groups, gists, groupOpacity, gistOpacity, visibleNodeCount };
}
