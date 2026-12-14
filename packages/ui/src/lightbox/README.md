# Lightbox

## Purpose

Full-screen viewer for one image: a dark scrim, the image as large as the viewport allows and a floating close button. It knows nothing about Xom concepts.

## Props

- `src`, `alt`: the image. `alt` is also the accessible title.
- `open`, `onOpenChange`: controlled state.
- `closeLabel`: accessible name of the close button (default "Đóng").

## States

Open and closed, controlled by `open`. Esc, the close button, or a click outside the image closes it. The close button has hover and focus-visible styles.

## Accessibility

Built on the same Radix dialog as `Dialog`, so focus is trapped and restored. The image `alt` is the dialog's accessible title and the close button has an accessible name.

## Tokens

The scrim is black mixed with transparency (`color-mix`) and the close button uses white mixed the same way, so both stay readable in every theme; spacing and radius come from `--xom-*` tokens.

## Testing

Covered through the chat and cabinet image tests in `apps/web`.
