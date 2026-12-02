# packages/ui/src

Source of `@xom/ui`: React components, their styles and shared helpers.

## Files

| File | Responsibility |
| --- | --- |
| `index.ts` | Re-exports the components: badge, button, card, field and toast. |

## Subfolders

| Folder | Content |
| --- | --- |
| `badge/`, `button/`, `card/`, `field/`, `toast/` | One component each, with its stylesheet and README. |
| `shared/` | Helpers used by the components. See its README. |

## Rules

- Each component folder has a README, an `index.ts`, and a component file named after the folder (checked by `test/rules/component-folders.test.ts`).
- Styles use only `--xom-*` token variables. No literal colours and no theme switches inside components (checked by `test/rules/no-literal-colors.test.ts`).

## Testing

`bun test` in `packages/ui` runs the component tests in `test/` and the rule checks in `test/rules/`.
