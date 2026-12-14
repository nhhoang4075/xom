import Phaser from "phaser";
import { EMOTE_ART_KEYS, type EmoteKey } from "#src/emote/emote-art.ts";

export function emoteTextureKey(emoteKey: EmoteKey): string {
  return `emote-${emoteKey}`;
}

export function loadEmoteArt(scene: Phaser.Scene, emoteImageUrl: (emoteKey: string) => string): void {
  for (const key of EMOTE_ART_KEYS) scene.load.image(emoteTextureKey(key), emoteImageUrl(key));
}

export function smoothEmoteTextures(scene: Phaser.Scene): void {
  for (const key of EMOTE_ART_KEYS) {
    const name = emoteTextureKey(key);
    if (scene.textures.exists(name)) scene.textures.get(name).setFilter(Phaser.Textures.FilterMode.LINEAR);
  }
}
