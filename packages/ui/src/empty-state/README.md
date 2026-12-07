# EmptyState

## Purpose

An illustration, one sentence and one button. Spec: `spec/10-ui.md` sections 5 and 6.1.

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `illustration` | `ReactNode` | required | Slot for a drawing from the Xóm world. |
| `message` | `string` | required | One sentence. |
| `action` | `{ label, onClick, loading? }` | required | One button. |

## States

The button has all button states, including loading.

## Accessibility

The illustration is decorative (`aria-hidden`); the sentence carries the meaning.

## Tokens

`bg-subtle`, `text-muted`, `text-subtle`, `radius-xl`.

## Testing

`test/list/list.test.tsx` checks the sentence and the button. Hover, pressed and focus are checked by hand in the design catalog (`/design` in dev).
