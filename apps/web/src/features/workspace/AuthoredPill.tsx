import { memo, useState } from "react";
import { type Node, type NodeProps } from "@xyflow/react";
import { X } from "lucide-react";
import { KindMark } from "@/components/KindMark";
import type { ToulminComponentType } from "@/lib/types";
import { useWorkspaceNodeHover } from "@/lib/hover";
import { useSelectionStore } from "@/stores/selection-store";
import { AuthoredText } from "./AuthoredText";
import { ConnectHandles } from "./ConnectHandles";
import type { DraftContextItem } from "./draft-api";
import { GlyphToken } from "./glyphs";
import { AUTHORED_BORDER, IDENTITY_CHIP } from "./pill-style";
import { gist, useCounterScale, useZoomTier } from "./zoom-tier";

type AuthoredComponentType = "warrant" | "backing" | "qualifier" | "rebuttal";

const META: Record<AuthoredComponentType, { label: string; placeholder: string }> = {
  warrant: {
    label: "warrant",
    placeholder: "State the reasoning that connects grounds to claim…",
  },
  backing: {
    label: "backing",
    placeholder: "State what supports the warrant's authority…",
  },
  qualifier: {
    label: "qualifier",
    placeholder: "Note the strength or conditions of a claim…",
  },
  rebuttal: {
    label: "rebuttal",
    placeholder: "State a potential rebuttal or exception…",
  },
};

export interface AuthoredPillData extends Record<string, unknown> {
  label: string;
  text: string;
  componentType: ToulminComponentType;
  keyword?: string | null;
  draftContext: DraftContextItem[];
  onChangeText: (id: string, text: string) => void;
  onRemove: (id: string) => void;
}

export type AuthoredFlowNode = Node<AuthoredPillData, "authoredComponent">;

function AuthoredPillComponent({ id, data, selected }: NodeProps<AuthoredFlowNode>) {
  const meta = META[data.componentType as AuthoredComponentType];
  const color = "var(--color-primary)";
  const [editing, setEditing] = useState(!data.text.trim());
  const zoomTier = useZoomTier();
  const tier = editing ? "full" : zoomTier;
  const glyphScale = useCounterScale(44, 40, 2.4);
  const hoverProps = useWorkspaceNodeHover(id);
  const isHoverLinked = useSelectionStore((s) => s.hoveredWorkspaceNodeId === id);

  return (
    <div
      {...hoverProps}
      className={`gw-pill group relative rounded-xl border-2 border-dashed bg-card shadow-sm transition-shadow ${
        tier === "overview" ? "w-[124px] px-2 py-3" : "w-[248px]"
      } ${selected ? "ring-2 ring-primary/70" : "hover:shadow-md"}`}
      style={{
        borderColor: AUTHORED_BORDER,
        ...(isHoverLinked && !selected
          ? {
              boxShadow: `0 0 0 2px ${color}, 0 0 14px 2px color-mix(in oklch, ${color} 45%, transparent)`,
            }
          : {}),
      }}
    >
      <ConnectHandles color={color} />

      {tier === "overview" ? (
        <div className="flex flex-col items-center">
          <GlyphToken
            componentType={data.componentType}
            label={data.label}
            keyword={data.keyword ?? gist(data.text, 2)}
            scale={glyphScale}
          />
        </div>
      ) : tier === "min" ? (
        <div className="px-3 py-2">
          <div className="flex items-center gap-1.5">
            <KindMark type={data.componentType} size={16} />
            <span className={`${IDENTITY_CHIP} text-[11px]`}>{data.label}</span>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {meta.label}
            </span>
          </div>
          <p className="mt-1 text-[17px] font-medium leading-snug text-foreground">
            {gist(data.text, 8)}
          </p>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-1.5 px-3 pb-1 pt-2">
            <KindMark type={data.componentType} size={12} />
            <span className={`${IDENTITY_CHIP} text-[9px]`}>{data.label}</span>
            <span className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
              {meta.label}
            </span>
            <button
              onClick={(e) => {
                e.stopPropagation();
                data.onRemove(id);
              }}
              className="nodrag ml-auto rounded p-0.5 text-muted-foreground/50 opacity-0 transition-all hover:bg-accent hover:text-foreground group-hover:opacity-100"
              title={`Remove ${meta.label}`}
            >
              <X size={11} />
            </button>
          </div>

          <AuthoredText
            kind={data.componentType}
            label={meta.label}
            text={data.text}
            placeholder={meta.placeholder}
            context={data.draftContext}
            editing={editing}
            readClassName={
              tier === "mid" ? "line-clamp-3 text-[13.5px]" : "line-clamp-4 text-[11px]"
            }
            onEditingChange={setEditing}
            onChangeText={(text) => data.onChangeText(id, text)}
          />
        </>
      )}
    </div>
  );
}

export const AuthoredPill = memo(AuthoredPillComponent);
