import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { createComment, createMeetup, createSpace, deleteComment, listComments } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { spaceMembers } = schema;
const { deps, signUp, codeOf } = useServices("social_comments");

describe("meetup comments", () => {
  test("members can create and read comments while guests can only read them", async () => {
    const owner = (await signUp("owner")).user.id;
    const space = await createSpace(deps, owner, {
      name: "Comments space",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });
    const member = (await signUp("member")).user.id;
    const guest = (await signUp("guest")).user.id;
    await deps.db.insert(spaceMembers).values([
      { spaceId: space.spaceId, userId: member, role: "member" },
      { spaceId: space.spaceId, userId: guest, role: "guest" },
    ]);
    const startsAt = new Date(deps.clock.now().getTime() + 60 * 60_000);
    const meetup = await createMeetup(deps, owner, space.spaceId, {
      title: "Comment meetup",
      description: "",
      kind: "meeting",
      visibility: "members",
      zoneId: null,
      reserveZone: false,
      startsAt: startsAt.toISOString(),
      endsAt: new Date(startsAt.getTime() + 60 * 60_000).toISOString(),
      rrule: null,
      autoRhythm: null,
      createNotes: false,
      inviteeIds: [],
    });

    const comment = await createComment(deps, member, {
      targetKind: "meetup",
      targetId: meetup.meetupId,
      text: "I will bring the notes.",
    });
    const comments = await listComments(deps, guest, {
      targetKind: "meetup",
      targetId: meetup.meetupId,
    });
    expect(comments.items).toHaveLength(1);
    expect(comments.items[0]).toMatchObject({
      commentId: comment.commentId,
      text: "I will bring the notes.",
      targetKind: "meetup",
      targetId: meetup.meetupId,
    });
    expect(
      await codeOf(
        createComment(deps, guest, {
          targetKind: "meetup",
          targetId: meetup.meetupId,
          text: "Guest comment",
        }),
      ),
    ).toBe("forbidden");

    await deleteComment(deps, member, comment.commentId);
    expect(
      (await listComments(deps, member, { targetKind: "meetup", targetId: meetup.meetupId })).items,
    ).toEqual([]);
    expect(
      await deps.db.select().from(schema.comments).where(eq(schema.comments.id, comment.commentId)),
    ).toHaveLength(1);
  });

  test("comments cannot reveal an invited meetup to a non-invitee", async () => {
    const owner = (await signUp("private_owner")).user.id;
    const space = await createSpace(deps, owner, {
      name: "Private comments space",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });
    const member = (await signUp("private_member")).user.id;
    await deps.db.insert(spaceMembers).values({ spaceId: space.spaceId, userId: member, role: "member" });
    const startsAt = new Date(deps.clock.now().getTime() + 60 * 60_000);
    const meetup = await createMeetup(deps, owner, space.spaceId, {
      title: "Private meetup",
      description: "",
      kind: "meeting",
      visibility: "invited",
      zoneId: null,
      reserveZone: false,
      startsAt: startsAt.toISOString(),
      endsAt: new Date(startsAt.getTime() + 60 * 60_000).toISOString(),
      rrule: null,
      autoRhythm: null,
      createNotes: false,
      inviteeIds: [],
    });

    expect(
      await codeOf(listComments(deps, member, { targetKind: "meetup", targetId: meetup.meetupId })),
    ).toBe("not_found");
  });
});
