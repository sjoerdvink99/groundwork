import { Fragment, useCallback, useRef } from "react";
import { Plus } from "lucide-react";
import { useDocumentReader } from "@/features/corpus/api";
import { useArgumentHover, useComponentHover } from "@/lib/hover";
import { useSelectionStore } from "@/stores/selection-store";
import { useBridgeColors } from "@/features/projection-view/bridge";
import { TOULMIN_COLORS } from "@/lib/colors";
import type { ReaderPassage, ReaderSpan } from "@/lib/types";
import { addComponents, type AddableComponent } from "@/features/workspace/add";
import { DocumentSpine } from "./DocumentSpine";

interface Segment {
  text: string;
  span: ReaderSpan | null;
}

function segmentize(passage: ReaderPassage): Segment[] {
  const segments: Segment[] = [];
  let cursor = 0;
  for (const span of passage.spans) {
    if (span.start > cursor)
      segments.push({ text: passage.text.slice(cursor, span.start), span: null });
    segments.push({ text: passage.text.slice(span.start, span.end), span });
    cursor = span.end;
  }
  if (cursor < passage.text.length) segments.push({ text: passage.text.slice(cursor), span: null });
  return segments;
}

function ReaderMark({
  segment,
  argumentId,
  color,
}: {
  segment: Segment;
  argumentId: string;
  color: string;
}) {
  const span = segment.span!;
  const selectArgument = useSelectionStore((s) => s.selectArgument);
  const setSelectedComponentIds = useSelectionStore((s) => s.setSelectedComponentIds);
  const hoverProps = useComponentHover(span.component_id);
  const active = useSelectionStore(
    (s) =>
      s.hoveredComponentId === span.component_id ||
      s.citationHoverComponentId === span.component_id ||
      s.selectedComponentIds.has(span.component_id),
  );

  return (
    <mark
      data-active={active}
      onClick={() => {
        selectArgument(argumentId);
        setSelectedComponentIds([span.component_id]);
      }}
      {...hoverProps}
      className="gw-mark"
      style={{ "--mark": color } as React.CSSProperties}
      title={`${span.component_type} · click to select, hover to find it in the spaces`}
    >
      {segment.text}
    </mark>
  );
}

function Passage({
  passage,
  corpusId,
  bridgeColors,
  registerRef,
}: {
  passage: ReaderPassage;
  corpusId: string;
  bridgeColors: Map<string, string>;
  registerRef: (argumentId: string, el: HTMLParagraphElement | null) => void;
}) {
  const hoverProps = useArgumentHover(passage.argument_id);
  const active = useSelectionStore((s) => s.selectedArgumentIds.has(passage.argument_id));
  const hovered = useSelectionStore((s) => s.hoveredArgumentId === passage.argument_id);

  const addable: AddableComponent[] = passage.spans.map((s) => ({
    componentId: s.component_id,
    argumentId: passage.argument_id,
    componentType: s.component_type,
    text: passage.text.slice(s.start, s.end),
  }));

  return (
    <p
      ref={(el) => registerRef(passage.argument_id, el)}
      className="gw-passage group relative"
      data-active={active}
      data-hovered={hovered}
      {...hoverProps}
    >
      {segmentize(passage).map((seg, i) =>
        seg.span ? (
          <ReaderMark
            key={i}
            segment={seg}
            argumentId={passage.argument_id}
            color={
              bridgeColors.get(seg.span.component_id) ?? TOULMIN_COLORS[seg.span.component_type]
            }
          />
        ) : (
          <Fragment key={i}>{seg.text}</Fragment>
        ),
      )}
      {addable.length > 0 && (
        <button
          onClick={() => addComponents(corpusId, addable)}
          className="ml-1 inline-flex translate-y-0.5 items-center rounded p-0.5 align-middle text-muted-foreground/40 opacity-0 transition-all hover:bg-accent hover:text-foreground group-hover:opacity-100"
          title="Add passage components to workspace"
        >
          <Plus size={11} />
        </button>
      )}
    </p>
  );
}

interface Props {
  corpusId: string;
  documentId: string | null;
}

export function SourceReader({ corpusId, documentId }: Props) {
  const { data, isLoading, isError } = useDocumentReader(documentId);
  const bridgeColors = useBridgeColors(corpusId);
  const passageRefs = useRef(new Map<string, HTMLParagraphElement>());

  const registerRef = useCallback((argumentId: string, el: HTMLParagraphElement | null) => {
    if (el) passageRefs.current.set(argumentId, el);
    else passageRefs.current.delete(argumentId);
  }, []);

  const jumpToPassage = useCallback((argumentId: string) => {
    passageRefs.current.get(argumentId)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  if (!documentId) {
    return (
      <div className="flex h-full items-center justify-center px-6 text-center">
        <p className="text-[11px] leading-relaxed text-muted-foreground/70">
          Select a document to read its contents.
        </p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-2 px-4 py-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-3 animate-pulse rounded bg-muted"
            style={{ width: `${90 - i * 8}%` }}
          />
        ))}
      </div>
    );
  }

  if (!data || data.passages.length === 0) {
    return (
      <div className="flex h-full items-center justify-center px-6 text-center">
        <p className="text-[11px] leading-relaxed text-muted-foreground/70">
          {isError
            ? "This document could not be loaded."
            : "No extracted passages for this document yet."}
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <DocumentSpine corpusId={corpusId} passages={data.passages} onJump={jumpToPassage} />
      <div className="gw-scroll flex-1 overflow-y-auto px-4 py-3">
        <div className="space-y-3.5 text-[13px] leading-[1.75] text-foreground/90">
          {data.passages.map((passage) => (
            <Passage
              key={passage.argument_id}
              passage={passage}
              corpusId={corpusId}
              bridgeColors={bridgeColors}
              registerRef={registerRef}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
