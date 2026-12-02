# Messaging interface and accessibility

**Objective** Fit the inbox, thread and composer into the existing PGSMS dashboard at desktop and compact widths.

## Starting point

Use the approved [component choices](../audit/02-research-and-components.md), `src/components/messages/`, `src/app/dashboard/messages/page.tsx`, shared `src/components/ui/`, and `src/components/dashboard/dashboard-role-layout.tsx`. Confirm stage 02 evidence. Read the applicable installed Next.js layout, client boundary and CSS guides.

## Work

1. Extend the two-panel desktop layout and compact list/thread flow. Keep the floating Messages shortcut, theme colors, spacing, rounded surfaces, typography and icon style. Build a scrollable list with authorized preview, timestamp, unread and selected states, and space-efficient controls for later approved capabilities.
2. Render safe grouped bubbles, dates, sender context, timestamps and honest delivery/read indicators. Keep viewport context when loading history and give a jump action when new messages arrive while reading older content.
3. Keep an accessible multiline composer and explicit send button. Document keyboard shortcuts and avoid unintended sends during IME composition. Preserve focus on compact navigation and close, retry and error actions. Mount controls for approved capabilities as their backend paths arrive.
4. Implement useful empty, loading, permission, unavailable, expired, offline and reconnecting states. Add upload/voice/membership failures when those stages land. Use meaningful accessible names, non-color status cues, restrained live announcements and reduced-motion behavior.

## Acceptance checks

- Each role can open and use Messages, with keyboard-visible focus, correct mobile focus restoration and understandable screen-reader labels. Check contrast and target size in both themes. Synthetic screenshots establish visual integration.
- Compose and recover at desktop, laptop, tablet, mobile and 320 CSS px. Verify 80%, 100%, 125%, 150%, 175%, and 200% zoom, long names/body/counters and mobile keyboard access. Record real browser zoom separately from viewport approximations.
- History loading preserves scroll anchoring. New messages respect users reading older content. Errors and empty views include the appropriate recovery path. No placeholder actions appear.
