# Dialog

## Purpose

`Dialog` (ordinary) and `ConfirmDialog` (confirmation) on Radix Dialog and Alert Dialog. Spec: `spec/10-ui.md` section 6.1 (Dialog, Scrollbar).

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `title` | `string` | required | Accessible name. |
| `description` | `string` |  | Required by `ConfirmDialog`. |
| `size` | `"md" \| "wide" \| "full"` | `"md"` | 440 or 560 px. `full` fills the screen inside the scrim padding and lays the content out as a column, for reading a document. |
| `trigger` | `ReactElement` |  | Optional; `open` and `onOpenChange` also work alone. |
| `actions`, `headerAction`, `children`, `closeLabel`, `closeButtonSize`, `placement` |  | `headerAction` sits beside the title (for a small help button). `scrim="plain"` drops the background blur (cheaper over a live canvas). Close label defaults to `"Đóng"` and size to `"sm"`. `placement="left"` turns the dialog into a full-height drawer. | `Dialog` only. |
| `confirmLabel`, `cancelLabel`, `onConfirm` |  | required | `ConfirmDialog` only. Name the action, for example "Xoá tài liệu" and "Giữ lại". |
| `tone`, `loading` | `"primary" \| "danger"`, `boolean` | `"primary"`, `false` | `ConfirmDialog` only. The dialog stays open until the caller closes it, so it can wait for the server. |

## States

Open and close animate opacity and transform. A body that does not fit scrolls up to the dialog edge while the header and action row stay fixed; the 1 px `border` separators appear only then.

## Accessibility

Focus moves to the first usable element (the cancel button in a confirmation). If that element is a tooltip trigger, or there is no usable element yet, the dialog itself takes focus so opening it cannot show a tooltip automatically. Tooltip triggers remain available by Tab and hover. The close button comes last in the DOM, outside the body and actions, so it is not the initial focus target. Esc closes. Focus returns to the element that opened the dialog, with or without `trigger`. Menus, selects opened inside a dialog are raised to the dialog layer.

## Tokens

`scrim`, `blur-scrim`, `surface-raised`, `border`, `text`, `text-muted`, `radius-xl`, `shadow-lg`, `size-dialog-width`, `size-dialog-width-wide`, `z-dialog`, `duration-slow`, `duration-fast`.

## Testing

`test/dialog/dialog.test.tsx` runs in happy-dom: usable initial focus, tooltip-trigger fallback, Esc, focus return and the confirmation roles.
