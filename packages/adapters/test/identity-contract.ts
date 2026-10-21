import { describe, expect, test } from "bun:test";
import type { IdentityProvider } from "@xom/core/ports/identity";

/**
 * Bộ contract test tái sử dụng cho port {@link IdentityProvider}.
 * Áp dụng cho cả GoogleIdentityProvider và FakeIdentityProvider.
 */
export function testIdentityProviderContract(
  name: string,
  makeProvider: () => IdentityProvider,
  validCode: string,
  options?: { expectedSubject?: string; invalidCode?: string },
) {
  describe(`IdentityProvider contract: ${name}`, () => {
    test("authUrl includes target state", () => {
      const provider = makeProvider();
      const state = "state-random-xyz-123";
      const url = provider.authUrl(state);
      expect(typeof url).toBe("string");
      expect(url).toContain(encodeURIComponent(state));
    });

    test("exchange returns IdentityProfile for valid code", async () => {
      const provider = makeProvider();
      const profile = await provider.exchange(validCode);
      expect(profile).toBeDefined();
      expect(typeof profile.subject).toBe("string");
      expect(profile.subject.length).toBeGreaterThan(0);
      expect(typeof profile.email).toBe("string");
      expect(profile.email).toContain("@");
      expect(typeof profile.emailVerified).toBe("boolean");
      if (options?.expectedSubject) {
        expect(profile.subject).toBe(options.expectedSubject);
      }
    });

    test("exchange rejects invalid code", async () => {
      const provider = makeProvider();
      const invalidCode = options?.invalidCode ?? "bogus-invalid-code";
      expect(provider.exchange(invalidCode)).rejects.toThrow();
    });
  });
}
