# Field

## Purpose

`Field` (text, search, number and other single-line inputs) and `TextareaField`, with label, hint and error line wired for assistive technology. `FieldFrame` is the shared label, hint and error markup, also used by `Select`. Spec: `spec/10-ui.md` section 6.1 (Input).

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `type` | native | `"text"` | `search` adds a leading icon. |
| `label` | `string` | required | Always rendered; see `hideLabel`. |
| `hint` | `string` | | Help text under the control. |
| `error` | `string` | | Error line under the control; also marks the control invalid. |
| `hideLabel` | `boolean` | `false` | Hides the label visually for search boxes; it stays in the DOM. |
| `id` | `string` | generated | Used for `for` and for the hint and error ids. |
| `className` | `string` | | Applied to the wrapper, not to the `<input>`. |
| native props | `InputHTMLAttributes` | | Everything else goes to the `<input>` (`type`, `value`, `onChange`, `disabled`, ...). |

## States

- Default: 36 px high, `border-control` outline (at least 3:1 on the surface).
- Hover: border moves to `text-muted`.
- Focus: border becomes `accent` and a 3 px `accent-ring` appears around the control.
- Error: border becomes `danger` and the error line shows under the control in `danger-text`.
- Disabled: `--xom-opacity-disabled`, `surface-sunken` background, `cursor: not-allowed`.

## Accessibility

- The `<label>` is bound with `for`/`id`.
- An error sets `aria-invalid="true"` and `aria-describedby` points at the hint and error lines, after any `aria-describedby` the caller passes.
- Focus never relies on `outline: none` alone: a transparent outline stays so forced-colours modes still show focus.
- Error text carries words, not only colour.

## Tokens

Colour: `surface`, `surface-sunken`, `border-control`, `accent`, `accent-ring`, `danger`, `danger-text`, `text`, `text-muted`, `text-subtle`. Shape and type: `size-control-md`, `radius-md`, `space-1_5`, `space-3`, `text-md`, `text-sm`, `text-xs`, `font-weight-medium`, `opacity-disabled`, `duration-instant`, `ease-standard`.

## Testing

Run `bun test packages/ui`. `test/field/field.test.tsx` checks the label link, the invalid state, the order of `aria-describedby` ids and the generated id.
