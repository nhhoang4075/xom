import { describe, expect, test } from "bun:test";
import { createVoiceGate, rmsLevel, VOICE_HOLD_MS, VOICE_LEVEL_THRESHOLD } from "#src/media/voice-gate.ts";

describe("voice gate", () => {
  test("is silent until the level reaches the threshold", () => {
    const gate = createVoiceGate();
    expect(gate.update(VOICE_LEVEL_THRESHOLD / 2, 0)).toBe(false);
    expect(gate.update(VOICE_LEVEL_THRESHOLD, 50)).toBe(true);
  });

  test("keeps speaking for the hold time after the last loud sample, then stops", () => {
    const gate = createVoiceGate();
    gate.update(0.5, 1000);
    expect(gate.update(0, 1000 + VOICE_HOLD_MS)).toBe(true);
    expect(gate.update(0, 1000 + VOICE_HOLD_MS + 1)).toBe(false);
  });

  test("reset forgets the last loud sample", () => {
    const gate = createVoiceGate();
    gate.update(0.5, 0);
    gate.reset();
    expect(gate.speaking).toBe(false);
    expect(gate.update(0, 10)).toBe(false);
  });
});

describe("rmsLevel", () => {
  test("is zero for silence and for no samples", () => {
    expect(rmsLevel(new Uint8Array([128, 128, 128]))).toBe(0);
    expect(rmsLevel(new Uint8Array([]))).toBe(0);
  });

  test("is one for a full-scale square wave", () => {
    expect(rmsLevel(new Uint8Array([0, 256 - 1, 0, 255]))).toBeGreaterThan(0.99);
  });
});
