import { FAKE_MEDIA_URL } from "@xom/adapters/media/fake";
import type { MediaClientFactory } from "@xom/core/ports/media-client";

export async function loadMediaClientFactory(url: string): Promise<MediaClientFactory> {
  if (url === FAKE_MEDIA_URL) {
    const { createFakeMediaClientFactory } = await import("@xom/adapters/media/fake-client");
    return createFakeMediaClientFactory().factory;
  }
  const { createLiveKitMediaClient } = await import("@xom/adapters/media/livekit-client");
  return createLiveKitMediaClient;
}
