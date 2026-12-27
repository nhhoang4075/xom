import { describe, expect, test } from "bun:test";
import {
  canInteract,
  canMove,
  formatKnockSummary,
  handleKnockShortcut,
  remainingSeconds,
} from "#src/lib/world/map-controls.ts";

describe("map-controls", () => {
  describe("canMove", () => {
    test("returns true only when map canvas is the active element", () => {
      const canvas = { tagName: "CANVAS" } as unknown as HTMLCanvasElement;
      expect(canMove(canvas, canvas)).toBe(true);

      const otherCanvas = { tagName: "CANVAS" } as unknown as HTMLCanvasElement;
      expect(canMove(otherCanvas, canvas)).toBe(false);

      const button = { tagName: "BUTTON" } as unknown as HTMLElement;
      expect(canMove(button, canvas)).toBe(false);

      const input = { tagName: "INPUT" } as unknown as HTMLElement;
      expect(canMove(input, canvas)).toBe(false);

      const textarea = { tagName: "TEXTAREA" } as unknown as HTMLElement;
      expect(canMove(textarea, canvas)).toBe(false);

      const editable = { tagName: "DIV", isContentEditable: true } as unknown as HTMLElement;
      expect(canMove(editable, canvas)).toBe(false);

      expect(canMove(null, canvas)).toBe(false);
      expect(canMove(canvas, null)).toBe(false);
    });
  });

  describe("canInteract", () => {
    test("also accepts the focused row of the interaction prompt", () => {
      const canvas = { tagName: "CANVAS" } as unknown as HTMLCanvasElement;
      const row = {
        tagName: "BUTTON",
        closest: (selector: string) => (selector === "[data-interact-row]" ? row : null),
      };
      const other = { tagName: "BUTTON", closest: () => null };
      expect(canInteract(canvas, canvas)).toBe(true);
      expect(canInteract(row as unknown as Element, canvas)).toBe(true);
      expect(canInteract(other as unknown as Element, canvas)).toBe(false);
      const body = { tagName: "BODY", closest: () => null };
      expect(canInteract(body as unknown as Element, canvas)).toBe(true);
      expect(canInteract(null, canvas)).toBe(false);
    });
  });

  describe("handleKnockShortcut", () => {
    test("handles Alt+Y with KeyY code and calls preventDefault", () => {
      let answered: boolean | undefined;
      let prevented = false;

      const event = {
        altKey: true,
        code: "KeyY",
        preventDefault: () => {
          prevented = true;
        },
      };

      const handled = handleKnockShortcut(event, (accept) => {
        answered = accept;
      });

      expect(handled).toBe(true);
      expect(answered).toBe(true);
      expect(prevented).toBe(true);
    });

    test("handles Alt+N with KeyN code and calls preventDefault", () => {
      let answered: boolean | undefined;
      let prevented = false;

      const event = {
        altKey: true,
        code: "KeyN",
        preventDefault: () => {
          prevented = true;
        },
      };

      const handled = handleKnockShortcut(event, (accept) => {
        answered = accept;
      });

      expect(handled).toBe(true);
      expect(answered).toBe(false);
      expect(prevented).toBe(true);
    });

    test("ignores shortcuts without Alt or with Ctrl/Meta", () => {
      let called = false;
      const onAnswer = () => {
        called = true;
      };

      expect(handleKnockShortcut({ altKey: false, code: "KeyY", preventDefault: () => {} }, onAnswer)).toBe(
        false,
      );

      expect(
        handleKnockShortcut(
          { altKey: true, ctrlKey: true, code: "KeyY", preventDefault: () => {} },
          onAnswer,
        ),
      ).toBe(false);

      expect(
        handleKnockShortcut(
          { altKey: true, metaKey: true, code: "KeyN", preventDefault: () => {} },
          onAnswer,
        ),
      ).toBe(false);

      expect(called).toBe(false);
    });
  });

  describe("remainingSeconds", () => {
    test("rounds up remaining seconds and floors at 0", () => {
      expect(remainingSeconds(60000, 0)).toBe(60);
      expect(remainingSeconds(60000, 100)).toBe(60);
      expect(remainingSeconds(60000, 1001)).toBe(59);
      expect(remainingSeconds(60000, 70000)).toBe(0);
    });
  });

  describe("formatKnockSummary", () => {
    test("formats single and multiple knock summaries", () => {
      expect(formatKnockSummary([], "Phòng họp")).toBe("");
      expect(formatKnockSummary([{ displayName: "An" }], "Phòng họp A")).toBe("An muốn vào Phòng họp A");
      expect(
        formatKnockSummary(
          [{ displayName: "An" }, { displayName: "Bình" }, { displayName: "Chi" }],
          "Phòng họp A",
        ),
      ).toBe("An và 2 người khác muốn vào Phòng họp A");
    });
  });
});
