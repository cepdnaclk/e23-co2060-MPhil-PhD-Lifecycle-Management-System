"use client";

import { useId, type CSSProperties } from "react";

import { CHARACTER_ARTBOARD, CHARACTER_FACE_ASSETS, CHARACTER_STATE_ASSETS, type CharacterState } from "./character-assets";
import styles from "./assistant-character.module.css";

export type { CharacterState } from "./character-assets";

type AssistantCharacterProps = {
  state: CharacterState;
  active: boolean;
  className?: string;
};

/** Original replaceable placeholder, with independently addressable illustration layers. */
export function AssistantCharacter({ state, active, className }: AssistantCharacterProps) {
  const id = useId().replaceAll(":", "");
  const inkDots = `${id}-ink-dots`;
  const paperDots = `${id}-paper-dots`;
  const sleeveClip = `${id}-sleeve`;
  const shirtClip = `${id}-shirt`;
  const appearance = CHARACTER_STATE_ASSETS[state];
  const face = CHARACTER_FACE_ASSETS[appearance.expression];
  const variables = {
    "--head-turn": `${appearance.headTilt}deg`,
    "--arm-turn": `${appearance.armTurn}deg`,
    "--book-turn": `${appearance.bookTurn}deg`,
    "--gaze-x": `${appearance.gaze[0]}px`,
    "--gaze-y": `${appearance.gaze[1]}px`,
  } as CSSProperties;

  return (
    <svg
      className={`${styles.character}${className ? ` ${className}` : ""}`}
      viewBox={`0 0 ${CHARACTER_ARTBOARD.width} ${CHARACTER_ARTBOARD.height}`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      data-character-state={state}
      data-character-art={CHARACTER_ARTBOARD.version}
      data-pose={appearance.pose}
      data-expression={appearance.expression}
      data-active={active}
      style={variables}
    >
      <defs>
        <pattern id={inkDots} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(18)">
          <circle cx="1.5" cy="1.5" r="0.7" fill="var(--character-ink)" opacity="0.48" />
        </pattern>
        <pattern id={paperDots} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-15)">
          <circle cx="1.5" cy="1.5" r="0.7" fill="var(--character-paper)" opacity="0.56" />
        </pattern>
        <clipPath id={sleeveClip}>
          <path d="M192 176q19-2 30 20l17 22 25-53 20 10q-12 48-32 66-13 12-25 0l-30-25Z" />
        </clipPath>
        <clipPath id={shirtClip}>
          <path d="M105 172q20-9 43-9 27-1 49 12l5 57 11 69q-49 17-109-2l5-60-11-31Z" />
        </clipPath>
      </defs>

      <ellipse cx="155" cy="386" rx="89" ry="6" fill="var(--character-ink)" opacity="0.15" data-layer="ground" />
      <g className={styles.body} stroke="var(--character-ink)" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" data-layer="body">
        <g data-layer="legs">
          <path d="m111 289-1 84 29 2 14-64 13 64 29-1 5-86Z" fill="var(--character-trousers)" />
          <path d="m113 301-2 60 16 2 13-54ZM169 306l8 57 17-3 4-58Z" fill={`url(#${inkDots})`} stroke="none" />
          <path d="m113 374-10 7-13 2q-6 7 8 8h40l2-17ZM165 374l1 17h44q10-3 2-8l-19-9Z" fill="var(--character-ink)" />
          <path d="m116 327 1 29m66-29 1 28" opacity="0.45" />
        </g>

        <g data-layer="far-arm">
          <path d="M112 172q-23 2-40 31l-18 40 27 13 28-40Z" fill="var(--character-maroon)" />
          <path d="m70 220-14 24 24 12 13-26Z" fill={`url(#${paperDots})`} stroke="none" />
          <path d="m57 242-4 13q-1 10 10 14l14 1 5-17" fill="var(--character-skin)" />
        </g>

        <g data-layer="torso">
          <path d="M105 172q20-9 43-9 27-1 49 12l5 57 11 69q-49 17-109-2l5-60-11-31Z" fill="var(--character-maroon)" />
          <g clipPath={`url(#${shirtClip})`} stroke="none">
            <path d="M102 209q19 57 40 89l-43 16ZM185 168l-9 144 49-4-17-103Z" fill={`url(#${paperDots})`} />
            <path d="m128 167 4 133h39l4-132Z" fill="var(--character-paper)" />
            <path d="m141 171 8 128h13l-3-127Z" fill={`url(#${inkDots})`} opacity="0.6" />
          </g>
          <path d="m126 167 7 137m40-136-3 139m-68-9q51 13 106 0" />
          <path d="m126 172-13 15 13 16m48-31 11 17-11 14" strokeWidth="2" />
          <path d="m178 220 17-1-1 21-16 1Z" strokeWidth="1.7" />
          <path d="m182 222 1-11 4-1 1 12" fill="var(--character-gold)" strokeWidth="1.6" />
          <path d="m114 265 3 16m69-23 2 17" strokeWidth="1.6" opacity="0.7" />
        </g>

        <g className={styles.book} data-layer="book-and-hand">
          <path d="m57 229 37 5-7 55-39-7Z" fill="var(--character-gold)" />
          <path d="m61 232 32 5-6 46-33-5Z" fill="var(--character-paper)" />
          <path d="m53 233-6 49 35 6 7-50Z" fill="var(--character-gold)" />
          <path d="m57 240 21 4m-22 1 20 4m-20 16 10 2" strokeWidth="1.4" opacity="0.65" />
          <path d="m81 247 1-10q2-5 5-1l1 10q11 0 9 8l-2 12q-2 7-9 6l-10-4q-6-3-4-9l3-8q2-4 6-4Z" fill="var(--character-skin)" />
          <path d="m80 255 12 4m-14 2 13 4" strokeWidth="1.6" />
        </g>

        <g className={styles.arm} data-layer="gesture-arm">
          <path d="M192 176q19-2 30 20l17 22 25-53 20 10q-12 48-32 66-13 12-25 0l-30-25" fill="var(--character-maroon)" />
          <g clipPath={`url(#${sleeveClip})`} stroke="none">
            <path d="m206 201 24 42 22 3 33-66-10-5-30 49Z" fill={`url(#${paperDots})`} />
          </g>
          <path d="m260 171 24 10 5-10-24-10Z" fill="var(--character-paper)" />
          <g className={styles.hand} data-layer="gesture-hand">
            <path d="m267 161-7-13q-7-7-5-11 2-3 7 1l8 7-5-24q-1-6 3-7 4 0 5 6l6 19 1-28q1-6 5-5 3 1 3 6l-1 26 6-20q2-6 6-4 3 1 1 7l-6 22 8-11q4-5 7-2 2 2-1 7l-13 22q-5 8-12 12Z" fill="var(--character-skin)" />
            <path d="m271 147q9-4 14 4m-4 3 1 8" strokeWidth="1.5" opacity="0.7" />
          </g>
          <path d="m214 207 5 8m17 17 6 4" strokeWidth="1.6" />
        </g>

        <path d="m136 147-2 23q17 17 34 0l-3-25Z" fill="var(--character-skin)" data-layer="neck" />
        <path d="m135 151q16 15 31-2l1 10q-16 12-32 0Z" fill={`url(#${inkDots})`} stroke="none" />

        <g className={styles.head} data-layer="head">
          <path d="M116 107q-12-10-16 1-3 14 15 20m70-22q13-11 17 0 3 13-15 23" fill="var(--character-skin)" />
          <path d="M115 80q1-27 37-28 34-1 36 29l-2 42q-3 32-32 36-29-3-37-28Z" fill="var(--character-skin)" />
          <path d="M178 91q-3 39-17 58-6 8-17 8 35 8 43-31l1-34Z" fill={`url(#${inkDots})`} stroke="none" opacity="0.65" />
          <path d="M112 111q-9-15-5-29-9-8-3-18 3-7 13-8-2-11 9-14 8-3 15 2 7-12 18-9 8 2 10 9 12-6 20 4 5 6 1 15 12 4 10 16-1 10-13 16l-5-14q-19 9-35-5-6 10-19 12l-9 23Z" fill="var(--character-hair)" />
          <path d="M112 78q9-7 16-3 10-12 24-3 7-6 18 0 8-6 19 0" stroke="var(--character-paper)" strokeWidth="1.7" opacity="0.55" />
          <path d="M113 64q11-9 20-6m14-7q8-6 13 1m13 5q9-4 13 3" stroke="var(--character-paper)" strokeWidth="1.5" opacity="0.5" />
          <path d="m108 111 5 6m82-6-4 6" strokeWidth="1.7" />
          <g className={styles.brows} data-layer="eyebrows" strokeWidth="2.7">
            <path d={face.leftBrow} />
            <path d={face.rightBrow} />
          </g>
          <g className={styles.eyes} data-layer="eyes">
            <g className={styles.pupils} fill="var(--character-ink)" stroke="none">
              <ellipse cx="135" cy="112" rx="3.1" ry="4.8" />
              <ellipse cx="170" cy="111" rx="3.1" ry="4.8" />
              <circle cx="136" cy="110" r="0.75" fill="var(--character-paper)" />
              <circle cx="171" cy="109" r="0.75" fill="var(--character-paper)" />
            </g>
          </g>
          <path d="m153 110-4 15 7 1" strokeWidth="2.1" />
          <g className={styles.mouth} data-layer="mouth">
            <path d={face.mouth} fill={face.mouthOpen ? "var(--character-ink)" : "none"} strokeWidth="2.3" />
            {face.mouthOpen && <path d="m144 138 15-1" stroke="var(--character-paper)" strokeWidth="2.5" />}
          </g>
          <path d="m125 128 6 1m43-3 6-2" stroke="var(--character-maroon)" strokeWidth="2.4" opacity="0.35" />
          <path d="m119 117 4 2m55-2 4-2" strokeWidth="1.1" opacity="0.4" />
        </g>
      </g>
      <g className={styles.thoughtMarks} data-layer="thought-marks" stroke="var(--character-gold)" strokeLinecap="round" strokeWidth="2.5">
        <path d="m208 63 10-5m-16-9 5-10m-20 5-1-10" />
        <circle cx="225" cy="80" r="3" />
      </g>
      <g className={styles.successMarks} data-layer="success-marks" stroke="var(--character-gold)" strokeWidth="2.2" strokeLinejoin="round">
        <path d="m72 96 3-9 4 8 9 2-8 5-1 9-5-7-9-1Z" />
        <path d="m218 46 2-7 3 7 7 2-6 4-1 6-4-5-6-1Z" />
      </g>
    </svg>
  );
}
