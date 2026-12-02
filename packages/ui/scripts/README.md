# packages/ui/scripts

Build scripts for the design tokens and the static preview.

## Files

| File | Responsibility |
| --- | --- |
| `build-tokens.ts` | Generates `tokens/tokens.css` from `tokens/tokens.json`. Run with `bun run tokens`. Do not edit `tokens.css` by hand. |
| `build-preview.ts` | Inserts `tokens/tokens.css` into `design/ui-preview.src.html` at the `/*@@TOKENS@@*/` marker and writes `design/ui-preview.html`. Run with `bun run preview`, after `bun run tokens`. |

## Notes

- The `tokens` script also runs `biome format` on the generated CSS, then `build-preview.ts`.
- Log and error text from these scripts is in English.

## Testing

Output is checked by `tokens/contrast.test.ts` and `test/rules/token-references.test.ts`.
