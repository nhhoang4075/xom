import { describe, expect, test } from "bun:test";
import type { BusEvent } from "@xom/protocol/bus";
import { updateUserSettings } from "#src/users/settings.ts";
import { makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps } = useServices("users_settings_events");

function capture() {
  const published: BusEvent[] = [];
  const eventBus = { ...deps.eventBus, publish: async (event: BusEvent) => void published.push(event) };
  return { published, deps: { ...deps, eventBus } };
}

describe("updateUserSettings events", () => {
  test("announces a saved showFocusing choice so live avatars can follow it", async () => {
    const userId = await makeUser(deps.db, "an");
    const bus = capture();

    await updateUserSettings(bus.deps, userId, { privacy: { showFocusing: false } });

    expect(bus.published).toMatchObject([{ type: "privacy.changed", spaceId: null, data: { userId } }]);
  });

  test("stays quiet for settings that no live avatar depends on", async () => {
    const userId = await makeUser(deps.db, "minh");
    const bus = capture();

    await updateUserSettings(bus.deps, userId, { theme: "dark" });
    await updateUserSettings(bus.deps, userId, { privacy: { dmFrom: "nobody" } });

    expect(bus.published).toEqual([]);
  });
});
