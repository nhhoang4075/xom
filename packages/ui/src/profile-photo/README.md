# ProfilePhoto

## Purpose

The round photo of a person (`photoKey` resolved to a URL by the app) and `ProfilePhotoStack`. Spec: `spec/10-ui.md` sections 4.1 (presence) and 6.1 (Profile photo). Not the `Avatar` on the map.

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `userId` | `string` | required | Picks one of 8 pale colours for the initial. |
| `name` | `string` | required | Initial and accessible name. |
| `src` | `string \| null` |  | Falls back to the initial when missing or failing to load. |
| `size` | `20 \| 24 \| 32 \| 40 \| 64 \| 96` | `40` |  |
| `presence`, `activity` | from `@xom/protocol/enums` |  | Mark at the bottom right. |
| `people` (stack) | array | required | At most 3 photos, then "+n". |

## States

Presence shapes: online solid dot, away crescent, busy dot with a bar, offline ring; `focusing` replaces the dot with headphones. Not interactive.

## Accessibility

The photo is named after the person; the presence mark has its own Vietnamese name, so colour is never the only signal.

## Tokens

`photo-1` to `photo-8` with their `-text` pairs (checked in `tokens/contrast.test.ts`), `presence-*`, `surface`, `bg-subtle`, `border` (1px ring so a white photo stays visible on a white surface).

## Testing

`test/profile-photo/profile-photo.test.tsx`.
