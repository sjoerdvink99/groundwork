import type {
  ClaimType,
  ComponentOrigin,
  GroundsType,
  QualifierStrength,
  RelationSource,
  ToulminComponentType,
  ValidationStatus,
  WarrantType,
} from "@/lib/types";

export interface PanelConfig {
  id: string;
  label: string;
  componentTypes: ToulminComponentType[];
  labelPosition?: "top" | "bottom";
}

export interface ProjectedNode {
  id: string;
  argumentId: string;
  documentId: string;
  componentType: ToulminComponentType;
  text: string;
  origin?: ComponentOrigin;
  claimType?: ClaimType | null;
  groundsType?: GroundsType | null;
  warrantType?: WarrantType | null;
  validationStatus?: ValidationStatus | null;
  addressedStatus?: "yes" | "no" | "partial" | null;
  qualifierStrength?: QualifierStrength | null;
  backingSource?: RelationSource | null;
  topicClusterId?: string | null;
  validFrom?: string | null;
  validUntil?: string | null;
  semanticX: number;
  semanticY: number;
  x: number;
  y: number;
}
