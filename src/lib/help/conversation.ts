import type { HelpReply } from "./contract";

export type ConversationPhase = "idle" | "thinking" | "presenting" | "complete" | "cancelled" | "error";

export type ConversationState = {
  phase: ConversationPhase;
  requestId: number | null;
  reply: HelpReply | null;
  previousReply: HelpReply | null;
  lastQuestion: string;
  previousQuestion: string;
  notice: string;
  sessionExpired: boolean;
};

export const initialConversation: ConversationState = {
  phase: "idle", requestId: null, reply: null, previousReply: null,
  lastQuestion: "", previousQuestion: "", notice: "", sessionExpired: false,
};

export type ConversationEvent =
  | { type: "start"; id: number; question: string; previousQuestion: string }
  | { type: "reply"; id: number; reply: HelpReply }
  | { type: "finish"; id: number; reply: HelpReply }
  | { type: "fail"; id: number; message: string; sessionExpired: boolean }
  | { type: "cancel" }
  | { type: "reset" };

/** Request IDs make late network/stream completions inert after stop, reset or close. */
export function conversationReducer(state: ConversationState, event: ConversationEvent): ConversationState {
  if (event.type === "reset") return initialConversation;
  if (event.type === "start") return {
    phase: "thinking", requestId: event.id, reply: null, previousReply: state.reply,
    lastQuestion: event.question, previousQuestion: event.previousQuestion,
    notice: "", sessionExpired: false,
  };
  if (event.type === "cancel") {
    if (state.requestId === null) return state;
    return {
      ...state, phase: "cancelled", requestId: null,
      reply: state.reply ?? state.previousReply, previousReply: null,
      notice: state.reply ? "Stopped. This response may be incomplete." : "Stopped. You can edit your question and try again.",
    };
  }
  if (event.id !== state.requestId) return state;
  if (event.type === "reply") return { ...state, phase: "presenting", reply: event.reply };
  if (event.type === "finish") return {
    ...state, phase: "complete", requestId: null, reply: event.reply, previousReply: null,
  };
  return {
    ...state, phase: "error", requestId: null, previousReply: null,
    reply: event.sessionExpired ? null : state.reply,
    lastQuestion: event.sessionExpired ? "" : state.lastQuestion,
    previousQuestion: event.sessionExpired ? "" : state.previousQuestion,
    notice: event.message, sessionExpired: event.sessionExpired,
  };
}
