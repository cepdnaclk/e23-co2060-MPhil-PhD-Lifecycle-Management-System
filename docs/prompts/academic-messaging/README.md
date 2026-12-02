# Academic messaging implementation prompts

Upgrade PGSMS from private one-to-one text messaging to secure academic conversations, groups, and file sharing. The master brief requires review of the audit, proposed scope, and architecture before implementation. Read the [proposal](audit/03-scope-and-permissions.md) and [architecture](audit/04-architecture-and-validation.md) together before approving production work.

See [implementation progress](progress.md) and the [release report](release-report.md) for the current evidence and deployment requirements.

## Review package

| Document | What it covers |
| --- | --- |
| [Current application audit](audit/01-current-application.md) | Existing behavior, reusable infrastructure, and gaps |
| [Messaging research and component choices](audit/02-research-and-components.md) | Product references, accessibility, and design decisions |
| [Feature scope and permissions](audit/03-scope-and-permissions.md) | Academic use cases, priorities, role matrix, and decisions for review |
| [Architecture and validation](audit/04-architecture-and-validation.md) | Proposed data model, migration, hosting, security, performance and test plan |
| [Requirements and evidence](requirements.md) | Ownership and acceptance evidence for every numbered source section |
| [Progress record](progress.md) | Actual checks, decisions, and the next stage |

## Work prompts by stage

Each prompt specifies its prerequisites, repo entry points, deliverables, and pass conditions. Use one stage at a time. Resolve failures and record evidence in [progress.md](progress.md) before advancing. Record prerequisite evidence even when picking up a stage in a new chat. Start implementation after the owner approves the scope and architecture.

| Order | Prompt | Depends on |
| --- | --- | --- |
| 00 | [Audit and scope review](prompts/00-audit-and-review.md) | Master brief |
| 01 | [Foundation and migration](prompts/01-foundation-and-migration.md) | Approved scope and architecture |
| 02 | [Direct conversations and real-time delivery](prompts/02-direct-and-realtime.md) | 01 |
| 03 | [Messaging interface and accessibility](prompts/03-interface-and-accessibility.md) | 02 |
| 04 | [Groups and membership](prompts/04-groups-and-membership.md) | 01–03 |
| 05 | [Message actions and receipts](prompts/05-message-actions-and-receipts.md) | 02–04 |
| 06 | [Private files and voice notes](prompts/06-private-files-and-voice.md) | 04–05 and storage/scanner verification |
| 07 | [Unread, notifications, preferences and search](prompts/07-unread-notifications-and-search.md) | 02–06 |
| 08 | [Hardening and measurements](prompts/08-hardening-and-measurements.md) | 01–07 |
| 09 | [Release validation and handoff](prompts/09-validation-and-handoff.md) | 01–08 |

## Master brief

The `source/` files preserve the supplied prompt in order. Concatenating `00` through `11` reconstructs the attachment. The [requirements map](requirements.md) links the numbered sections to their owning prompts. Refer to the approved proposal for product decisions and the source for the original wording.

1. [Background and objective](source/00-background.txt)
2. [Existing application audit](source/01-existing-application-audit.txt)
3. [Research and component audit](source/02-research-and-component-audit.txt)
4. [Functional requirements](source/03-functional-requirements.txt)
5. [Notifications, unread and presence](source/04-notifications-unread-presence.txt)
6. [Interface and experience](source/05-interface.txt)
7. [Technical architecture](source/06-architecture.txt)
8. [Security and privacy](source/07-security-and-privacy.txt)
9. [Implementation planning](source/08-implementation-planning.txt)
10. [Testing and quality](source/09-testing-and-quality.txt)
11. [Scope control](source/10-scope-control.txt)
12. [Final deliverables and review instruction](source/11-final-deliverables.txt)
