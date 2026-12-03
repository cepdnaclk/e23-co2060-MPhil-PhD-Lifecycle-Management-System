"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpen, ChevronsRight } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import type { HelpReply } from "@/lib/help/contract";
import {
  blocksFromReply, inlineText, preservePresentedSegments, revealDelay, revealWords,
  safeDialogueHref, segmentDialogue, type DialogueBlock, type DialogueInline, type DialogueMeasure,
} from "@/lib/help/dialogue";

import styles from "./assistant-dialogue.module.css";

type Budget = { remaining: number };

function renderInline(content: DialogueInline[], budget: Budget, onNavigate: () => void) {
  return content.map((part, index) => {
    const text = typeof part === "string" ? part : part.text;
    const words = revealWords(text);
    const visible = words.slice(0, Math.max(0, budget.remaining)).join("");
    budget.remaining -= words.length;
    if (!visible) return null;
    const marked = typeof part !== "string" && part.bold ? <strong>{visible}</strong> : visible;
    const href = typeof part !== "string" && part.href ? safeDialogueHref(part.href) : undefined;
    return href
      ? <Link key={index} href={href} prefetch={false} onNavigate={onNavigate}>{marked}</Link>
      : <Fragment key={index}>{marked}</Fragment>;
  });
}

function Blocks({ blocks, limit = Infinity, onNavigate }: { blocks: DialogueBlock[]; limit?: number; onNavigate: () => void }) {
  const budget = { remaining: limit };
  return blocks.map((block) => {
    if (budget.remaining <= 0) return null;
    switch (block.kind) {
      case "heading": return <h3 key={block.id}>{renderInline(block.content, budget, onNavigate)}</h3>;
      case "paragraph": return <p key={block.id}>{renderInline(block.content, budget, onNavigate)}</p>;
      case "list": {
        const Tag = block.ordered ? "ol" : "ul";
        return <Tag key={block.id} start={block.ordered ? block.start : undefined}>{block.items.map((item, index) => {
          if (budget.remaining <= 0) return null;
          return <li key={index}>{renderInline(item, budget, onNavigate)}</li>;
        })}</Tag>;
      }
      case "reference": case "action": {
        const words = revealWords(block.label);
        budget.remaining -= words.length;
        const href = safeDialogueHref(block.href);
        // Navigation labels appear as complete, usable targets.
        if (budget.remaining < 0) return null;
        return href
          ? <p key={block.id} className={styles.reference}><Link href={href} prefetch={false} onNavigate={onNavigate}>{block.label}<ArrowRight size={15} aria-hidden="true" /></Link></p>
          : <p key={block.id}>{block.label}</p>;
      }
      case "table": return <div key={block.id} className={styles.tableOverflow} tabIndex={0} role="region" aria-label="Response table"><table><thead><tr>{block.headers.map((header, index) => <th key={index} scope="col">{header}</th>)}</tr></thead><tbody>{block.rows.map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>)}</tbody></table></div>;
      case "code": return <pre key={block.id} tabIndex={0} aria-label={block.language ? `${block.language} code` : "Code"}><code>{block.code}</code></pre>;
    }
  });
}

export function FullResponse({ reply, onNavigate, blocks }: { reply: HelpReply; onNavigate: () => void; blocks?: DialogueBlock[] }) {
  return <article className={styles.fullResponse} data-assistant-full-response=""><Blocks blocks={blocks ?? blocksFromReply(reply)} onNavigate={onNavigate} /></article>;
}

export type DialogueSpeed = "slow" | "natural" | "fast" | "instant";
export type AssistantDialogueProps = {
  reply: HelpReply | null;
  greeting: string;
  busy: boolean;
  motion: boolean;
  active: boolean;
  speed: DialogueSpeed;
  onTalkingChange: (talking: boolean) => void;
  onReadFull: () => void;
  onNavigate: () => void;
};

const initialMeasure: DialogueMeasure = { width: 480, height: 210, lineHeight: 29, measureText: (text) => text.length * 9 };

