# Lightbox

## Purpose

Full-screen viewer for one image: a dark scrim, the image as large as the viewport allows and a floating close button. It knows nothing about Xom concepts.

## Props

- `src`, `alt`: the image. `alt` is also the accessible title.
- `open`, `onOpenChange`: controlled state.
- `closeLabel`: accessible name of the close button (default "Đóng").

## Notes

- Esc, the close button, or a click outside the image closes it.
- Built on the same Radix dialog as `Dialog`, so focus is trapped and restored.
