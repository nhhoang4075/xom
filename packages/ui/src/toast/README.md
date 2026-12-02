# Toast

## Purpose

One toast message: info, success or error, with an optional action and a dismiss button. It only draws a toast. The queue, the 3-toast limit, auto-hide timing and the fixed position belong to the app. Spec: `spec/10-ui.md` section 6.1 (Toast).

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `message` | `string` | required | |
| `kind` | `"info" \| "success" \| "error"` | `"info"` | |
| `action` | `{ label: string; onClick: () => void }` | | Underlined text button after the message. |
| `onDismiss` | `() => void` | | When set, a close button is shown. |
| `dismissLabel` | `string` | `"Đóng"` | Accessible name of the close button. |
| native props | `HTMLAttributes` | | `className` is appended after `xom-toast`. |

## States

- Enter: fades and rises by 8 px over `--xom-duration-base`; with reduced motion the duration token is 1 ms, so the toast just appears.
- Action and close buttons: hover adds a faint overlay of the current text colour; focus shows the double ring.
- Kinds: `info` on `surface-raised`, `success` and `error` on the soft status colours with a matching border.

## Accessibility

- `error` is `role="alert"`; `info` and `success` are `role="status"`.
- The close button is an icon, so it always has an `aria-label`. Buttons are at least 32 px high.
- Error toasts must not hide themselves (spec); that is the app's rule when it schedules dismissal.
- Colour pairs (`*-text` on `*-soft`) are covered by `tokens/contrast.test.ts`.

## Tokens

Colour: `surface-raised`, `text`, `border-strong`, `success-soft`, `success-text`, `success`, `danger-soft`, `danger-text`, `danger`, `focus-ring`. Shape and type: `radius-md`, `radius-sm`, `space-2`, `space-3`, `space-4`, `size-control-sm`, `text-sm`, `font-weight-medium`, `shadow-md`, `duration-base`, `duration-instant`, `ease-out`, `ease-standard`.

## Testing

Run `bun test packages/ui`. `test/toast/toast.test.tsx` checks the roles per kind, the optional dismiss and action buttons and the default and custom dismiss label.