function useDialogueMeasure() {
  const ref = useRef<HTMLDivElement>(null);
  const [measure, setMeasure] = useState(initialMeasure);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let disposed = false;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    const update = () => {
      if (disposed || !element.clientWidth) return;
      const style = getComputedStyle(element);
      const fontSize = parseFloat(style.fontSize) || 18;
      const lineHeight = parseFloat(style.lineHeight) || fontSize * 1.55;
      const padding = window.innerWidth <= 600 ? 40 : 72;
      const width = Math.max(130, element.clientWidth - padding);
      const height = Math.max(lineHeight * 2.2, element.clientHeight - padding - 58);
      if (context) context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      // Freeze this measurement context so later callbacks cannot change earlier metrics.
      const cache = new Map<string, number>();
      const measureText = (text: string) => {
        if (!cache.has(text)) cache.set(text, context?.measureText(text).width ?? text.length * fontSize * .52);
        return cache.get(text)!;
      };
      setMeasure((old) => old.width === width && old.height === height && old.lineHeight === lineHeight ? old : { width, height, lineHeight, measureText });
      setReady(true);
    };
    const observer = new ResizeObserver(update);
    observer.observe(element);
    update();
    void document.fonts?.ready.then(update);
    return () => { disposed = true; observer.disconnect(); };
  }, []);
  return { ref, measure, ready };
}

function wordCount(blocks: DialogueBlock[]) {
  return blocks.reduce((count, block) => {
    if (block.kind === "paragraph" || block.kind === "heading") return count + revealWords(inlineText(block.content)).length;
    if (block.kind === "list") return count + block.items.reduce((sum, item) => sum + revealWords(inlineText(item)).length, 0);
    if (block.kind === "reference" || block.kind === "action") return count + revealWords(block.label).length;
    return count;
  }, 0);
}

