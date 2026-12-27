import { describe, expect, test } from "bun:test";
import { endpointById } from "@xom/protocol";
import type { BusEvent } from "@xom/protocol/bus";
import { eq, sql } from "drizzle-orm";
import {
  createComment,
  createPost,
  createReport,
  getFile,
  getPost,
  listMembers,
  listSpaceFiles,
  listSpaceReports,
  resolveReport,
  searchDocuments,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock, codeOf } = useServices("reports");
const { chatMessages, files, reports, spaceMembers, spaces } = schema;
const query = (value: unknown = {}) => endpointById("listSpaceReports").query.parse(value);
const fileQuery = endpointById("listSpaceFiles").query.parse({});

async function fixture() {
  const owner = await makeUser(deps.db, "owner");
  const spaceId = await makeSpace(deps.db, owner);
  await deps.db.update(spaces).set({ visibility: "private" }).where(eq(spaces.id, spaceId));
  const add = async (role: "admin" | "member" | "guest") => {
    const userId = await makeUser(deps.db, role);
    await deps.db.insert(spaceMembers).values({ spaceId, userId, role });
    return userId;
  };
  return {
    owner,
    spaceId,
    admin: await add("admin"),
    member: await add("member"),
    guest: await add("guest"),
    second: await add("member"),
    third: await add("member"),
    outsider: await makeUser(deps.db, "outsider"),
  };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

async function addFile(f: Fixture) {
  const id = deps.ids.uuid();
  await deps.db.insert(files).values({
    id,
    spaceId: f.spaceId,
    name: "Báo cáo.pdf",
    mime: "application/pdf",
    sizeBytes: 10,
    objectKey: `spaces/${f.spaceId}/files/${id}`,
    uploadedBy: f.member,
    completedAt: clock.now(),
  });
  return id;
}

async function addMessage(f: Fixture, values: Partial<typeof chatMessages.$inferInsert> = {}) {
  const id = deps.ids.uuid();
  await deps.db.insert(chatMessages).values({
    id,
    channel: "space",
    spaceId: f.spaceId,
    authorId: f.member,
    body: "Tin quấy rối",
    ...values,
  });
  return id;
}

const reportFile = (userId: string, targetId: string) =>
  createReport(deps, userId, { targetKind: "file", targetId, reason: "spam" });
const hiddenAtOf = async (fileId: string) =>
  (await deps.db.select().from(files).where(eq(files.id, fileId)))[0]?.hiddenAt ?? null;
const openOf = (f: Fixture) => listSpaceReports(deps, f.owner, f.spaceId, query({ state: "open" }));

describe("createReport (F-ADM-05)", () => {
  test("anyone who can view the content reports it once, into the queue of its xóm", async () => {
    const f = await fixture();
    const post = await createPost(deps, f.member, { text: "Bài spam", spaceId: f.spaceId, photoKeys: [] });
    const comment = await createComment(deps, f.member, {
      targetKind: "post",
      targetId: post.postId,
      text: "Bình luận xấu",
    });
    const targets = [
      { targetKind: "post", targetId: post.postId },
      { targetKind: "comment", targetId: comment.commentId },
      { targetKind: "file", targetId: await addFile(f) },
      { targetKind: "chat_message", targetId: await addMessage(f) },
    ] as const;
    for (const target of targets) {
      const created = await createReport(deps, f.guest, {
        ...target,
        reason: "harassment",
        note: "Xem giúp",
      });
      expect(created).toMatchObject({
        ...target,
        spaceId: f.spaceId,
        state: "open",
        note: "Xem giúp",
        reporter: { userId: f.guest },
        targetPreview: { author: { userId: f.member } },
      });
      expect(await codeOf(createReport(deps, f.guest, { ...target, reason: "spam" }))).toBe("conflict");
      expect(await codeOf(createReport(deps, f.outsider, { ...target, reason: "spam" }))).toBe("not_found");
    }
    expect((await openOf(f)).items).toHaveLength(targets.length);
  });

  test("a direct message, a person and a xóm go to the system queue, not to a xóm", async () => {
    const f = await fixture();
    const [dmUserLow, dmUserHigh] = [f.member, f.guest].sort() as [string, string];
    const dm = await addMessage(f, { channel: "dm", spaceId: null, dmUserLow, dmUserHigh });
    const report = (userId: string, targetKind: "chat_message" | "user" | "space", targetId: string) =>
      createReport(deps, userId, { targetKind, targetId, reason: "other" });
    expect((await report(f.guest, "chat_message", dm)).spaceId).toBeNull();
    expect(await codeOf(report(f.owner, "chat_message", dm))).toBe("not_found");
    expect((await report(f.guest, "user", f.member)).spaceId).toBeNull();
    expect(await codeOf(report(f.guest, "user", deps.ids.uuid()))).toBe("not_found");
    expect((await report(f.guest, "space", f.spaceId)).spaceId).toBeNull();
    expect(await codeOf(report(f.outsider, "space", f.spaceId))).toBe("not_found");
    expect((await openOf(f)).items).toHaveLength(0);
  });

  test("the contract allows 10 reports per hour for one user", () => {
    expect(endpointById("createReport").rateLimit).toEqual([{ limit: 10, window: "hour", scope: "user" }]);
  });
});

describe("hiding a reported file (F-FIL-05)", () => {
  test("three people hide it for everyone but owner and admin", async () => {
    const f = await fixture();
    const fileId = await addFile(f);
    await Promise.all([reportFile(f.guest, fileId), reportFile(f.second, fileId)]);
    expect(await hiddenAtOf(fileId)).toBeNull();
    expect((await getFile(deps, f.guest, fileId)).hiddenAt).toBeNull();
    await reportFile(f.third, fileId);
    expect(await hiddenAtOf(fileId)).not.toBeNull();
    for (const userId of [f.guest, f.member]) {
      expect(await codeOf(getFile(deps, userId, fileId))).toBe("not_found");
      expect((await listSpaceFiles(deps, userId, f.spaceId, fileQuery)).items).toHaveLength(0);
      expect(await searchDocuments(deps, userId, f.spaceId, {})).toHaveLength(0);
    }
    for (const userId of [f.owner, f.admin]) {
      expect((await getFile(deps, userId, fileId)).hiddenAt).not.toBeNull();
      expect((await listSpaceFiles(deps, userId, f.spaceId, fileQuery)).items).toHaveLength(1);
    }
  });

  test("a report from an admin hides it at once, and dismissing shows it again", async () => {
    const f = await fixture();
    const fileId = await addFile(f);
    await reportFile(f.guest, fileId);
    const { reportId } = await reportFile(f.admin, fileId);
    expect(await hiddenAtOf(fileId)).not.toBeNull();
    const dismissed = await resolveReport(deps, f.owner, reportId, {
      state: "dismissed",
      removeTarget: false,
    });
    expect(dismissed.state).toBe("dismissed");
    expect(dismissed.resolvedAt).not.toBeNull();
    expect((await getFile(deps, f.guest, fileId)).hiddenAt).toBeNull();
    expect((await openOf(f)).items).toHaveLength(0);
    await reportFile(f.second, fileId);
    expect(await hiddenAtOf(fileId)).toBeNull();
  });
});

describe("resolveReport", () => {
  test("removing content uses its own use case and closes every open report of it", async () => {
    const f = await fixture();
    const events: BusEvent[] = [];
    const run = {
      ...deps,
      eventBus: {
        subscribe: deps.eventBus.subscribe.bind(deps.eventBus),
        publish: async (event: BusEvent) => void events.push(event),
      },
    };
    const targetId = await addMessage(f);
    const report = (userId: string) =>
      createReport(deps, userId, { targetKind: "chat_message", targetId, reason: "harassment" });
    const first = await report(f.guest);
    await report(f.second);
    const decision = { state: "resolved", removeTarget: true } as const;
    expect(await resolveReport(run, f.admin, first.reportId, decision)).toMatchObject({
      state: "resolved",
      targetPreview: null,
    });
    expect(events.map((event) => event.type)).toEqual(["chat.removed"]);
    const [message] = await deps.db.select().from(chatMessages).where(eq(chatMessages.id, targetId));
    expect(message?.deletedAt).not.toBeNull();
    expect((await openOf(f)).items).toHaveLength(0);

    expect((await resolveReport(run, f.owner, first.reportId, decision)).state).toBe("resolved");
    expect(events).toHaveLength(1);
    expect(
      await codeOf(resolveReport(run, f.owner, first.reportId, { state: "dismissed", removeTarget: false })),
    ).toBe("conflict");
  });

  test("a post is removed, and content that is already gone still closes the report", async () => {
    const f = await fixture();
    const post = await createPost(deps, f.member, { text: "Bài spam", spaceId: f.spaceId, photoKeys: [] });
    const { reportId } = await createReport(deps, f.guest, {
      targetKind: "post",
      targetId: post.postId,
      reason: "spam",
    });
    const decision = { state: "resolved", removeTarget: true } as const;
    expect((await resolveReport(deps, f.owner, reportId, decision)).state).toBe("resolved");
    expect(await codeOf(getPost(deps, f.member, post.postId))).toBe("not_found");

    const targetId = await addMessage(f);
    const late = await createReport(deps, f.guest, { targetKind: "chat_message", targetId, reason: "spam" });
    await deps.db.update(chatMessages).set({ deletedAt: clock.now() }).where(eq(chatMessages.id, targetId));
    expect((await resolveReport(deps, f.owner, late.reportId, decision)).state).toBe("resolved");
  });

  test("removal waits for a decision in progress and keeps the content when that one dismissed it", async () => {
    const f = await fixture();
    const events: BusEvent[] = [];
    const eventBus = {
      subscribe: deps.eventBus.subscribe.bind(deps.eventBus),
      publish: async (event: BusEvent) => void events.push(event),
    };
    const targetId = await addMessage(f);
    const { reportId } = await createReport(deps, f.guest, {
      targetKind: "chat_message",
      targetId,
      reason: "spam",
    });
    const deletedAt = async () =>
      (await deps.db.select().from(chatMessages).where(eq(chatMessages.id, targetId)))[0]?.deletedAt;
    const locked = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const dismissal = deps.db.transaction(async (tx) => {
      await tx.select().from(reports).where(eq(reports.id, reportId)).for("update");
      locked.resolve();
      await release.promise;
      await tx
        .update(reports)
        .set({ state: "dismissed", resolvedBy: f.owner, resolvedAt: clock.now() })
        .where(eq(reports.id, reportId));
    });
    await locked.promise;
    const removal = codeOf(
      resolveReport({ ...deps, eventBus }, f.admin, reportId, { state: "resolved", removeTarget: true }),
    );
    await Bun.sleep(300);
    expect(await deletedAt()).toBeNull();
    release.resolve();
    await dismissal;
    expect(await removal).toBe("conflict");
    expect(await deletedAt()).toBeNull();
    expect(events).toHaveLength(0);
  });

  test("two people deciding at once on reports of the same content leave one consistent result", async () => {
    const f = await fixture();
    for (let round = 0; round < 5; round++) {
      const targetId = await addMessage(f);
      const report = (userId: string) =>
        createReport(deps, userId, { targetKind: "chat_message", targetId, reason: "spam" });
      const first = await report(f.guest);
      const second = await report(f.second);
      const [dismissing, removing] = await Promise.all([
        codeOf(resolveReport(deps, f.owner, first.reportId, { state: "dismissed", removeTarget: false })),
        codeOf(resolveReport(deps, f.admin, second.reportId, { state: "resolved", removeTarget: true })),
      ]);
      expect([dismissing, removing].sort()).toEqual(["conflict", "no error"]);
      const [message] = await deps.db.select().from(chatMessages).where(eq(chatMessages.id, targetId));
      const rows = await deps.db.select().from(reports).where(eq(reports.targetId, targetId));
      const removed = removing === "no error";
      expect(message?.deletedAt != null).toBe(removed);
      expect(rows.map((row) => row.state)).toEqual(
        removed ? ["resolved", "resolved"] : ["dismissed", "dismissed"],
      );
    }
  });

  test("only owner and admin of the xóm that holds the content decide", async () => {
    const f = await fixture();
    const other = await fixture();
    const { reportId } = await reportFile(f.guest, await addFile(f));
    const dismiss = { state: "dismissed", removeTarget: false } as const;
    for (const userId of [f.guest, f.member])
      expect(await codeOf(resolveReport(deps, userId, reportId, dismiss))).toBe("forbidden");
    for (const userId of [f.outsider, other.owner])
      expect(await codeOf(resolveReport(deps, userId, reportId, dismiss))).toBe("not_found");
    expect(
      await codeOf(resolveReport(deps, f.owner, reportId, { state: "dismissed", removeTarget: true })),
    ).toBe("validation_failed");
    const system = await createReport(deps, f.guest, {
      targetKind: "user",
      targetId: f.member,
      reason: "spam",
    });
    expect(await codeOf(resolveReport(deps, f.owner, system.reportId, dismiss))).toBe("not_found");
  });
});

describe("listSpaceReports", () => {
  async function addReport(
    f: Fixture,
    reporterId: string,
    values: Partial<typeof reports.$inferInsert> = {},
  ) {
    const id = deps.ids.uuid();
    await deps.db.insert(reports).values({
      id,
      reporterId,
      targetKind: "space",
      targetId: f.spaceId,
      spaceId: f.spaceId,
      reason: "spam",
      ...values,
    });
    return id;
  }

  test("only owner and admin see the queue of their own xóm", async () => {
    const f = await fixture();
    const other = await fixture();
    const id = await addReport(f, f.member);
    await addReport(f, f.guest, { state: "dismissed", resolvedAt: new Date() });
    await addReport(other, other.member);
    for (const actor of [f.owner, f.admin]) {
      const open = await listSpaceReports(deps, actor, f.spaceId, query({ state: "open" }));
      expect(open.items.map((report) => report.reportId)).toEqual([id]);
      expect(open.nextCursor).toBeNull();
      expect((await listSpaceReports(deps, actor, f.spaceId, query())).items).toHaveLength(2);
    }
    for (const actor of [f.member, f.guest])
      expect(await codeOf(listSpaceReports(deps, actor, f.spaceId, query()))).toBe("forbidden");
    expect(await codeOf(listSpaceReports(deps, f.outsider, f.spaceId, query()))).toBe("not_found");
    await deps.db.update(spaces).set({ visibility: "public" }).where(eq(spaces.id, f.spaceId));
    expect(await codeOf(listSpaceReports(deps, f.outsider, f.spaceId, query()))).toBe("forbidden");
  });

  test("the cursor keeps microseconds and rejects tampering or the cursor of another list", async () => {
    const f = await fixture();
    const older = await addReport(f, f.member, {
      createdAt: sql`'2026-10-20T00:00:00.000001Z'::timestamptz` as never,
    });
    const newer = await addReport(f, f.guest, {
      createdAt: sql`'2026-10-20T00:00:00.000002Z'::timestamptz` as never,
    });
    const list = (cursor?: string | null) =>
      listSpaceReports(deps, f.owner, f.spaceId, query({ limit: 1, ...(cursor && { cursor }) }));
    const first = await list();
    expect(first.items.map((report) => report.reportId)).toEqual([newer]);
    const next = await list(first.nextCursor);
    expect(next.items.map((report) => report.reportId)).toEqual([older]);
    expect(next.nextCursor).toBeNull();
    const members = await listMembers(deps, f.owner, f.spaceId, { limit: 1 });
    for (const cursor of [`${first.nextCursor}x`, members.nextCursor])
      expect(await codeOf(list(cursor))).toBe("validation_failed");
  });
});
