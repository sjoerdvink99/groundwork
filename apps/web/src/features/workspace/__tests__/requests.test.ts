import { describe, expect, it } from "vitest";
import type { WorkspaceNode } from "@/stores/workspace-store";
import { evidenceRequest, statedClaims, weighRequest, withCurrentText } from "../requests";

function claim(id: string, text: string, origin: WorkspaceNode["origin"] = "authored") {
  return {
    id,
    text,
    origin,
    componentId: id,
    argumentId: id,
    componentType: "claim",
    x: 0,
    y: 0,
  } satisfies WorkspaceNode;
}

describe("requests", () => {
  it("counts only claims the analyst wrote and filled in", () => {
    const nodes = [claim("a", "one"), claim("b", "  "), claim("c", "corpus", "substrate")];
    expect(statedClaims(nodes).map((n) => n.id)).toEqual(["a"]);
  });

  it("sends only the id and the text of each claim", () => {
    const request = weighRequest([claim("a", "one"), claim("b", "two")]);
    expect(request.authoredClaims).toEqual([
      { id: "a", text: "one" },
      { id: "b", text: "two" },
    ]);
    expect(request.pillIds).toEqual(["a", "b"]);
  });

  it("runs again with the wording that is on the canvas now", () => {
    const request = evidenceRequest(claim("a", "old"));
    expect(withCurrentText(request, [claim("a", "new")]).authoredClaims?.[0].text).toBe("new");
    expect(withCurrentText(request, []).authoredClaims?.[0].text).toBe("old");
  });
});
