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
import type { OperationDef } from "@/lib/operations";
import type { ToulminComponentType } from "@/lib/types";
import type { Assessment } from "@/stores/workspace-store";
import { ASSESSMENT_STYLES } from "./assessments";
import { OperationMenuItems } from "./OperationMenuItems";
import type { CanvasNode } from "./WorkspaceCanvas";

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
  selectionCount: number;
  operations: OperationDef[];
  assessmentTargets: string[];
  collapsibleCount: number;
  onClose: () => void;
  onRemoveSelection: () => void;
  onOpenDetail: (argumentId: string, componentType: ToulminComponentType) => void;
  onExpandArgument: (id: string) => void;
  onCollapseArgument: (argumentId: string) => void;
  onExpandCollapsed: (argumentId: string) => void;
  onRemoveCollapsed: (argumentId: string) => void;
  onRemoveNode: (id: string) => void;
  onRemoveResult: (id: string) => void;
  onRunOperation: (op: OperationDef) => void;
  onRunEvidence: (id: string) => void;
  onRunImpact: (id: string) => void;
  onRunWeigh: () => void;
  onSetAssessment: (componentId: string, assessment: Assessment | null) => void;
  onPromoteClaim: (text: string) => void;
  onSelectThemeMembers: (groupId: string) => void;
  onAddThemeMembers: (groupId: string) => void;
  onSummarizeTheme: (groupId: string) => void;
  onRemoveThemeNode: (groupId: string) => void;
  onDissolveTheme: (groupId: string) => void;
}

