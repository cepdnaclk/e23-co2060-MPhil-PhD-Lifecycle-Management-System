<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project integrity rules

Apply these rules to every feature, bug fix, UI change, database change and release. Follow [the protected branch workflow](docs/project-integrity/DEVELOPMENT_WORKFLOW.md) and [verification checklist](docs/project-integrity/RELEASE_VERIFICATION_CHECKLIST.md).

- Inspect the current implementation, history, branch, dirty state, dependencies and adjacent workflows first. Keep the scope narrow. Preserve unrelated functionality and historical improvements. Reuse working components. Check [intentional removals](docs/project-integrity/INTENTIONAL_REMOVALS.md) before recovering old code.
- Preserve branding, typography, visual hierarchy, themes, motion, keyboard access, responsive layouts and zoom. Follow [UI standards](docs/project-integrity/UI_UX_STANDARDS.md). Never auto-accept visual baselines. Require separate human review for intentional changes.
- Protect backend authorization, records, documents and storage. Follow the [database contract](docs/project-integrity/DATABASE_STORAGE_CONTRACT.md). Never rewrite applied migrations. Rehearse reviewed forward changes in isolation. Keep production approval separate.
- Maintain regression tests, [feature registry](docs/project-integrity/FEATURE_REGISTRY.md) and [regression registry](docs/project-integrity/REGRESSION_REGISTRY.md). Run relevant verification after implementation. A build alone cannot establish functionality. Report skipped, failed and unexecuted checks, incomplete work and unresolved risks accurately.
- Review staged, unstaged, untracked and relevant ignored paths before committing. Include every required source and asset. Never commit secrets, private configuration or personal data. Verify the committed patch and correct branch before pushing. Respect protected main and required reviews. Verify remote behavior independently before claiming synchronization.
