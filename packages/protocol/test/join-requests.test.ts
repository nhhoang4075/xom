import { expect, test } from "bun:test";
import { BusEvent } from "#src/bus/index.ts";
import { NOTIFICATION_KINDS } from "#src/enums.ts";
import { busExamples, ids } from "#src/examples.ts";
import { endpointById } from "#src/rest/endpoint-map.ts";
import { JoinRequestState, ResolveJoinRequestRequest } from "#src/rest/spaces.ts";

test("request state and decision follow the approved lifecycle without role/reason input", () => {
  for (const state of ["pending", "approved", "rejected", "cancelled"] as const)
    expect(JoinRequestState.parse(state)).toBe(state);
  for (const decision of ["approved", "rejected"] as const)
    expect(ResolveJoinRequestRequest.parse({ decision })).toEqual({ decision });
  for (const body of [
    { decision: "pending" },
    { decision: "cancelled" },
    { decision: "approved", role: "owner" },
    { decision: "rejected", reason: "no" },
    {},
  ])
    expect(ResolveJoinRequestRequest.safeParse(body).success).toBe(false);
});

test("joinSpace retains Member/201; five dedicated request operations require authentication", () => {
  const join = endpointById("joinSpace");
  expect(join.status).toBe(201);
  const create = endpointById("createJoinRequest");
  expect(create.path).toBe("/spaces/:spaceId/join-requests");
  expect(create.status).toBe(201);
  expect(create.params.parse({ spaceId: ids.space })).toEqual({ spaceId: ids.space });
  for (const op of [
    "createJoinRequest",
    "listJoinRequests",
    "getMyJoinRequest",
    "resolveJoinRequest",
    "cancelJoinRequest",
  ] as const)
    expect(endpointById(op).auth).toBe("user");
  expect(endpointById("cancelJoinRequest").status).toBe(204);
  const list = endpointById("listJoinRequests").query;
  expect(list.parse({}).state).toBe("pending");
  expect(list.safeParse({ state: "expired" }).success).toBe(false);
  expect(list.safeParse({ limit: 101 }).success).toBe(false);
});

test("join bus events roundtrip and resolved cannot carry a pending state", () => {
  for (const type of ["join.requested", "join.resolved"] as const) {
    expect(BusEvent.parse(busExamples[type])).toEqual(busExamples[type]);
    expect(NOTIFICATION_KINDS).toContain(type);
  }
  const example = busExamples["join.resolved"];
  expect(BusEvent.safeParse({ ...example, data: { ...example.data, state: "pending" } }).success).toBe(false);
});
