import { describe, expect, test } from "bun:test";
import { PhotoUploadRequest } from "@xom/protocol";
import { eq } from "drizzle-orm";
import { createSpace, createSpacePhotoUpload, getSpace, updateSpace } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock, objectStore, signUp, codeOf } = useServices("space_settings");
const { spaces, spaceMembers, userSettings } = schema;
const quiet = { logger: { warn() {} } };
const run = () => ({ ...deps, ...quiet });

async function fixture(visibility: "public" | "unlisted" | "private" = "public") {
  const owner = (await signUp("owner")).user.id;
  const admin = (await signUp("admin")).user.id;
  const member = (await signUp("member")).user.id;
  const guest = (await signUp("guest")).user.id;
  const outsider = (await signUp("outsider")).user.id;
  const space = await createSpace(deps, owner, {
    name: "Xóm cài đặt",
    templateKey: "team_office",
    visibility,
    description: "",
  });
  await deps.db.insert(spaceMembers).values([
    { spaceId: space.spaceId, userId: admin, role: "admin" },
    { spaceId: space.spaceId, userId: member, role: "member" },
    { spaceId: space.spaceId, userId: guest, role: "guest" },
  ]);
  return { owner, admin, member, guest, outsider, spaceId: space.spaceId };
}

describe("F-ADM-01 PATCH /spaces/:spaceId", () => {
  test("owner and admin edit name, description and visibility; member and guest cannot", async () => {
    const f = await fixture();
    const byOwner = await updateSpace(run(), f.owner, f.spaceId, { name: "Xóm mới", description: "Mô tả" });
    expect(byOwner).toMatchObject({ name: "Xóm mới", description: "Mô tả", myRole: "owner" });
    const byAdmin = await updateSpace(run(), f.admin, f.spaceId, { visibility: "unlisted" });
    expect(byAdmin).toMatchObject({ visibility: "unlisted", myRole: "admin" });
    for (const actor of [f.member, f.guest])
      expect(await codeOf(updateSpace(run(), actor, f.spaceId, { name: "Không" }))).toBe("forbidden");
    expect(await codeOf(updateSpace(run(), f.outsider, f.spaceId, { name: "Không" }))).toBe("forbidden");
  });

  test("a private xóm stays hidden from outsiders and a deleted xóm is not found", async () => {
    const f = await fixture("private");
    expect(await codeOf(updateSpace(run(), f.outsider, f.spaceId, { name: "Không" }))).toBe("not_found");
    await deps.db.update(spaces).set({ deletedAt: new Date() }).where(eq(spaces.id, f.spaceId));
    expect(await codeOf(updateSpace(run(), f.owner, f.spaceId, { name: "Không" }))).toBe("not_found");
  });

  test("a slug needs xóm level 3; sending the current slug changes nothing", async () => {
    const f = await fixture();
    expect(await codeOf(updateSpace(run(), f.owner, f.spaceId, { slug: "xom-dep" }))).toBe("level_required");
    expect(await codeOf(updateSpace(run(), f.owner, f.spaceId, { slug: null }))).toBe("no error");
  });

  test("joinPolicy: open on public or unlisted; approval too; refused on private", async () => {
    const f = await fixture();
    expect((await updateSpace(run(), f.admin, f.spaceId, { joinPolicy: "open" })).joinPolicy).toBe("open");
    expect((await updateSpace(run(), f.owner, f.spaceId, { joinPolicy: "approval" })).joinPolicy).toBe(
      "approval",
    );
    expect((await updateSpace(run(), f.owner, f.spaceId, { joinPolicy: "open" })).joinPolicy).toBe("open");
    expect(
      await codeOf(updateSpace(run(), f.owner, f.spaceId, { visibility: "private", joinPolicy: "open" })),
    ).toBe("validation_failed");
    const [row] = await deps.db.select().from(spaces).where(eq(spaces.id, f.spaceId));
    expect(row).toMatchObject({ visibility: "public", joinPolicy: "open" });
  });

  test("photoKey: accepts matching WebP and JPEG uploads, rejects foreign keys and mismatched types", async () => {
    const f = await fixture();
    const other = await fixture();
    const foreign = `spaces/${other.spaceId}/photo/${deps.ids.uuid()}.webp`;
    const missing = `spaces/${f.spaceId}/photo/${deps.ids.uuid()}.webp`;
    const uploaded = `spaces/${f.spaceId}/photo/${deps.ids.uuid()}.webp`;
    const uploadedJpeg = `spaces/${f.spaceId}/photo/${deps.ids.uuid()}.jpg`;
    const mismatched = `spaces/${f.spaceId}/photo/${deps.ids.uuid()}.jpg`;
    objectStore.saveObject(uploaded, Buffer.from("small-webp-data"), "image/webp");
    objectStore.saveObject(uploadedJpeg, Buffer.from("small-jpeg-data"), "image/jpeg");
    objectStore.saveObject(foreign, Buffer.from("foreign-webp-data"), "image/webp");
    objectStore.saveObject(mismatched, Buffer.from("mismatched-image-data"), "image/webp");

    expect((await updateSpace(run(), f.admin, f.spaceId, { photoKey: uploaded })).photoKey).toBe(uploaded);
    expect((await updateSpace(run(), f.admin, f.spaceId, { photoKey: uploadedJpeg })).photoKey).toBe(
      uploadedJpeg,
    );
    expect(await codeOf(updateSpace(run(), f.member, f.spaceId, { photoKey: null }))).toBe("forbidden");
    expect(await codeOf(updateSpace(run(), f.owner, f.spaceId, { photoKey: foreign }))).toBe(
      "validation_failed",
    );
    expect(await codeOf(updateSpace(run(), f.owner, f.spaceId, { photoKey: missing }))).toBe(
      "validation_failed",
    );
    expect(await codeOf(updateSpace(run(), f.owner, f.spaceId, { photoKey: mismatched }))).toBe(
      "validation_failed",
    );
    expect((await updateSpace(run(), f.owner, f.spaceId, { photoKey: null })).photoKey).toBeNull();
  });

  test("space photo tickets reuse the shared formats and 2 MB limit", () => {
    expect(
      PhotoUploadRequest.safeParse({ contentType: "image/webp", sizeBytes: 2 * 1024 * 1024 }).success,
    ).toBe(true);
    expect(
      PhotoUploadRequest.safeParse({ contentType: "image/jpeg", sizeBytes: 2 * 1024 * 1024 }).success,
    ).toBe(true);
    expect(
      PhotoUploadRequest.safeParse({ contentType: "image/webp", sizeBytes: 2 * 1024 * 1024 + 1 }).success,
    ).toBe(false);
    expect(
      PhotoUploadRequest.safeParse({ contentType: "image/jpeg", sizeBytes: 2 * 1024 * 1024 + 1 }).success,
    ).toBe(false);
    expect(PhotoUploadRequest.safeParse({ contentType: "image/png", sizeBytes: 256 }).success).toBe(false);
  });

  test("only an owner or admin can request WebP or JPEG space photo tickets", async () => {
    const f = await fixture();
    const webpTicket = await createSpacePhotoUpload(run(), f.admin, f.spaceId, {
      contentType: "image/webp",
      sizeBytes: 256,
    });
    expect(webpTicket.photoKey).toMatch(
      new RegExp(
        `^spaces/${f.spaceId}/photo/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.webp$`,
      ),
    );
    expect(webpTicket.uploadUrl).toStartWith("http://localhost:3001/dev/objects/");
    expect(webpTicket.uploadHeaders).toEqual({ "Content-Type": "image/webp" });
    expect(new Date(webpTicket.expiresAt).getTime()).toBe(clock.now().getTime() + 5 * 60 * 1000);

    const jpegTicket = await createSpacePhotoUpload(run(), f.owner, f.spaceId, {
      contentType: "image/jpeg",
      sizeBytes: 256,
    });
    expect(jpegTicket.photoKey).toMatch(
      new RegExp(
        `^spaces/${f.spaceId}/photo/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.jpg$`,
      ),
    );
    expect(jpegTicket.uploadHeaders).toEqual({ "Content-Type": "image/jpeg" });
    expect(
      await codeOf(
        createSpacePhotoUpload(run(), f.member, f.spaceId, {
          contentType: "image/webp",
          sizeBytes: 256,
        }),
      ),
    ).toBe("forbidden");
  });
});

