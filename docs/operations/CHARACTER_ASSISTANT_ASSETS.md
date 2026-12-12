# Character illustration and motion specification

The assistant is intentionally unnamed. Its current artwork is a **temporary, replaceable placeholder**. It uses an academic book, warm paper, irregular ink contours, maroon clothing, muted gold and halftone shading to fit the existing dashboard illustrations.

Include artwork changes in the application commit and follow the [release procedure](GATED_SUPABASE_RELEASE.md). The three private Supabase buckets are reserved for user content.

## Source and rendering contract

- `src/components/help/assistant/assistant-character.tsx` renders a transparent, decorative inline SVG with `viewBox="0 0 320 400"`. Its props are `{ state: CharacterState; active: boolean; className?: string }`.
- `character-assets.ts` exports the state union, complete state-to-pose/expression mapping, facial paths and artboard metadata. UI lifecycle code only chooses a state; it does not manipulate SVG paths.
- `assistant-character.module.css` provides semantic art colors, transforms and restrained motion. Its colors are scoped to the character, so replacing them does not change the application branding.
- `assistant-doodles.tsx` and its CSS module supply transparent, low-contrast edge illustrations. The center remains available for dialogue and controls. Narrow layouts omit most marks.
- Inline shapes do not depend on network image loading. Each mounted character uses unique React `useId`-derived pattern/clip IDs, allowing several independent preview instances.

The scene may crop the illustration around `y=300` for a waist-up presentation. Keep the face between `x=100…202, y=35…160`, shoulders around `y=175`, hand gestures inside the artboard, and a transparent margin around these features. The SVG is decorative and exposes no text to assistive technology; the scene supplies all meaningful state information as HTML.

## State and reusable layer mapping

| Interaction state | Reusable pose | Expression and gaze | Intended behavior |
| --- | --- | --- | --- |
| Entrance | Welcome | Warm, looking ahead | Scene fades/slides the character into place; initial welcoming hand |
| Greeting | Welcome | Warm smile | Two gentle hand waves, then still |
| Idle | Rest | Relaxed, centered gaze | Seven-second breathing, occasional blink |
| Listening | Listen | Raised attentive eyebrows, head tilted toward user | Calm attention; the scene separately shows active voice status |
| Reading | Read | Downward gaze | Head tilts toward the held book/prompt |
| Thinking | Consider | Upward gaze, uneven eyebrows | Thought marks appear; thoughtful head tilt |
| Searching | Read | Down-left gaze | Small book movement; restrained thought marks |
| Explaining | Explain | Open speaking mouth, gaze toward bubble | Gentle hand gesture and mouth motion |
| Talking | Explain | Open speaking mouth | Subtle mouth motion only during text presentation |
| Waiting | Rest | Relaxed smile | Stops talking and returns to a patient pose |
| Success | Welcome | Broad positive expression | Small star marks and brief positive hand gesture |
| Warning | Listen | Concerned eyebrows, calm closed mouth | Attentive static expression |
| Confused | Consider | Uneven brows, slight sideways mouth | Head tilt and thought marks |
| Error | Rest | Concerned, slightly lowered gaze | Apologetic still pose; actual error is selectable HTML |
| Farewell | Welcome | Warm smile | Brief wave while the scene exits |

All fifteen states have complete explicit entries in `CHARACTER_STATE_ASSETS`. Add or replace poses by updating this mapping rather than adding network or dialogue decisions to the renderer. A renderer may reuse a pose for several states while changing its expression and eye direction.

## Production asset inventory

All assets must have transparent backgrounds. Prefer clean SVG paths with no scripts, embedded raster images, foreignObject, fonts or external references. The production master can use a larger canvas, but export normalized coordinates matching the supplied viewBoxes. Do not render dialogue text in artwork.

