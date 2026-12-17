import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Crown, Grid2x2, List, Scale } from "lucide-react";
import { allPieces, pieceKey, tallyOf, type Tally } from "@/lib/evidence";
import type { EvidencePiece, EvidenceStance, WeighPayload } from "@/lib/types";
import { KindMark } from "@/components/KindMark";
import { Card } from "./primitives";
import type { SetStance } from "./stance";
import { ThemeStrip } from "./ThemeStrip";
import { EvidenceRow, VerdictControl } from "./claim-view";
import { WeighMatrix } from "./WeighMatrix";

interface WeighedClaim {
  id: string;
  label: string;
  text: string;
  pieces: EvidencePiece[];
  tally: Tally;
}

function weighedClaims(payload: WeighPayload): WeighedClaim[] {
  return payload.hypotheses.map((h, i) => {
    const pieces = allPieces(h);
    return {
      id: h.id,
      label: h.label ?? `C${i + 1}`,
      text: h.text,
      pieces,
      tally: tallyOf(pieces),
    };
  });
}

function margin({ tally }: WeighedClaim): number {
  return tally.support - tally.attack;
}

function Bar({ support, attack }: { support: number; attack: number }) {
  const total = Math.max(support + attack, 1);
  return (
    <div className="flex h-1.5 overflow-hidden rounded-full bg-muted">
      <div style={{ width: `${(support / total) * 100}%`, background: "var(--color-backing)" }} />
      <div style={{ width: `${(attack / total) * 100}%`, background: "var(--color-rebuttal)" }} />
    </div>
  );
}

