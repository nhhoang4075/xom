import { createEventBus, JwksTokenVerifier, wallClock } from "@xom/adapters";
import { createDb } from "@xom/db";
import { authenticateCollabConnection, copyBoardState, deleteBoardState } from "@xom/services";
import { collabAuthentication } from "#src/authentication.ts";
import { collabStorage, collabStoreOf } from "#src/collab-storage.ts";
import { loadConfig } from "#src/config/config.ts";
import { startCollabContributionPublisher } from "#src/contribution-publisher.ts";
import { internalRoutes } from "#src/internal-routes.ts";
import { evictMembersOnChange } from "#src/member-eviction.ts";
import { startCollab } from "#src/server.ts";

const config = loadConfig(process.env);
const { db, close } = createDb(config.databaseUrl);
const bus = createEventBus(process.env, undefined, { sleepWhenIdle: true });
if (config.appEnv !== "production" && (process.env.EVENT_BUS ?? "memory") === "memory")
  console.warn(
    "[collab] EVENT_BUS=memory: member.left published by the api (another process) will not arrive",
  );
const signer = new JwksTokenVerifier(config.jwksUrl, wallClock);
const contributions = startCollabContributionPublisher({ db, clock: wallClock, eventBus: bus });
const hooks = {
  ...collabStorage(collabStoreOf({ db, clock: wallClock }), undefined, {
    onContributionsSaved: contributions.notify,
  }),
  ...collabAuthentication((input) => authenticateCollabConnection({ db, signer, clock: wallClock }, input)),
};
let collabServer: ReturnType<typeof startCollab> | undefined;
const internal = internalRoutes(config.internalSecret, {
  connections: (name) => collabServer?.connectionUsers(name) ?? { count: 0, userIds: [] },
  copy: (input) =>
    copyBoardState(
      { db, clock: wallClock },
      {
        ...input,
        liveState: collabServer?.liveState(`space/${input.spaceId}/board/${input.fromBoardPageId}`) ?? null,
      },
    ),
  remove: (input) => deleteBoardState({ db }, input),
});
const collab = startCollab({ port: config.port, hooks, internal });
collabServer = collab;
const eviction = await evictMembersOnChange(
  bus,
  config.instance,
  collab.closeUser,
  collab.closeSpace,
  collab.closeMinutes,
);
console.log(`collab listening on :${collab.port} (APP_ENV=${config.appEnv})`);

process.on("unhandledRejection", (err) => console.error("[collab] unhandled rejection", err));

let stopping = false;
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    if (stopping) return;
    stopping = true;
    await eviction.stop();
    await collab.shutdown();
    await contributions.stop();
    await bus.close?.();
    await close();
    process.exit(0);
  });
}
