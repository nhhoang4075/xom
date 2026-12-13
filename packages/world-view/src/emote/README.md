# emote

Purpose: the emote picture registry and the frame rules of an emote above an avatar (`spec/12-world.md` §6, `spec/13-avatar.md` §2). Pure: nothing here imports Phaser.

## Files

| File | What it does |
|---|---|
| `emote-art.ts` | `EMOTE_ART_KEYS` (the six keys in order, the one list of emote pictures) and `isEmoteArtKey(key)`. The pictures are Microsoft Fluent Emoji 3D PNGs in `apps/web/public/emotes/`, loaded through `WorldViewOptions.emoteImageUrl` |
| `emote-frame.ts` | `emoteFrame(elapsedMs, level, reducedMotion)`: visible for 3 s, full size at `near`, smaller at `mid`, hidden at `far`; scale-in with the spring ease over 250 ms unless reduced motion is on |
| `cubic-bezier.ts` | `cubicBezier(x1, y1, x2, y2)`: the CSS cubic-bezier easing as a function of progress |
