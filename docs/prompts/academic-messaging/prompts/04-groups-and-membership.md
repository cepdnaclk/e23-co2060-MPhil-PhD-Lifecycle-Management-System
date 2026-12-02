# Groups and membership

**Objective** Support focused academic groups with server-controlled eligibility, management and history.

## Starting point

Read the approved [group matrix](../audit/03-scope-and-permissions.md), existing assignment models in `prisma/schema.prisma`, [Department permissions](../../../DEPARTMENT_PGLMS_V1_PERMISSION_MATRIX.md), and stage 01–03 evidence in [progress.md](../progress.md). Reuse shared conversation and event services.

## Work

1. Create groups with bounded name, optional description, named owner and eligible initial members. Add an optional image through stage 06's verified storage path. Provide accessible creation and information views with bounded member search.
2. Enforce owner, manager and member capabilities. Implement eligible add and remove, leave, management assignment, valid ownership transfer, policy-driven group availability and deactivation recovery. Validate the relationship or approved roster for the specific group scope.
3. Enforce join sequence and membership revocation in reads, sends, group roster queries, access to related resources and live changes. Produce ordered group activity messages and publish scoped refresh signals. Model rejoin and relationship changes explicitly.
4. Keep group text, replies, reactions, search, attachments, mute and archive integrated through stage 05–07 contracts. Evaluate mentions through the approved scope and enable only when recipient access and notification rules are covered.

## Acceptance checks

- Approved staff create groups and manage eligible rosters. Unapproved actors, ordinary members and manager/owner privilege boundaries are exercised through server entry points.
- New or rejoining members see only their eligible history. Removal, leave, assignment revocation and deactivation stop access to protected history, search, files and future events. Owner transfer and concurrent membership/sends produce consistent state.
- Group details and activity labels stay usable with long names and many members. Group identity, text, and updates work in multiple synthetic browser sessions and fit compact layouts.
