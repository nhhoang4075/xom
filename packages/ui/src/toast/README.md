# Toast

## Purpose

One toast message (info, success or error) with an optional action and dismiss button, and `ToastViewport`, the fixed stack: bottom right above the control bar, at the top below 768 px. The queue, the 3-toast limit and the auto-hide timing (5 s, errors stay) belong to the app (`apps/web/src/providers/toast-store.ts`). Spec: `spec/10-ui.md` section 6.1 (Toast).

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `message` | `string` | required | |
| `kind` | `"info" \| "success" \| "error"` | `"info"` | |
| `action` | `{ label: string; onClick: () => void; loading?: boolean }` | | Underlined text button after the message. |
| `onDismiss` | `() => void` | | When set, a close button is shown. |
| `dismissLabel` | `string` | `"Đóng"` | Accessible name of the close button. |
| native props | `HTMLAttributes` | | `className` is appended after `xom-toast`. |

## States

- Enter: fades and rises by 8 px over `--xom-duration-base`; with reduced motion the duration token is 1 ms, so the toast just appears.
- Action and close buttons: hover adds a faint overlay of the current text colour; focus shows the double ring.
- Kinds share the `surface-raised` card; a round mark in `accent`, `success` or `danger` with its own icon tells them apart.

## Accessibility

- `error` is `role="alert"`; `info` and `success` are `role="status"`.
- The close button is an icon, so it always has an `aria-label`. Buttons are at least 32 px high.
- Error toasts must not hide themselves (spec); that is the app's rule when it schedules dismissal.
- Mark colour pairs are covered by `tokens/contrast.test.ts`.

## Tokens

Colour: `surface-raised`, `text`, `border`, `accent`, `success`, `danger`, `text-inverse`, `focus-ring`. Shape and type: `radius-md`, `radius-sm`, `radius-full`, `space-*`, `size-control-sm`, `size-dock-height`, `size-panel-width`, `text-sm`, `font-weight-medium`, `shadow-md`, `z-toast`, `duration-base`, `ease-out`.

## Testing

Run `bun test packages/ui`. `test/toast/toast.test.tsx` checks the roles per kind, the optional dismiss and action buttons and the default and custom dismiss label.
