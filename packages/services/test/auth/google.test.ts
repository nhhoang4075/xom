/** Google login. Real Postgres, own database suffix `auth_google` (see ./setup.ts). */
import { describe, expect, test } from "bun:test";
import { finishGoogleLogin, startGoogleLogin } from "#src/index.ts";
import { useServices } from "#test/setup.ts";

const { deps, identity, signUp, codeOf } = useServices("auth_google");

describe("google login", () => {
  test("upserts the user, links by verified email, binds state to the browser", async () => {
    const { url, nonce } = await startGoogleLogin(deps, { redirectPath: "/s/x" });
    const state = new URL(url).searchParams.get("state")!;
    const first = await finishGoogleLogin(deps, { code: "gg@ex.vn", state, nonce });
    expect(first.user.email).toBe("gg@ex.vn");
    expect(first.redirectPath).toBe("/s/x");

    const again = await startGoogleLogin(deps, {});
    const second = await finishGoogleLogin(deps, {
      code: "gg@ex.vn",
      state: new URL(again.url).searchParams.get("state")!,
      nonce: again.nonce,
    });
    expect(second.user.id).toBe(first.user.id);

    // wrong nonce (state replayed from another browser) and tampered state
    expect(await codeOf(finishGoogleLogin(deps, { code: "gg@ex.vn", state, nonce: "other" }))).toBe(
      "bad_request",
    );
    expect(await codeOf(finishGoogleLogin(deps, { code: "gg@ex.vn", state: `${state}x`, nonce }))).toBe(
      "bad_request",
    );
  });

  test("links to an existing email account and rejects unverified emails", async () => {
    const existing = await signUp("link");
    identity.profiles.set("code-link", {
      subject: "sub-link",
      email: existing.email,
      emailVerified: true,
      name: "Link",
      pictureUrl: null,
    });
    const s = await startGoogleLogin(deps, {});
    const out = await finishGoogleLogin(deps, {
      code: "code-link",
      state: new URL(s.url).searchParams.get("state")!,
      nonce: s.nonce,
    });
    expect(out.user.id).toBe(existing.user.id);

    identity.profiles.set("code-unverified", {
      subject: "sub-u",
      email: "u@ex.vn",
      emailVerified: false,
      name: null,
      pictureUrl: null,
    });
    const s2 = await startGoogleLogin(deps, {});
    expect(
      await codeOf(
        finishGoogleLogin(deps, {
          code: "code-unverified",
          state: new URL(s2.url).searchParams.get("state")!,
          nonce: s2.nonce,
        }),
      ),
    ).toBe("forbidden");
  });
});
