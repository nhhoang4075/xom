# spaces/new/_components

Parts of the create-a-xóm page.

## Files

| File | Responsibility |
| --- | --- |
| `templates.ts` | `SPACE_TEMPLATES`: the two visible templates. Only `team_office` has a map and can be picked; its rooms and size come from `templateMap`, the club house details from spec/12 section 8. |
| `step-list.tsx` | `StepList`: the three step names with the current one marked. |
| `template-step.tsx` | `TemplateStep`: step 1. |
| `details-step.tsx` | `DetailsStep`: step 2, validated with `CreateSpaceRequest`. |
| `invite-step.tsx` | `InviteStep`: step 3. |
| `*.module.css` | Styles of the component with the same name. |

## Testing

No dedicated test file.