| Asset | Format and artboard | Required layers / pivots | Naming and state use |
| --- | --- | --- | --- |
| Base figure | Layered SVG, 320×400 | `ground`, `body`, `legs`, `torso`, `neck`; body pivot `(152,301)` | `character-base.svg`, every state |
| Greeting pose | Layered SVG, 320×400 | Shared body plus `gesture-arm`, `gesture-hand`; shoulder `(195,183)`, wrist `(278,165)` | `pose-welcome.svg`, entrance/greeting/farewell |
| Idle pose | Layered SVG, 320×400 | Relaxed arms and shared torso | `pose-rest.svg`, idle/waiting |
| Thinking pose | Layered SVG, 320×400 | Head, arms and optional thought marks; head pivot `(151,157)` | `pose-consider.svg`, thinking/confused |
| Talking pose | Shared figure + face SVG | `mouth` pivot `(152,137)`, eyes and eyebrows independently editable | `face-speaking.svg`, talking |
| Explaining pose | Layered SVG, 320×400 | Open hand gesture toward the right-hand bubble | `pose-explain.svg`, explaining/talking |
| Listening pose | Layered SVG, 320×400 | Tilted head, attentive eyebrows, still open posture | `pose-listen.svg`, listening/warning |
| Reading pose | Layered SVG, 320×400 | `book-and-hand`, downward head; book pivot `(78,252)` | `pose-read.svg`, reading |
| Searching pose | Reading pose + book/paper layer | Independent paper/book layer and gaze | `prop-search-paper.svg`, searching |
| Waiting pose | Rest pose + warm face | Still mouth, breathing only | Reuse `pose-rest.svg`, waiting |
| Success expression | Face + star SVGs | Smile, brows and sparse stars | `face-pleased.svg`, success |
| Concerned expression | Face SVG, same character coordinates | Concerned eyebrows, closed mouth, centered gaze | `face-concerned.svg`, warning/error |
| Error expression | Concerned face + gentle head tilt | No flashing, shaking or distress loop | Reuse `face-concerned.svg`, error |
| Farewell pose | Welcome pose | Shared hand pivot; short wave | Reuse `pose-welcome.svg`, farewell |
| Facial expression set | Layered SVG in character coordinates | `head`, `eyebrows`, `eyes`, `mouth`; eye pivot `(152,111)` | `face-warm/attentive/thoughtful/speaking/pleased/concerned/uncertain.svg` |
| Hand and arm set | Layered SVG in character coordinates | `far-arm`, `gesture-arm`, `gesture-hand` | `arm-rest/welcome/listen/explain.svg` |
| Halftone shading | SVG pattern, 5×5 units | Independent ink/paper dots, clipped within clothing | `texture-halftone.svg`, every pose |
| Speech outline | SVG or CSS border, normalized 1000×360 | Organic closed outline, scalable without distorting text | `speech-outline.svg`, dialogue scene |
| Speech tail | SVG, normalized 80×70 | Separate shape pointing toward character; same fill/stroke as outline | `speech-tail.svg`, dialogue scene |
| Environmental doodles | Separate SVGs, 150×150 or similar | Sparse stars, paper, small plant, birds, curved marks | `doodle-stars/paper/plant/marks.svg`, scene edges |

## Colors and theme behavior

Use the semantic variables from the renderer: `--character-paper`, `--character-skin`, `--character-ink`, `--character-hair`, `--character-maroon`, `--character-gold`, `--character-trousers`. Avoid hard-coded colors within production paths. The existing placeholder keeps a warm cream face and paper in both themes, with slightly lifted maroon and gold in dark mode. Strong ink outlines preserve legibility against the dimmed dashboard. Doodles are deliberately quieter than the figure and speech text.

Halftone marks should remain small, restrained and clipped. A replacement may use a flatter texture on small screens if dense dots produce moiré. Do not add gradients, glow, continuous confetti or filters that make the illustration differ from the editorial dashboard style.

## Motion expectations

Motion runs only when all of these conditions hold: the renderer's `active` prop is true, the application has `html[data-motion="on"]`, and the operating system has not requested reduced motion. The scene is responsible for setting character `active=false` when closed or the tab is hidden. Doodles also subscribe to page visibility directly. A disabled animation still displays the correct static pose and expression.

Transforms use explicit artboard pivots, with roughly 320ms pose transitions. Breathing is a small 7s cycle; blinking is an occasional 7.7s cycle. Welcome waves stop after two cycles. Talking mouth motion and explaining gestures stop when the scene enters waiting. Searching moves the book a few pixels. Decorative drift is 13s with only a few pixels of movement. No whole-character bounce or expensive animated SVG filter is used.

The scene owns entrance/exit timing and speech synchronization, while this module owns only pose and visual motion. Do not add request timers or text-reveal logic to the art component.

## Replacing the placeholder

1. Prepare the production SVG with the same artboard and named groups. Preserve the stated shoulder, wrist, head and mouth pivots, or update them together in the scoped CSS.
2. Replace vector shapes inside the corresponding `data-layer` groups in `assistant-character.tsx`. Keep the component props and unique pattern/clip IDs. Reuse semantic fills and strokes.
3. Replace facial `d` paths and adjust pose/gaze/rotation entries in `character-assets.ts`. Each state must continue to map to a complete pose and expression.
4. If a new figure needs entirely different structure, replace the renderer internally while keeping its public props. Conversation, network and dialogue code remain unchanged.
5. Replace doodle shapes independently. Keep `pointer-events: none`, `aria-hidden` and responsive omissions. Outline/tail art belongs to the scene and can be replaced without editing the character.
6. Preview every state on light and dark backdrops, at small/mobile sizes and with motion off. Verify that no hand, face or tail overlaps readable dialogue or controls. Check text remains usable if every decorative SVG is hidden.
7. Update `CHARACTER_ARTBOARD.version` to identify the production set and remove the placeholder qualification from this document when the final assets have been reviewed.

If storing the final exports separately, use `public/assistant/character/` for pose/face/prop masters and `public/assistant/environment/` for doodles. Keep editable source masters outside the runtime bundle. Inline the required sanitized layers or use an explicit asset adapter; never fetch arbitrary SVG supplied in a response.
