import { notifyFocusCheck } from "@xom/services";
import { defineConsumer } from "#src/consumer.ts";

export const focusCheckNotifier = defineConsumer({
  name: "focus-check-notifier",
  types: ["focus.check_requested"],
  handle: (event, deps) => notifyFocusCheck(deps, event),
});
