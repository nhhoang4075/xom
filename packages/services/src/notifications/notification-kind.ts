import { schema } from "@xom/db";
import { NOTIFICATION_KINDS } from "@xom/protocol";
import { inArray } from "drizzle-orm";

export const knownNotificationKind = () => inArray(schema.notifications.kind, NOTIFICATION_KINDS);
