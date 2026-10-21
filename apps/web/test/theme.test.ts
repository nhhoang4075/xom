import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { applyDisplaySettings, applyReducedMotion, applyTheme } from "#src/lib/theme.ts";

describe("Theme and Display Settings", () => {
  let attributes: Record<string, string> = {};

  beforeEach(() => {
    attributes = {};

    globalThis.document = {
      documentElement: {
        setAttribute: (key: string, val: string) => {
          attributes[key] = val;
        },
        removeAttribute: (key: string) => {
          delete attributes[key];
        },
        getAttribute: (key: string) => attributes[key] ?? null,
      },
    } as unknown as Document;
  });

  afterEach(() => {
    delete (globalThis as { document?: unknown }).document;
  });

  test("applyTheme: light, dark đặt data-theme; system hoặc undefined gỡ bỏ", () => {
    applyTheme("dark");
    expect(attributes["data-theme"]).toBe("dark");

    applyTheme("light");
    expect(attributes["data-theme"]).toBe("light");

    applyTheme("system");
    expect(attributes["data-theme"]).toBeUndefined();

    applyTheme(undefined);
    expect(attributes["data-theme"]).toBeUndefined();
  });

  test("applyReducedMotion: on đặt reduce, off đặt normal, system hoặc undefined gỡ bỏ", () => {
    applyReducedMotion("on");
    expect(attributes["data-motion"]).toBe("reduce");

    applyReducedMotion("off");
    expect(attributes["data-motion"]).toBe("normal");

    applyReducedMotion("system");
    expect(attributes["data-motion"]).toBeUndefined();

    applyReducedMotion(undefined);
    expect(attributes["data-motion"]).toBeUndefined();
  });

  test("applyDisplaySettings gộp chủ đề và giảm chuyển động", () => {
    applyDisplaySettings({
      theme: "dark",
      reducedMotion: "on",
    });

    expect(attributes["data-theme"]).toBe("dark");
    expect(attributes["data-motion"]).toBe("reduce");

    applyDisplaySettings({
      theme: "system",
      reducedMotion: "off",
    });

    expect(attributes["data-theme"]).toBeUndefined();
    expect(attributes["data-motion"]).toBe("normal");
  });
});
