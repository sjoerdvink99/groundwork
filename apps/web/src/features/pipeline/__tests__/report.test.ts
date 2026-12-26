import { describe, expect, it } from "vitest";
import type { RunMetrics } from "@/lib/types";
import { buildReport, hasReport } from "../report";

function labelled(metrics: RunMetrics, label: string) {
  return buildReport(metrics).find((line) => line.label === label);
}

describe("hasReport", () => {
  it("is false for a run that recorded nothing", () => {
    expect(hasReport(undefined)).toBe(false);
    expect(hasReport({})).toBe(false);
  });

  it("is true once any group is present", () => {
    expect(hasReport({ segments: { total: 3 } })).toBe(true);
  });
});

describe("buildReport", () => {
  it("reports measured yield as a share of classified passages", () => {
    const line = labelled(
      { passages: { argumentative: 30, descriptive: 60, boilerplate: 10 } },
      "Argumentative",
    );
    expect(line?.value).toBe("30%");
    expect(line?.hint).toBe("30 of 100 passages");
  });

  it("reports quote anchoring against located plus unlocatable only", () => {
    const line = labelled(
      { quotes: { located: 90, unlocatable: 10, absent: 40 } },
      "Quotes anchored",
    );
    expect(line?.value).toBe("90%");
    expect(line?.hint).toBe("10 could not be located");
  });

  it("says every quote located when none failed", () => {
    const line = labelled({ quotes: { located: 12, unlocatable: 0 } }, "Quotes anchored");
    expect(line?.value).toBe("100%");
    expect(line?.hint).toBe("every quote located");
  });

  it("splits warrant outcomes across the three statuses", () => {
    const line = labelled(
      { warrants: { confirmed: 6, modified: 3, rejected: 1 } },
      "Warrants confirmed",
    );
    expect(line?.value).toBe("60%");
    expect(line?.hint).toBe("3 refined · 1 rejected");
  });

  it("counts tables used both ways", () => {
    const line = labelled(
      { blocks: { tables: 9 }, tables: { attached_grounds: 4, native_arguments: 2 } },
      "Tables used",
    );
    expect(line?.value).toBe("6");
    expect(line?.hint).toBe("4 as evidence · 2 as their own argument");
  });

  it("omits lines whose metrics were never recorded", () => {
    const labels = buildReport({ segments: { total: 5 } }).map((line) => line.label);
    expect(labels).toEqual(["Segments"]);
  });

  it("never divides by zero", () => {
    expect(labelled({ quotes: { located: 0, unlocatable: 0 } }, "Quotes anchored")).toBeUndefined();
    expect(labelled({ passages: {} }, "Argumentative")).toBeUndefined();
  });

  it("surfaces merged claims and skipped boilerplate", () => {
    const metrics = { claims: { merged: 7 }, blocks: { skipped_boilerplate: 12 } };
    expect(labelled(metrics, "Repeated claims merged")?.value).toBe("7");
    expect(labelled(metrics, "Boilerplate skipped")?.value).toBe("12 blocks");
  });

  it("names every model that answered, the main one first", () => {
    expect(labelled({ models: { a: 40 } }, "Model")).toEqual({ label: "Model", value: "a" });
    const mixed = labelled({ models: { b: 3, a: 40 } }, "Model");
    expect(mixed?.value).toBe("a");
    expect(mixed?.hint).toBe("3 answers by b");
  });
});