export function WorkspaceNodeContextMenu({
  node,
  x,
  y,
  selectionCount,
  operations,
  assessmentTargets,
  collapsibleCount,
  onClose,
  onRemoveSelection,
  onOpenDetail,
  onExpandArgument,
  onCollapseArgument,
  onExpandCollapsed,
  onRemoveCollapsed,
  onRemoveNode,
  onRemoveResult,
  onRunOperation,
  onRunEvidence,
  onRunImpact,
  onRunWeigh,
  onSetAssessment,
  onPromoteClaim,
  onSelectThemeMembers,
  onAddThemeMembers,
  onSummarizeTheme,
  onRemoveThemeNode,
  onDissolveTheme,
}: Props) {
  const multi = selectionCount > 1;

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
          {multi ? `Remove ${selectionCount} nodes` : label}
        </ContextMenuItem>
      </ContextMenuGroup>
    );
  }

  return (
    <ContextMenu x={x} y={y} onClose={onClose}>
      {node.type === "toulminPill" && (
        <>
          <ContextMenuHeader>
            {multi ? `${selectionCount} components` : node.data.componentType}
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
                  onSelect={() => run(() => onExpandArgument(node.id))}
                >
                  Show argument structure ({node.data.expandable})
                </ContextMenuItem>
              )}
              {node.data.componentType === "claim" && collapsibleCount >= 2 && (
                <ContextMenuItem
                  icon={<Shrink size={12} />}
                  onSelect={() => run(() => onCollapseArgument(node.data.argumentId))}
                >
                  Collapse argument ({collapsibleCount})
                </ContextMenuItem>
              )}
              {node.data.componentType === "claim" && (
                <ContextMenuItem
                  icon={<Lightbulb size={12} />}
                  onSelect={() => run(() => onPromoteClaim(node.data.text))}
                >
                  Test as claim
                </ContextMenuItem>
              )}
            </ContextMenuGroup>
          )}
          <OperationMenuItems
            operations={operations}
            onRun={(op) => run(() => onRunOperation(op))}
          />
          <ContextMenuGroup>
            <AssessRow
              current={multi ? null : node.data.assessment}
              onAssess={(assessment) =>
                run(() => {
                  const targets = assessmentTargets.length
                    ? assessmentTargets
                    : [node.data.componentId];
                  for (const componentId of targets) onSetAssessment(componentId, assessment);
                })
              }
            />
          </ContextMenuGroup>
          {removeGroup("Remove from workspace", () => onRemoveNode(node.id))}
        </>
      )}

      {node.type === "argumentNode" && (
        <>
          <ContextMenuHeader>
            {multi ? `${selectionCount} collapsed arguments` : "Collapsed argument"}
          </ContextMenuHeader>
          {!multi && (
            <ContextMenuGroup>
              <ContextMenuItem
                icon={<Expand size={12} />}
                onSelect={() => run(() => onExpandCollapsed(node.data.argumentId))}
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
          <OperationMenuItems
            operations={operations}
            onRun={(op) => run(() => onRunOperation(op))}
          />
          {removeGroup("Remove argument from workspace", () =>
            onRemoveCollapsed(node.data.argumentId),
          )}
        </>
      )}

      {node.type === "authoredClaim" && (
        <>
          <ContextMenuHeader>
            {multi ? `${selectionCount} claims` : `Claim ${node.data.label}`}
          </ContextMenuHeader>
          <ContextMenuGroup>
            {!multi && (
              <ContextMenuItem
                icon={<Search size={12} />}
                disabled={node.data.running || !node.data.text.trim()}
                onSelect={() => run(() => onRunEvidence(node.id))}
              >
                Find evidence
              </ContextMenuItem>
            )}
            {node.data.weighable && (
              <ContextMenuItem
                icon={<Scale size={12} />}
                disabled={node.data.running}
                onSelect={() => run(onRunWeigh)}
              >
                Weigh all claims
              </ContextMenuItem>
            )}
          </ContextMenuGroup>
          {removeGroup("Remove claim", () => onRemoveNode(node.id))}
        </>
      )}

      {node.type === "evidenceNote" && (
        <>
          <ContextMenuHeader>
            {multi ? `${selectionCount} evidence notes` : `Evidence ${node.data.label}`}
          </ContextMenuHeader>
          {!multi && (
            <ContextMenuGroup>
              <ContextMenuItem
                icon={<Radar size={12} />}
                disabled={node.data.running || !node.data.text.trim()}
                onSelect={() => run(() => onRunImpact(node.id))}
              >
                Trace impact
              </ContextMenuItem>
            </ContextMenuGroup>
          )}
          {removeGroup("Remove evidence note", () => onRemoveNode(node.id))}
        </>
      )}

      {node.type === "authoredComponent" && (
        <>
          <ContextMenuHeader>
            {multi
              ? `${selectionCount} ${node.data.componentType}s`
              : `${node.data.componentType.charAt(0).toUpperCase()}${node.data.componentType.slice(1)} ${node.data.label}`}
          </ContextMenuHeader>
          {removeGroup(`Remove ${node.data.componentType}`, () => onRemoveNode(node.id))}
        </>
      )}

      {node.type === "themeNode" && (
        <>
          <ContextMenuHeader>
            <span className="inline-flex items-center gap-1.5">
              <Group size={11} className="text-primary" />
              {multi ? `${selectionCount} themes` : node.data.label}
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
            removeGroup("Remove from canvas", () => onRemoveThemeNode(node.data.groupId))
          ) : (
            <>
              <ContextMenuGroup>
                <ContextMenuItem
                  icon={<Crosshair size={12} />}
                  onSelect={() => run(() => onSelectThemeMembers(node.data.groupId))}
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
                    onSelect={() => run(() => onSummarizeTheme(node.data.groupId))}
                  >
                    Summarize into a claim
                  </ContextMenuItem>
                )}
              </ContextMenuGroup>
              <ContextMenuGroup>
                <ContextMenuItem
                  icon={<Trash2 size={12} />}
                  onSelect={() => run(() => onRemoveThemeNode(node.data.groupId))}
                >
                  Remove from canvas
                </ContextMenuItem>
                <ContextMenuItem
                  icon={<Trash2 size={12} />}
                  destructive
                  onSelect={() => run(() => onDissolveTheme(node.data.groupId))}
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
          <ContextMenuHeader>
            {multi ? `${selectionCount} results` : node.data.label}
          </ContextMenuHeader>
          {removeGroup("Remove result", () => onRemoveResult(node.id))}
        </>
      )}
    </ContextMenu>
  );
}
