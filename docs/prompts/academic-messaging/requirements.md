# Messaging requirements and evidence

The numbers below match the master brief. The owning prompt defines the exit check. Supplementary work in later stages must reference the same source section. A row is complete when the progress record links to actual evidence or an approved scope decision.

| Section | Source requirement | Owning prompt | Required evidence |
| --- | --- | --- | --- |
| 1 | [Role and Responsibilities](source/00-background.txt) | [00](prompts/00-audit-and-review.md) | Record owners, source traceability and delivery checks. |
| 2 | [Project Background and Objective](source/00-background.txt) | [00](prompts/00-audit-and-review.md) | Map academic use cases to the approved scope and preserve lifecycle email. |
| 3 | [Understand the Existing Project](source/01-existing-application-audit.txt) | [00](prompts/00-audit-and-review.md) | Link the observed architecture, roles, storage, communications, design system and test baseline. |
| 4 | [Research Relevant Messaging Interfaces](source/02-research-and-component-audit.txt) | [00](prompts/00-audit-and-review.md) | Review first-party sources and identify which patterns transfer to PGSMS. |
| 5 | [Component Discovery and Evaluation](source/02-research-and-component-audit.txt) | [00](prompts/00-audit-and-review.md) | Select components with trade-offs, accessibility, effort, performance and reuse. |
| 6 | [Establish the Feature Scope](source/02-research-and-component-audit.txt) | [00](prompts/00-audit-and-review.md) | Record approved P0, P1, P2 and excluded capabilities with reasons. |
| 7 | [Direct Messaging](source/03-functional-requirements.txt) | [02](prompts/02-direct-and-realtime.md) | Use two eligible users for send, history, deduplication and reconnect. Use 05–07 for actions, files and scoped search. |
| 8 | [Group Messaging](source/03-functional-requirements.txt) | [04](prompts/04-groups-and-membership.md) | Verify create, roster, membership, ownership, history, activities, optional image, group files/preferences and revocation. |
| 9 | [User Discovery and Communication Permissions](source/03-functional-requirements.txt) | [01](prompts/01-foundation-and-migration.md) | Enforce the approved discovery and communication matrix for each role and resource. |
| 10 | [Message Lifecycle and Status Indicators](source/03-functional-requirements.txt) | [05](prompts/05-message-actions-and-receipts.md) | Verify sending, persisted, failed, read, edited and withdrawn states plus any approved device delivery. |
| 11 | [Message Reactions](source/03-functional-requirements.txt) | [05](prompts/05-message-actions-and-receipts.md) | Check authorized add, change, remove, counts, labels and scoped reaction member display. |
| 12 | [Replies, Forwarding, Editing and Deletion](source/03-functional-requirements.txt) | [05](prompts/05-message-actions-and-receipts.md) | Verify replies and jumps, versioned edits, hide/unsend policy and any approved forwarding. |
| 13 | [Documents, Images and Attachments](source/03-functional-requirements.txt) | [06](prompts/06-private-files-and-voice.md) | Exercise approved formats, verified storage, progress, preview, retry, cancel, download and cleanup. |
| 14 | [Voice Messages](source/03-functional-requirements.txt) | [06](prompts/06-private-files-and-voice.md) | Record capability decision and verify secure record, preview, play, seek, cancellation and denial where approved. |
| 15 | [Conversation Management](source/03-functional-requirements.txt) | [07](prompts/07-unread-notifications-and-search.md) | Verify independent pin, mute, archive, restore, unread, information and media behavior. |
| 16 | [Search Functionality](source/03-functional-requirements.txt) | [07](prompts/07-unread-notifications-and-search.md) | Verify eligible people, thread and bounded content search, approved filters and result jumps. |
| 17 | [Unread Message Management](source/04-notifications-unread-presence.txt) | [07](prompts/07-unread-notifications-and-search.md) | Match unread counts across database, inbox, shortcut and visible history. |
| 18 | [In-App Message Notifications](source/04-notifications-unread-presence.txt) | [07](prompts/07-unread-notifications-and-search.md) | Verify private direct/group and membership notices, mute, safe previews, authorized links and active-thread suppression. |
| 19 | [Online Status, Last Seen and Typing Indicators](source/04-notifications-unread-presence.txt) | [07](prompts/07-unread-notifications-and-search.md) | Record the presence, last-seen and typing decision using privacy, truthfulness and cost evidence. |
| 20 | [Main Interface Structure](source/05-interface.txt) | [03](prompts/03-interface-and-accessibility.md) | Verify desktop list and thread, compact navigation and accessible composer with approved controls. |
| 21 | [Visual Branding and Design Consistency](source/05-interface.txt) | [03](prompts/03-interface-and-accessibility.md) | Compare both themes and components against PGSMS tokens, typography and navigation. |
| 22 | [Visual Hierarchy and Information Density](source/05-interface.txt) | [03](prompts/03-interface-and-accessibility.md) | Verify content hierarchy and progressive disclosure at narrow and wide sizes. |
| 23 | [Responsive Design and Browser Zoom](source/05-interface.txt) | [03](prompts/03-interface-and-accessibility.md) | Run width, 320 CSS px, all six zoom levels, scroll, touch and mobile keyboard checks. |
| 24 | [Interaction Design and Animations](source/05-interface.txt) | [03](prompts/03-interface-and-accessibility.md) | Verify restrained transitions, focus behavior and reduced-motion support. |
| 25 | [Empty, Loading and Error States](source/05-interface.txt) | [03](prompts/03-interface-and-accessibility.md) | Test empty, progress, denial, membership, failure, offline, expiry and media states. |
| 26 | [Accessibility](source/05-interface.txt) | [03](prompts/03-interface-and-accessibility.md) | Record keyboard, focus, targets, contrast, screen reader, IME and live-region checks. |
| 27 | [Architecture and Technology Selection](source/06-architecture.txt) | [01](prompts/01-foundation-and-migration.md) | Record stack, component and dependency reuse plus approved cost and security trade-offs. |
| 28 | [Data Model](source/06-architecture.txt) | [01](prompts/01-foundation-and-migration.md) | Verify model diagram, keys, migration equivalence, transactions, retention and index usage. |
| 29 | [Real-Time Communication](source/06-architecture.txt) | [02](prompts/02-direct-and-realtime.md) | Measure live propagation, change replay, authorization, reconciliation and listener cleanup. |
| 30 | [Performance and Efficiency](source/06-architecture.txt) | [08](prompts/08-hardening-and-measurements.md) | Measure query and subscription counts, bounded history/media, frame pacing and idle work. |
| 31 | [Authentication and Authorization](source/07-security-and-privacy.txt) | [01](prompts/01-foundation-and-migration.md) | Verify session-derived user identity, auth policy and every protected resource operation. |
| 32 | [Security Requirements](source/07-security-and-privacy.txt) | [08](prompts/08-hardening-and-measurements.md) | Record realistic defensive access, content, storage, logging and concurrency checks. |
| 33 | [Privacy and Academic Data](source/07-security-and-privacy.txt) | [08](prompts/08-hardening-and-measurements.md) | Verify visibility, retention, deactivation, cleanup, preview and account cache policies. |
| 34 | [Pre-Implementation Deliverables](source/08-implementation-planning.txt) | [00](prompts/00-audit-and-review.md) | Present the twenty-point pre-implementation report and record review before code. |
| 35 | [Implementation Stages](source/08-implementation-planning.txt) | [00](prompts/00-audit-and-review.md) | Use ordered stage prompts and record actual evidence before advancement. |
| 36 | [Functional Testing](source/09-testing-and-quality.txt) | [09](prompts/09-validation-and-handoff.md) | Run approved feature journeys against authenticated synthetic infrastructure and update coverage. |
| 37 | [Multi-Role Testing](source/09-testing-and-quality.txt) | [09](prompts/09-validation-and-handoff.md) | Verify all five roles, allowed/denied relationships, revocation, logout and account switching. |
| 38 | [Reliability and Edge-Case Testing](source/09-testing-and-quality.txt) | [08](prompts/08-hardening-and-measurements.md) | Verify slow/offline retries, pending media, duplicates, races, stale sessions and errors. |
| 39 | [Visual and Responsive Audit](source/09-testing-and-quality.txt) | [09](prompts/09-validation-and-handoff.md) | Inspect all supported widths, zooms, themes, long content and interaction states. |
| 40 | [Security Testing](source/09-testing-and-quality.txt) | [08](prompts/08-hardening-and-measurements.md) | Verify defensive permission checks, storage rules and safe rendering in isolation. |
| 41 | [Performance Testing](source/09-testing-and-quality.txt) | [08](prompts/08-hardening-and-measurements.md) | Record workload, target, samples and p50/p95 across messaging, media and rendering. |
| 42 | [Regression Testing](source/09-testing-and-quality.txt) | [09](prompts/09-validation-and-handoff.md) | Recheck auth, lifecycle, notifications, docs, profiles, themes, navigation and build. |
| 43 | [Features Generally Outside the Initial Scope](source/10-scope-control.txt) | [00](prompts/00-audit-and-review.md) | Review explicit exclusions and record rationale for any approved exception. |
| 44 | [Required Final Output](source/11-final-deliverables.txt) | [09](prompts/09-validation-and-handoff.md) | Deliver the final report with screenshots, architecture, test results, limits and deployment guidance. |
| 45 | [Development Rules](source/11-final-deliverables.txt) | [09](prompts/09-validation-and-handoff.md) | Verify clean diffs, readable code, real feature paths, focused Git history and preservation of user edits. |
| 46 | [Final Acceptance Criteria](source/11-final-deliverables.txt) | [09](prompts/09-validation-and-handoff.md) | Trace final release acceptance to actual results or explicit approved exceptions. |

The final [initial instruction](source/11-final-deliverables.txt) sets the review gate. [Stage 00](prompts/00-audit-and-review.md) presents the proposal and records approved scope before implementation starts.
