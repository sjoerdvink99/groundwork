import { figureUrl } from "@/features/corpus/api";
import type { FigureElement, HeadingElement, ListElement, ReaderElement } from "@/lib/types";
import { useReader } from "./context";
import { MarkedContent } from "./MarkedContent";
import { Readings } from "./Readings";
import { TableView } from "./TableView";

const HEADINGS = [
  { tag: "h3", className: "text-[22px] font-semibold leading-tight tracking-tight" },
  { tag: "h4", className: "mt-9 text-[17px] font-semibold leading-snug" },
  { tag: "h5", className: "mt-6 text-[14.5px] font-semibold leading-snug" },
  { tag: "h6", className: "mt-5 text-[13px] font-semibold leading-snug text-muted-foreground" },
] as const;

function Heading({ element }: { element: HeadingElement }) {
  const { tag: Tag, className } = HEADINGS[Math.min(element.level, HEADINGS.length) - 1];
  return (
    <Tag className={`text-balance ${className}`}>
      <MarkedContent content={element.content} />
    </Tag>
  );
}

function List({ element }: { element: ListElement }) {
  return (
    <ul
      className={
        element.bulleted
          ? "list-disc space-y-1.5 pl-5 marker:text-muted-foreground/60"
          : "space-y-2.5"
      }
    >
      {element.items.map((item, index) => (
        <li key={index}>
          <MarkedContent content={item} />
        </li>
      ))}
    </ul>
  );
}

function Figure({ element }: { element: FigureElement }) {
  const { documentId } = useReader();
  return (
    <figure>
      {element.aspect_ratio !== null && (
        <div className="mb-2.5 overflow-hidden rounded-lg border">
          <a
            href={figureUrl(documentId, element.ordinal)}
            target="_blank"
            rel="noreferrer"
            title="Open the figure at full size"
            className="block cursor-zoom-in"
          >
            <img
              src={figureUrl(documentId, element.ordinal)}
              alt={element.caption.text || "Figure without a caption"}
              loading="lazy"
              style={{ aspectRatio: element.aspect_ratio }}
              className="max-h-[60vh] w-full bg-white object-contain p-2"
            />
          </a>
          <Readings componentIds={element.component_ids} />
        </div>
      )}
      {element.aspect_ratio === null && <Readings componentIds={element.component_ids} />}
      <figcaption className="text-[12px] leading-relaxed text-muted-foreground">
        <MarkedContent content={element.caption} />
      </figcaption>
    </figure>
  );
}

export function ElementView({ element }: { element: ReaderElement }) {
  switch (element.kind) {
    case "heading":
      return <Heading element={element} />;
    case "paragraph":
      return (
        <p>
          <MarkedContent content={element.content} />
        </p>
      );
    case "list":
      return <List element={element} />;
    case "table":
      return <TableView element={element} />;
    case "figure":
      return <Figure element={element} />;
    case "footnotes":
      return (
        <ul className="space-y-1 border-l-2 pl-3 text-[11.5px] leading-relaxed text-muted-foreground">
          {element.items.map((item, index) => (
            <li key={index}>
              <MarkedContent content={item} />
            </li>
          ))}
        </ul>
      );
    case "preformatted":
      return (
        <pre className="gw-scroll-tight overflow-x-auto rounded-lg bg-muted px-3 py-2.5 font-mono text-[12px] leading-relaxed">
          <MarkedContent content={element.content} />
        </pre>
      );
  }
}
