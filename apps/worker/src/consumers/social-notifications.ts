import {
  notifyFollowed,
  notifyMeetupCommented,
  notifyMeetupInvited,
  notifyPostCommented,
  notifyPostReacted,
  notifyThanksReceived,
} from "@xom/services";
import { defineConsumer } from "#src/consumer.ts";

export const socialNotificationsConsumer = defineConsumer({
  name: "social-notifications",
  types: [
    "follow.created",
    "thanks.sent",
    "meetup.created",
    "meetup.updated",
    "comment.created",
    "reaction.added",
  ],
  handle: async (event, deps) => {
    if (event.type === "follow.created") await notifyFollowed(deps, event);
    else if (event.type === "thanks.sent") await notifyThanksReceived(deps, event);
    else if (event.type === "comment.created") {
      await notifyMeetupCommented(deps, event);
      await notifyPostCommented(deps, event);
    } else if (event.type === "reaction.added") await notifyPostReacted(deps, event);
    else if (event.type === "meetup.created" || event.type === "meetup.updated")
      await notifyMeetupInvited(deps, event);
  },
});
