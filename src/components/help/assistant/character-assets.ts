/** Original temporary artwork. Replace the named layers without changing conversation logic. */
export const CHARACTER_STATES = [
  "entrance", "greeting", "idle", "listening", "reading", "thinking", "searching",
  "explaining", "talking", "waiting", "success", "warning", "confused", "error", "farewell",
] as const;

export type CharacterState = (typeof CHARACTER_STATES)[number];
export type CharacterPose = "rest" | "welcome" | "listen" | "read" | "consider" | "explain";
export type CharacterExpression = "warm" | "attentive" | "thoughtful" | "speaking" | "pleased" | "concerned" | "uncertain";

export type CharacterAssetMapping = {
  pose: CharacterPose;
  expression: CharacterExpression;
  headTilt: number;
  gaze: readonly [number, number];
  armTurn: number;
  bookTurn: number;
};

/** One mapping per interaction state; poses and facial layers can be replaced independently. */
export const CHARACTER_STATE_ASSETS: Record<CharacterState, CharacterAssetMapping> = {
  entrance: { pose: "welcome", expression: "warm", headTilt: -5, gaze: [1, 0], armTurn: -8, bookTurn: 0 },
  greeting: { pose: "welcome", expression: "warm", headTilt: -4, gaze: [1, 0], armTurn: -12, bookTurn: 0 },
  idle: { pose: "rest", expression: "warm", headTilt: 0, gaze: [0, 0], armTurn: 32, bookTurn: 3 },
  listening: { pose: "listen", expression: "attentive", headTilt: -8, gaze: [2, 0], armTurn: 24, bookTurn: 0 },
  reading: { pose: "read", expression: "attentive", headTilt: 7, gaze: [-2, 4], armTurn: 40, bookTurn: -9 },
  thinking: { pose: "consider", expression: "thoughtful", headTilt: 7, gaze: [2, -3], armTurn: -32, bookTurn: 0 },
  searching: { pose: "read", expression: "thoughtful", headTilt: 4, gaze: [-3, 3], armTurn: 36, bookTurn: -12 },
  explaining: { pose: "explain", expression: "speaking", headTilt: -3, gaze: [3, 0], armTurn: 9, bookTurn: 0 },
  talking: { pose: "explain", expression: "speaking", headTilt: -3, gaze: [1, 0], armTurn: 4, bookTurn: 0 },
  waiting: { pose: "rest", expression: "warm", headTilt: 2, gaze: [1, 0], armTurn: 32, bookTurn: 3 },
  success: { pose: "welcome", expression: "pleased", headTilt: -6, gaze: [1, -1], armTurn: -15, bookTurn: -3 },
  warning: { pose: "listen", expression: "concerned", headTilt: 3, gaze: [0, 0], armTurn: 22, bookTurn: 0 },
  confused: { pose: "consider", expression: "uncertain", headTilt: 10, gaze: [2, -1], armTurn: 15, bookTurn: 4 },
  error: { pose: "rest", expression: "concerned", headTilt: -7, gaze: [0, 2], armTurn: 33, bookTurn: 2 },
  farewell: { pose: "welcome", expression: "warm", headTilt: -5, gaze: [1, 0], armTurn: -10, bookTurn: 0 },
};

export const CHARACTER_FACE_ASSETS: Record<CharacterExpression, {
  leftBrow: string;
  rightBrow: string;
  mouth: string;
  mouthOpen: boolean;
}> = {
  warm: { leftBrow: "M127 100q8-6 15-2", rightBrow: "M162 98q9-3 15 3", mouth: "M139 136q13 13 26-2", mouthOpen: false },
  attentive: { leftBrow: "M127 97q8-5 15-1", rightBrow: "M161 96q9-3 16 3", mouth: "M143 138q9 5 17-1", mouthOpen: false },
  thoughtful: { leftBrow: "M126 100q8-4 16-2", rightBrow: "M162 95q8-4 15 0", mouth: "M145 139q7-3 15-1", mouthOpen: false },
  speaking: { leftBrow: "M127 99q8-5 15-1", rightBrow: "M162 97q9-3 15 3", mouth: "M140 135q12 3 25-2q-1 17-13 16q-9-1-12-14Z", mouthOpen: true },
  pleased: { leftBrow: "M126 96q8-5 16-1", rightBrow: "M162 95q9-4 16 2", mouth: "M137 134q16 6 30-2q-3 18-17 18q-10-2-13-16Z", mouthOpen: true },
  concerned: { leftBrow: "M127 103q8-1 15-6", rightBrow: "M162 96q7 6 15 7", mouth: "M143 140q9-4 17 0", mouthOpen: false },
  uncertain: { leftBrow: "M127 103q8-3 15-2", rightBrow: "M162 94q9-4 16 1", mouth: "M141 140q7-4 12-1t9-2", mouthOpen: false },
};

export const CHARACTER_ARTBOARD = { width: 320, height: 400, version: "editorial-placeholder-v1" } as const;
