import {
  ContextMenu,
  ContextMenuGroup,
  ContextMenuHeader,
  ContextMenuItem,
  ContextMenuLabel,
} from "@/components/context-menu";
import { KindMark } from "@/components/KindMark";
import type { ToulminEdgeType } from "@/lib/types";
import { AUTHORED_KIND_DEFS } from "./authored-kinds";
import { RELATION_STYLES } from "./edges";
import type { DropAuthorOption, DropCorpusOption } from "./edge-drop";

interface Props {
  x: number;
  y: number;
  sourceLabel: string;
  authorOptions: DropAuthorOption[];
  corpusOptions: DropCorpusOption[];
  onAuthor: (option: DropAuthorOption) => void;
  onMaterialize: (option: DropCorpusOption) => void;
  onClose: () => void;
}

const KIND_LABELS = new Map(AUTHORED_KIND_DEFS.map((def) => [def.kind, def.label]));

function RelationTag({ relation }: { relation: ToulminEdgeType }) {
  return (
    <span className="shrink-0 text-[9px] uppercase tracking-wide text-muted-foreground/70">
      {RELATION_STYLES[relation].label}
    </span>
  );
}

function CorpusOptionItem({
  option,
  onSelect,
}: {
  option: DropCorpusOption;
  onSelect: () => void;
}) {
  const { component } = option;
  return (
    <ContextMenuItem onSelect={onSelect}>
      <span className="flex min-w-0 flex-1 flex-col gap-1 py-0.5">
        <span className="flex items-center gap-2">
          <KindMark type={component.component_type} size={12} />
          <span className="text-[11px] font-medium">
            {KIND_LABELS.get(component.component_type)}
          </span>
          <span className="ml-auto flex items-center gap-1">
            {option.incoming && <span className="text-[9px] text-muted-foreground/50">←</span>}
            <RelationTag relation={option.relation} />
          </span>
        </span>
        <span className="line-clamp-2 pl-5 text-[10px] leading-snug text-muted-foreground">
          {component.text}
        </span>
      </span>
    </ContextMenuItem>
  );
}

export function EdgeDropMenu({
  x,
  y,
  sourceLabel,
  authorOptions,
  corpusOptions,
  onAuthor,
  onMaterialize,
  onClose,
}: Props) {
  function run(action: () => void) {
    action();
    onClose();
  }

  return (
    <ContextMenu x={x} y={y} width={corpusOptions.length > 0 ? 262 : 210} onClose={onClose}>
      <ContextMenuHeader>Connect {sourceLabel} to…</ContextMenuHeader>
      {corpusOptions.length > 0 && (
        <ContextMenuGroup>
          <ContextMenuLabel>Connected in the corpus</ContextMenuLabel>
          <div className="gw-scroll-tight max-h-[248px] overflow-y-auto">
            {corpusOptions.map((option) => (
              <CorpusOptionItem
                key={option.component.id}
                option={option}
                onSelect={() => run(() => onMaterialize(option))}
              />
            ))}
          </div>
        </ContextMenuGroup>
      )}
      {authorOptions.length > 0 && (
        <ContextMenuGroup>
          <ContextMenuLabel>New component</ContextMenuLabel>
          {authorOptions.map((option) => (
            <ContextMenuItem
              key={option.def.kind}
              icon={<KindMark type={option.def.kind} size={12} />}
              onSelect={() => run(() => onAuthor(option))}
            >
              <span className="flex-1">{option.def.label}</span>
              <RelationTag relation={option.relation} />
            </ContextMenuItem>
          ))}
        </ContextMenuGroup>
      )}
    </ContextMenu>
  );
}
