# Help Center

The administrator-only article `coordinator-accounts` covers staff invitations and handover. For deployment and first access, send the request to [University IT](HANDOVER.md). Keep provider credentials outside public and signed-in help.

Applicants can browse `/help` from the application form or sign-in page. The Help link on the role dashboards and in My Account opens `/dashboard/help` with public, shared, and current-role guides.

## Maintain the articles

Edit `src/lib/help/articles.ts` to update the articles shown when browsing or searching the Help Center. Keep IDs stable so article links continue to work. Each entry has an explicit audience, links to current UI routes, and source sections in the Markdown user guide. Keep a guide to four steps or split it into focused articles.

For changes to a workflow, have the maintainer and the relevant role owner compare the article with the implementing page and authorization checks. Review the Department V1 permission matrix and route catalogue when changing access. Update the checked date after reviewing the catalog. Use `public` only for applicant-facing information. General signed-in guidance uses `signed-in`. Role-specific guidance uses the exact role. Use the published Department contact on the PGSMS homepage for escalations.

Keep candidate records, uploads, private messages, account details, academic case decisions, logs, and operational instructions out of the catalog. Keep route links and article text current in the same change as the corresponding workflow. Preserve the server-only import boundary for the catalog and search.

## Reproduce the checks

- Use `tests/support/help-questions.ts` for the example applicant and role workflows. Each fixture names the expected article, a key fact, and the destination route. Run `npm test -- tests/unit/help.test.ts` to verify search ranking and article access.
- Run `npx playwright test tests/e2e/help.spec.ts` against the application. Provide the existing protected synthetic accounts file via `PGLMS_E2E_CREDENTIALS_FILE` for the signed-in cases. With a loopback Firebase Auth Emulator, also set `PGLMS_E2E_AUTH_EMULATOR_ORIGIN` to the emulator URL and point the server at the same emulator. Run on both the development server and a production build. Use `PLAYWRIGHT_BASE_URL` when the test server is already running.
