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
| `*-section.tsx` for `badge`, `button`, `card`, `checkbox`, `dialog`, `empty-state`, `field`, `icon`, `list`, `logo`, `menu`, `profile-photo`, `radio-group`, `segmented-control`, `select`, `skeleton`, `switch`, `tabs`, `toast`, `tooltip` | Demos of the matching `@xom/ui` component. |

## Testing

No tests in this folder.
