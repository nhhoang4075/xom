# packages/ui/test/rules

Static rule checks over the source of `packages/ui` and `apps/web`. They read files and do not render anything.

## Files

| File | Covers |
| --- | --- |
| `component-folders.test.ts` | Each component folder has a README, an `index.ts`, a component file named after it, a README in the template headings, and an export in `src/index.ts`. |
| `no-literal-colors.test.ts` | Stylesheets contain no literal hex, rgb or hsl colours and no named colours, do not read the raw palette, and do not switch themes. |
| `token-references.test.ts` | `tokens.css` declares every variable the checks use, and every `--xom-*` variable used in `packages/ui/src` and `apps/web/src` exists there. |
| `source-files.ts` | Shared helper: paths of the UI and web source folders, file listing and text reading. |

## Testing

Run with `bun test` in `packages/ui`.
