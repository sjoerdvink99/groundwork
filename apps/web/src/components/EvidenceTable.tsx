import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Table2 } from "lucide-react";
import type { TableData } from "@/lib/types";

interface Row {
  cells: string[];
  header: boolean;
}

function parseMarkdown(markdown: string): Row[] {
  const lines = markdown
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("|"));

  return lines
    .map((line, index) => ({
      cells: line
        .replace(/^\||\|$/g, "")
        .split("|")
        .map((cell) => cell.trim()),
      header: index === 0,
    }))
    .filter((row, index) => !(index === 1 && row.cells.every((cell) => /^:?-+:?$/.test(cell))));
}

export function EvidenceTable({ table }: { table: TableData }) {
  const [notesOpen, setNotesOpen] = useState(false);
  const rows = useMemo(() => parseMarkdown(table.markdown), [table.markdown]);

  if (rows.length === 0) return null;

  return (
    <figure className="mt-2 space-y-1.5">
      {table.caption && (
        <figcaption className="text-[10px] font-medium leading-snug text-foreground/70">
          {table.caption}
        </figcaption>
      )}
      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full border-collapse text-[10px]">
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex} className={row.header ? "bg-muted" : undefined}>
                {row.cells.map((cell, cellIndex) => (
                  <td
                    key={cellIndex}
                    className={`border-b border-border px-2 py-1 align-top ${
                      row.header ? "font-semibold text-foreground/80" : "text-foreground/70"
                    }`}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
        <Table2 size={11} />
        <span>
          {table.num_rows} × {table.num_cols}
          {table.truncated ? " · truncated" : ""}
        </span>
        {table.footnotes.length > 0 && (
          <button
            onClick={() => setNotesOpen((open) => !open)}
            className="flex items-center gap-1 transition-colors hover:text-foreground"
          >
            {notesOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
            {table.footnotes.length} notes
          </button>
        )}
      </div>
      {notesOpen && (
        <ul className="space-y-0.5 text-[10px] leading-snug text-muted-foreground">
          {table.footnotes.map((note, index) => (
            <li key={index}>{note}</li>
          ))}
        </ul>
      )}
    </figure>
  );
}
