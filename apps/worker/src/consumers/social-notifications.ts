import { notifyFollowed, notifyThanksReceived } from "@xom/services";
import { defineConsumer } from "#src/consumer.ts";

export const socialNotificationsConsumer = defineConsumer({
  name: "social-notifications",
  types: ["follow.created", "thanks.sent"],
  handle: async (event, deps) => {
    if (event.type === "follow.created") {
      await notifyFollowed(deps, event);
      return;
    }
    if (event.type === "thanks.sent") await notifyThanksReceived(deps, event);
  },
});
