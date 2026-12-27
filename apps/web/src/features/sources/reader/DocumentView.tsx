import { useCallback, useMemo, useRef, useState } from "react";
import { useBridgeColors } from "@/features/projection-view/bridge";
import { TOULMIN_COLORS } from "@/lib/colors";
import type { DocumentReader, ReaderComponent, ToulminComponentType } from "@/lib/types";
import { ReaderContext } from "./context";
import { DocumentSpine } from "./DocumentSpine";
import { KindLegend } from "./KindLegend";
import { LabelPopover } from "./LabelPopover";
import { componentIdsIn } from "./marks";
import { ReaderBlock } from "./ReaderBlock";
import { useLabelling } from "./useLabelling";

interface Props {
  corpusId: string;
  reader: DocumentReader;
}

function countKinds(components: ReaderComponent[]): Map<ToulminComponentType, number> {
  const counts = new Map<ToulminComponentType, number>();
  for (const { component_type: kind } of components) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  return counts;
}

function layBlocks({ elements }: DocumentReader) {
  return elements.map((element, index) => ({
    element,
    componentIds: componentIdsIn(element),
    startsPage: element.page !== null && element.page !== elements[index - 1]?.page,
  }));
}

export function DocumentView({ corpusId, reader }: Props) {
  const bridgeColors = useBridgeColors(corpusId);
  const textRef = useRef<HTMLDivElement>(null);
  const labelling = useLabelling(textRef);
  const [hiddenKinds, setHiddenKinds] = useState<ReadonlySet<ToulminComponentType>>(new Set());

  const components = useMemo(
    () => new Map(reader.components.map((c) => [c.id, c])),
    [reader.components],
  );
  const counts = useMemo(() => countKinds(reader.components), [reader.components]);
  const blocks = useMemo(() => layBlocks(reader), [reader]);
  const recolored = useMemo(
    () =>
      new Set(reader.components.filter((c) => bridgeColors.has(c.id)).map((c) => c.component_type)),
    [reader.components, bridgeColors],
  );

  const colorOf = useCallback(
    (component: ReaderComponent) =>
      bridgeColors.get(component.id) ?? TOULMIN_COLORS[component.component_type],
    [bridgeColors],
  );
  const context = useMemo(
    () => ({
      documentId: reader.document_id,
      components,
      hiddenKinds,
      colorOf,
      openLabel: labelling.openLabel,
    }),
    [reader.document_id, components, hiddenKinds, colorOf, labelling.openLabel],
  );

  const jumpToArgument = useCallback(
    (argumentId: string) => {
      const index = blocks.findIndex(({ componentIds }) =>
        componentIds.some((id) => components.get(id)?.argument_id === argumentId),
      );
      textRef.current?.children[index]?.scrollIntoView({ behavior: "smooth", block: "center" });
    },
    [blocks, components],
  );

  function toggleKind(kind: ToulminComponentType) {
    const next = new Set(hiddenKinds);
    if (!next.delete(kind)) next.add(kind);
    setHiddenKinds(next);
  }

  return (
    <ReaderContext.Provider value={context}>
      <div className="flex h-full flex-col">
        {reader.components.length > 0 && (
          <div className="space-y-2 border-b px-4 pb-2 pt-3">
            <DocumentSpine reader={reader} colorOf={colorOf} onJump={jumpToArgument} />
            <KindLegend
              counts={counts}
              recolored={recolored}
              hidden={hiddenKinds}
              onToggle={toggleKind}
            />
          </div>
        )}
        <div className="gw-scroll flex-1 overflow-y-auto">
          <div className="relative mx-auto max-w-[45rem]">
            <div
              ref={textRef}
              className="space-y-4 px-14 py-10 text-[14px] leading-[1.7] text-foreground/90"
            >
              {blocks.map((block, index) => (
                <ReaderBlock key={index} corpusId={corpusId} {...block} />
              ))}
            </div>
            {labelling.focus && (
              <LabelPopover
                key={labelling.focus.key}
                corpusId={corpusId}
                reader={reader}
                focus={labelling.focus}
                onClose={labelling.close}
              />
            )}
          </div>
        </div>
      </div>
    </ReaderContext.Provider>
  );
}
