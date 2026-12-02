import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  applyAccountDisplaySettings,
  applyReducedMotion,
  applyTheme,
  clearThemeCookie,
  resetAccountDisplaySettings,
  setThemeCookie,
} from "#src/lib/theme.ts";

describe("Theme and Display Settings", () => {
  let attributes: Record<string, string> = {};
  let cookie = "";

  beforeEach(() => {
    attributes = {};
    cookie = "";

    globalThis.document = {
      set cookie(value: string) {
        cookie = value;
      },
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

  test("applyTheme: light and dark set data-theme; system or undefined removes it", () => {
    applyTheme("dark");
    expect(attributes["data-theme"]).toBe("dark");

    applyTheme("light");
    expect(attributes["data-theme"]).toBe("light");

    applyTheme("system");
    expect(attributes["data-theme"]).toBeUndefined();

    applyTheme(undefined);
    expect(attributes["data-theme"]).toBeUndefined();
  });

  test("applyReducedMotion: on sets reduce, off sets normal, system or undefined removes it", () => {
    applyReducedMotion("on");
    expect(attributes["data-motion"]).toBe("reduce");

    applyReducedMotion("off");
    expect(attributes["data-motion"]).toBe("normal");

    applyReducedMotion("system");
    expect(attributes["data-motion"]).toBeUndefined();

    applyReducedMotion(undefined);
    expect(attributes["data-motion"]).toBeUndefined();
  });

  test("theme cookie uses server-readable attributes and can be cleared on logout", () => {
    setThemeCookie("dark");
    expect(cookie).toBe("xom_theme=dark; Path=/; Max-Age=31536000; SameSite=Lax; Secure");

    clearThemeCookie();
    expect(cookie).toBe("xom_theme=; Path=/; Max-Age=0; SameSite=Lax; Secure");
  });

  test("server display settings apply dark theme and write the missing cookie", () => {
    expect(cookie).toBe("");

    applyAccountDisplaySettings({ theme: "dark", reducedMotion: "on" });

    expect(attributes["data-theme"]).toBe("dark");
    expect(attributes["data-motion"]).toBe("reduce");
    expect(cookie).toBe("xom_theme=dark; Path=/; Max-Age=31536000; SameSite=Lax; Secure");
  });

  test("resetting account display settings clears theme, motion, and cookie", () => {
    applyAccountDisplaySettings({ theme: "dark", reducedMotion: "on" });

    resetAccountDisplaySettings();

    expect(attributes["data-theme"]).toBeUndefined();
    expect(attributes["data-motion"]).toBeUndefined();
    expect(cookie).toBe("xom_theme=; Path=/; Max-Age=0; SameSite=Lax; Secure");
  });
});
