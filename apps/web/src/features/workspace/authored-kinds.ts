import type { AuthoredKind } from "@/stores/workspace-store";

export interface AuthoredKindDef {
  kind: AuthoredKind;
  label: string;
  title: string;
}

export const AUTHORED_KIND_DEFS: readonly AuthoredKindDef[] = [
  {
    kind: "claim",
    label: "Claim",
    title: "Author a claim to test against the corpus — add more to weigh competing claims",
  },
  {
    kind: "grounds",
    label: "Evidence",
    title: "Record new evidence and trace which claims it affects",
  },
  {
    kind: "warrant",
    label: "Warrant",
    title: "Author a warrant connecting grounds to a claim",
  },
  {
    kind: "backing",
    label: "Backing",
    title: "Author backing that supports a warrant",
  },
  {
    kind: "qualifier",
    label: "Qualifier",
    title: "Author a qualifier for the strength of a claim",
  },
  {
    kind: "rebuttal",
    label: "Rebuttal",
    title: "Author a rebuttal or exception",
  },
];
