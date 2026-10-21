import { describe, expect, test } from "bun:test";
import type { IdGenerator } from "@xom/core/ports/id";

/**
 * Bộ contract test tái sử dụng cho port {@link IdGenerator}.
 * Bất kỳ adapter nào (systemIds...) đều phải vượt qua bộ test này.
 */
export function testIdGeneratorContract(name: string, makeId: () => IdGenerator) {
  describe(`IdGenerator contract: ${name}`, () => {
    test("uuid returns 36-char lowercase uuid string and generates unique values", () => {
      const gen = makeId();
      const uuids = new Set<string>();
      for (let i = 0; i < 100; i++) {
        const id = gen.uuid();
        expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
        uuids.add(id);
      }
      expect(uuids.size).toBe(100);
    });

    test("token returns base64url string without padding and respects bytes length", () => {
      const gen = makeId();
      const t1 = gen.token();
      expect(t1).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(t1).not.toContain("=");

      const t16 = gen.token(16);
      expect(t16).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(t16.length).toBe(22);

      const tokens = new Set<string>();
      for (let i = 0; i < 100; i++) {
        tokens.add(gen.token(16));
      }
      expect(tokens.size).toBe(100);
    });
  });
}
