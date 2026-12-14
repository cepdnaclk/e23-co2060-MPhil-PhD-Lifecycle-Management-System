# Intentional removals

| Retired behavior | Keep intact | Verification |
|---|---|---|
| F53 AI launcher, floating UI, voice assistant, chat provider, route, quotas, prompts and provider configuration (e4866e7, fdebf85) | Help controls and search, restricted articles, shared monitoring and redaction, messaging voice and calendar. No historical data cleanup. | help.spec.ts checks the missing launcher and HTTP 404 for the old POST. Inspect source, packages and configuration on Help or navigation edits. |
| F08 Inline gated password dialog | Always discoverable link to dedicated recovery with office fallback and current action pages | password-pages and login-form |
| F30 Proposal version deletion | Version history and scoped read/write workflows | proposal-versions and proposal-workflow |

Do not reintroduce retired code through a historical file replacement. An unlocated implementation such as F59 requires provenance. Absence alone is insufficient to classify a removal.
