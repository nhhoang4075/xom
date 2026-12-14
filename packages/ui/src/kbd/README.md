# Kbd

## Purpose

A keyboard key drawn as a small keycap (border with a thicker bottom edge), for guides that name keys such as `M`, `Space` or an arrow icon. It knows nothing about Xom concepts.

## Props

Native `<kbd>` props. `className` is merged. Put text or a 1em icon inside.

## States

Static: not interactive, so there are no hover, focus or disabled states. Sized in `em`, so it follows the surrounding font size.

## Accessibility

Renders a native `<kbd>`. Give an icon-only key an `aria-label` (for example "Mũi tên trái").

## Tokens

Border, text and surface colours, radius and spacing come from `--xom-*` tokens; no literal colours.

## Testing

`test/kbd/kbd.test.tsx` checks that it renders a `<kbd>`, merges `className` and passes props through.
