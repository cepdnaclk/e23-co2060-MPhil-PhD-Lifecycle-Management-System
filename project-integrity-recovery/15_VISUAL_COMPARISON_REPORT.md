# Visual comparison

13 December 2026 · Chrome 160.0.8195.19 · Matched builds `6375a89` and `9be4f4c`

## Administrator first

Applications, Manage Users and Viva scheduling use the existing compact illustration component. The queue art frame went from 240 × 160 to 144 × 96 on desktop and from 208 × 139 to 128 × 85 on mobile. Each retains its own light and dark opacity pair. Applications uses 0.82 and 0.87, Users 0.85 and 0.86, Vivas 0.94 and 0.91. The frame occupies about 63% less area on mobile. The Create User action, queue title and scheduling form stay above or alongside the artwork. Error and loading states avoid the empty illustration. Other screens keep the existing calibrated artwork, including compact panels on multi-stage pages. The banner remains 344 px in the 1440 sample and hidden at 768 and below. No shared opacity, logo, font, palette or animation asset changed.

| Before at 390 px | Recovery at 390 px |
| --- | --- |
| ![Baseline applications](captures/applications-before-dark.png) | ![Recovered applications](captures/applications-after-dark.png) |
| ![Baseline login](captures/login-before-dark.png) | ![Recovered login](captures/login-after-dark.png) |

## Authentication and role pages

In light mode at 1440 × 900, Forgot password moved from x799 y551 to x529 y689. In dark mode at 390 × 844 it moved from x245 y533 to x33 y672. These recovered positions match the December 3 captures. The hit area is again 112 × 36. Every sampled recovery-build login traversal followed Email → Password → Show → Sign in → Forgot password. Dedicated recovery, reset and set-password routes remain separate.

All five roles were exercised using seeded sample records, local identity responses and actual session and role handlers. Administrator, Student, Supervisor, Examiner and Head of Department dashboards, shared Help, messaging, account and planner routes and public pages were checked through the browser. The former desktop assistant and compact sparkle control are absent. The newer responsive Help and Messages behavior remains. On phone-width group chat the composer must fit below header Help. The tall-message test checks internal scroll range, Jump to latest and position recovery.

| Capture | Theme | Baseline | Recovery |
| --- | --- | --- | --- |
| Sign in | light | [Before](captures/login-before-light.png) | [After](captures/login-after-light.png) |
| Sign in | dark | [Before](captures/login-before-dark.png) | [After](captures/login-after-dark.png) |
| Empty applications | light | [Before](captures/applications-before-light.png) | [After](captures/applications-after-light.png) |
| Empty applications | dark | [Before](captures/applications-before-dark.png) | [After](captures/applications-after-dark.png) |
| User directory | light | [Before](captures/directory-before-light.png) | [After](captures/directory-after-light.png) |
| User directory | dark | [Before](captures/directory-before-dark.png) | [After](captures/directory-after-dark.png) |
| Viva scheduling | light | [Before](captures/vivas-before-light.png) | [After](captures/vivas-after-light.png) |
| Viva scheduling | dark | [Before](captures/vivas-before-dark.png) | [After](captures/vivas-after-dark.png) |
| Progress tabs | light | [Before](captures/progress-before-light.png) | [After](captures/progress-after-light.png) |
| Progress tabs | dark | [Before](captures/progress-before-dark.png) | [After](captures/progress-after-dark.png) |
| Messages | light | [Before](captures/messages-before-light.png) | [After](captures/messages-after-light.png) |
| Messages | dark | [Before](captures/messages-before-dark.png) | [After](captures/messages-after-dark.png) |

| Additional state | 1440 × 900 | 390 × 844 |
| --- | --- | --- |
| No matching users | [light](captures/empty-users-light.png) | [dark](captures/empty-users-dark.png) |
| No theses under examination | [light](captures/empty-vivas-light.png) | [dark](captures/empty-vivas-dark.png) |
| Loading queue | [light](captures/loading-light.png) | [dark](captures/loading-dark.png) |
| Queue failure | [light](captures/error-light.png) | [dark](captures/error-dark.png) |

The directory baseline shows a valid server session rejected locally. Empty-directory and empty-viva states were verified separately. Captures use synthetic data. A generated greeting or sample timestamp can vary between sessions.

## Native zoom and reflow

Temporary Chrome profiles used a native default zoom level with a 1280 × 800 outer window. Measured pixel ratio and CSS viewport confirm the effective zoom. Each setting sampled admin overview, Applications, Users, Schedule Vivas, Admin and HOD progress, calendar, messages, Help, login, recovery and empty Applications. Separate 100% checks at 768 × 1024, 1024 × 768 and 320 × 640 included an additional empty directory. The 400% run is a high-zoom reflow check.

