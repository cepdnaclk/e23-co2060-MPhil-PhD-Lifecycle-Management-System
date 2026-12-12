# Help Center and AI Assistant

The administrator-only article `coordinator-accounts` covers staff invitations and handover. For deployment and first access, send the request to [University IT](HANDOVER.md). Keep provider credentials outside public and signed-in help.

Applicants can browse `/help` from the application form or sign-in page. Signed-in users have Help and the sparkle launcher on the role dashboards and in My Account. Help opens `/dashboard/help` with public, shared, and current-role guides. The sparkle opens the shared [character-led workspace guide](CHARACTER_ASSISTANT.md), with replaceable person/environment placeholders, paced dialogue and a full reading view.

## Maintain the articles

Edit `src/lib/help/articles.ts`. It is the published copy for Help Center, search, and the assistant. Keep IDs stable so article links continue to work. Each entry has an explicit audience, links to current UI routes, and source sections in the Markdown user guide. Keep a guide to four steps or split it into focused articles.

For changes to a workflow, have the maintainer and the relevant role owner compare the article with the implementing page and authorization checks. Review the Department V1 permission matrix and route catalogue when changing access. Update the checked date after reviewing the catalog. Use `public` only for applicant-facing information. General signed-in guidance uses `signed-in`. Role-specific guidance uses the exact role. Use the published Department contact on the PGSMS homepage for escalations.

Keep candidate records, uploads, private messages, account details, academic case decisions, logs, and operational instructions out of the catalog. Keep route links and article text current in the same change as the corresponding workflow. Preserve the server-only import boundary for the catalog and search.

## Enable a provider

Leave `PGSMS_HELP_AI_PROVIDER` empty for documentation-only fallback. After the Department approves the project and its handling of request data, set `PGSMS_HELP_AI_PROVIDER=openai`, `PGSMS_HELP_AI_MODEL` to the approved model with structured output support, and `PGSMS_HELP_AI_API_KEY` to a server-only credential. The existing `PUBLIC_RATE_LIMIT_SECRET` is also required. The adapter uses the fixed OpenAI Chat Completions endpoint with response storage disabled in the request. Review the provider project’s applicable data controls before enabling it. [OpenAI API reference](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create)

The app sends up to 12 terms drawn from the authorized article vocabulary and up to three short article excerpts. The reply consists of selected article IDs and step numbers. PGSMS validates every selection against the excerpts and current role, then builds the answer and citations from the catalog. The app uses an eight-second timeout and fixed UTC hourly quotas of 10 requests per user and 200 per deployment using the existing PostgreSQL rate-limit table. It stores keyed counters and keeps conversation state in page memory, including across ordinary close/reopen. Account changes and page reloads clear that state. The scene can receive validated sections as NDJSON; raw model tokens are never exposed. In the absence of a usable reply, it explains the outcome and displays authorized related articles when available.

## Reproduce the checks

- Use `tests/support/help-questions.ts` for the example applicant and role workflows. Each fixture names the expected article, a key fact, and the destination route. Run `npm test -- tests/unit/help.test.ts tests/integration/help-assistant-route.test.ts tests/integration/help-quota.test.ts`. Set `TEST_DATABASE_URL` to a migrated, disposable loopback PostgreSQL database for the quota test.
- Run `npx playwright test tests/e2e/help.spec.ts` against the application. Provide the existing protected synthetic accounts file via `PGLMS_E2E_CREDENTIALS_FILE` for the signed-in cases. With a loopback Firebase Auth Emulator, also set `PGLMS_E2E_AUTH_EMULATOR_ORIGIN` to the emulator URL and point the server at the same emulator. Run on both the development server and a production build. Use `PLAYWRIGHT_BASE_URL` when the test server is already running.
- To evaluate an approved live provider, use the same synthetic questions in isolated staging and check the cited step and destination against each fixture. Record the model, date, and pass/fail result for each role. Keep credentials and question transcripts out of the report.
