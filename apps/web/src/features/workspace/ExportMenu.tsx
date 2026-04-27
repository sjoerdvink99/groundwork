import { createElement, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { renderToStaticMarkup } from "react-dom/server";
import { Camera, Download, FileDown, Printer } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { toPng } from "html-to-image";
import { useCorpus } from "@/features/corpus/api";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { authoredLabels } from "./labels";
import { briefFilename, briefFrame, buildBrief } from "./export";

const PRINT_STYLES = `
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body {
    font-family: "Inter", system-ui, -apple-system, sans-serif;
    color: #1a1a1a;
    max-width: 720px;
    margin: 0 auto;
    padding: 48px 32px;
    line-height: 1.55;
    font-size: 13px;
  }
  h1 { font-size: 22px; letter-spacing: -0.01em; margin: 0 0 4px; }
  h1 + p em { color: #6b7280; font-style: normal; font-size: 12px; }
  h2 {
    font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em;
    color: #6b7280; border-bottom: 1px solid #e5e7eb;
    padding-bottom: 6px; margin: 32px 0 12px;
  }
  h3 { font-size: 14px; margin: 20px 0 6px; }
  p { margin: 6px 0; }
  table { border-collapse: collapse; width: 100%; margin: 10px 0; font-size: 12px; }
  th {
    text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em;
    color: #6b7280; font-weight: 600; padding: 6px 10px; border-bottom: 1.5px solid #d1d5db;
  }
  td { padding: 6px 10px; border-bottom: 1px solid #f0f0f0; vertical-align: top; }
  strong { font-weight: 600; }
  ul { padding-left: 18px; margin: 6px 0; }
  li { margin: 3px 0; }
  section[data-footnotes] { margin-top: 32px; font-size: 11px; color: #6b7280; }
  section[data-footnotes] h2 { display: none; }
  section[data-footnotes]::before {
    content: "Sources"; display: block; font-size: 11px; text-transform: uppercase;
    letter-spacing: 0.08em; font-weight: 600; border-bottom: 1px solid #e5e7eb;
    padding-bottom: 6px; margin-bottom: 12px;
  }
  sup a { color: #2563eb; text-decoration: none; font-weight: 600; }
  a[data-footnote-backref] { display: none; }
  @media print {
    body { padding: 0; }
    h2, h3 { break-after: avoid; }
    table, li { break-inside: avoid; }
  }
`;

function downloadFile(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.download = filename;
  a.href = url;
  a.click();
  URL.revokeObjectURL(url);
}

function openPrintReport(markdown: string, title: string): boolean {
  const body = renderToStaticMarkup(
    createElement(ReactMarkdown, { remarkPlugins: [remarkGfm] }, markdown),
  );
  const printWindow = window.open("", "_blank");
  if (!printWindow) return false;
  printWindow.document.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>${PRINT_STYLES}</style></head><body>${body}</body></html>`,
  );
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
  return true;
}

interface Props {
  corpusId: string;
  corpusName: string;
  wrapperRef: React.RefObject<HTMLDivElement | null>;
  buttonClass: string;
}

export function ExportMenu({ corpusId, corpusName, wrapperRef, buttonClass }: Props) {
  const { data: corpus } = useCorpus(corpusId);
  const useCase = corpus?.context?.use_case ?? null;
  const [anchor, setAnchor] = useState<{ left: number; bottom: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const open = anchor !== null;

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setAnchor(null);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setAnchor(null);
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function toggle(e: React.MouseEvent<HTMLButtonElement>) {
    if (open) {
      setAnchor(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setAnchor({ left: rect.left, bottom: window.innerHeight - rect.top + 6 });
  }

  function currentBrief(): string {
    const workspace = useWorkspaceStore.getState().workspaces[corpusId];
    const nodes = workspace?.nodes ?? [];
    return buildBrief({
      corpusName,
      nodes,
      results: workspace?.results ?? [],
      assessments: workspace?.assessments ?? {},
      labels: authoredLabels(nodes),
      groups: workspace?.groups ?? [],
      useCase,
      log: workspace?.log ?? [],
    });
  }

  function handleMarkdown() {
    downloadFile(briefFilename(corpusName), currentBrief(), "text/markdown");
    setAnchor(null);
  }

  function handlePrint() {
    const brief = currentBrief();
    if (!openPrintReport(brief, `${briefFrame(useCase).title} — ${corpusName}`)) {
      downloadFile(briefFilename(corpusName), brief, "text/markdown");
    }
    setAnchor(null);
  }

  async function handleScreenshot() {
    setAnchor(null);
    if (!wrapperRef.current) return;
    try {
      const dataUrl = await toPng(wrapperRef.current, { pixelRatio: 2 });
      const a = document.createElement("a");
      a.download = `workspace-${Date.now()}.png`;
      a.href = dataUrl;
      a.click();
    } catch {}
  }

  return (
    <>
      <button ref={buttonRef} onClick={toggle} title="Export" className={buttonClass}>
        <Download size={12} />
      </button>
      {anchor &&
        createPortal(
          <div
            ref={menuRef}
            style={{ position: "fixed", left: anchor.left, bottom: anchor.bottom, zIndex: 9999 }}
            className="w-[188px] overflow-hidden rounded-lg border bg-popover py-1 shadow-xl"
          >
            <MenuItem icon={<FileDown size={12} />} onClick={handleMarkdown}>
              Analyst brief (.md)
            </MenuItem>
            <MenuItem icon={<Printer size={12} />} onClick={handlePrint}>
              Print report
            </MenuItem>
            <MenuItem icon={<Camera size={12} />} onClick={handleScreenshot}>
              Canvas image (.png)
            </MenuItem>
          </div>,
          document.body,
        )}
    </>
  );
}

function MenuItem({
  icon,
  onClick,
  children,
}: {
  icon: React.ReactNode;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-foreground transition-colors hover:bg-accent"
    >
      <span className="shrink-0 text-muted-foreground">{icon}</span>
      {children}
    </button>
  );
}
