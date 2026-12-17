import { expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import { createSpace, listMembers, listSpaceReports } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { deps, signUp, codeOf } = useServices("reports");
const { reports, spaces, spaceMembers } = schema;

async function fixture() {
  const owner = (await signUp("owner")).user.id;
  const admin = (await signUp("admin")).user.id;
  const member = (await signUp("member")).user.id;
  const guest = (await signUp("guest")).user.id;
  const outsider = (await signUp("outsider")).user.id;
  const { spaceId } = await createSpace(deps, owner, {
    name: "Hàng chờ báo cáo",
    templateKey: "team_office",
    visibility: "private",
    description: "",
  });
  await deps.db.insert(spaceMembers).values([
    { spaceId, userId: admin, role: "admin" },
    { spaceId, userId: member, role: "member" },
    { spaceId, userId: guest, role: "guest" },
  ]);
  return { owner, admin, member, guest, outsider, spaceId };
}

test("only owner/admin see reports, with space isolation and state filtering", async () => {
  const f = await fixture();
  const other = await fixture();
  const id = deps.ids.uuid();
  await deps.db.insert(reports).values([
    {
      id,
      reporterId: f.member,
      targetKind: "space",
      targetId: f.spaceId,
      spaceId: f.spaceId,
      reason: "spam",
    },
    {
      id: deps.ids.uuid(),
      reporterId: f.guest,
      targetKind: "space",
      targetId: f.spaceId,
      spaceId: f.spaceId,
      reason: "spam",
      state: "dismissed",
      resolvedAt: new Date(),
    },
    {
      id: deps.ids.uuid(),
      reporterId: other.member,
      targetKind: "space",
      targetId: other.spaceId,
      spaceId: other.spaceId,
      reason: "spam",
    },
  ]);
  for (const actor of [f.owner, f.admin]) {
    const result = await listSpaceReports(deps, actor, f.spaceId, { state: "open", limit: 20 });
    expect(result.items.map((r) => r.reportId)).toEqual([id]);
    expect(result.items[0]?.reporter.userId).toBe(f.member);
    expect(result.nextCursor).toBeNull();
    expect((await listSpaceReports(deps, actor, f.spaceId, { limit: 20 })).items).toHaveLength(2);
  }
  for (const actor of [f.member, f.guest])
    expect(await codeOf(listSpaceReports(deps, actor, f.spaceId, { limit: 20 }))).toBe("forbidden");
  expect(await codeOf(listSpaceReports(deps, f.outsider, f.spaceId, { limit: 20 }))).toBe("not_found");
  await deps.db.update(spaces).set({ visibility: "public" }).where(eq(spaces.id, f.spaceId));
  expect(await codeOf(listSpaceReports(deps, f.outsider, f.spaceId, { limit: 20 }))).toBe("forbidden");
  await deps.db.update(spaces).set({ deletedAt: new Date() }).where(eq(spaces.id, f.spaceId));
  expect(await codeOf(listSpaceReports(deps, f.owner, f.spaceId, { limit: 20 }))).toBe("not_found");
});

test("report cursor keeps microseconds, sorts newest first and rejects tampering or another list", async () => {
  const f = await fixture();
  const older = deps.ids.uuid();
  const newer = deps.ids.uuid();
  await deps.db.insert(reports).values([
    {
      id: older,
      reporterId: f.member,
      targetKind: "space",
      targetId: f.spaceId,
      spaceId: f.spaceId,
      reason: "spam",
      createdAt: sql`'2026-10-20T00:00:00.000001Z'::timestamptz`,
    },
    {
      id: newer,
      reporterId: f.guest,
      targetKind: "space",
      targetId: f.spaceId,
      spaceId: f.spaceId,
      reason: "spam",
      createdAt: sql`'2026-10-20T00:00:00.000002Z'::timestamptz`,
    },
  ]);
  const first = await listSpaceReports(deps, f.owner, f.spaceId, { limit: 1 });
  expect(first.items.map((r) => r.reportId)).toEqual([newer]);
  const next = await listSpaceReports(deps, f.owner, f.spaceId, { limit: 1, cursor: first.nextCursor! });
  expect(next.items.map((r) => r.reportId)).toEqual([older]);
  expect(next.nextCursor).toBeNull();
  const members = await listMembers(deps, f.owner, f.spaceId, { limit: 1 });
  for (const cursor of [`${first.nextCursor}x`, members.nextCursor!])
    expect(await codeOf(listSpaceReports(deps, f.owner, f.spaceId, { limit: 1, cursor }))).toBe(
      "validation_failed",
    );
});
