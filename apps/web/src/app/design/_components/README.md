# design/_components

Sections of the `/design` catalogue. `design-catalog.tsx` composes them in order.

## Files

| File | Responsibility |
| --- | --- |
| `design-catalog.tsx` | `DesignCatalog`: page layout and the list of sections. |
| `design-catalog.css` | Styles of the catalogue only. |
| `theme-switch.tsx` | `ThemeSwitch`: picks the theme (system, light or dark) and applies it with `lib/theme.ts`. |
| `catalog-section.tsx` | Shared section wrapper (title and body). |
| `demo-row.tsx` | `DemoRow`: one labelled row of demo items. |
| `token-swatch.tsx` | `TokenSwatch`: one colour or value sample, optionally on a backdrop. |
| `palette-section.tsx` | Colour palette tokens. |
| `semantic-colors-section.tsx` | Semantic colour tokens. |
| `spacing-section.tsx` | Spacing tokens. |
| `radius-section.tsx` | Radius tokens. |
| `shadow-section.tsx` | Shadow tokens. |
| `type-scale-section.tsx` | Type scale. |
| `other-tokens-section.tsx` | Remaining token groups. |
| `badge-section.tsx`, `button-section.tsx`, `card-section.tsx`, `field-section.tsx`, `toast-section.tsx` | Demos of the matching `@xom/ui` component. |

## Testing

No tests in this folder.
