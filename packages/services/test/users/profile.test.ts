/** Profile. Real Postgres, own database suffix `users_profile` (see ./setup.ts). */
import { describe, expect, test } from "bun:test";
import { systemIds } from "@xom/adapters";
import { getMe, updateMe } from "#src/index.ts";
import { useServices } from "#test/setup.ts";

const { deps, signUp, codeOf } = useServices("users_profile");

describe("profile photo", () => {
  test("only the user's own key prefix is accepted (no IDOR)", async () => {
    const a = await signUp("photo-a");
    const b = await signUp("photo-b");
    const keyA = `users/${a.user.id}/photo/${systemIds.uuid()}.webp`;
    expect((await updateMe(deps, a.user.id, { photoKey: keyA })).photoKey).toBe(keyA);
    expect(await codeOf(updateMe(deps, b.user.id, { photoKey: keyA }))).toBe("validation_failed");
    expect(await codeOf(updateMe(deps, b.user.id, { photoKey: "users/x/../../etc/passwd" }))).toBe(
      "validation_failed",
    );
    expect((await updateMe(deps, a.user.id, { photoKey: null })).photoKey).toBeNull();
  });
});

describe("profile", () => {
  test("get and update, handle collisions", async () => {
    const a = await signUp("pa");
    const b = await signUp("pb");
    const me = await updateMe(deps, a.user.id, {
      displayName: "Lan Anh",
      bio: "xin chào",
      handle: "lan_anh",
    });
    expect(me).toMatchObject({ displayName: "Lan Anh", bio: "xin chào", handle: "lan_anh" });
    expect((await getMe(deps, a.user.id)).handle).toBe("lan_anh");
    expect(await codeOf(updateMe(deps, b.user.id, { handle: "lan_anh" }))).toBe("handle_taken");
  });
});
