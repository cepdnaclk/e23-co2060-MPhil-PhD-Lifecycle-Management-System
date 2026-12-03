# Character-led workspace guide

Implemented 3 December 2026. The person and environmental illustrations are intentionally temporary placeholders, as requested. The character is unnamed. Existing application branding and the 44px sparkle entry point are preserved.

## Audit and implementation

The [pre-implementation audit](CHARACTER_ASSISTANT_AUDIT.md) records the inspected architecture, permissions, existing services, limitations and implementation plan. The application has five roles, including Head of Department. The guide is implemented once in the shared dashboard shell and receives its role from that shell.

Opening the existing sparkle button reveals a translucent, blurred view of the current workspace, sparse doodles, a layered human character, an organic paper speech bubble and a separate floating composer. The dashboard remains mounted and its page, scroll and unfinished work are preserved. On narrow screens the character becomes a small portrait below the bubble. Short windows have a scrollable scene and sticky composer. Visual viewport changes adjust the usable height when a mobile keyboard opens.

## Components and state

| Module | Responsibility |
| --- | --- |
| `src/components/help/dashboard-help-controls.tsx` | Existing Help/sparkle launchers and one controlled Radix dialog |
| `src/components/help/assistant/assistant-scene.tsx` | Scene composition, preferences, reading view, prompt controls, session cleanup and character-state selection |
| `assistant-scene.module.css` | Scoped backdrop, layout, themes, entrances/exits and responsive composition |
| `assistant-character.tsx`, `character-assets.ts`, character CSS | Replaceable SVG layers, pose/expression mapping and meaningful motion |
| `assistant-doodles.tsx` and doodle CSS | Replaceable decorative environment |
| `assistant-dialogue.tsx` and dialogue CSS | Measured pagination, progressive reveal, manual continuation, reading renderer and accessible segment announcements |
| `use-assistant-conversation.ts`, `src/lib/help/conversation.ts` | Explicit request state, cancellation and stale-result protection |
| `use-assistant-viewport.ts`, `use-assistant-voice.ts` | Visible viewport/motion state and optional browser dictation |
| `src/lib/help/dialogue.ts` | Pure semantic block adaptation, font-aware segmentation, stable append buffering and copy output |
| `src/lib/help/assistant-context.ts`, `follow-up.ts` | Static role/page suggestions and bounded topic continuation |
| `src/lib/help/assistant-protocol.ts`, `assistant-transport.ts` | Validated, bounded JSON/NDJSON transport independent of presentation |

The request reducer has `idle`, `thinking`, `presenting`, `complete`, `cancelled` and `error` phases. Request IDs and AbortControllers prevent an old response from overwriting a newer conversation. The visual lifecycle adds entrance/greeting, listening, reading, talking, waiting and farewell. Character mappings also support thinking, explaining, success, warning and confused states for extension. All fifteen requested character states have explicit replaceable pose/expression mappings in the [asset specification](CHARACTER_ASSISTANT_ASSETS.md).

Ordinary closing aborts generation and microphone activity, retaining the draft and last response in component memory. A new conversation, account/session change, role remount or page reload clears conversation content. No prompts, replies or audio are stored in localStorage. Only reading speed is remembered. The application's existing session-change event also reloads protected pages.

## Dialogue behavior

- Approved Help responses become semantic headings, numbered steps and guide references. Paragraph sentences, list items and links remain intact. Actual available width, height, line height and canvas font metrics determine page budgets. Geometry is measured on opening, resizing and font readiness, not for every character.
- Words reveal at unhurried, natural or quick speeds, with punctuation pauses. Instant mode and reduced motion expose the complete segment. Clicking ordinary bubble text or using the Reveal button finishes the current segment. Continuing, returning, revealing and reading never send another AI request.
- A small continuation control appears only after the segment is complete and more content exists. Pages never advance automatically. Previous/next controls and a part count let the user set the pace.
- Completed streamed sections append to a buffer without replacing the current segment. The character talks while words appear and relaxes while the user reads. A small content ResizeObserver animates bubble expansion when line/block height changes, without repeated forced layout calculations.
- Oversized indivisible content gets an invitation to the full reading panel. The semantic renderer also supports explicit bold/link marks, bullets, headings, reference/action links, tables and code blocks. Raw model HTML is never interpreted. The current provider only returns approved documentation steps and citations; it cannot generate arbitrary reports or code.
- The full response remains selectable, copyable and readable with headings/lists/links. Opening reading preferences or the reading panel pauses the dialogue and retains its current page.

## Supported controls

Text input supports multiple lines, Enter to send, Shift+Enter for a new line and IME composition. The textarea grows to a bounded height. Users can stop a request, retry, edit the previous prompt, ask a topic follow-up, copy/open the full response, start again and close the scene. Duplicate submissions are blocked synchronously. Escape first dismisses the relevant secondary interaction, then closes the guide. Radix traps modal focus and restores it to the sparkle button.

The screen reader receives complete segments, not word-by-word updates. Artwork is decorative. Essential state and errors appear in HTML. App motion controls, system reduced motion and background-tab visibility are respected. Animation and microphone activity stop when the scene closes; voice also stops when the tab is hidden.

## Provider and security boundary

The existing `POST /api/help/assistant` retains cookie authentication, current-role validation, CSRF protection, bounded bodies, private/no-store responses and quotas. The optional `previousQuestion` is capped at the existing 300-character question limit. Only recognized short referential follow-ups inherit its topic. Concrete new questions use their own intent. Unsafe inherited questions cannot reach the provider.

