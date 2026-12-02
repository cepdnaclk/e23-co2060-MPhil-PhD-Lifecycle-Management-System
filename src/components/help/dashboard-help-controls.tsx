"use client";

import Link from "next/link";
import { CircleHelp, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useSidebar } from "@/components/ui/sidebar";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ACCOUNT_PREFERENCES_EVENT, readAppearanceMarker } from "@/lib/account/appearance";
import { ACCOUNT_SESSION_STORAGE } from "@/lib/account/client";
import { DASHBOARD_HELP_PATH, HELP_QUESTION_LIMIT, type HelpReply } from "@/lib/help/contract";
import { secureFetch } from "@/lib/security/client-request";

import styles from "./dashboard-help-controls.module.css";

const explanations = {
  unsupported: "I couldn’t answer that from the Help Center. Try asking how to complete a specific PGSMS task.",
  unavailable: "AI answers are currently unavailable. You can still use the Help Center.",
  timeout: "The assistant took too long to respond. Try again or use the Help Center.",
  limited: "The assistant has reached its request limit. Try again later or use the Help Center.",
  invalid: "The assistant couldn’t return a usable answer. You can still use the Help Center.",
};

export function DashboardHelpControls() {
  const { openMobile, state } = useSidebar();
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState(false);
  const [reply, setReply] = useState<HelpReply | null>(null);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);

  const changeOpen = useCallback((next: boolean) => {
    setOpen(next);
    if (!next) {
      request.current?.abort();
      request.current = null;
      setQuestion("");
      setPending(false);
      setReply(null);
      setError("");
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const marker = readAppearanceMarker(document.cookie);
    const checkSession = () => {
      if (readAppearanceMarker(document.cookie) !== marker) changeOpen(false);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === ACCOUNT_SESSION_STORAGE) changeOpen(false);
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", checkSession);
    window.addEventListener("popstate", closeOnNavigation);
    window.addEventListener(ACCOUNT_PREFERENCES_EVENT, checkSession);
    document.addEventListener("visibilitychange", checkSession);
    return () => {
      request.current?.abort();
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", checkSession);
      window.removeEventListener("popstate", closeOnNavigation);
      window.removeEventListener(ACCOUNT_PREFERENCES_EVENT, checkSession);
      document.removeEventListener("visibilitychange", checkSession);
    };

    function closeOnNavigation() {
      changeOpen(false);
    }
  }, [open, changeOpen]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = question.trim();
    if (request.current || value.length < 2) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setReply(null);
    setError("");
    try {
      const response = await secureFetch("/api/help/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: value }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
        cache: "no-store",
      });
      if (response.ok || response.status === 429) {
        const result = await response.json() as HelpReply;
        if (!controller.signal.aborted) setReply(result);
      } else if (!controller.signal.aborted) {
        setError(response.status === 401 || response.status === 403
          ? "Your session could not be verified. Sign in again to ask the assistant."
          : "The assistant couldn’t complete your request. Try again or use the Help Center.");
      }
    } catch {
      if (!controller.signal.aborted) setError("The assistant couldn’t connect. Try again or use the Help Center.");
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPending(false);
      }
    }
  }

  const close = () => changeOpen(false);

  return (
    <div
      className={styles.controls}
      data-help-controls=""
      data-development={process.env.NODE_ENV === "development" || undefined}
      data-sidebar-expanded={state === "expanded" || undefined}
      hidden={openMobile}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <Link aria-label="Help" className={styles.launcher} href={DASHBOARD_HELP_PATH} prefetch={false}>
            <CircleHelp aria-hidden="true" size={22} />
          </Link>
        </TooltipTrigger>
        <TooltipContent side="right">Help</TooltipContent>
      </Tooltip>
      <Dialog open={open} onOpenChange={changeOpen}>
        <Tooltip>
          <TooltipTrigger asChild>
            <DialogTrigger asChild>
              <button type="button" aria-label="AI Assistant" className={styles.launcher}>
                <Sparkles aria-hidden="true" size={22} />
              </button>
            </DialogTrigger>
          </TooltipTrigger>
          <TooltipContent side="right">AI Assistant</TooltipContent>
        </Tooltip>
        <DialogContent className={styles.dialog}>
          <DialogHeader>
            <DialogTitle>PGSMS AI Assistant</DialogTitle>
            <DialogDescription>
              Ask how to use PGSMS. Keep names, passwords, and research information out of your question.
            </DialogDescription>
          </DialogHeader>
          <form className="grid gap-2" onSubmit={submit} aria-busy={pending}>
            <label htmlFor="help-question" className="text-sm font-medium">Your question</label>
            <Textarea
              id="help-question"
              rows={3}
              minLength={2}
              maxLength={HELP_QUESTION_LIMIT}
              required
              className="min-h-16 resize-y text-base"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="How do I find my next task?"
            />
            <Button className="justify-self-start" type="submit" disabled={pending || question.trim().length < 2}>
              {pending ? "Looking up guidance…" : "Ask assistant"}
            </Button>
          </form>
          <div className="space-y-3 text-sm" role="status" aria-live="polite">
            {pending && <p>Searching Help Center for guidance.</p>}
            {error && <p>{error}</p>}
            {reply?.kind === "answer" && reply.sections.map(({ citation, steps }) => (
              <section key={citation.href} className="rounded-lg border bg-card p-3">
                <h3 className="font-semibold">{citation.title}</h3>
                <ul className="my-2 list-disc space-y-1 pl-5">
                  {steps.map((step) => <li key={step}>{step}</li>)}
                </ul>
                <Link
                  href={citation.href}
                  prefetch={false}
                  onNavigate={close}
                  aria-label={`Read guide: ${citation.title}`}
                  className="text-primary underline underline-offset-4"
                >
                  Read guide
                </Link>
              </section>
            ))}
            {reply?.kind === "related" && (
              <>
                <p>{explanations[reply.reason]}</p>
                {reply.articles.length > 0 && (
                  <section className="rounded-lg border bg-card p-3">
                    <h3 className="font-semibold">Related articles</h3>
                    <ul className="mt-2 space-y-2">
                      {reply.articles.map(({ title, href }) => (
                        <li key={href}>
                          <Link href={href} prefetch={false} onNavigate={close} className="text-primary underline underline-offset-4">
                            {title}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )}
          </div>
          <Link href={DASHBOARD_HELP_PATH} prefetch={false} onNavigate={close} className="w-fit text-sm text-primary underline underline-offset-4">
            Browse Help Center
          </Link>
        </DialogContent>
      </Dialog>
    </div>
  );
}
