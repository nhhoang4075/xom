import type { Space } from "@xom/protocol";

export type JoinState = "member" | "join" | "approval";

export function joinStateOf(space: Pick<Space, "myRole" | "joinPolicy">): JoinState {
  if (space.myRole !== null) return "member";
  return space.joinPolicy === "approval" ? "approval" : "join";
}
