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
  readonly minArguments: number;
  readonly relevantFor: readonly ToulminComponentType[];
}

export const OPERATIONS: readonly OperationDef[] = [
  {
    type: "trace",
    label: "Trace inference",
    minArguments: 1,
    relevantFor: ["claim", "warrant"],
  },
  {
    type: "compare",
    label: "Compare",
    minArguments: 2,
    relevantFor: [],
  },
  {
    type: "gap",
    label: "Detect gaps",
    minArguments: 1,
    relevantFor: ["claim"],
  },
  {
    type: "stability",
    label: "Stability",
    minArguments: 1,
    relevantFor: ["claim", "warrant"],
  },
  {
    type: "weakness",
    label: "Find weaknesses",
    minArguments: 1,
    relevantFor: ["claim"],
  },
  {
    type: "rebuttal",
    label: "Generate rebuttals",
    minArguments: 1,
    relevantFor: ["claim"],
  },
  {
    type: "claim",
    label: "Generate claims",
    minArguments: 1,
    relevantFor: ["grounds", "backing"],
  },
] as const;
