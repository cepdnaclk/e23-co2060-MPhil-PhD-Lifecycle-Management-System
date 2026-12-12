# Character-led assistant — pre-implementation audit

Audited 2 December 2026 before implementation. The [implementation notes](CHARACTER_ASSISTANT.md) describe the current workspace guide and its permissions.

## Existing application

- Next.js 16.4.6 App Router, React 19, TypeScript, Tailwind 3 and scoped CSS modules. Installed Next.js CSS and Server/Client Component guides were read before changes.
- Next route handlers and server-only service modules implement the backend. Prisma/PostgreSQL stores users, role profiles, applications, proposals, milestones, reports, ethics approvals, theses, examinations, corrections, messaging, account settings and rate-limit counters.
- Firebase cookie sessions, current database role/activity checks and same-origin CSRF protection secure browser APIs. `accountRoute` applies private/no-store responses. `secureFetch` supplies the CSRF header.
- Shared `DashboardRoleLayout` supplies navigation, account/theme/motion controls, notifications, messaging and the Help launchers. Local React state and SWR are used; no global conversation store exists.
- There are **five** roles, rather than the four in the brief: Student, Supervisor, Examiner, Administrator and Head of Department. Existing guides and server authorization cover all five.

## Entry point and current Help service

- `src/components/help/dashboard-help-controls.tsx` mounts once in the shared dashboard layout, keyed by role. Its 44px sparkle button sits below Help, accounts for expanded navigation and the development indicator, and is hidden while mobile navigation is open. Preserve this entry point and its size.
- The existing interface is a standard Radix dialog. It clears question/reply on close and submits one question to `POST /api/help/assistant`.
- `src/lib/help/articles.ts` contains 26 server-only approved articles. Search and citations are filtered by authenticated role. The provider selects approved article IDs and step numbers; the server reconstructs the answer from those articles.
- The optional OpenAI adapter is disabled without explicit server configuration. It accepts sanitized vocabulary and up to three authorized excerpts, not private academic records or arbitrary conversation text. It has an eight-second timeout and PostgreSQL-backed quotas. Provider secrets remain server-side.
- Current responses are complete JSON, with honest related-guide fallbacks when unavailable. No persistent assistant conversation, multimodal ingestion or transcription endpoint exists.

## Roles and contextual boundaries

| Role | Existing workflows suitable for guidance |
| --- | --- |
| Student | Proposals, ethics, progress milestones/reports, documents, thesis submission, corrections |
| Supervisor | Assigned student roster, application work, proposal monitoring, ethics recommendations, reports, readiness and correction review |
| Examiner | Assigned examination work, thesis reports, viva and permitted documents |
| Administrator | Users, applications, proposal approvals, department progress, ethics administration, assignments and notifications |
| Head of Department | Admission and department decisions, ethics, progress and final academic outcomes |

Page awareness must use static route topics, never scrape the current dashboard or transmit record identifiers. Current role is derived on the server; client role/context cannot grant access. Navigation can use only approved internal guide/workflow destinations. No action-execution API is introduced.

## Design and reusable pieces

- Light branding uses warm paper, maroon and gold; dark branding uses navy surfaces, lavender primary and muted gold. Preserve all existing global tokens and application layout.
- Dashboard/landing illustrations already use transparent SVG/PNG assets, organic contours, paper tones and halftone textures. A layered original SVG placeholder suits this project better than a fixed bitmap mascot.
- Existing Radix Dialog primitives provide portal, modal focus management, Escape and focus restoration. The standard card wrapper is unsuitable for the scene, so compose the primitives locally without changing shared dialogs.
- `useMotionEnabled`, `html[data-motion]` and system reduced-motion support already exist. No additional animation dependency is needed; scoped CSS transforms plus controlled text timers are sufficient.
- Reuse existing Link, tooltip, secure fetch, account-session events, help contract and Help Center. Keep selectable HTML dialogue separate from decorative SVG.

## Missing functionality and limitations

- Build an atmospheric overlay, replaceable layered character, environmental doodles, adaptive dialogue pagination/reveal, reading view, prompt controls and predictable cancellation/reopen state.
- Messaging file and voice-note uploads are bound to conversations/membership and storage policies. They are not an assistant ingestion pipeline. Omit attachment buttons until a separately validated, consented ingestion service exists.
- Browser speech recognition can be a progressive enhancement, started only by the user with a clear browser-service notice and permission/error handling. Hide it if unsupported. It is not a backend transcription integration.
- Preserve the bounded provider rather than turning it into general academic-record chat. Validated section streaming may be added at the transport boundary; never reveal unvalidated model tokens.

## Implementation architecture and sequence

1. Keep the launcher component small, pass the existing dashboard role, and mount one reusable scene through Radix primitives.
2. Separate request lifecycle, dialogue buffer/segmentation and character rendering. Retain conversation/draft in memory on ordinary close; abort requests on close and erase state on session/account change. Never persist questions in browser storage.
3. Use an explicit interaction reducer and request IDs/abort signals to ignore stale work. Buffer completed sections without auto-advancing the current segment. Continuation never makes a provider request.
4. Measure available bubble space when opening/resizing or content changes, with font-aware word wrapping and sentence-safe boundaries. Oversized atomic content goes to the full reading view. Reveal text in word batches with punctuation pauses and an instant option; announce whole segments only.
5. Compose dim/blur backdrop, sparse doodles, original layered SVG character, paper speech bubble and bottom composer using responsive grid sizing and visual viewport handling. Preserve the page, its scroll and unfinished work.
6. Add role/page suggestions, approved guide links, previous/next/reveal/stop, full reading/copy, edit/retry, new conversation and unobtrusive preferences. Add supported speech recognition with explicit start/stop.
7. Provide a configurable pose/expression map for all requested states and an asset-replacement specification. Pause animation when inactive, closed or motion is disabled.
8. Verify unit/integration boundaries and actual browser behavior on all five roles, themes, narrow/short views, zoom factors, keyboard/reduced motion, cancellation, failures, segmented/streamed responses and session cleanup. Capture synthetic-data screenshots.

## Files expected to change

- `src/components/help/dashboard-help-controls.tsx` and its CSS module; role prop at `src/components/dashboard/dashboard-role-layout.tsx`.
- New scoped scene, character, speech/reading and preference components under `src/components/help/assistant/`.
- New transport/context/dialogue modules under `src/lib/help/`, with bounded additions to the existing API/contract only where required.
- Focused unit/integration tests and `tests/e2e/character-assistant.spec.ts`; update the old Help browser test for the new accessible dialog/composer.
- This audit, implementation/asset guide and existing Help maintainer documentation.

## Security review criteria

No provider keys, private records, message attachments or account names enter the client context mapping. The authenticated role continues to filter every excerpt/citation. Validate stream frames and internal links, bound question/context/response sizes, use inert HTML text instead of model HTML, preserve request quotas, abort on close/session changes and reject stale replies. Conversation state stays in memory within the current role/account. Voice processing must be visible and user-initiated. Sensitive actions remain outside the assistant.
