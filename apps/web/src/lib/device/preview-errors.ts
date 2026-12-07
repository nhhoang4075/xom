export type PreviewProblem = "prompt" | "blocked" | "missing" | "busy";

export type PermissionKind = "camera" | "microphone";

export async function classifyPreviewError(error: unknown, kind: PermissionKind): Promise<PreviewProblem> {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "missing";
  if (name === "NotReadableError" || name === "AbortError") return "busy";
  try {
    const status = await navigator.permissions.query({ name: kind as PermissionName });
    return status.state === "denied" ? "blocked" : "prompt";
  } catch {
    return "blocked";
  }
}
