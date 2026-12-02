# Audit and scope review

**Objective** Establish the approved academic messaging scope before production implementation.

## Starting point

Read the [master brief](../README.md#master-brief), `AGENTS.md`, `package.json`, Prisma models and migration policy, the [current application audit](../audit/01-current-application.md), and the [requirements map](../requirements.md). Inspect overlapping working-tree changes. Use repository and synthetic evidence.

## Work

1. Trace Firebase session and canonical user resolution through the messaging page, route wrappers, database queries and current component states. Inspect role assignments, storage capabilities, notification/email flows, activity signals, theme tokens, accessibility and tests.
2. Research suitable patterns in first-party product documentation. Compare alternatives, drawbacks, privacy, accessibility, integration cost and performance. Use the supplied screenshot only for patterns it actually shows. Record missing design inputs alongside their impact.
3. Define academic use cases, P0/P1/P2/excluded priorities, role-to-role eligibility, edge cases and interface choices. Propose a data model diagram, additive migration plan, real-time transport, storage, notifications, security, validation and performance budgets.
4. Record the proposed files, dependencies, milestones and unresolved decisions. Present the [scope](../audit/03-scope-and-permissions.md) and [architecture](../audit/04-architecture-and-validation.md) for owner review. Record the approved decisions in [progress.md](../progress.md) before opening stage 01.

## Acceptance checks

- The proposal covers the twenty items in source §34. Repository claims link to actual code. Time-sensitive claims link to first-party sources.
- Every numbered source section has a responsible prompt and checkable evidence. Source chunks reconstruct the original attachment.
- The owner has reviewed direct eligibility, group creation and history, edit/unsend, retention, and release conditions for files and voice before dependent production work.