describe("F-ADM-03 xóm time zone (spec/02 §6.5)", () => {
  test("a new xóm takes the creator's time zone, matched ignoring letter case and aliases; a missing or unknown one falls back to Asia/Ho_Chi_Minh", async () => {
    const tokyo = (await signUp("tokyo")).user.id;
    await deps.db
      .insert(userSettings)
      .values({ userId: tokyo, settings: { timeZone: "Asia/Tokyo" } })
      .onConflictDoUpdate({ target: userSettings.userId, set: { settings: { timeZone: "Asia/Tokyo" } } });
    const lower = (await signUp("lower")).user.id;
    await deps.db
      .insert(userSettings)
      .values({ userId: lower, settings: { timeZone: "asia/tokyo" } })
      .onConflictDoUpdate({ target: userSettings.userId, set: { settings: { timeZone: "asia/tokyo" } } });
    const alias = (await signUp("alias")).user.id;
    await deps.db
      .insert(userSettings)
      .values({ userId: alias, settings: { timeZone: "europe/kiev" } })
      .onConflictDoUpdate({ target: userSettings.userId, set: { settings: { timeZone: "europe/kiev" } } });
    const unknown = (await signUp("unknown")).user.id;
    await deps.db
      .insert(userSettings)
      .values({ userId: unknown, settings: { timeZone: "Mars/Base" } })
      .onConflictDoUpdate({ target: userSettings.userId, set: { settings: { timeZone: "Mars/Base" } } });
    const plain = (await signUp("plain")).user.id;
    const input = {
      name: "Xóm giờ",
      templateKey: "team_office",
      visibility: "public",
      description: "",
    } as const;
    expect((await createSpace(deps, tokyo, input)).timezone).toBe("Asia/Tokyo");
    expect((await createSpace(deps, lower, input)).timezone).toBe("Asia/Tokyo");
    expect((await createSpace(deps, alias, input)).timezone).toBe("Europe/Kyiv");
    expect((await createSpace(deps, unknown, input)).timezone).toBe("Asia/Ho_Chi_Minh");
    expect((await createSpace(deps, plain, input)).timezone).toBe("Asia/Ho_Chi_Minh");
  });

  test("only the owner changes it, once a day, effective from the next 00:00 of the old time zone", async () => {
    clock.set(new Date("2026-12-08T10:00:00+07:00"));
    const f = await fixture();
    expect(await codeOf(updateSpace(run(), f.admin, f.spaceId, { timezone: "Asia/Tokyo" }))).toBe(
      "forbidden",
    );
    const changed = await updateSpace(run(), f.owner, f.spaceId, { timezone: "Asia/Tokyo" });
    expect(changed.timezone).toBe("Asia/Ho_Chi_Minh");
    const [row] = await deps.db.select().from(spaces).where(eq(spaces.id, f.spaceId));
    expect(row?.pendingTimezone).toBe("Asia/Tokyo");
    expect(row?.timezoneEffectiveAt?.toISOString()).toBe(new Date("2026-12-09T00:00:00+07:00").toISOString());
    expect(row?.timezoneChangedAt?.toISOString()).toBe(new Date("2026-12-08T10:00:00+07:00").toISOString());

    clock.set(new Date("2026-12-08T23:59:00+07:00"));
    expect(await codeOf(updateSpace(run(), f.owner, f.spaceId, { timezone: "Europe/Paris" }))).toBe(
      "quota_exceeded",
    );
    expect(await codeOf(updateSpace(run(), f.owner, f.spaceId, { timezone: "Asia/Tokyo" }))).toBe("no error");

    clock.set(new Date("2026-12-09T00:00:00+07:00"));
    expect((await getSpace(deps, f.spaceId, f.owner)).timezone).toBe("Asia/Tokyo");
    const next = await updateSpace(run(), f.owner, f.spaceId, { timezone: "Europe/Paris" });
    expect(next.timezone).toBe("Asia/Tokyo");
    const [after] = await deps.db.select().from(spaces).where(eq(spaces.id, f.spaceId));
    expect(after).toMatchObject({ timezone: "Asia/Tokyo", pendingTimezone: "Europe/Paris" });
    expect(after?.timezoneEffectiveAt?.toISOString()).toBe(
      new Date("2026-12-10T00:00:00+09:00").toISOString(),
    );
  });

  test("a matured pending time zone is read as effective and saved by the next write of any field", async () => {
    clock.set(new Date("2026-12-08T10:00:00+07:00"));
    const f = await fixture();
    await updateSpace(run(), f.owner, f.spaceId, { timezone: "Asia/Tokyo" });

    clock.set(new Date("2026-12-09T08:00:00+07:00"));
    expect((await getSpace(deps, f.spaceId, f.owner)).timezone).toBe("Asia/Tokyo");
    await updateSpace(run(), f.owner, f.spaceId, {});
    const [untouched] = await deps.db.select().from(spaces).where(eq(spaces.id, f.spaceId));
    expect(untouched).toMatchObject({ timezone: "Asia/Ho_Chi_Minh", pendingTimezone: "Asia/Tokyo" });

    const renamed = await updateSpace(run(), f.admin, f.spaceId, { name: "Xóm đổi tên" });
    expect(renamed.timezone).toBe("Asia/Tokyo");
    const [saved] = await deps.db.select().from(spaces).where(eq(spaces.id, f.spaceId));
    expect(saved).toMatchObject({
      name: "Xóm đổi tên",
      timezone: "Asia/Tokyo",
      pendingTimezone: null,
      timezoneEffectiveAt: null,
    });
    expect(saved?.timezoneChangedAt?.toISOString()).toBe(new Date("2026-12-08T10:00:00+07:00").toISOString());
  });

  test("concurrent changes on one day: exactly one succeeds", async () => {
    clock.set(new Date("2026-12-08T10:00:00+07:00"));
    const f = await fixture();
    const results = await Promise.all(
      ["Asia/Tokyo", "Europe/Paris", "America/New_York"].map((timezone) =>
        codeOf(updateSpace(run(), f.owner, f.spaceId, { timezone })),
      ),
    );
    expect(results.filter((code) => code === "no error")).toHaveLength(1);
    expect(results.filter((code) => code === "quota_exceeded")).toHaveLength(2);
  });
});