The browser requests `application/x-ndjson`; clients requesting JSON still receive the original response. The server validates the provider's complete selection before emitting approved section frames followed by a completion frame. This is **validated section streaming**, not raw model-token streaming. The client validates every frame, accepted guide URL, section count and byte limit, and detects empty, interrupted, duplicate and malformed streams.

Provider configuration remains optional. The app supplies only vocabulary from authorized guides and short approved excerpts, not dashboard records, names, uploaded documents or raw questions. Static page hints are exact route allowlists; dynamic IDs and query values are not copied into prompts. The assistant explains workflows and links to checked guides. It does not inspect private case statuses, calculate real deadlines or execute academic actions. Existing documentation links lead to the permitted workflow routes.

## Optional voice and unsupported attachments

Set `NEXT_PUBLIC_PGSMS_HELP_VOICE_ENABLED=true` **before building** to enable browser dictation on supported browsers. This also enables same-origin microphone permission on dashboard routes in `next.config.mjs`. It defaults to false and unsupported browsers omit the control. The UI explains that the browser may send audio to its speech service, requires explicit start, shows listening state, handles denial/unavailability, and places the transcript into the draft for review. It never sends the transcript automatically. No PGSMS transcription server or audio storage was added. The implementation follows the browser [SpeechRecognition API](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition).

Document/image attachment ingestion is unavailable. Existing messaging and academic uploads are workflow-bound and are not repurposed for the assistant. There is no inactive attachment button. A future ingestion service needs its own validated file limits, malware/extraction handling, authorization, retention policy and consent before a control is added.

## Replace the placeholders

The complete [illustration asset specification](CHARACTER_ASSISTANT_ASSETS.md) lists formats, artboards, transparent layers, pivots, colors, naming, themes and state mappings. Replace the named SVG layers/facial paths in the character renderer and mapping, and replace the environment SVGs independently. Keep the renderer's `state`, `active` and optional `className` props. The conversation, provider and pagination code do not need to change. The current inline SVG has no external asset-loading failure path.

## Verification

Verification uses only synthetic accounts and disposable loopback PostgreSQL/Firebase services. No live AI provider, real microphone recording, production academic records or external message delivery is used.

- Unit/integration coverage includes authorized topic continuation, unsafe input rejection, output validation, fragmented UTF-8 stream buffering, truncated/oversized/unsafe streams, cancellation races, sentence/link preservation, semantic page budgets, oversized reading fallback and conversation cleanup.
- `tests/e2e/character-assistant.spec.ts` exercises all five roles against the real authenticated fallback service, plus deterministic answer/error/voice fixtures. It covers focus restoration, draft/scroll retention, one-request pagination, full reading/edit, cancellation/retry, session expiration/change, reveal preferences, light/dark, 320px through desktop, short landscape windows and accessibility scans.
- All requested factors (67%, 80%, 90%, 100%, 110%, 125%, 150%, 175%, 200%) are exercised as equivalent CSS viewports. Native browser-toolbar zoom and a physical mobile keyboard require a device check; they are not claimed as tested.
- Dictation browser tests use a simulated recognition service for denial and transcript delivery. Recognition quality and real microphone/device permissions remain deployment checks.
- Existing Help browser tests retain launcher size/position, mobile navigation, all role guide destinations and public/private access assertions.

### Final results — 3 December 2026

| Check | Result |
| --- | --- |
| Project unit/integration suite | 636 passed, 13 optional database tests skipped across 140 files; executed with the documented default `SESSION_COOKIE_NAME=pglms_session` |
| Real local database quota check | 1 passed, including concurrent quota reservations |
| Production browser regression | All 18 checks passed across `character-assistant.spec.ts` and `help.spec.ts` |
| Accessibility | No serious/critical axe findings in the tested assistant light/dark scenes and existing Help checks |
| Production build | Passed, including TypeScript and generation of all 114 static pages |
| Typecheck, lint and whitespace validation | Passed |

The production preview used a separate ignored output directory, the existing dependencies/assets, a disposable local database and the Firebase Auth emulator. Provider generation stayed disabled. Deterministic answer/stream/error/voice fixtures exercise those UI states without using real academic data or an external provider. The existing development-server run also exercised the role flows and responsive composition; final aggregate results above come from the production build.

Reproduce the project checks with `npm run typecheck`, `npm run lint` and `npm test -- tests/unit tests/integration`. The existing session-route fixture assumes the default cookie name; set `SESSION_COOKIE_NAME=pglms_session` in the test process when the local environment overrides it. Run `tests/integration/help-quota.test.ts` with `TEST_DATABASE_URL` pointing to a migrated disposable loopback database. For the browser suite, provide synthetic credentials as described in `HELP_CENTER.md`, set `PLAYWRIGHT_BASE_URL`, and enable `NEXT_PUBLIC_PGSMS_HELP_VOICE_ENABLED=true` in both the test preview build and test process to include the simulated dictation case. Keep provider configuration empty for fallback verification. Standard Vitest discovery can follow ignored scratch dependency junctions; specifying the two project test directories avoids running dependency-package tests.

Screenshots captured and inspected from the production preview:

- [Desktop, light theme](../../output/assistant-review/light-1440.png)
- [Desktop, dark theme](../../output/assistant-review/dark-1440.png)
- [Mobile, light theme](../../output/assistant-review/light-390.png)
- [Mobile, dark theme](../../output/assistant-review/dark-390.png)

The screenshots are local review artifacts under the ignored `output/` directory. Remaining external work is supplying the final character/environment artwork, approving/configuring a live provider if desired, and device testing for actual microphone recognition, physical mobile keyboards and browser-toolbar zoom. Attachment ingestion requires a separate backend capability; it is not represented as an implemented feature.
