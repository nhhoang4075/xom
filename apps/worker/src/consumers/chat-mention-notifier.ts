import { notifyChatMentions } from "@xom/services";
import { defineConsumer } from "#src/consumer.ts";

export const chatMentionNotifier = defineConsumer({
  name: "chat-mention-notifier",
  types: ["chat.sent"],
  handle: async (event, deps) => {
    await notifyChatMentions(deps, event);
  },
});