function RevealedSegment({ segment, index, count, motion, active, speed, busy, onTalkingChange, onReadFull, onNavigate, onPrevious, onNext }: {
  segment: ReturnType<typeof segmentDialogue>[number]; index: number; count: number;
  motion: boolean; active: boolean; speed: DialogueSpeed; busy: boolean;
  onTalkingChange: (value: boolean) => void; onReadFull: () => void; onNavigate: () => void;
  onPrevious: () => void; onNext: () => void;
}) {
  const words = revealWords(segment.text);
  const total = segment.readingView ? words.length : wordCount(segment.blocks);
  const [revealed, setRevealed] = useState(1);
  const copy = useRef<HTMLDivElement>(null);
  const [copyHeight, setCopyHeight] = useState<number | null>(null);
  useEffect(() => {
    const element = copy.current;
    if (!element) return;
    // Observe line/block changes, not individual characters or forced layout reads.
    const observer = new ResizeObserver(([entry]) => setCopyHeight(entry.contentRect.height));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const instant = !motion || speed === "instant";
  const visible = instant ? total : revealed;
  const talking = visible < total;
  useEffect(() => {
    onTalkingChange(talking && active);
    return () => onTalkingChange(false);
  }, [talking, active, onTalkingChange]);
  useEffect(() => {
    if (!talking || !active || speed === "instant") return;
    const timer = window.setTimeout(() => setRevealed((value) => Math.min(value + 1, total)), revealDelay(words[Math.min(revealed - 1, words.length - 1)] ?? "", speed));
    return () => clearTimeout(timer);
  }, [revealed, total, talking, active, speed, words]);
  const reveal = () => setRevealed(total);
  return <div className={styles.bubble} data-revealing={talking || undefined} data-segment-index={index} data-segment-count={count}>
    <div className={styles.copyFrame} style={copyHeight === null ? undefined : { "--copy-height": `${copyHeight}px` } as CSSProperties}>
      <div ref={copy} className={styles.copy} onClick={(event) => { if (!(event.target as HTMLElement).closest("a, button")) reveal(); }} data-dialogue-copy="">
        {segment.readingView ? <p>{words.slice(0, visible).join("")}</p> : <Blocks blocks={segment.blocks} limit={visible} onNavigate={onNavigate} />}
      </div>
    </div>
    <span className={styles.srOnly} role="status" aria-live="polite" aria-atomic="true">{talking ? "" : segment.text}</span>
    <div className={styles.footer}>
      <div className={styles.progress}>
        {index > 0 && <button type="button" onClick={onPrevious} aria-label="Previous dialogue part"><ArrowLeft size={17} aria-hidden="true" /></button>}
        {count > 1 && <span aria-label={`Part ${index + 1} of ${count}`}>{index + 1} <span aria-hidden="true">/</span> {count}</span>}
      </div>
      {talking ? <button type="button" onClick={reveal} aria-label="Reveal this part immediately"><span>Reveal</span><ChevronsRight size={18} aria-hidden="true" /></button> : <div className={styles.actions}>
        {segment.readingView && <button type="button" onClick={onReadFull}><BookOpen size={16} aria-hidden="true" /><span>Read full response</span></button>}
        {index < count - 1 && <button type="button" className={styles.continue} onClick={onNext} aria-label="Continue to next dialogue part"><span>Continue</span><ArrowRight size={18} aria-hidden="true" /></button>}
        {index === count - 1 && busy && <span className={styles.receiving}>More guidance is arriving…</span>}
      </div>}
    </div>
  </div>;
}

function DialoguePages(props: AssistantDialogueProps & { blocks: DialogueBlock[] }) {
  const { ref, measure, ready } = useDialogueMeasure();
  const proposed = useMemo(() => segmentDialogue(props.blocks, measure), [props.blocks, measure]);
  const source = JSON.stringify(props.blocks);
  const layout = `${measure.width}/${measure.height}/${measure.lineHeight}`;
  const [pagination, setPagination] = useState({ source, layout, segments: proposed, index: 0 });
  if (source !== pagination.source || layout !== pagination.layout) {
    const old = pagination.segments[pagination.index];
    const anchor = old?.sourceIds[0];
    const sameLayout = layout === pagination.layout;
    const append = sameLayout && source.startsWith(pagination.source.slice(0, -1));
    const segments = append ? preservePresentedSegments(pagination.segments, proposed, pagination.index) : proposed;
    const anchored = segments.findIndex((segment) => anchor && segment.sourceIds.includes(anchor));
    setPagination({ source, layout, segments, index: anchored >= 0 ? anchored : Math.min(pagination.index, segments.length - 1) });
  }
  const segment = pagination.segments[pagination.index];
  return <div className={styles.space} data-assistant-dialogue="" data-measured={ready || undefined} data-motion={props.motion ? "on" : "off"}>
    <div ref={ref} className={styles.measureSpace} aria-hidden="true" />
    {ready && segment && <RevealedSegment
      key={`${segment.id}:${segment.text}`}
      {...props}
      segment={segment}
      index={pagination.index}
      count={pagination.segments.length}
      onPrevious={() => setPagination((state) => ({ ...state, index: Math.max(0, state.index - 1) }))}
      onNext={() => setPagination((state) => ({ ...state, index: Math.min(state.segments.length - 1, state.index + 1) }))}
    />}
  </div>;
}

export function AssistantDialogue(props: AssistantDialogueProps) {
  const blocks = useMemo<DialogueBlock[]>(() => props.reply ? blocksFromReply(props.reply) : [{ id: props.busy ? "searching" : "greeting", kind: "paragraph", content: [props.busy ? "Let me find the right guidance for you…" : props.greeting] }], [props.reply, props.busy, props.greeting]);
  // A new answer starts at its first part. Appended sections keep the same session key.
  const first = blocks[0];
  const session = `${first?.id}:${first && (first.kind === "paragraph" || first.kind === "heading") ? inlineText(first.content) : ""}`;
  return <DialoguePages key={session} {...props} blocks={blocks} />;
}
