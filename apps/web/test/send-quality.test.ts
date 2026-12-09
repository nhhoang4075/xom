import { describe, expect, test } from "bun:test";
import { sendQualityOptions, suggestsSaver } from "#src/lib/media/send-quality.ts";

const values = (network: "good" | "poor" | "unknown", current: "auto" | "saver" | "standard" | "high") =>
  sendQualityOptions(network, current).map((option) => option.value);

describe("outgoing quality options", () => {
  test("Cao shows only on a good network", () => {
    expect(values("good", "auto")).toEqual(["auto", "saver", "standard", "high"]);
    expect(values("poor", "auto")).toEqual(["auto", "saver", "standard"]);
    expect(values("unknown", "standard")).toEqual(["auto", "saver", "standard"]);
  });

  test("Cao stays listed while it is the chosen value", () => {
    expect(values("poor", "high")).toContain("high");
  });
});

describe("weak network suggestion", () => {
  test("fires once when the network turns poor", () => {
    expect(suggestsSaver("good", "poor", "auto")).toBe(true);
    expect(suggestsSaver("unknown", "poor", "high")).toBe(true);
    expect(suggestsSaver("poor", "poor", "auto")).toBe(false);
  });

  test("stays quiet when Tiết kiệm is already chosen or the network is not poor", () => {
    expect(suggestsSaver("good", "poor", "saver")).toBe(false);
    expect(suggestsSaver("poor", "good", "auto")).toBe(false);
  });
});
