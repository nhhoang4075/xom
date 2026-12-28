import { describe, expect, test } from "bun:test";
import { meetupOccurrenceId, noteDocName } from "@xom/core/rules";
import { eq } from "drizzle-orm";
import {
  authenticateCollabConnection,
  cancelMeetup,
  cancelMeetupOccurrence,
  createMeetup,
  createSpace,
  findCollabDoc,
  getMeetup,
  issueAccessToken,
  listMeetups,
  loadCollabDocState,
  saveCollabDocState,
  updateMeetup,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { collabRewardUpdates, spaceMembers, spaces, zones } = schema;
const { deps, clock, signUp, codeOf } = useServices("meetup_minutes");

const MIN_MS = 60_000;
const HOUR_MS = 60 * MIN_MS;
const DAY_MS = 24 * HOUR_MS;

async function setup() {
  const owner = (await signUp("owner")).user.id;
  const { spaceId } = await createSpace(deps, owner, {
    name: "Xóm biên bản",
    templateKey: "team_office",
    visibility: "private",
    description: "",
  });
  const zoneRows = await deps.db.select().from(zones).where(eq(zones.spaceId, spaceId));
  const zoneId = zoneRows.find((zone) => zone.zoneKey === "meeting-b")!.id;
  const join = async (role: "admin" | "member" | "guest") => {
    const userId = (await signUp(role)).user.id;
    await deps.db.insert(spaceMembers).values({ spaceId, userId, role });
    return userId;
  };
  const create = (overrides: Partial<Parameters<typeof createMeetup>[3]> = {}) => {
    const start = clock.now().getTime() + 10 * MIN_MS;
    return createMeetup(deps, owner, spaceId, {
      title: "Họp nhóm",
      description: "",
      kind: "meeting",
      visibility: "members",
      zoneId: null,
      reserveZone: false,
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(start + HOUR_MS).toISOString(),
      rrule: null,
      autoRhythm: null,
      createNotes: true,
      inviteeIds: [],
      ...overrides,
    });
  };
  const open = async (userId: string, noteId: string, space = spaceId) =>
    authenticateCollabConnection(deps, {
      token: (await issueAccessToken(deps, userId)).accessToken,
      documentName: noteDocName(space, noteId),
    });
  const write = (noteId: string) =>
    saveCollabDocState(deps, {
      name: noteDocName(spaceId, noteId),
      state: new Uint8Array([7]),
      textPreview: "Đã chốt lịch",
      contributions: [],
    });
  return { owner, spaceId, zoneId, join, create, open, write };
}

describe("minutes of a one-off event (F-COL-03)", () => {
  test("the note opens at the start, not before, and stays with the event after it ends", async () => {
    const s = await setup();
    const member = await s.join("member");
    const created = await s.create({ zoneId: s.zoneId });
    const noteId = meetupOccurrenceId(created.meetupId, created.occurrence);
    expect(created).toMatchObject({ createNotes: true, notesCollabDocId: null });
    clock.advance(10 * MIN_MS - 1);
    expect((await getMeetup(deps, member, created.meetupId)).notesCollabDocId).toBeNull();
    expect(await codeOf(s.open(member, noteId))).toBe("not_found");

    clock.advance(1);
    expect((await getMeetup(deps, member, created.meetupId)).notesCollabDocId).toBe(noteId);
    expect((await s.open(member, noteId)).access).toBe("edit");
    expect((await s.open(await s.join("guest"), noteId)).access).toBe("view");
    expect(await findCollabDoc(deps, noteDocName(s.spaceId, noteId))).toMatchObject({
      meetupId: created.meetupId,
      zoneId: s.zoneId,
    });

    await s.write(noteId);
    clock.advance(3 * HOUR_MS);
    expect((await getMeetup(deps, member, created.meetupId)).notesCollabDocId).toBe(noteId);
    expect([...((await loadCollabDocState(deps, noteDocName(s.spaceId, noteId))) ?? [])]).toEqual([7]);
  });

  test("an event without the option has no note", async () => {
    const s = await setup();
    const created = await s.create({ createNotes: false });
    clock.advance(20 * MIN_MS);
    expect(await getMeetup(deps, s.owner, created.meetupId)).toMatchObject({
      createNotes: false,
      notesCollabDocId: null,
    });
    expect(await codeOf(s.open(s.owner, meetupOccurrenceId(created.meetupId, created.occurrence)))).toBe(
      "not_found",
    );
  });

  test("the host can turn it on while the event is live; turning it off keeps written minutes only", async () => {
    const s = await setup();
    const { meetupId, occurrence } = await s.create({ createNotes: false });
    const noteId = meetupOccurrenceId(meetupId, occurrence);
    clock.advance(20 * MIN_MS);
    expect((await updateMeetup(deps, s.owner, meetupId, { createNotes: true })).notesCollabDocId).toBe(
      noteId,
    );
    expect((await updateMeetup(deps, s.owner, meetupId, { createNotes: false })).notesCollabDocId).toBeNull();
    await updateMeetup(deps, s.owner, meetupId, { createNotes: true });
    await s.write(noteId);
    expect((await updateMeetup(deps, s.owner, meetupId, { createNotes: false })).notesCollabDocId).toBe(
      noteId,
    );
    expect((await updateMeetup(deps, s.owner, meetupId, { title: "Tên mới" })).createNotes).toBe(false);
  });

  test("cancelling before the start leaves no note; cancelling a live event keeps what was written", async () => {
    const s = await setup();
    const early = await s.create();
    await cancelMeetup(deps, s.owner, early.meetupId);
    const live = await s.create();
    const noteId = meetupOccurrenceId(live.meetupId, live.occurrence);
    clock.advance(20 * MIN_MS);
    await s.write(noteId);
    await cancelMeetup(deps, s.owner, live.meetupId);
    expect((await getMeetup(deps, s.owner, early.meetupId)).notesCollabDocId).toBeNull();
    expect((await getMeetup(deps, s.owner, live.meetupId)).notesCollabDocId).toBe(noteId);
  });
});

describe("minutes of a repeating event", () => {
  test("each occurrence has its own note, opened when that occurrence starts", async () => {
    const s = await setup();
    const { meetupId, occurrence: first } = await s.create({ rrule: "FREQ=DAILY;COUNT=3" });
    clock.advance(DAY_MS + 20 * MIN_MS);
    const now = clock.now().getTime();
    const { items } = await listMeetups(deps, s.owner, s.spaceId, {
      from: new Date(now - 3 * DAY_MS).toISOString(),
      to: new Date(now + 3 * DAY_MS).toISOString(),
    });
    const [one, two, three] = items;
    expect(items).toHaveLength(3);
    expect(one!.notesCollabDocId).toBe(meetupOccurrenceId(meetupId, first));
    expect(two!.notesCollabDocId).toBe(meetupOccurrenceId(meetupId, two!.occurrence));
    expect(two!.notesCollabDocId).not.toBe(one!.notesCollabDocId);
    expect(three!.notesCollabDocId).toBeNull();

    await s.write(one!.notesCollabDocId!);
    expect(await loadCollabDocState(deps, noteDocName(s.spaceId, two!.notesCollabDocId!))).toBeNull();
    expect(await codeOf(s.open(s.owner, meetupOccurrenceId(meetupId, three!.occurrence)))).toBe("not_found");
    expect(await codeOf(s.open(s.owner, meetupOccurrenceId(meetupId, "2030-01-01")))).toBe("not_found");
  });

  test("editing the whole series changes only the occurrences that have not started", async () => {
    const s = await setup();
    const { meetupId } = await s.create({ rrule: "FREQ=DAILY;COUNT=4", createNotes: false });
    const notes = async () => {
      const now = clock.now().getTime();
      const { items } = await listMeetups(deps, s.owner, s.spaceId, {
        from: new Date(now - 6 * DAY_MS).toISOString(),
        to: new Date(now + 6 * DAY_MS).toISOString(),
      });
      return items.map((item) => [item.createNotes, item.notesCollabDocId !== null]);
    };
    clock.advance(20 * MIN_MS);
    await updateMeetup(deps, s.owner, meetupId, { createNotes: true });
    clock.advance(DAY_MS);
    expect(await notes()).toEqual([
      [false, false],
      [true, true],
      [true, false],
      [true, false],
    ]);
    await updateMeetup(deps, s.owner, meetupId, { createNotes: false });
    clock.advance(DAY_MS);
    expect(await notes()).toEqual([
      [false, false],
      [true, true],
      [false, false],
      [false, false],
    ]);
  });

  test("a cancelled occurrence opens no note", async () => {
    const s = await setup();
    const { meetupId, occurrence } = await s.create({ rrule: "FREQ=DAILY;COUNT=2" });
    await cancelMeetupOccurrence(deps, s.owner, meetupId, occurrence);
    clock.advance(20 * MIN_MS);
    expect((await getMeetup(deps, s.owner, meetupId, occurrence)).notesCollabDocId).toBeNull();
  });
});

describe("who opens the minutes", () => {
  test("of an invited event: the host, invitees, Owner and Admin; other members get not_found", async () => {
    const s = await setup();
    const [host, invitee, admin, other, guest] = [
      await s.join("member"),
      await s.join("member"),
      await s.join("admin"),
      await s.join("member"),
      await s.join("guest"),
    ];
    const start = clock.now().getTime() + 10 * MIN_MS;
    const created = await createMeetup(deps, host, s.spaceId, {
      title: "Họp kín",
      description: "",
      kind: "meeting",
      visibility: "invited",
      zoneId: null,
      reserveZone: false,
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(start + HOUR_MS).toISOString(),
      rrule: null,
      autoRhythm: null,
      createNotes: true,
      inviteeIds: [invitee, guest],
    });
    clock.advance(10 * MIN_MS);
    const noteId = meetupOccurrenceId(created.meetupId, created.occurrence);
    for (const userId of [host, invitee, admin, s.owner])
      expect((await s.open(userId, noteId)).access).toBe("edit");
    expect((await s.open(guest, noteId)).access).toBe("view");
    expect(await codeOf(s.open(other, noteId))).toBe("not_found");
  });

  test("never through another xóm, by a stranger, or once the xóm is deleted", async () => {
    const s = await setup();
    const elsewhere = await setup();
    const created = await s.create();
    const noteId = meetupOccurrenceId(created.meetupId, created.occurrence);
    clock.advance(10 * MIN_MS);
    expect(await codeOf(s.open(elsewhere.owner, noteId, elsewhere.spaceId))).toBe("not_found");
    expect(await codeOf(s.open(elsewhere.owner, noteId))).toBe("forbidden");
    await deps.db.update(spaces).set({ deletedAt: clock.now() }).where(eq(spaces.id, s.spaceId));
    expect(await codeOf(s.open(s.owner, noteId))).toBe("not_found");
  });

  test("edits count as contributions in the room of the event", async () => {
    const s = await setup();
    const created = await s.create({ zoneId: s.zoneId });
    clock.advance(10 * MIN_MS);
    const name = noteDocName(s.spaceId, meetupOccurrenceId(created.meetupId, created.occurrence));
    await saveCollabDocState(deps, {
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
    const rows = await deps.db
      .select({ zoneId: collabRewardUpdates.zoneId })
      .from(collabRewardUpdates)
      .where(eq(collabRewardUpdates.collabDocName, name));
    expect(rows).toEqual([{ zoneId: s.zoneId }]);
  });
});
