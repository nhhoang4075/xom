import { describe, expect, test } from "bun:test";
import { boardDocName, meetupOccurrenceId, noteDocName } from "@xom/core/rules";
import type { RecapSource } from "@xom/protocol";
import { and, eq } from "drizzle-orm";
import {
  AppError,
  cancelMeetup,
  createMeetup,
  createPost,
  createSpace,
  deletePost,
  getPost,
  getRecapDraft,
  getUserSettings,
  listMyRecapDrafts,
  listSpacePosts,
  listUserPosts,
  saveCollabDocState,
  updatePost,
  updateUserSettings,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { boardPages, files, focusSessions, gatheringMembers, gatherings, items, spaceItems, spaceMembers } =
  schema;
const { zones, zoneVisits } = schema;
const { deps, clock, signUp, codeOf } = useServices("social_recaps");

const MIN_MS = 60_000;
const DAY_MS = 24 * 60 * MIN_MS;

async function setup(visibility: "private" | "public" = "private") {
  const start = clock.now().getTime();
  const at = (minutes: number) => new Date(start + minutes * MIN_MS);
  const moveTo = (minutes: number) => clock.advance(at(minutes).getTime() - clock.now().getTime());
  const owner = (await signUp("owner")).user.id;
  const { spaceId } = await createSpace(deps, owner, {
    name: "Xóm tóm tắt",
    templateKey: "team_office",
    visibility,
    description: "",
  });
  const spaceZones = await deps.db.select().from(zones).where(eq(zones.spaceId, spaceId));
  const zone = spaceZones.find(({ zoneKey }) => zoneKey === "meeting-a")!;
  const join = async (role: "admin" | "member" | "guest" = "member") => {
    const userId = (await signUp(role)).user.id;
    await deps.db.insert(spaceMembers).values({ spaceId, userId, role });
    return userId;
  };
  const visit = (userId: string, from: number, to: number, open = false) =>
    deps.db.insert(zoneVisits).values({
      spaceId,
      zoneId: zone.id,
      userId,
      enteredAt: at(from),
      lastSeenAt: at(to),
      leftAt: open ? null : at(to),
    });
  const gather = async (userIds: string[], from = 0, to = 70): Promise<RecapSource> => {
    const id = deps.ids.uuid();
    await deps.db
      .insert(gatherings)
      .values({ id, spaceId, zoneId: zone.id, startedAt: at(from), endedAt: at(to), peakMembers: 3 });
    await deps.db
      .insert(gatheringMembers)
      .values(userIds.map((userId) => ({ gatheringId: id, userId, joinedAt: at(from), leftAt: at(to) })));
    return { kind: "gathering", id };
  };
  const focus = async (userId: string, minutes: number): Promise<RecapSource> => {
    const id = deps.ids.uuid();
    await deps.db.insert(focusSessions).values({
      id,
      userId,
      spaceId,
      zoneId: zone.id,
      startedAt: at(0),
      endedAt: at(minutes),
      endReason: "stopped",
      focusedSeconds: minutes * 60,
    });
    return { kind: "focus_session", id };
  };
  const event = async (overrides: Partial<Parameters<typeof createMeetup>[3]> = {}) => {
    const meetup = await createMeetup(deps, owner, spaceId, {
      title: "Workshop Git",
      description: "",
      kind: "meeting",
      visibility: "members",
      zoneId: zone.id,
      reserveZone: true,
      startsAt: at(10).toISOString(),
      endsAt: at(70).toISOString(),
      rrule: null,
      autoRhythm: null,
      createNotes: false,
      inviteeIds: [],
      ...overrides,
    });
    const source: RecapSource = {
      kind: "meetup",
      id: meetupOccurrenceId(meetup.meetupId, meetup.occurrence),
    };
    return { meetup, source };
  };
  const recap = (userId: string, source: RecapSource, spaceOf?: string) =>
    createPost(deps, userId, { text: "Buổi học vui", photoKeys: [], recapSource: source, spaceId: spaceOf });
  return { owner, spaceId, zone, at, moveTo, join, visit, gather, focus, event, recap };
}

async function hideFromRecaps(userId: string, appearInRecaps = false) {
  const { revision } = await getUserSettings(deps, userId);
  await updateUserSettings(deps, userId, { revision, privacy: { appearInRecaps } });
}

const names = (people: { userId: string }[]) => people.map(({ userId }) => userId).sort();

describe("recap drafts (F-SOC-05)", () => {
  test("a gathering gives its members a draft with people, room and length", async () => {
    const s = await setup();
    const [a, b] = [await s.join(), await s.join()];
    const source = await s.gather([s.owner, a, b]);
    s.moveTo(73);
    const draft = await getRecapDraft(deps, a, source);
    expect(draft).toMatchObject({
      source,
      spaceId: s.spaceId,
      title: `Tụ họp ở ${s.zone.name}`,
      zoneName: s.zone.name,
      startedAt: s.at(0).toISOString(),
      endedAt: s.at(70).toISOString(),
      noteId: null,
      boardPageIds: [],
      files: [],
      suggestedText: `Tụ họp ở ${s.zone.name}\n1 giờ 10 phút · 3 người · ${s.zone.name}`,
      postedPostId: null,
    });
    expect(names(draft.participants)).toEqual([s.owner, a, b].sort());
  });

  test("an event gives its attendees a draft as soon as it ends, not before", async () => {
    const s = await setup();
    const [stayed, brief, away] = [await s.join(), await s.join(), await s.join()];
    const { source } = await s.event();
    await s.visit(stayed, 10, 69.5, true);
    await s.visit(brief, 10, 15);
    s.moveTo(69);
    expect(await codeOf(getRecapDraft(deps, stayed, source))).toBe("not_found");
    s.moveTo(70);
    const draft = await getRecapDraft(deps, stayed, source);
    expect(draft).toMatchObject({ title: "Workshop Git", zoneName: s.zone.name });
    expect(names(draft.participants)).toEqual([stayed]);
    for (const userId of [brief, away, s.owner])
      expect(await codeOf(getRecapDraft(deps, userId, source))).toBe("not_found");
  });

  test("each occurrence of a repeating event has its own draft", async () => {
    const s = await setup();
    const { source } = await s.event({ rrule: "FREQ=DAILY;COUNT=2" });
    await s.visit(s.owner, 10, 70);
    await s.visit(s.owner, 24 * 60 + 10, 24 * 60 + 70);
    s.moveTo(24 * 60 + 75);
    const { items: drafts } = await listMyRecapDrafts(deps, s.owner, { limit: 20 });
    expect(drafts.map((draft) => draft.startedAt)).toEqual([
      s.at(24 * 60 + 10).toISOString(),
      s.at(10).toISOString(),
    ]);
    expect(drafts[1]?.source).toEqual(source);
    await s.recap(s.owner, source);
    expect((await listMyRecapDrafts(deps, s.owner, { limit: 20 })).items).toHaveLength(1);
  });

  test("a cancelled event or one without a reserved room gives no draft", async () => {
    const s = await setup();
    const { meetup, source } = await s.event();
    const open = await s.event({ reserveZone: false });
    await s.visit(s.owner, 10, 70);
    s.moveTo(30);
    await cancelMeetup(deps, s.owner, meetup.meetupId);
    s.moveTo(75);
    expect(await codeOf(getRecapDraft(deps, s.owner, source))).toBe("not_found");
    expect(await codeOf(getRecapDraft(deps, s.owner, open.source))).toBe("not_found");
    expect((await listMyRecapDrafts(deps, s.owner, { limit: 20 })).items).toEqual([]);
  });

  test("a focus session gives its owner a draft from 60 minutes", async () => {
    const s = await setup();
    const other = await s.join();
    const long = await s.focus(s.owner, 60);
    const short = await s.focus(other, 59);
    s.moveTo(61);
    expect(await getRecapDraft(deps, s.owner, long)).toMatchObject({
      title: "Phiên tập trung",
      suggestedText: `Phiên tập trung\n1 giờ · ${s.zone.name}`,
    });
    expect(await codeOf(getRecapDraft(deps, other, long))).toBe("not_found");
    expect(await codeOf(getRecapDraft(deps, other, short))).toBe("not_found");
    expect((await listMyRecapDrafts(deps, other, { limit: 20 })).items).toEqual([]);
  });

  test("only members who were present and can see the event get the draft", async () => {
    const s = await setup();
    const [invited, walkedIn, guest, left] = [
      await s.join(),
      await s.join(),
      await s.join("guest"),
      await s.join(),
    ];
    const { source } = await s.event({ visibility: "invited", inviteeIds: [invited, guest, left] });
    for (const userId of [invited, walkedIn, guest, left]) await s.visit(userId, 10, 70);
    await deps.db.delete(spaceMembers).where(eq(spaceMembers.userId, left));
    s.moveTo(71);
    expect((await getRecapDraft(deps, invited, source)).title).toBe("Workshop Git");
    expect(await codeOf(getRecapDraft(deps, walkedIn, source))).toBe("not_found");
    expect(await codeOf(getRecapDraft(deps, guest, source))).toBe("forbidden");
    expect(await codeOf(getRecapDraft(deps, left, source))).toBe("not_found");
    for (const userId of [walkedIn, guest, left])
      expect((await listMyRecapDrafts(deps, userId, { limit: 20 })).items).toEqual([]);
  });

  test("the list pages newest first and drops drafts after 7 days", async () => {
    const s = await setup();
    const people = [s.owner, await s.join(), await s.join()];
    const first = await s.gather(people, 0, 40);
    const second = await s.gather(people, 60, 120);
    const focus = await s.focus(s.owner, 90);
    s.moveTo(125);
    const page = await listMyRecapDrafts(deps, s.owner, { limit: 2 });
    const rest = await listMyRecapDrafts(deps, s.owner, { limit: 2, cursor: page.nextCursor ?? "" });
    expect([...page.items, ...rest.items].map((draft) => draft.source)).toEqual([second, focus, first]);
    expect(rest.nextCursor).toBeNull();
    clock.advance(7 * DAY_MS);
    expect((await listMyRecapDrafts(deps, s.owner, { limit: 20 })).items).toEqual([]);
  });

  test("the draft carries what the session left: note, documents and untouched boards", async () => {
    const s = await setup();
    const members = [s.owner, await s.join(), await s.join()];
    const outsider = await s.join();
    const placed = async (fn: "note_board" | "whiteboard") => {
      const [item] = await deps.db.select().from(items).where(eq(items.function, fn)).limit(1);
      const [row] = await deps.db
        .select()
        .from(spaceItems)
        .where(and(eq(spaceItems.spaceId, s.spaceId), eq(spaceItems.itemKey, item!.itemKey)))
        .limit(1);
      await deps.db.update(spaceItems).set({ zoneId: s.zone.id }).where(eq(spaceItems.id, row!.id));
      return row!.id;
    };
    const noteId = await placed("note_board");
    const whiteboardId = await placed("whiteboard");
    const [page, other] = [deps.ids.uuid(), deps.ids.uuid()];
    await deps.db.insert(boardPages).values([
      { id: page, spaceId: s.spaceId, name: "Nháp", createdBy: s.owner },
      { id: other, spaceId: s.spaceId, name: "Khác", createdBy: s.owner },
    ]);
    const showPage = (boardPageId: string) =>
      deps.db.update(spaceItems).set({ boardPageId }).where(eq(spaceItems.id, whiteboardId));
    const edit = (name: string) =>
      saveCollabDocState(deps, {
        name,
        state: new Uint8Array([1]),
        contributions: [
          {
            busEventId: deps.ids.uuid(),
            userId: s.owner,
            updates: [{ id: deps.ids.uuid(), updatedAt: clock.now() }],
          },
        ],
      });
    const upload = (name: string, uploadedBy: string, minute: number, more = {}) =>
      deps.db.insert(files).values({
        spaceId: s.spaceId,
        name,
        objectKey: `spaces/${s.spaceId}/files/${deps.ids.uuid()}`,
        sizeBytes: 10,
        mime: "application/pdf",
        uploadedBy,
        completedAt: s.at(minute),
        createdAt: s.at(minute),
        ...more,
      });

    const source = await s.gather(members, 0, 60);
    s.moveTo(20);
    await showPage(page);
    await edit(noteDocName(s.spaceId, noteId));
    await edit(boardDocName(s.spaceId, page));
    await showPage(other);
    await edit(boardDocName(s.spaceId, other));
    await upload("de-cuong.pdf", members[1]!, 30);
    await upload("cu.pdf", members[1]!, -5);
    await upload("nguoi-khac.pdf", outsider, 30);
    await upload("tu-chat.pdf", members[1]!, 30, { source: "chat" });
    await upload("da-xoa.pdf", members[1]!, 30, { deletedAt: s.at(40) });
    s.moveTo(61);
    const draft = await getRecapDraft(deps, s.owner, source);
    expect(draft.noteId).toBe(noteId);
    expect(draft.boardPageIds.toSorted()).toEqual([page, other].toSorted());
    expect(draft.files.map((file) => file.name)).toEqual(["de-cuong.pdf"]);
    expect(draft.suggestedText).toEndWith("Tài liệu: de-cuong.pdf");

    s.moveTo(65);
    await edit(boardDocName(s.spaceId, other));
    expect((await getRecapDraft(deps, s.owner, source)).boardPageIds).toEqual([page]);
  });

  test("the note of an event is its minutes", async () => {
    const s = await setup();
    const { meetup, source } = await s.event({ createNotes: true });
    await s.visit(s.owner, 10, 70);
    s.moveTo(71);
    expect((await getRecapDraft(deps, s.owner, source)).noteId).toBe(
      meetupOccurrenceId(meetup.meetupId, meetup.occurrence),
    );
  });
});

describe("recap posts (F-SOC-05)", () => {
  test("a recap is posted for the members of its xóm and names the others", async () => {
    const s = await setup();
    const [a, b] = [await s.join(), await s.join()];
    const reader = await s.join();
    const source = await s.gather([s.owner, a, b]);
    const post = await s.recap(a, source);
    expect(post).toMatchObject({
      kind: "recap",
      recapSource: source,
      spaceId: s.spaceId,
      audience: "members",
      text: "Buổi học vui",
    });
    expect(names(post.participants)).toEqual([s.owner, b].sort());
    expect(names((await getPost(deps, reader, post.postId)).participants)).toEqual([s.owner, b].sort());
    const edited = await updatePost(deps, a, post.postId, { text: "Đã sửa" });
    expect(edited).toMatchObject({ text: "Đã sửa", recapSource: source });
    expect(names(edited.participants)).toEqual([s.owner, b].sort());
  });

  test("a text post names nobody", async () => {
    const s = await setup();
    const post = await createPost(deps, s.owner, { text: "chào", photoKeys: [], spaceId: s.spaceId });
    expect(post).toMatchObject({ kind: "text", recapSource: null, participants: [] });
  });

  test("a session has at most one recap; the others get the post that exists", async () => {
    const s = await setup();
    const [a, b] = [await s.join(), await s.join()];
    const source = await s.gather([s.owner, a, b]);
    const results = await Promise.allSettled([s.recap(a, source), s.recap(b, source)]);
    const posted = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
    const refused = results.flatMap((result) => (result.status === "rejected" ? [result.reason] : []));
    expect(posted).toHaveLength(1);
    const { postId } = posted[0]!;
    expect(refused).toHaveLength(1);
    expect(refused[0]).toBeInstanceOf(AppError);
    expect(refused[0]).toMatchObject({ code: "conflict", details: { postId } });
    const later = await s.recap(s.owner, source).catch((error: AppError) => error);
    expect(later).toMatchObject({ code: "conflict", details: { postId } });
    expect((await getRecapDraft(deps, s.owner, source)).postedPostId).toBe(postId);
    expect((await listMyRecapDrafts(deps, s.owner, { limit: 20 })).items).toEqual([]);
    expect((await listSpacePosts(deps, s.owner, s.spaceId, {})).items).toHaveLength(1);
  });

  test("deleting the recap frees the session", async () => {
    const s = await setup();
    const source = await s.gather([s.owner, await s.join(), await s.join()]);
    const post = await s.recap(s.owner, source);
    await deletePost(deps, s.owner, post.postId);
    expect((await getRecapDraft(deps, s.owner, source)).postedPostId).toBeNull();
    expect((await s.recap(s.owner, source)).postId).not.toBe(post.postId);
  });

  test("only someone who was present posts it, and only in its xóm", async () => {
    const s = await setup();
    const other = await setup();
    const absent = await s.join("admin");
    const source = await s.gather([s.owner, await s.join(), await s.join()]);
    expect(await codeOf(s.recap(absent, source))).toBe("not_found");
    expect(await codeOf(s.recap(s.owner, { kind: "gathering", id: deps.ids.uuid() }))).toBe("not_found");
    expect(await codeOf(s.recap(s.owner, { kind: "focus_session", id: source.id }))).toBe("not_found");
    expect(await codeOf(s.recap(s.owner, source, other.spaceId))).toBe("validation_failed");
    expect((await s.recap(s.owner, source, s.spaceId)).spaceId).toBe(s.spaceId);
  });

  test("a private xóm refuses a public recap", async () => {
    const s = await setup();
    const source = await s.focus(s.owner, 60);
    s.moveTo(61);
    const body = { text: "công khai", photoKeys: [], recapSource: source, audience: "public" as const };
    expect(await codeOf(createPost(deps, s.owner, body))).toBe("validation_failed");
  });

  test("the recap shows on the profiles of the people it names, to those who may read it", async () => {
    const s = await setup();
    const [a, b] = [await s.join(), await s.join()];
    const stranger = (await signUp("stranger")).user.id;
    const { postId } = await s.recap(a, await s.gather([s.owner, a, b]));
    const own = await createPost(deps, b, { text: "bài riêng", photoKeys: [], spaceId: s.spaceId });
    const onProfile = async (viewer: string | null, userId: string) =>
      (await listUserPosts(deps, viewer, userId, {})).items.map((item) => item.postId);
    expect(await onProfile(s.owner, a)).toEqual([postId]);
    expect((await onProfile(s.owner, b)).sort()).toEqual([own.postId, postId].sort());
    expect(await onProfile(stranger, b)).toEqual([]);
    expect(await onProfile(null, b)).toEqual([]);
    const first = await listUserPosts(deps, s.owner, b, { limit: 1 });
    const second = await listUserPosts(deps, s.owner, b, { limit: 1, cursor: first.nextCursor ?? "" });
    expect([first.items[0]?.postId, second.items[0]?.postId].sort()).toEqual([own.postId, postId].sort());
  });
});

describe("privacy.appearInRecaps (F-ACC-06)", () => {
  test("someone who turned it off is not named, and still sees and posts the draft", async () => {
    const s = await setup();
    const [shown, hidden] = [await s.join(), await s.join()];
    await hideFromRecaps(hidden);
    const source = await s.gather([s.owner, shown, hidden]);
    const draft = await getRecapDraft(deps, s.owner, source);
    expect(names(draft.participants)).toEqual([s.owner, shown].sort());
    expect(draft.suggestedText).toContain("2 người");
    expect(names((await getRecapDraft(deps, hidden, source)).participants)).toEqual(
      [s.owner, shown, hidden].sort(),
    );
    const post = await s.recap(s.owner, source);
    expect(names(post.participants)).toEqual([shown]);
    expect((await listUserPosts(deps, s.owner, hidden, {})).items).toEqual([]);

    const another = await s.gather([s.owner, shown, hidden]);
    expect((await s.recap(hidden, another)).author.userId).toBe(hidden);
  });

  test("turning it off later removes the name; turning it on does not add it to older recaps", async () => {
    const s = await setup();
    const [a, b] = [await s.join(), await s.join()];
    await hideFromRecaps(b);
    const { postId } = await s.recap(s.owner, await s.gather([s.owner, a, b]));
    await hideFromRecaps(a);
    await hideFromRecaps(b, true);
    expect((await getPost(deps, s.owner, postId)).participants).toEqual([]);
    expect((await listUserPosts(deps, s.owner, a, {})).items).toEqual([]);
    expect((await listUserPosts(deps, s.owner, b, {})).items).toEqual([]);
    await hideFromRecaps(a, true);
    expect(names((await getPost(deps, s.owner, postId)).participants)).toEqual([a]);
  });
});
