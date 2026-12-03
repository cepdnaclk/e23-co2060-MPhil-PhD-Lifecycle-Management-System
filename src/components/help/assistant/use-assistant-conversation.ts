"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { AssistantRequestError, requestAssistant } from "@/lib/help/assistant-transport";
import { HELP_QUESTION_LIMIT } from "@/lib/help/contract";
import { conversationReducer, initialConversation } from "@/lib/help/conversation";
import { isReferentialFollowUp } from "@/lib/help/follow-up";

export function useAssistantConversation() {
  const [conversation, dispatch] = useReducer(conversationReducer, initialConversation);
  const activeRequest = useRef<AbortController | null>(null);
  const sequence = useRef(0);

  const cancel = useCallback(() => {
    activeRequest.current?.abort();
    activeRequest.current = null;
    dispatch({ type: "cancel" });
  }, []);

  const reset = useCallback(() => {
    activeRequest.current?.abort();
    activeRequest.current = null;
    dispatch({ type: "reset" });
  }, []);

  useEffect(() => () => { activeRequest.current?.abort(); }, []);

  async function submit(question: string, retry = false) {
    const value = question.trim();
    if (activeRequest.current || value.length < 2 || value.length > HELP_QUESTION_LIMIT) return false;
    const controller = new AbortController();
    activeRequest.current = controller;
    const id = ++sequence.current;
    const previousQuestion = retry || isReferentialFollowUp(conversation.lastQuestion)
      ? conversation.previousQuestion : conversation.lastQuestion;
    dispatch({ type: "start", id, question: value, previousQuestion });
    try {
      const reply = await requestAssistant({
        question: value, previousQuestion: previousQuestion || undefined, signal: controller.signal,
        onReply: (next) => {
          if (!controller.signal.aborted) dispatch({ type: "reply", id, reply: next });
        },
      });
      if (!controller.signal.aborted) dispatch({ type: "finish", id, reply });
    } catch (error) {
      if (!controller.signal.aborted) dispatch({
        type: "fail", id,
        message: error instanceof AssistantRequestError ? error.message : "I couldn’t connect. Please try again.",
        sessionExpired: error instanceof AssistantRequestError && error.kind === "session",
      });
    } finally {
      if (activeRequest.current === controller) activeRequest.current = null;
    }
    return true;
  }

  return { conversation, submit, cancel, reset, busy: conversation.requestId !== null };
}