| Zoom | Theme | CSS viewport | Pixel ratio | Samples | Geometry flags |
| --- | --- | --- | --- | --- | --- |
| 67% | light | 1883 × 1050 | 0.67 | 12 | 0 |
| 80% | dark | 1577 × 880 | 0.8 | 12 | 0 |
| 90% | light | 1402 × 782 | 0.9 | 12 | 0 |
| 100% | dark | 1262 × 704 | 1 | 12 | 0 |
| 110% | light | 1147 × 640 | 1.1 | 12 | 0 |
| 125% | dark | 1010 × 563 | 1.25 | 12 | 0 |
| 150% | light | 841 × 469 | 1.5 | 12 | 0 |
| 175% | dark | 721 × 402 | 1.75 | 12 | 0 |
| 200% | light | 631 × 352 | 2 | 12 | 0 |
| 400% | dark | 315 × 176 | 4 | 12 | 0 |

**317 final samples** comprise 136 visits to matched templates, 12 extra account-section views, eight queue and directory states, two empty viva states, 120 native zoom checks and 39 additional reflow checks. All reached the expected route or logout destination with visible content and the requested theme. No page error, document overflow, measured artwork/action intersection or visible image decode flag in this set. A separate component run covered 75 synthetic summaries and 400 artwork renders across both sizes, with no measured banner collision or missing illustration.

The automatic checks use rendered dimensions. Offscreen checks consider main-area links, buttons, inputs and selects and exclude intentionally scrolling table regions. They cannot detect every clipped descendant, transient overlap, motion preference or focus problem. Some content needs vertical scrolling. The matrix covers a representative fixture for each screen, not every role × state × theme × zoom combination. Browser interactions and the screenshots provide additional review evidence. Physical devices, screen readers and other engines remain open.

## Individual route observations

Desktop light and mobile dark counts appear in that order. Controls are visible-size main links, buttons, inputs and selects at sampling time. Artwork counts are visible shared empty-state frames. A count can depend on fetch timing. All rows below are two actual browser visits. [Sanitized measurements for baseline and recovery](browser-samples.tsv) include request results, viewports, errors, art width and opacity.