export function WeighCard({
  payload,
  corpusId,
  onSetStance,
}: {
  payload: WeighPayload;
  corpusId: string;
  onSetStance: SetStance;
}) {
  const hyps = useMemo(() => weighedClaims(payload), [payload]);
  const [view, setView] = useState<"matrix" | "ranked">("matrix");
  const [expanded, setExpanded] = useState<string | null>(null);

  const ranked = useMemo(() => [...hyps].sort((a, b) => margin(b) - margin(a)), [hyps]);
  const grounded = useMemo(() => ranked.filter((h) => margin(h) > 0), [ranked]);
  const leadMargin = grounded.length >= 2 ? margin(grounded[0]) - margin(grounded[1]) : 0;
  const verdictLeader =
    grounded.length === 1 || (grounded.length >= 2 && leadMargin > 0) ? grounded[0] : null;
  const leaderId = verdictLeader?.id ?? null;
  const tiedLabels = grounded.filter((h) => margin(h) === margin(grounded[0])).map((h) => h.label);

  const contested = useMemo(() => {
    const byComponent = new Map<
      string,
      {
        argumentId: string;
        claim: string;
        handle: string;
        stances: Record<string, EvidenceStance>;
      }
    >();
    for (const h of hyps) {
      for (const p of h.pieces) {
        const key = pieceKey(p);
        const e = byComponent.get(key) ?? {
          argumentId: p.argument_id,
          claim: p.text,
          handle: p.handle,
          stances: {} as Record<string, EvidenceStance>,
        };
        if (!e.handle && p.handle) e.handle = p.handle;
        e.stances[h.id] = p.stance;
        byComponent.set(key, e);
      }
    }
    return [...byComponent.entries()]
      .filter(([, e]) => {
        const vals = Object.values(e.stances);
        return vals.includes("support") && vals.includes("attack");
      })
      .map(([key, e]) => ({
        key,
        argument_id: e.argumentId,
        claim: e.claim,
        handle: e.handle,
      }));
  }, [hyps]);

  return (
    <Card title="Competing claims" count={hyps.length}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[9px] leading-relaxed text-muted-foreground/70">
          {payload.evidence_pool_size} shared evidence items · tallied for and against
        </span>
        <div className="flex overflow-hidden rounded border">
          {(
            [
              { key: "matrix", icon: <Grid2x2 size={9} />, title: "Evidence × claim matrix" },
              { key: "ranked", icon: <List size={9} />, title: "Ranked leaderboard" },
            ] as const
          ).map((option) => (
            <button
              key={option.key}
              onClick={() => setView(option.key)}
              title={option.title}
              className="flex h-[18px] w-[20px] items-center justify-center transition-colors"
              style={
                view === option.key
                  ? {
                      color: "var(--color-primary)",
                      background: "color-mix(in oklch, var(--color-primary) 10%, transparent)",
                    }
                  : { color: "var(--color-muted-foreground)" }
              }
            >
              {option.icon}
            </button>
          ))}
        </div>
      </div>

      {verdictLeader && (
        <div
          className="flex items-center gap-1.5 rounded-md border px-2 py-1"
          style={{
            borderColor: "color-mix(in oklch, var(--color-backing) 35%, transparent)",
            background: "color-mix(in oklch, var(--color-backing) 6%, transparent)",
          }}
        >
          <Crown size={10} className="shrink-0" style={{ color: "var(--color-backing)" }} />
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-muted px-1 py-px text-[9px] font-bold tabular-nums text-foreground/75">
            <KindMark type="claim" size={9} />
            {verdictLeader.label}
          </span>
          <span className="min-w-0 truncate text-[10px] font-medium text-foreground/90">
            {verdictLeader.text || "Untitled claim"}
          </span>
          <span
            className="ml-auto shrink-0 text-[10px] font-semibold tabular-nums"
            style={{ color: "var(--color-backing)" }}
            title="Leading claim and its lead on the evidence tally"
          >
            +{verdictLeader.tally.support} / −{verdictLeader.tally.attack}
            {grounded.length >= 2 && ` · +${leadMargin} lead`}
          </span>
        </div>
      )}

      {!verdictLeader && grounded.length >= 2 && (
        <div className="flex items-center gap-1.5 rounded-md border px-2 py-1">
          <Scale size={10} className="shrink-0 text-muted-foreground/60" />
          <span className="text-[10px] font-medium text-foreground/80">
            {tiedLabels.join(" and ")} are tied on the current evidence
          </span>
        </div>
      )}

      <ThemeStrip themes={payload.themes} />

      {view === "matrix" && (
        <WeighMatrix hypotheses={hyps} leaderId={leaderId} onCycle={onSetStance} />
      )}

      {view === "ranked" && (
        <div className="space-y-2">
          {ranked.map((h) => {
            const { support, attack } = h.tally;
            const isLeader = h.id === leaderId;
            const open = expanded === h.id;
            return (
              <div
                key={h.id}
                className="rounded-lg border"
                style={
                  isLeader
                    ? {
                        borderColor: "color-mix(in oklch, var(--color-backing) 45%, transparent)",
                        background: "color-mix(in oklch, var(--color-backing) 5%, transparent)",
                      }
                    : undefined
                }
              >
                <button
                  onClick={() => setExpanded(open ? null : h.id)}
                  className="flex w-full items-start gap-2 px-2 py-1.5 text-left"
                >
                  <span className="mt-px inline-flex shrink-0 items-center gap-0.5 rounded bg-muted px-1 py-px text-[9px] font-bold tabular-nums text-foreground/75">
                    <KindMark type="claim" size={9} />
                    {h.label}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[10px] font-medium text-foreground/90">
                        {h.text || "Untitled claim"}
                      </span>
                      {isLeader && (
                        <span
                          className="shrink-0 rounded px-1 py-px text-[8px] font-semibold uppercase"
                          style={{
                            color: "var(--color-backing)",
                            background:
                              "color-mix(in oklch, var(--color-backing) 14%, transparent)",
                          }}
                        >
                          best
                        </span>
                      )}
                      <span className="ml-auto shrink-0 text-[10px] font-semibold tabular-nums">
                        {support + attack === 0 ? "—" : `+${support} / −${attack}`}
                      </span>
                      {open ? (
                        <ChevronDown size={11} className="shrink-0 text-muted-foreground/50" />
                      ) : (
                        <ChevronRight size={11} className="shrink-0 text-muted-foreground/50" />
                      )}
                    </div>
                    <Bar support={support} attack={attack} />
                    <div className="flex gap-2 text-[8px] tabular-nums text-muted-foreground/60">
                      <span style={{ color: "var(--color-backing)" }}>{support} for</span>
                      <span style={{ color: "var(--color-rebuttal)" }}>{attack} against</span>
                    </div>
                  </div>
                </button>
                {open && (
                  <div className="space-y-1.5 border-t px-2 py-2">
                    <VerdictControl corpusId={corpusId} claimKey={`authored:${h.id}`} />
                    {h.pieces.length === 0 && (
                      <p className="text-[9px] text-muted-foreground/60">
                        No stance-bearing evidence.
                      </p>
                    )}
                    {[...h.pieces]
                      .sort((a, b) => b.confidence - a.confidence)
                      .map((p) => (
                        <EvidenceRow
                          key={pieceKey(p)}
                          piece={p}
                          corpusId={corpusId}
                          onCycle={(key, next) => onSetStance(h.id, key, next)}
                        />
                      ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {view === "ranked" && contested.length > 0 && (
        <div className="space-y-1 border-t pt-2">
          <span className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground/60">
            Contested evidence
          </span>
          {contested.map((c) => (
            <p key={c.key} className="line-clamp-1 text-[9px] text-muted-foreground/70">
              {c.handle && <span className="font-mono text-muted-foreground/50">{c.handle} </span>}
              {c.claim}
            </p>
          ))}
        </div>
      )}
    </Card>
  );
}
