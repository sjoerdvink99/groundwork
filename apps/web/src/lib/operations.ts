import type { ToulminComponentType } from "./types";

export const OPERATION_TYPES = [
  "summarize",
  "trace",
  "compare",
  "gap",
  "stability",
  "weakness",
  "rebuttal",
  "complete",
  "claim",
  "evidence",
  "weigh",
  "impact",
  "inquire",
] as const;

export type OperationType = (typeof OPERATION_TYPES)[number];

export interface OperationDef {
  readonly type: OperationType;
  readonly label: string;
  readonly acceptsHint: boolean;
  readonly hintPlaceholder: string;
  readonly minArguments: number;
  readonly relevantFor: readonly ToulminComponentType[];
}

export const OPERATIONS: readonly OperationDef[] = [
  {
    type: "trace",
    label: "Trace inference",
    acceptsHint: false,
    hintPlaceholder: "",
    minArguments: 1,
    relevantFor: ["claim", "warrant"],
  },
  {
    type: "compare",
    label: "Compare",
    acceptsHint: false,
    hintPlaceholder: "",
    minArguments: 2,
    relevantFor: [],
  },
  {
    type: "gap",
    label: "Detect gaps",
    acceptsHint: false,
    hintPlaceholder: "",
    minArguments: 1,
    relevantFor: ["claim"],
  },
  {
    type: "stability",
    label: "Stability",
    acceptsHint: true,
    hintPlaceholder: "What if removed… (optional)",
    minArguments: 1,
    relevantFor: ["claim", "warrant"],
  },
  {
    type: "weakness",
    label: "Find weaknesses",
    acceptsHint: false,
    hintPlaceholder: "",
    minArguments: 1,
    relevantFor: ["claim"],
  },
  {
    type: "rebuttal",
    label: "Generate rebuttals",
    acceptsHint: true,
    hintPlaceholder: "Attack focus (optional)",
    minArguments: 1,
    relevantFor: ["claim"],
  },
  {
    type: "claim",
    label: "Generate claims",
    acceptsHint: true,
    hintPlaceholder: "Direction (optional)",
    minArguments: 1,
    relevantFor: ["grounds", "backing"],
  },
] as const;
