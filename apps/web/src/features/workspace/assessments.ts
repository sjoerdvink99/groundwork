import { ShieldCheck, ShieldQuestion, ShieldX } from "lucide-react";
import type { Assessment } from "@/stores/workspace-store";

export const ASSESSMENT_STYLES: Record<
  Assessment,
  { label: string; colorVar: string; icon: typeof ShieldCheck }
> = {
  confirmed: { label: "Confirmed", colorVar: "--color-backing", icon: ShieldCheck },
  questioned: { label: "Questioned", colorVar: "--color-warrant", icon: ShieldQuestion },
  rejected: { label: "Rejected", colorVar: "--color-rebuttal", icon: ShieldX },
};
