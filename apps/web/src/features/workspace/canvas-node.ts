import type { ArgumentFlowNode } from "./ArgumentNode";
import type { AuthoredFlowNode } from "./AuthoredPill";
import type { ClaimFlowNode } from "./ClaimPill";
import type { NoteFlowNode } from "./NotePill";
import type { ResultFlowNode } from "./ResultNode";
import type { ThemeFlowNode } from "./ThemePill";
import type { ToulminPillNode } from "./ToulminPill";

export type CanvasNode =
  | ToulminPillNode
  | ResultFlowNode
  | ClaimFlowNode
  | NoteFlowNode
  | AuthoredFlowNode
  | ThemeFlowNode
  | ArgumentFlowNode;
