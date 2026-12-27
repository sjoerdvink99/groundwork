import type { TableElement, TableRow } from "@/lib/types";
import { MarkedContent } from "./MarkedContent";
import { Readings } from "./Readings";

const CELL = "px-2.5 py-1.5 text-left align-top first:pl-3 last:pr-3";

function HeaderRow({ row }: { row: TableRow }) {
  return (
    <tr>
      {row.cells.map((cell, index) => (
        <th
          key={index}
          colSpan={cell.columns}
          scope={cell.columns > 1 ? "colgroup" : "col"}
          className={`${CELL} align-bottom font-semibold text-foreground`}
        >
          <MarkedContent content={cell.content} />
        </th>
      ))}
    </tr>
  );
}

function BodyRow({ row }: { row: TableRow }) {
  return (
    <tr className="border-t border-border/60">
      {row.cells.map((cell, index) => (
        <td
          key={index}
          colSpan={cell.columns}
          className={`${CELL} ${row.is_group ? "pt-3 font-medium text-foreground" : ""}`}
        >
          <MarkedContent content={cell.content} />
        </td>
      ))}
    </tr>
  );
}

export function TableView({ element }: { element: TableElement }) {
  return (
    <figure>
      {element.caption && (
        <figcaption className="mb-2 text-[13px] font-semibold leading-snug">
          <MarkedContent content={element.caption} />
        </figcaption>
      )}
      <div className="overflow-hidden rounded-lg border">
        <div className="gw-scroll-tight overflow-x-auto">
          <table className="w-full border-collapse text-[12px] leading-snug tabular-nums text-foreground/85">
            {element.header.length > 0 && (
              <thead className="bg-muted">
                {element.header.map((row, index) => (
                  <HeaderRow key={index} row={row} />
                ))}
              </thead>
            )}
            <tbody>
              {element.rows.map((row, index) => (
                <BodyRow key={index} row={row} />
              ))}
            </tbody>
          </table>
        </div>
        <Readings componentIds={element.component_ids} />
      </div>
      {element.notes.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-[11px] leading-relaxed text-muted-foreground">
          {element.notes.map((note, index) => (
            <li key={index}>{note.text}</li>
          ))}
        </ul>
      )}
    </figure>
  );
}
