import { AppError } from "@xom/services";
import type { NextFunction, Request, Response } from "express";

export const BODY_ERROR = Symbol("bodyError");
export type RequestWithBodyError = Request & { [BODY_ERROR]?: AppError };

export function isLiveKitWebhook(req: {
  method?: string | undefined;
  url?: string | undefined;
  headers: { "content-type"?: string | undefined };
}) {
  return (
    req.method === "POST" &&
    /^\/v1\/webhooks\/livekit\/?$/i.test(req.url?.split("?")[0] ?? "") &&
    /^application\/(?:webhook\+)?json(?:;|$)/i.test(req.headers["content-type"] ?? "")
  );
}

export function requireJsonBody() {
  return (req: Request, _res: unknown, next: () => void) => {
    if (req.path.startsWith("/dev/objects/") || isLiveKitWebhook(req)) return next();
    const hasBody =
      Number(req.headers["content-length"] ?? 0) > 0 || req.headers["transfer-encoding"] !== undefined;
    if (hasBody && !req.is("application/json")) throw new AppError("bad_request", "Chỉ nhận JSON.");
    next();
  };
}

export function isWhiteboardLibraryUpload(req: {
  method?: string | undefined;
  url?: string | undefined;
  headers: { "content-type"?: string | undefined };
}): boolean {
  const path = (req.url ?? "").split("?")[0] ?? "";
  return (
    req.method === "PUT" &&
    /^\/v1\/spaces\/[^/]+\/whiteboard-library\/?$/i.test(path) &&
    /^application\/json\b/i.test(req.headers["content-type"] ?? "")
  );
}

function isCreateSpace(req: Request): boolean {
  return req.method === "POST" && /^\/v1\/spaces\/?$/i.test(req.path);
}

export function deferCreateSpaceBodyError() {
  return (error: unknown, req: RequestWithBodyError, _res: Response, next: NextFunction) => {
    if (!isCreateSpace(req)) return next(error);
    const tooLarge = (error as { status?: unknown }).status === 413;
    req[BODY_ERROR] =
      error instanceof AppError
        ? error
        : new AppError(tooLarge ? "payload_too_large" : "bad_request", "Yêu cầu không hợp lệ.");
    next();
  };
}
