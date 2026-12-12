# Proposed messaging scope and permissions

> Design review from December 2026. See the [delivery record](../release-report.md) for actual behavior and the [IT handover](../../HANDOVER.md) for current provider setup.

## Academic use cases

Students and supervisors need private research follow-up, feedback and secure exchange of drafts. Examiners and staff need private coordination without exposing confidential reports or decisions. Supervisors, administrators and the HOD need bounded groups for research, committees and postgraduate batches. Staff announcements and reminders belong in an authorized group. Formal decisions, document release, review and assessment continue through the lifecycle workflow.

## Feature priorities

| Priority | Capability | Reason and release condition |
| --- | --- | --- |
| P0 | Direct discovery, one conversation per pair, text, timestamps, history, progressive loading, drafts and retries | Core academic contact. Preserve current IDs, access and persisted messages. |
| P0 | Live updates, reconnect and duplicate prevention | Live sends, changes and unread updates need one scoped event path and an authoritative catch-up route. |
| P0 | Groups, roster and role control | Named active members, member removal and leave, activity entries, ownership transfer and restricted group history are core academic group behavior. |
| P0 | Sharing approved private academic files | PDF, Office formats, JPEG/PNG images and plain text serve common workflows. Verify storage privacy and scanning before release. |
| P0 | Account isolation, resource authorization, privacy and retention controls | Protect every list, search, event and download against access outside current membership or workflow rights. |
| P0 | Unread across devices and tabs, counters, separator and read state | Reflect the viewer's durable state. Keep manual unread independent from read receipts. |
| P0 | Keyboard access, themes, two-panel and compact layouts, loading and recovery | Keep all current roles usable across supported devices and zoom levels. |
| P0 | Scoped search and result jumps | Allow recipient lookup, conversation-name search and text search inside an authorized thread. |
| P1 | Reply, copy, reactions and edit | Useful for academic clarification. Use same-thread replies, an accessible menu, one reaction per user and an explicit edit window. |
| P1 | Hide for me and approved unsend | Handle corrections and private clutter. Enforce author rights, confirmation and approved retention semantics. |
| P1 | Group description, optional group image and delegated management | Help users distinguish groups and allow continuity through ownership transfer. Apply the file policy to images. |
| P1 | Attachment previews, cancellation, retry, drag/drop and image paste | Improve sharing. Limit inline preview types and retain a keyboard file picker. |
| P1 | Voice notes | Valuable for supervision feedback. Requires approved microphone policy, compatible recording/playback and private scanned audio. |
| P1 | Pin, mute, archive/restore, mark unread, information and shared files | Reduce noise and recover context. Preferences are scoped to the viewer. |
| P1 | Private in-app notices, membership updates and deep links | Route lightweight notices to an authorized thread. Keep SMTP and existing lifecycle notices separate. |
| P1 | Sender/date/type search filters and academic group announcements | Improve discovery in active groups. Announcements use approved staff privileges and current membership. |
| P2 | Forward eligible text | Enable only with a policy covering author rights, audience and shareability. Hold cross-thread attachments and confidential records outside initial forwarding. |
| P2 | Mentions, typing, notification sounds and waveform | Add only when academic use, consent, accessibility and event cost justify them. Default sounds off. |
| P2 | Public online presence, last seen, recording announcements and device delivery receipts | Presence and device state need independent accuracy and privacy evidence. Keep query and notification costs bounded. |
| Excluded | Calls, stories/status posts, public feeds/channels, stickers and GIF marketplaces, payments, social links, contact sync, chatbots, disappearing messages, effects, complex threads, enterprise analytics and unjustified new infrastructure | These features add privacy, moderation or operating costs outside the academic communication objectives. |

## Direct communication role matrix

Each **D** cell is the proposed continuation of current direct messaging. Active Firebase-linked accounts can discover eligible peers by official display name, initiate a pair and send text. Existing Department assignment restrictions still apply to lifecycle data. Expose no roster or permissions data through display names, chat search or group membership. Exclude self from discovery and starts. The institution can narrow these entries during approval, in which case use the same policy for every lookup and direct start.

| Initiator → recipient | Student | Supervisor | Examiner | Administrator | HOD |
| --- | --- | --- | --- | --- | --- |
| Student | D | D | D | D | D |
| Supervisor | D | D | D | D | D |
| Examiner | D | D | D | D | D |
| Administrator | D | D | D | D | D |
| HOD | D | D | D | D | D |

This policy deliberately separates contact from access to a candidate's academic records. Supervisors and examiners receive only the official display name and role here. Academic document sharing requires an independent authorization decision. Review a narrower student-to-unrelated-staff directory option if the Department wants communication limited to active supervision or examination assignments. [Current Department policy](../../../DEPARTMENT_PGLMS_V1_PERMISSION_MATRIX.md)

## Groups and elevated actions

| Actor | Create group | Manage members or group details | Share files or send text | Announcements |
| --- | --- | --- | --- | --- |
| Student | Join by authorized invitation | Leave own membership | Active member with normal file rights | Read group announcements while eligible |
| Supervisor | Create a supervision or research group | Owner/manager within approved active supervision scope | Active member with normal file rights | Send group reminders inside an owned supervision group |
| Examiner | Join committees by authorized invitation | Leave or serve as an authorized committee manager | Active member with normal file rights | Read group announcements while eligible |
| Administrator | Create an administrative group or cohort with an authorized roster | Owner/manager within group and established Department workflow | Active member with normal file rights | Send to own authorized groups |
| HOD | Create a staff committee or Department academic group | Owner/manager within group and approved roster | Active member with normal file rights | Send to own authorized groups |
| Anonymous, inactive or nonmember | Denied | Denied | Denied | Denied |

- Owner transfers ownership to an active eligible manager before leaving. A last member can archive the group. Deactivation recovery should lock management until an eligible transfer is recorded through an audited operation. No implicit Administrator or HOD access to private content accompanies recovery.
- Managers can add and remove eligible members and update details. Owners appoint managers and transfer ownership. A manager cannot remove the owner or grant new ownership. Use a transaction for membership and activity entries. Propose a starting cap of 50 active members and bound creation and membership mutations.
- Start group history at the joining sequence. Removal and leaving revoke new requests, including file access, search and subscriptions. Rejoining establishes a fresh history boundary. For relationship-scoped groups, a revoked underlying assignment ends access. For independently authorized committees, an unrelated assignment change has no effect. Role changes trigger eligibility revalidation.
- The active participant can read old direct history after peer deactivation. New sends require both accounts to be active and Firebase-linked. Enforce group eligibility and per-operation authorization on the server, including upload completion, downloads, reactions, notifications and search.
- Members share only verified files within their conversation. Academic workflow files remain protected by their original ACLs. Cross-thread forwarding requires current source and destination access and an explicit shareability policy. A copied or forwarded item must carry no source conversation identifier for viewers who lack access there.

## Decisions for review

1. Approve the direct role matrix or provide the narrower eligible contact rules. Approve eligible group starters, subgroup rosters and history from the join sequence.
2. Approve an edit and unsend policy proposed at 15 minutes, using viewer-only hiding and a conversation tombstone for approved unsends. Decide institutional retention, ownership recovery and permanent deletion before permitting irreversible cleanup. Decide whether read receipts are institution-wide or opt-in.
3. Approve a private messaging bucket and scanner arrangement. Confirm whether voice notes are in the release and approve microphone access for the messaging route. Review whether to enable forwarding, mentions, sounds or typing after essential workflows pass.