| Sample route | Fixture | Controls | Art | Observation |
| --- | --- | --- | --- | --- |
| `/dashboard/admin/applications/sample-application-submitted` | ADMINISTRATOR | 1 / 3 | 0 / 0 | Checked |
| `/dashboard/admin/applications` | ADMINISTRATOR | 2 / 2 | 0 / 0 | Checked |
| `/dashboard/admin/assignments/examiners` | ADMINISTRATOR | 6 / 6 | 0 / 0 | Checked |
| `/dashboard/admin/assignments/supervisors` | ADMINISTRATOR | 23 / 23 | 0 / 0 | Student list reached |
| `/dashboard/admin/completions` | ADMINISTRATOR | 4 / 4 | 0 / 0 | Hydration error cleared in both samples |
| `/dashboard/admin/documents` | ADMINISTRATOR | 10 / 10 | 1 / 1 | Checked |
| `/dashboard/admin/ethics` | ADMINISTRATOR | 2 / 2 | 0 / 0 | Checked |
| `/dashboard/admin/monitoring` | ADMINISTRATOR | 24 / 24 | 0 / 0 | Checked |
| `/dashboard/admin/notification-log` | ADMINISTRATOR | 13 / 13 | 1 / 1 | Checked |
| `/dashboard/admin/outbox` | ADMINISTRATOR | 3 / 3 | 1 / 1 | Checked |
| `/dashboard/admin` | ADMINISTRATOR | 6 / 6 | 0 / 0 | Checked |
| `/dashboard/admin/progress` | ADMINISTRATOR | 12 / 12 | 0 / 0 | Four restored programme labels |
| `/dashboard/admin/proposals/evaluate` | ADMINISTRATOR | 11 / 11 | 0 / 0 | Checked |
| `/dashboard/admin/theses` | ADMINISTRATOR | 1 / 1 | 0 / 0 | Checked |
| `/dashboard/admin/users` | ADMINISTRATOR | 25 / 25 | 0 / 0 | Directory returns data with server session |
| `/dashboard/admin/vivas/schedule` | ADMINISTRATOR | 6 / 6 | 0 / 0 | Hydration error cleared in both samples |
| `/dashboard/student/documents` | STUDENT | 10 / 10 | 1 / 1 | Checked |
| `/dashboard/student/ethics` | STUDENT | 6 / 6 | 1 / 1 | Checked |
| `/dashboard/student` | STUDENT | 5 / 5 | 1 / 1 | Checked |
| `/dashboard/student/progress-reports` | STUDENT | 3 / 3 | 4 / 4 | Checked |
| `/dashboard/student/progress` | STUDENT | 1 / 1 | 0 / 0 | Checked |
| `/dashboard/student/proposals` | STUDENT | 2 / 2 | 0 / 0 | Checked |
| `/dashboard/student/theses/corrections` | STUDENT | 1 / 1 | 1 / 1 | Checked |
| `/dashboard/student/theses/submit` | STUDENT | 5 / 5 | 1 / 1 | Checked |
| `/dashboard/supervisor/applications` | SUPERVISOR | 3 / 3 | 0 / 0 | Checked |
| `/dashboard/supervisor/corrections` | SUPERVISOR | 1 / 1 | 1 / 1 | Checked |
| `/dashboard/supervisor/documents` | SUPERVISOR | 10 / 10 | 1 / 1 | Checked |
| `/dashboard/supervisor/ethics` | SUPERVISOR | 2 / 2 | 0 / 0 | Checked |
| `/dashboard/supervisor` | SUPERVISOR | 6 / 6 | 0 / 0 | Checked |
| `/dashboard/supervisor/progress-reports` | SUPERVISOR | 5 / 5 | 2 / 2 | Checked |
| `/dashboard/supervisor/proposals/evaluate` | SUPERVISOR | 7 / 7 | 0 / 0 | Checked |
| `/dashboard/supervisor/readiness` | SUPERVISOR | 1 / 1 | 1 / 1 | Checked |
| `/dashboard/supervisor/students/sample-student-01` | SUPERVISOR | 4 / 4 | 0 / 0 | Checked |
| `/dashboard/supervisor/students` | SUPERVISOR | 9 / 9 | 0 / 0 | Checked |
| `/dashboard/examiner/corrections` | EXAMINER | 1 / 1 | 1 / 1 | Checked |
| `/dashboard/examiner/documents` | EXAMINER | 10 / 10 | 1 / 1 | Checked |
| `/dashboard/examiner` | EXAMINER | 5 / 5 | 0 / 0 | Checked |
| `/dashboard/examiner/proposals` | EXAMINER | 1 / 1 | 1 / 1 | Checked |
| `/dashboard/examiner/vivas` | EXAMINER | 13 / 13 | 0 / 0 | Hydration error cleared in both samples |
| `/dashboard/hod/applications` | HOD | 7 / 7 | 0 / 0 | Checked |
| `/dashboard/hod/completions` | HOD | 1 / 1 | 2 / 2 | Checked |
| `/dashboard/hod/ethics` | HOD | 2 / 2 | 0 / 0 | Checked |
| `/dashboard/hod/examinations` | HOD | 1 / 1 | 4 / 4 | Checked |
| `/dashboard/hod` | HOD | 6 / 6 | 0 / 0 | Checked |
| `/dashboard/hod/progress` | HOD | 5 / 5 | 0 / 0 | Four programme panels |
| `/dashboard/account` | ADMINISTRATOR | 9 / 9 | 0 / 0 | Checked |
| `/dashboard/calendar` | ADMINISTRATOR | 56 / 53 | 0 / 0 | Month available |
| `/dashboard/messages` | ADMINISTRATOR | 8 / 8 | 0 / 0 | Bounded history in role suite |
| `/dashboard/help/navigate-workspace` | ADMINISTRATOR | 3 / 3 | 0 / 0 | Checked |
| `/dashboard/help` | ADMINISTRATOR | 14 / 14 | 0 / 0 | Checked |
| `/account-ready` | Public | 1 / 1 | 0 / 0 | Checked |
| `/auth/action` | Public | 2 / 2 | 0 / 0 | Checked |
| `/email-restored` | Public | 2 / 2 | 0 / 0 | Checked |
| `/email-verified` | Public | 1 / 1 | 0 / 0 | Checked |
| `/forgot-password` | Public | 2 / 2 | 0 / 0 | Checked |
| `/login` | Public | 5 / 5 | 0 / 0 | Five keyboard stops in original order |
| `/password-reset-success` | Public | 1 / 1 | 0 / 0 | Checked |
| `/recover-email` | Public | 1 / 1 | 0 / 0 | Checked |
| `/reset-password` | Public | 2 / 2 | 0 / 0 | Checked |
| `/set-password` | Public | 2 / 2 | 0 / 0 | Checked |
| `/verify-email` | Public | 1 / 1 | 0 / 0 | Checked |
| `/apply` | Public | 8 / 8 | 0 / 0 | Checked |
| `/apply/revise` | Public | 3 / 3 | 0 / 0 | Checked |
| `/apply/success` | Public | 1 / 1 | 0 / 0 | Checked |
| `/help/sign-in` | Public | 3 / 3 | 0 / 0 | Checked |
| `/help` | Public | 6 / 6 | 0 / 0 | Checked |
| `/logout` | Public | 5 / 5 | 0 / 0 | Expected return to home |
| `/` | Public | 5 / 5 | 0 / 0 | Checked |
