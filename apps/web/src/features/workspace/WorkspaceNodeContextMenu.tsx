import {
  Crosshair,
  Expand,
  Eye,
  Group,
  Lightbulb,
  Network,
  Plus,
  Radar,
  Scale,
  Search,
  Shrink,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  ContextMenu,
  ContextMenuGroup,
  ContextMenuHeader,
  ContextMenuItem,
  ContextMenuLabel,
} from "@/components/context-menu";
import type { ToulminComponentType } from "@/lib/types";
import type { Assessment, OperationRequest } from "@/stores/workspace-store";
import { ASSESSMENT_STYLES } from "./assessments";
import { OperationMenuItems } from "./OperationMenuItems";
import type { CanvasActions } from "./canvas-actions";
import type { CanvasNode } from "./canvas-node";
import type { OperationTarget } from "./useNodeMenus";

const ASSESSMENTS: Assessment[] = ["confirmed", "questioned", "rejected"];

function AssessRow({
  current,
  onAssess,
}: {
  current: Assessment | null;
  onAssess: (assessment: Assessment | null) => void;
}) {
  return (
    <>
      <ContextMenuLabel>Assess</ContextMenuLabel>
      <div className="grid grid-cols-3 gap-1 px-3 pb-1.5 pt-0.5">
        {ASSESSMENTS.map((assessment) => {
          const style = ASSESSMENT_STYLES[assessment];
          const Icon = style.icon;
          const active = current === assessment;
          return (
            <button
              key={assessment}
              onClick={(e) => {
                e.stopPropagation();
                onAssess(active ? null : assessment);
              }}
              title={
                active ? `Clear ${style.label.toLowerCase()}` : `Mark ${style.label.toLowerCase()}`
              }
              className="flex min-w-0 flex-col items-center gap-0.5 rounded border px-1 py-1 text-[9px] font-medium transition-colors hover:bg-accent"
              style={
                active
                  ? {
                      borderColor: `var(${style.colorVar})`,
                      color: `var(${style.colorVar})`,
                      background: `color-mix(in oklch, var(${style.colorVar}) 10%, transparent)`,
                    }
                  : { borderColor: "var(--color-border)", color: "var(--color-muted-foreground)" }
              }
            >
              <Icon size={12} className="shrink-0" />
              <span className="w-full truncate text-center">{style.label}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

export function SelectionContextMenu({
  x,
  y,
  count,
  onClose,
  onDelete,
}: {
  x: number;
  y: number;
  count: number;
  onClose: () => void;
  onDelete: () => void;
}) {
  return (
    <ContextMenu x={x} y={y} onClose={onClose}>
      <ContextMenuHeader>{count} nodes selected</ContextMenuHeader>
      <ContextMenuGroup>
        <ContextMenuItem
          icon={<Trash2 size={12} />}
          destructive
          onSelect={() => {
            onDelete();
            onClose();
          }}
        >
          Delete {count} nodes
        </ContextMenuItem>
      </ContextMenuGroup>
    </ContextMenu>
  );
}

interface Props {
  node: CanvasNode;
  x: number;
  y: number;
  count: number;
  operationTarget: OperationTarget | null;
  collapsibleCount: number;
  actions: CanvasActions;
  onClose: () => void;
  onRemoveSelection: () => void;
  onOpenDetail: (argumentId: string, componentType: ToulminComponentType) => void;
  onShowStructure: (id: string) => void;
  onCollapse: (argumentId: string) => void;
  onExpand: (argumentId: string) => void;
  onRemoveCollapsed: (argumentId: string) => void;
  onAddThemeMembers: (groupId: string) => void;
  onRunOperation: (request: OperationRequest) => void;
  onSetAssessment: (componentId: string, assessment: Assessment | null) => void;
}

export function WorkspaceNodeContextMenu({
  node,
  x,
  y,
  count,
  operationTarget,
  collapsibleCount,
  actions,
  onClose,
  onRemoveSelection,
  onOpenDetail,
  onShowStructure,
  onCollapse,
  onExpand,
  onRemoveCollapsed,
  onAddThemeMembers,
  onRunOperation,
  onSetAssessment,
}: Props) {
  const multi = count > 1;
  const operations = operationTarget && (
    <OperationMenuItems
      operations={operationTarget.operations}
      onRun={(op) =>
        run(() =>
          onRunOperation({
            operationType: op.type,
            label: op.label,
            argumentIds: operationTarget.argumentIds,
            pillIds: operationTarget.pillIds,
          }),
        )
      }
    />
  );

  function run(action: () => void) {
    action();
    onClose();
  }

  function removeGroup(label: string, action: () => void) {
    return (
      <ContextMenuGroup>
        <ContextMenuItem
          icon={<Trash2 size={12} />}
          destructive
          onSelect={() => run(multi ? onRemoveSelection : action)}
        >
          {multi ? `Remove ${count} nodes` : label}
        </ContextMenuItem>
      </ContextMenuGroup>
    );
  }

  return (
    <ContextMenu x={x} y={y} onClose={onClose}>
      {node.type === "toulminPill" && (
        <>
          <ContextMenuHeader>
            {multi ? `${count} components` : node.data.componentType}
          </ContextMenuHeader>
          {!multi && (
            <ContextMenuGroup>
              <ContextMenuItem
                icon={<Eye size={12} />}
                onSelect={() =>
                  run(() => onOpenDetail(node.data.argumentId, node.data.componentType))
                }
              >
                Open detail
              </ContextMenuItem>
              {node.data.expandable > 0 && (
                <ContextMenuItem
                  icon={<Network size={12} />}
                  onSelect={() => run(() => onShowStructure(node.id))}
                >
                  Show argument structure ({node.data.expandable})
                </ContextMenuItem>
              )}
              {node.data.componentType === "claim" && collapsibleCount >= 2 && (
                <ContextMenuItem
                  icon={<Shrink size={12} />}
                  onSelect={() => run(() => onCollapse(node.data.argumentId))}
                >
                  Collapse argument ({collapsibleCount})
                </ContextMenuItem>
              )}
              {node.data.componentType === "claim" && (
                <ContextMenuItem
                  icon={<Lightbulb size={12} />}
                  onSelect={() => run(() => actions.testAsClaim(node.data.text))}
                >
                  Test as claim
                </ContextMenuItem>
              )}
            </ContextMenuGroup>
          )}
          {operations}
          <ContextMenuGroup>
            <AssessRow
              current={multi ? null : node.data.assessment}
              onAssess={(assessment) =>
                run(() => {
                  for (const componentId of operationTarget?.componentIds ?? []) {
                    onSetAssessment(componentId, assessment);
                  }
                })
              }
            />
          </ContextMenuGroup>
          {removeGroup("Remove from workspace", () => actions.removeNode(node.id))}
        </>
      )}

      {node.type === "argumentNode" && (
        <>
          <ContextMenuHeader>
            {multi ? `${count} collapsed arguments` : "Collapsed argument"}
          </ContextMenuHeader>
          {!multi && (
            <ContextMenuGroup>
              <ContextMenuItem
                icon={<Expand size={12} />}
                onSelect={() => run(() => onExpand(node.data.argumentId))}
              >
                Expand argument ({node.data.foldedCount})
              </ContextMenuItem>
              <ContextMenuItem
                icon={<Eye size={12} />}
                onSelect={() => run(() => onOpenDetail(node.data.argumentId, "claim"))}
              >
                Open detail
              </ContextMenuItem>
            </ContextMenuGroup>
          )}
          {operations}
          {removeGroup("Remove argument from workspace", () =>
            onRemoveCollapsed(node.data.argumentId),
          )}
        </>
      )}

      {node.type === "authoredClaim" && (
        <>
          <ContextMenuHeader>
            {multi ? `${count} claims` : `Claim ${node.data.label}`}
          </ContextMenuHeader>
          <ContextMenuGroup>
            {!multi && (
              <ContextMenuItem
                icon={<Search size={12} />}
                disabled={node.data.running || !node.data.text.trim()}
                onSelect={() => run(() => actions.findEvidence(node.id))}
              >
                Find evidence
              </ContextMenuItem>
            )}
            {node.data.weighable && (
              <ContextMenuItem
                icon={<Scale size={12} />}
                disabled={node.data.running}
                onSelect={() => run(actions.weighClaims)}
              >
                Weigh all claims
              </ContextMenuItem>
            )}
          </ContextMenuGroup>
          {removeGroup("Remove claim", () => actions.removeNode(node.id))}
        </>
      )}

      {node.type === "evidenceNote" && (
        <>
          <ContextMenuHeader>
            {multi ? `${count} evidence notes` : `Evidence ${node.data.label}`}
          </ContextMenuHeader>
          {!multi && (
            <ContextMenuGroup>
              <ContextMenuItem
                icon={<Radar size={12} />}
                disabled={node.data.running || !node.data.text.trim()}
                onSelect={() => run(() => actions.traceImpact(node.id))}
              >
                Trace impact
              </ContextMenuItem>
            </ContextMenuGroup>
          )}
          {removeGroup("Remove evidence note", () => actions.removeNode(node.id))}
        </>
      )}

      {node.type === "authoredComponent" && (
        <>
          <ContextMenuHeader>
            {multi
              ? `${count} ${node.data.componentType}s`
              : `${node.data.componentType.charAt(0).toUpperCase()}${node.data.componentType.slice(1)} ${node.data.label}`}
          </ContextMenuHeader>
          {removeGroup(`Remove ${node.data.componentType}`, () => actions.removeNode(node.id))}
        </>
      )}

      {node.type === "themeNode" && (
        <>
          <ContextMenuHeader>
            <span className="inline-flex items-center gap-1.5">
              <Group size={11} className="text-primary" />
              {multi ? `${count} themes` : node.data.label}
            </span>
          </ContextMenuHeader>
          {!multi && (
            <p className="px-3 py-1.5 text-[10px] text-muted-foreground">
              {node.data.memberCount} node{node.data.memberCount !== 1 ? "s" : ""} ·{" "}
              {node.data.argumentIds.length} argument
              {node.data.argumentIds.length !== 1 ? "s" : ""}
            </p>
          )}
          {multi ? (
            removeGroup("Remove from canvas", () => actions.removeThemeNode(node.data.groupId))
          ) : (
            <>
              <ContextMenuGroup>
                <ContextMenuItem
                  icon={<Crosshair size={12} />}
                  onSelect={() => run(() => actions.selectThemeMembers(node.data.groupId))}
                >
                  Select members in the spaces
                </ContextMenuItem>
                <ContextMenuItem
                  icon={<Plus size={12} />}
                  onSelect={() => run(() => onAddThemeMembers(node.data.groupId))}
                >
                  Add members to workspace
                </ContextMenuItem>
                {node.data.canSummarize && (
                  <ContextMenuItem
                    icon={<Sparkles size={12} />}
                    disabled={node.data.summarizing}
                    onSelect={() => run(() => actions.summarizeTheme(node.data.groupId))}
                  >
                    Summarize into a claim
                  </ContextMenuItem>
                )}
              </ContextMenuGroup>
              <ContextMenuGroup>
                <ContextMenuItem
                  icon={<Trash2 size={12} />}
                  onSelect={() => run(() => actions.removeThemeNode(node.data.groupId))}
                >
                  Remove from canvas
                </ContextMenuItem>
                <ContextMenuItem
                  icon={<Trash2 size={12} />}
                  destructive
                  onSelect={() => run(() => actions.dissolveTheme(node.data.groupId))}
                >
                  Dissolve theme
                </ContextMenuItem>
              </ContextMenuGroup>
            </>
          )}
        </>
      )}

      {node.type === "resultNode" && (
        <>
          <ContextMenuHeader>{multi ? `${count} results` : node.data.label}</ContextMenuHeader>
          {removeGroup("Remove result", () => actions.removeResult(node.id))}
        </>
      )}
    </ContextMenu>
  );
}
