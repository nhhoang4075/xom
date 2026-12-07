# packages/ui/src/shared

Helpers shared by the components.

## Files

| File | Responsibility |
| --- | --- |
| `class-names.ts` | `classNames(...parts)`: joins the truthy class name parts with a space. `ClassNamePart` is the accepted input type. |
| `spinner.tsx`, `spinner.css` | `Spinner`: the loading ring; still with reduced motion. |
| `visually-hidden.css` | `.xom-visually-hidden`: kept for screen readers only. |
| `dialog-layer.ts` | Tells menus and selects they are inside a dialog so they use its z layer. |
| `css.d.ts` | Declares `*.css` modules so TypeScript accepts the stylesheet imports. |

## Testing

No dedicated test file. Used by every component in `src/`.
