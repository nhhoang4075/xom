import { describe, expect, test } from "bun:test";
import { getWearable } from "@xom/core/catalog/wearables";
import { defaultLook } from "@xom/core/rules/look";
import type { BusEvent } from "@xom/protocol/bus";
import { eq } from "drizzle-orm";
import { checkUserLook, getMe, lookOf, updateMyLook } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, codeOf } = useServices("users_look");

const BODIES = ["body_01", "body_02", "body_03"];
const VALID_LOOK = {
  body: { itemKey: "body_03" },
  outfit: { itemKey: "outfit_01", variant: "05" },
  hair: { itemKey: "hair_09", variant: "07" },
};

async function storeLook(userId: string, look: unknown) {
  await deps.db
    .update(schema.users)
    .set({ look: look as never })
    .where(eq(schema.users.id, userId));
}

describe("the look of a user", () => {
  test("a user who never chose a look gets the same default every time, from the free items", async () => {
    const userId = await makeUser(deps.db, "lookdefault");
    const me = await getMe(deps, userId);
    expect(me.needsOnboarding).toBe(true);
    expect(me.look).toEqual(defaultLook(userId));
    expect(await getMe(deps, userId).then((m) => m.look)).toEqual(me.look);
    expect(BODIES).toContain(me.look.body.itemKey);
    expect(me.look.outfit.itemKey).toMatch(/^outfit_\d\d$/);
    expect(me.look.outfit.variant).toMatch(/^\d\d$/);
  });

  test("a crowd does not look identical", () => {
    const looks = new Set(
      Array.from({ length: 60 }, (_, i) =>
        JSON.stringify(lookOf(`0194d6c0-0000-7000-8000-${String(i).padStart(12, "0")}`, {})),
      ),
    );
    expect(looks.size).toBeGreaterThan(30);
  });

  test("a stored valid look is returned as it is, and the user no longer needs onboarding", async () => {
    const userId = await makeUser(deps.db, "lookvalid");
    await storeLook(userId, VALID_LOOK);
    const me = await getMe(deps, userId);
    expect(me.look).toEqual(VALID_LOOK);
    expect(me.needsOnboarding).toBe(false);
  });

  test("a bald look stays bald", async () => {
    const userId = await makeUser(deps.db, "lookbald");
    await storeLook(userId, { ...VALID_LOOK, hair: null });
    expect((await getMe(deps, userId)).look.hair).toBeNull();
  });

  test("an old shape read from the database falls back to the default of each layer", async () => {
    const userId = await makeUser(deps.db, "lookold");
    await storeLook(userId, { body: "body_basic", skin: "skin_basic", top: "top_tee", hair: "hair_short" });
    expect((await getMe(deps, userId)).look).toEqual(defaultLook(userId));
  });

  test("a part of the wrong layer is replaced by the default of its layer; the others stay", () => {
    const userId = "0194d6c0-0000-7000-8000-000000000042";
    const look = lookOf(userId, { ...VALID_LOOK, outfit: { itemKey: "hair_01", variant: "01" } });
    expect(look.outfit).toEqual(defaultLook(userId).outfit);
    expect(look.body).toEqual(VALID_LOOK.body);
    expect(look.hair).toEqual(VALID_LOOK.hair);
  });

  test("a variant the style does not have is replaced by the default of its layer", () => {
    const userId = "0194d6c0-0000-7000-8000-000000000043";
    const look = lookOf(userId, { ...VALID_LOOK, hair: { itemKey: "hair_09", variant: "08" } });
    expect(look.hair).toEqual(defaultLook(userId).hair);
  });
});

describe("checkUserLook", () => {
  test("a valid look has no issue", async () => {
    const userId = await makeUser(deps.db, "lookcheckok");
    const check = await checkUserLook(deps, userId, VALID_LOOK);
    expect(check).toEqual({ look: VALID_LOOK, issues: [] });
  });

  test("a wrong part is replaced by the default of its layer and the reason is returned", async () => {
    const userId = await makeUser(deps.db, "lookcheckbad");
    const check = await checkUserLook(deps, userId, { ...VALID_LOOK, body: { itemKey: "outfit_01" } });
    expect(check.issues).toEqual([{ layer: "body", reason: "wrong_layer" }]);
    expect(check.look.body).toEqual(defaultLook(userId).body);
    expect(check.look.outfit).toEqual(VALID_LOOK.outfit);
  });
});

const paidHair = (itemKey: string) => {
  const item = getWearable(itemKey);
  return item && itemKey === VALID_LOOK.hair.itemKey ? { ...item, price: 50 } : item;
};

async function updateRecording(userId: string, look: typeof VALID_LOOK, find?: typeof paidHair) {
  const published: BusEvent[] = [];
  const eventBus = { ...deps.eventBus, publish: async (event: BusEvent) => void published.push(event) };
  const result = updateMyLook({ ...deps, eventBus }, userId, { look }, find);
  const code = await codeOf(result);
  return { result, code, published };
}

const storedLook = async (userId: string) => {
  const [row] = await deps.db
    .select({ look: schema.users.look })
    .from(schema.users)
    .where(eq(schema.users.id, userId));
  return row?.look;
};

describe("updateMyLook", () => {
  test("a free look is saved and look.changed is published", async () => {
    const userId = await makeUser(deps.db, "lookfree");
    const { result, published } = await updateRecording(userId, VALID_LOOK);
    expect(await result).toMatchObject({ userId, look: VALID_LOOK, needsOnboarding: false });
    expect(await storedLook(userId)).toEqual(VALID_LOOK);
    expect(published).toHaveLength(1);
    expect(published[0]).toMatchObject({
      type: "look.changed",
      spaceId: null,
      data: { userId, look: VALID_LOOK },
    });
  });

  test("a paid item in user_items is accepted", async () => {
    const userId = await makeUser(deps.db, "lookowned");
    await deps.db
      .insert(schema.items)
      .values({
        itemKey: VALID_LOOK.hair.itemKey,
        kind: "wearable",
        name: "Kiểu tóc",
        price: 50,
        layer: "hair",
      })
      .onConflictDoNothing();
    await deps.db.insert(schema.userItems).values({ userId, itemKey: VALID_LOOK.hair.itemKey });
    const { code, published } = await updateRecording(userId, VALID_LOOK, paidHair);
    expect(code).toBe("no error");
    expect(published).toHaveLength(1);
  });

  test("a paid item the user does not own is forbidden; nothing is written or published", async () => {
    const userId = await makeUser(deps.db, "lookunowned");
    const { code, published } = await updateRecording(userId, VALID_LOOK, paidHair);
    expect(code).toBe("forbidden");
    expect(published).toEqual([]);
    expect(await storedLook(userId)).toEqual({});
  });

  test("a key outside the catalog is validation_failed; nothing is written or published", async () => {
    const userId = await makeUser(deps.db, "lookunknown");
    const look = { ...VALID_LOOK, outfit: { itemKey: "outfit_99", variant: "01" } };
    const { code, published } = await updateRecording(userId, look);
    expect(code).toBe("validation_failed");
    expect(published).toEqual([]);
    expect(await storedLook(userId)).toEqual({});
  });
});
