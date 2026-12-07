# Logo

## Purpose

The mark from `design/logo/mark.svg` (or the one-colour `mark-mono.svg`) with the "Xóm" wordmark in the sans font.

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `variant` | `"color" \| "mono"` | `"color"` |  |
| `size` | `"md" \| "lg"` | `"md"` | 24 or 40 px mark. |
| `wordmark` | `boolean` | `true` |  |

## States

Static. Colours come from tokens, so the mark follows the theme.

## Accessibility

With a wordmark the mark is hidden; alone it is an image named "Xóm".

## Tokens

`accent`, `on-accent`, `coin`, `primary`, `on-primary`, `text`, `font-sans`.

## Testing

`test/logo/logo.test.tsx`.
