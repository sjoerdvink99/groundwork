import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useArgumentDetail } from "@/features/arguments/api";
import { useArgumentDetailStore } from "@/stores/argument-detail-store";
import { EvidenceTable } from "@/components/EvidenceTable";
import { KindMark } from "@/components/KindMark";
import { VALIDATION_STATUS_COLORS } from "@/lib/colors";
import { TOULMIN_COMPONENT_ORDER } from "@/lib/constants";
import type { ComponentOrigin, ToulminComponentType } from "@/lib/types";

function SectionHeader({
  type,
  label,
  focused,
}: {
  type: ToulminComponentType;
  label: string;
  focused: boolean;
}) {
  return (
    <div className="mb-2 flex items-center gap-1.5" style={{ opacity: focused ? 1 : 0.55 }}>
      <KindMark type={type} size={13} />
      <span className="text-xs font-semibold uppercase tracking-wide text-foreground/70">
        {label}
      </span>
    </div>
  );
}

function OriginTag({ origin }: { origin: ComponentOrigin }) {
  if (origin === "extracted") return null;
  return <span className="text-[10px] font-medium text-foreground/70">added by analyst</span>;
}

const BORDER = "var(--color-border)";

interface Props {
  argumentId: string | null;
}

export function ArgumentDetailView({ argumentId }: Props) {
  const { data: detail } = useArgumentDetail(argumentId);
  const focusedComponentType = useArgumentDetailStore((s) => s.focusedComponentType);

  const [restExpanded, setRestExpanded] = useState(false);

  if (!detail) return null;

  const { claim, grounds, warrants, backings, qualifiers, rebuttals, document } = detail;
  const focused = focusedComponentType;

  const claimSection = claim && (
    <div>
      <SectionHeader type="claim" label="Claim" focused={focused === "claim" || !focused} />
      <p
        className="text-sm leading-relaxed"
        style={{ opacity: focused && focused !== "claim" ? 0.5 : 1 }}
      >
        {claim.text}
      </p>
      <div className="mt-1.5 flex items-center gap-2">
        {claim.claim_type && (
          <span
            className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium capitalize text-foreground/75"
            style={{ opacity: focused && focused !== "claim" ? 0.5 : 1 }}
          >
            {claim.claim_type}
          </span>
        )}
        <OriginTag origin={claim.origin} />
        {document && (
          <span className="truncate text-[10px] text-muted-foreground">
            {document.title}
            {document.year ? ` · ${document.year}` : ""}
          </span>
        )}
      </div>
    </div>
  );

  const groundsSection = grounds.length > 0 && (
    <div>
      <SectionHeader type="grounds" label="Grounds" focused={focused === "grounds" || !focused} />
      <div className="space-y-2">
        {grounds.map((g) => (
          <div
            key={g.id}
            className="rounded-md border-l-2 py-1 pl-3"
            style={{ borderColor: BORDER, opacity: focused && focused !== "grounds" ? 0.5 : 1 }}
          >
            <p className="text-xs leading-relaxed">{g.text}</p>
            {g.table && <EvidenceTable table={g.table} />}
            <div className="mt-1 flex items-center gap-2">
              {g.grounds_type && (
                <span className="text-[10px] capitalize text-muted-foreground">
                  {g.grounds_type}
                </span>
              )}
              <OriginTag origin={g.origin} />
              {g.is_grounded === false && (
                <span className="text-[10px] font-medium text-destructive">
                  not grounded in source
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const warrantsSection = warrants.length > 0 && (
    <div>
      <SectionHeader type="warrant" label="Warrant" focused={focused === "warrant" || !focused} />
      <div className="space-y-2">
        {warrants.map((w) => (
          <div
            key={w.id}
            className="rounded-md border-l-2 py-1 pl-3"
            style={{ borderColor: BORDER, opacity: focused && focused !== "warrant" ? 0.5 : 1 }}
          >
            <p className="text-xs leading-relaxed">{w.text}</p>
            <div className="mt-1 flex items-center gap-2">
              {w.warrant_type && (
                <span className="text-[10px] capitalize text-muted-foreground">
                  {w.warrant_type}
                </span>
              )}
              {w.origin === "extracted" && (
                <span
                  className="text-[10px]"
                  style={{ color: VALIDATION_STATUS_COLORS[w.validation_status] }}
                >
                  {w.validation_status}
                </span>
              )}
              {w.extraction_method === "inferred" && (
                <span className="text-[10px] text-muted-foreground/60">inferred</span>
              )}
              <OriginTag origin={w.origin} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const backingsSection = backings.length > 0 && (
    <div>
      <SectionHeader type="backing" label="Backing" focused={focused === "backing" || !focused} />
      <div className="space-y-2">
        {backings.map((b) => (
          <div
            key={b.id}
            className="rounded-md border-l-2 py-1 pl-3"
            style={{ borderColor: BORDER, opacity: focused && focused !== "backing" ? 0.5 : 1 }}
          >
            <p className="text-xs leading-relaxed">{b.text}</p>
            <div className="mt-0.5 flex items-center gap-2">
              {b.source && <span className="text-[10px] text-muted-foreground">{b.source}</span>}
              <OriginTag origin={b.origin} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const qualifiersSection = qualifiers.length > 0 && (
    <div>
      <SectionHeader
        type="qualifier"
        label="Qualifier"
        focused={focused === "qualifier" || !focused}
      />
      <div className="space-y-2">
        {qualifiers.map((q) => (
          <div
            key={q.id}
            className="rounded-md border-l-2 py-1 pl-3"
            style={{ borderColor: BORDER, opacity: focused && focused !== "qualifier" ? 0.5 : 1 }}
          >
            <p className="text-xs leading-relaxed">{q.text}</p>
            <div className="mt-0.5 flex items-center gap-2">
              {q.strength && (
                <span className="text-[10px] capitalize text-muted-foreground">{q.strength}</span>
              )}
              <OriginTag origin={q.origin} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const rebuttalsSection = rebuttals.length > 0 && (
    <div>
      <SectionHeader
        type="rebuttal"
        label="Rebuttal"
        focused={focused === "rebuttal" || !focused}
      />
      <div className="space-y-2">
        {rebuttals.map((r) => (
          <div
            key={r.id}
            className="rounded-md border-l-2 py-1 pl-3"
            style={{ borderColor: BORDER, opacity: focused && focused !== "rebuttal" ? 0.5 : 1 }}
          >
            <p className="text-xs leading-relaxed">{r.text}</p>
            <div className="mt-1 flex items-center gap-2">
              <span className="text-[10px] capitalize text-muted-foreground">
                {r.rebuttal_type}
              </span>
              <span
                className={`text-[10px] ${
                  r.addressed === "yes"
                    ? "text-green-600"
                    : r.addressed === "partial"
                      ? "text-amber-600"
                      : "text-red-600"
                }`}
              >
                {r.addressed === "yes"
                  ? "addressed"
                  : r.addressed === "partial"
                    ? "partial"
                    : "unaddressed"}
              </span>
              <OriginTag origin={r.origin} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const allSections = [
    claimSection,
    groundsSection,
    warrantsSection,
    backingsSection,
    qualifiersSection,
    rebuttalsSection,
  ];

  const focusedSection = focused
    ? allSections.find((_, i) => TOULMIN_COMPONENT_ORDER[i] === focused)
    : null;

  const otherSections = focused
    ? allSections.filter((_, i) => TOULMIN_COMPONENT_ORDER[i] !== focused)
    : [];

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {focused ? (
          <>
            {focusedSection}
            <button
              onClick={() => setRestExpanded((v) => !v)}
              className="flex w-full items-center gap-1.5 text-[10px] text-muted-foreground transition-colors hover:text-foreground"
            >
              {restExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              {restExpanded ? "Hide" : "Show"} full argument
            </button>
            {restExpanded && <div className="space-y-4">{otherSections}</div>}
          </>
        ) : (
          allSections
        )}
      </div>
    </div>
  );
}
