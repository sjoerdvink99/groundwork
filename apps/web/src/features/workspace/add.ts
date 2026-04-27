import type { CitationHandle, ProposalLink, ToulminComponentType } from "@/lib/types";
import {
  useWorkspaceStore,
  type AuthoredKind,
  type PromoteLink,
  type WorkspaceNodeInput,
} from "@/stores/workspace-store";
import { layoutArgument } from "./layout";

export interface AddableComponent {
  componentId: string;
  argumentId: string;
  componentType: ToulminComponentType;
  text: string;
}

function componentInput(
  component: AddableComponent,
  position?: { x: number; y: number },
): WorkspaceNodeInput {
  return {
    componentId: component.componentId,
    argumentId: component.argumentId,
    componentType: component.componentType,
    text: component.text,
    origin: "substrate",
    x: position?.x,
    y: position?.y,
  };
}

export function addComponents(corpusId: string, components: AddableComponent[]) {
  useWorkspaceStore.getState().addNodes(
    corpusId,
    components.map((c) => componentInput(c)),
  );
}

export function addComponentAt(
  corpusId: string,
  component: AddableComponent,
  position: { x: number; y: number },
) {
  useWorkspaceStore.getState().addNodes(corpusId, [componentInput(component, position)]);
}

export interface GeneratedComponent {
  key: string;
  argumentId: string;
  componentType: ToulminComponentType;
  text: string;
  rationale?: string;
}

export function addGenerated(corpusId: string, components: GeneratedComponent[]) {
  const inputs: WorkspaceNodeInput[] = components.map((c) => ({
    componentId: c.key,
    argumentId: c.argumentId,
    componentType: c.componentType,
    text: c.text,
    origin: "generated",
    rationale: c.rationale,
  }));
  useWorkspaceStore.getState().addNodes(corpusId, inputs);
}

export type HandleRef = { componentId?: string; argumentId?: string } | null;

export function citationResolver(
  citationMap?: Record<string, CitationHandle>,
): (handle: string) => HandleRef {
  return (handle) => {
    const citation = citationMap?.[handle];
    if (!citation) return null;
    return { componentId: citation.component_id ?? undefined, argumentId: citation.argument_id };
  };
}

const PROMOTE_OFFSET_X = -252;
const PROMOTE_OFFSET_Y = 128;

function positionNearLinkTarget(
  corpusId: string,
  links: PromoteLink[],
): { x: number; y: number } | undefined {
  const nodes = useWorkspaceStore.getState().workspaces[corpusId]?.nodes ?? [];
  for (const link of links) {
    const target = nodes.find(
      (n) =>
        (link.componentId !== undefined && n.componentId === link.componentId) ||
        (link.argumentId !== undefined && n.argumentId === link.argumentId),
    );
    if (target) return { x: target.x + PROMOTE_OFFSET_X, y: target.y + PROMOTE_OFFSET_Y };
  }
  return undefined;
}

export function promoteCandidate(
  corpusId: string,
  candidate: { kind: AuthoredKind; text: string; rationale?: string; links?: ProposalLink[] },
  resolve: (handle: string) => HandleRef,
  position?: { x: number; y: number },
): string {
  const links: PromoteLink[] = (candidate.links ?? []).flatMap((link) => {
    const ref = resolve(link.handle);
    if (!ref) return [];
    const targetKind = link.source === candidate.kind ? link.target : link.source;
    return [{ relation: link.relation, targetKind, ...ref }];
  });
  return useWorkspaceStore.getState().promote(corpusId, {
    kind: candidate.kind,
    text: candidate.text,
    rationale: candidate.rationale,
    position: position ?? positionNearLinkTarget(corpusId, links),
    links,
  });
}

export function addArgumentContext(corpusId: string, components: AddableComponent[]) {
  const positions = layoutArgument(
    components.map((c) => ({ componentId: c.componentId, componentType: c.componentType })),
  );
  const inputs: WorkspaceNodeInput[] = components.map((c) => {
    const pos = positions.get(c.componentId);
    return {
      componentId: c.componentId,
      argumentId: c.argumentId,
      componentType: c.componentType,
      text: c.text,
      origin: "substrate",
      x: pos?.x,
      y: pos?.y,
    };
  });
  useWorkspaceStore.getState().addCluster(corpusId, inputs);
}
