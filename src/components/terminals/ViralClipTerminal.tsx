'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { VIRAL_BAY_PAUSED } from '@/lib/flags';
import { PipelineItem } from '@/types/ultron';
import {
  CheckCircle2,
  Clapperboard,
  Copy,
  Download,
  Flame,
  Gauge,
  Loader2,
  PenLine,
  RefreshCw,
  Sparkles,
  Trash2,
  Undo2,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import {
  HOOK_STYLES,
  PRODUCTION_STAGES,
  TARGET_LENGTHS,
  VIRAL_PRESETS,
  ViralDraft,
  ViralGenerateRequest,
  ViralHookStyle,
  ViralPresetId,
  ViralTargetLength,
  buildProductionSheet,
  draftFromItem,
  itemWithDraft,
  presetTopic,
  productionSheetFilename,
  readViral,
  sortViralItems,
} from '@/lib/viral';
import { ViralProductionStage } from '@/types/ultron';

interface ViralClipTerminalProps {
  items: PipelineItem[];
  roomRevenue: number;
  onClose: () => void;
  onGenerateBatch: (request: ViralGenerateRequest) => Promise<void>;
  onApproveClip: (item: PipelineItem) => Promise<void>;
  onSaveClip: (item: PipelineItem, draft: ViralDraft) => Promise<void>;
  onMoreHooks: (item: PipelineItem, draft?: ViralDraft) => Promise<PipelineItem>;
  onSetStage: (item: PipelineItem, stage: ViralProductionStage) => Promise<void>;
  onSendBack: (item: PipelineItem) => Promise<void>;
  onDeleteClip: (item: PipelineItem) => Promise<void>;
  onRejectClip: (itemId: string) => Promise<void>;
  onAddCustomScoredClip: (hookHeadline: string, score: number) => Promise<void>;
}

const fieldClass =
  'w-full bg-[#070502] border border-[#ffb000]/35 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#ffb000]';

function computeViralHookBreakdown(hook: string) {
  const trimmed = hook.trim();
  if (!trimmed) {
    return { curiosity: 0, scrollStop: 0, specificity: 0, total: 0 };
  }
  const words = trimmed.split(/\s+/).filter(Boolean).length;
  const hasNumber = /\d/.test(trimmed) ? 16 : 5;
  const hasPattern =
    /pov|stop|why|how|nobody|secret|without|wrong|before|after|myth|watch|prove/i.test(
      trimmed
    )
      ? 16
      : 6;
  const lengthBonus = words >= 8 && words <= 15 ? 16 : 8;
  const curiosity = Math.min(99, 58 + hasNumber + hasPattern);
  const scrollStop = Math.min(99, 60 + hasPattern + lengthBonus);
  const specificity = Math.min(
    99,
    55 + hasNumber + (words >= 6 ? 14 : 4) + (trimmed.length > 40 ? 8 : 0)
  );
  const total = Math.round(curiosity * 0.34 + scrollStop * 0.4 + specificity * 0.26);
  return { curiosity, scrollStop, specificity, total };
}

function failureMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message.trim() ? error.message : fallback;
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-[9px] font-bold tracking-wider text-[#ffb000]/80">
        {label}
      </span>
      {children}
    </label>
  );
}

export default function ViralClipTerminal({
  items,
  roomRevenue,
  onClose,
  onGenerateBatch,
  onApproveClip,
  onSaveClip,
  onMoreHooks,
  onSetStage,
  onSendBack,
  onDeleteClip,
  onRejectClip,
  onAddCustomScoredClip,
}: ViralClipTerminalProps) {
  const [preset, setPreset] = useState<ViralPresetId>('baysight');
  const [topic, setTopic] = useState(presetTopic('baysight'));
  const [hookStyle, setHookStyle] = useState<ViralHookStyle>('Mix All');
  const [targetLength, setTargetLength] = useState<ViralTargetLength>('30s Punchy');
  const [customHook, setCustomHook] = useState(
    'Stop organizing a 50,000 sq ft warehouse in Excel — find SKU 409 in 4 seconds'
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [bayError, setBayError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ViralDraft | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const topicRef = useRef<HTMLInputElement>(null);
  const copyTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
    };
  }, []);

  const hookBreakdown = useMemo(
    () => computeViralHookBreakdown(customHook),
    [customHook]
  );

  const pendingClips = useMemo(
    () => sortViralItems(items.filter((item) => item.status === 'needs_approval')),
    [items]
  );
  const approvedClips = useMemo(
    () => sortViralItems(items.filter((item) => item.status === 'published')),
    [items]
  );

  const run = async (work: () => Promise<void>, fallback: string) => {
    setBayError(null);
    try {
      await work();
    } catch (error) {
      setBayError(failureMessage(error, fallback));
    }
  };

  const applyPreset = (next: ViralPresetId) => {
    setPreset(next);
    setTopic(presetTopic(next));
    setBayError(null);
    if (next === 'custom') {
      requestAnimationFrame(() => topicRef.current?.focus());
    }
  };

  const handleGenerate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isGenerating) return;
    if (!topic.trim()) {
      setBayError('Add a video idea or topic before generating.');
      return;
    }
    setIsGenerating(true);
    setBayError(null);
    try {
      await onGenerateBatch({
        topic: topic.trim(),
        preset,
        hookStyle,
        targetLength,
      });
    } catch (error) {
      setBayError(failureMessage(error, 'Viral generation failed.'));
    } finally {
      setIsGenerating(false);
    }
  };

  const openEditor = (item: PipelineItem) => {
    if (expandedId === item.id) {
      setExpandedId(null);
      setDraft(null);
      return;
    }
    setExpandedId(item.id);
    setDraft(draftFromItem(item));
    setSavedId(null);
  };

  const copyText = async (key: string, value: string) => {
    if (!value.trim()) {
      setBayError('Nothing to copy on that field yet.');
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopiedKey(null), 1400);
    } catch {
      setBayError('Clipboard permission was blocked. Select the field and copy it manually.');
    }
  };

  const downloadSheet = (item: PipelineItem) => {
    const source =
      expandedId === item.id && draft ? itemWithDraft(item, draft) : item;
    const sheet = buildProductionSheet(source);
    const blob = new Blob([sheet], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = productionSheetFilename(readViral(source).title);
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const visiblePackage = (item: PipelineItem) =>
    expandedId === item.id && draft ? readViral(itemWithDraft(item, draft)) : readViral(item);

  return (
    <div className="absolute inset-0 z-40 bg-[#050a05]/96 backdrop-blur-sm flex flex-col overflow-hidden border-2 border-[#ffb000]/65 box-glow-amber">
      <div className="px-5 py-3 bg-[#140d03] border-b border-[#ffb000]/40 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 border border-[#ffb000] bg-[#ffb000]/15 flex items-center justify-center">
            <Video className="w-5 h-5 text-[#ffb000]" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold tracking-wider text-[#ffb000] glow-amber">
              VIRAL CLIP FACTORY // HOOKS, SCRIPTS & FILMING QUEUE
            </h2>
            {VIRAL_BAY_PAUSED && (
              <div className="mt-1 inline-flex px-2 py-0.5 border border-[#ffb000] bg-[#ffb000]/15 text-[10px] font-bold tracking-wider text-[#ffb000]">
                ON HOLD — PAUSED INDEFINITELY
              </div>
            )}
            <p className="text-[11px] text-[#ffe8b3]/75">
              Any niche • BaySight, Sunday & Stem, or a custom idea • Production
              sheets you can actually shoot
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="px-3 py-1 bg-[#1b1204] border border-[#ffb000]/40 text-right">
            <div className="text-[9px] text-[#ffb000]/75">ATTRIBUTED REVENUE</div>
            <div className="text-sm font-bold text-[#ffb000]">
              ${roomRevenue.toLocaleString()}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 border border-[#ffb000]/50 hover:bg-[#ffb000]/20 text-[#ffb000] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
            CLOSE [ESC]
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto ultron-scroll p-4 lg:p-5 space-y-5">
        {bayError && (
          <div
            role="alert"
            className="border border-[#ff4466] bg-[#3a0a14] px-3 py-2 text-xs text-[#ff8fa3]"
          >
            {bayError}
          </div>
        )}

        <form
          onSubmit={handleGenerate}
          className={`bg-[#110b03] border border-[#ffb000]/40 p-4 space-y-3 ${VIRAL_BAY_PAUSED ? 'opacity-50' : ''}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#ffb000] flex items-center gap-1.5">
              <Flame className="w-4 h-4" />
              VIDEO IDEA / TOPIC
            </span>
            <div className="flex flex-wrap gap-1.5">
              {VIRAL_PRESETS.map((option) => {
                const active = preset === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => applyPreset(option.id)}
                    className={`px-2.5 py-1 text-[10px] font-bold border cursor-pointer ${
                      active
                        ? 'bg-[#ffb000] text-[#140d03] border-[#ffb000]'
                        : 'border-[#ffb000]/35 bg-[#ffb000]/10 text-[#ffb000] hover:bg-[#ffb000]/20'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
            <div className="lg:col-span-5">
              <label className="block text-[9px] text-[#ffb000]/70 mb-1">
                VIDEO IDEA / TOPIC
              </label>
              <input
                ref={topicRef}
                type="text"
                value={topic}
                onChange={(event) => setTopic(event.target.value)}
                placeholder='e.g. 3-second warehouse hack, fragrance layering myth, building an AI SaaS at 22'
                className={fieldClass}
              />
            </div>
            <div className="lg:col-span-3">
              <label className="block text-[9px] text-[#ffb000]/70 mb-1" htmlFor="viral-hook-style">
                HOOK STYLE
              </label>
              <select
                id="viral-hook-style"
                value={hookStyle}
                onChange={(event) => setHookStyle(event.target.value as ViralHookStyle)}
                className={fieldClass}
              >
                {HOOK_STYLES.map((style) => (
                  <option key={style} value={style}>
                    {style}
                  </option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-2">
              <label className="block text-[9px] text-[#ffb000]/70 mb-1" htmlFor="viral-length">
                TARGET LENGTH
              </label>
              <select
                id="viral-length"
                value={targetLength}
                onChange={(event) =>
                  setTargetLength(event.target.value as ViralTargetLength)
                }
                className={fieldClass}
              >
                {TARGET_LENGTHS.map((length) => (
                  <option key={length} value={length}>
                    {length}
                  </option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-2 flex items-end">
              <button
                type="submit"
                disabled={isGenerating || VIRAL_BAY_PAUSED}
                className="w-full py-2 px-3 bg-[#ffb000]/20 hover:bg-[#ffb000]/35 border border-[#ffb000] text-[#ffb000] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    MINING...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    GENERATE
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        <div className="bg-[#110b03] border border-[#ffb000]/45 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#ffb000] flex items-center gap-1.5">
              <Gauge className="w-4 h-4" />
              LIVE VIRAL HOOK SCORER
            </span>
            <span className="px-2 py-0.5 bg-[#ffb000] text-[#050a05] text-xs font-extrabold">
              {hookBreakdown.total}/100
            </span>
          </div>
          <textarea
            rows={2}
            value={customHook}
            onChange={(event) => setCustomHook(event.target.value)}
            placeholder="Test any 3-second short-form video hook..."
            className="w-full bg-[#070502] border border-[#ffb000]/35 p-2 text-xs text-white font-mono"
          />
          <div className="grid grid-cols-3 gap-2 text-[10px]">
            <div className="bg-[#080602] border border-white/10 p-1.5">
              <span className="text-white/55 block">SCROLL-STOP</span>
              <span className="text-[#ffb000] font-bold">{hookBreakdown.scrollStop}%</span>
            </div>
            <div className="bg-[#080602] border border-white/10 p-1.5">
              <span className="text-white/55 block">CURIOSITY</span>
              <span className="text-[#00e5ff] font-bold">{hookBreakdown.curiosity}%</span>
            </div>
            <div className="bg-[#080602] border border-white/10 p-1.5">
              <span className="text-white/55 block">SPECIFICITY</span>
              <span className="text-[#00ff66] font-bold">{hookBreakdown.specificity}%</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              void run(async () => {
                if (!customHook.trim()) {
                  throw new Error('Write a hook before promoting it.');
                }
                await onAddCustomScoredClip(customHook.trim(), hookBreakdown.total);
              }, 'Could not promote that hook.')
            }
            className="w-full py-1.5 border border-[#00ff66]/60 bg-[#00ff66]/15 hover:bg-[#00ff66]/25 text-[#00ff66] text-[11px] font-bold cursor-pointer"
          >
            + PROMOTE HOOK TO DRAFTS
          </button>
        </div>

        <div className="space-y-3">
          <h3 className="text-xs font-bold tracking-wider text-[#ffb000]">
            DRAFTS ({pendingClips.length})
          </h3>
          {pendingClips.length === 0 ? (
            <div className="border border-dashed border-[#ffb000]/35 p-8 text-center text-xs text-white/60">
              Draft queue is empty. Generate a video from any idea, or promote a hook
              from the scorer.
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {pendingClips.map((clip) => {
                const view = readViral(clip);
                const hooksBusy = busyKey === `${clip.id}:hooks`;
                return (
                  <article
                    key={clip.id}
                    className="bg-[#0f0a03] border border-[#ffb000]/35 p-4 flex flex-col gap-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="px-2 py-0.5 bg-[#ffb000]/20 border border-[#ffb000] text-[#ffb000] text-[10px] font-bold">
                        HOOK SCORE: {view.hookScore}/100
                      </span>
                      <span className="text-[10px] text-[#ffe8b3]/70">
                        {view.topic} • {view.target_length}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-white">{view.title}</h4>
                    <p className="text-[11px] text-white leading-relaxed">
                      <span className="text-[#ffb000] font-bold">HOOK </span>
                      {view.hook}
                    </p>
                    <div className="space-y-1">
                      {view.alt_hooks.map((alt, index) => (
                        <p key={`${clip.id}-alt-${index}`} className="text-[10px] text-[#ffe8b3]/75">
                          ALT • {alt}
                        </p>
                      ))}
                    </div>
                    <p className="text-[11px] text-[#ffe9bf]/85 whitespace-pre-wrap bg-[#070502] border border-white/10 p-2.5 max-h-36 overflow-y-auto ultron-scroll">
                      {view.script}
                    </p>
                    <div className="text-[10px] text-[#00ff66]">
                      CTA: <b>{view.affiliateOffer}</b>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {view.hashtags.map((tag) => (
                        <span
                          key={tag}
                          className="text-[9.5px] px-1.5 py-0.5 bg-white/5 text-[#ffb000]/90"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busyKey === `${clip.id}:approve`}
                          onClick={() =>
                            void run(async () => {
                              setBusyKey(`${clip.id}:approve`);
                              try {
                                await onApproveClip(clip);
                              } finally {
                                setBusyKey(null);
                              }
                            }, 'Could not approve that video.')
                          }
                          className="px-3 py-1.5 bg-[#00ff66]/20 hover:bg-[#00ff66]/35 border border-[#00ff66] text-[#00ff66] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          APPROVE
                        </button>
                        <button
                          type="button"
                          disabled={hooksBusy || VIRAL_BAY_PAUSED}
                          onClick={() =>
                            void run(async () => {
                              setBusyKey(`${clip.id}:hooks`);
                              try {
                                await onMoreHooks(clip);
                              } finally {
                                setBusyKey(null);
                              }
                            }, 'Could not generate more hooks.')
                          }
                          className="px-2.5 py-1.5 border border-[#ffb000]/50 hover:bg-[#ffb000]/20 text-[#ffb000] text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          {hooksBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          MORE HOOKS
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void run(() => onRejectClip(clip.id), 'Could not reject that video.')
                        }
                        className="px-2.5 py-1.5 border border-[#ff4466]/45 hover:bg-[#ff4466]/20 text-[#ff6680] text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        REJECT
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-3 pt-2 border-t border-[#ffb000]/25">
          <h3 className="text-xs font-bold text-[#00ff66] flex items-center gap-1.5">
            <Clapperboard className="w-4 h-4" />
            APPROVED QUEUE ({approvedClips.length})
          </h3>
          {approvedClips.length === 0 ? (
            <div className="border border-dashed border-[#00ff66]/30 p-6 text-center text-xs text-white/60">
              No videos in production. Approve a draft to edit the script, copy a
              filming sheet, and move it from Queued to Posted.
            </div>
          ) : (
            <div className="space-y-3">
              {approvedClips.map((clip) => {
                const view = visiblePackage(clip);
                const open = expandedId === clip.id && draft;
                const cardDraft = open ? draft : null;
                const hooksBusy = busyKey === `${clip.id}:hooks`;
                const copyKey = (name: string) => `${clip.id}:${name}`;
                return (
                  <article
                    key={clip.id}
                    className="bg-[#0d0902] border border-[#00ff66]/40 p-3 space-y-3"
                  >
                    <button
                      type="button"
                      onClick={() => openEditor(clip)}
                      className="w-full text-left cursor-pointer"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="text-sm font-bold text-white">{view.title}</h4>
                          <p className="text-[11px] text-[#ffe8b3]/80 mt-1">
                            {view.hook}
                          </p>
                          <p className="text-[10px] text-[#ffb000] mt-1">
                            {view.topic} • {view.hookScore}/100 • {view.target_length}
                          </p>
                        </div>
                        <span className="text-[10px] font-bold text-[#00ff66] shrink-0">
                          {open ? 'CLOSE' : 'OPEN'}
                        </span>
                      </div>
                    </button>

                    <div className="flex flex-wrap gap-1.5">
                      {PRODUCTION_STAGES.map((stage) => {
                        const active = view.production_stage === stage;
                        return (
                          <button
                            key={stage}
                            type="button"
                            disabled={busyKey === `${clip.id}:stage`}
                            onClick={() =>
                              void run(async () => {
                                setBusyKey(`${clip.id}:stage`);
                                try {
                                  await onSetStage(clip, stage);
                                } finally {
                                  setBusyKey(null);
                                }
                              }, 'Could not update the production stage.')
                            }
                            className={`px-2 py-1 text-[10px] font-bold border cursor-pointer disabled:opacity-50 ${
                              active
                                ? 'bg-[#00ff66] text-[#041404] border-[#00ff66]'
                                : 'border-[#00ff66]/40 text-[#00ff66] hover:bg-[#00ff66]/15'
                            }`}
                          >
                            {stage.toUpperCase()}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditor(clip)}
                        className="px-2.5 py-1.5 border border-[#ffb000]/50 text-[#ffb000] text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-[#ffb000]/15"
                      >
                        <PenLine className="w-3.5 h-3.5" />
                        {open ? 'CLOSE EDITOR' : 'EDIT'}
                      </button>
                      <button
                        type="button"
                        disabled={hooksBusy || VIRAL_BAY_PAUSED}
                        onClick={() =>
                          void run(async () => {
                            setBusyKey(`${clip.id}:hooks`);
                            try {
                              const updated = await onMoreHooks(
                                clip,
                                expandedId === clip.id ? draft ?? undefined : undefined
                              );
                              if (expandedId === clip.id) {
                                setDraft((current) =>
                                  current
                                    ? {
                                        ...current,
                                        alt_hooks: readViral(updated).alt_hooks,
                                      }
                                    : current
                                );
                              }
                            } finally {
                              setBusyKey(null);
                            }
                          }, 'Could not generate more hooks.')
                        }
                        className="px-2.5 py-1.5 border border-[#ffb000]/50 text-[#ffb000] text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-[#ffb000]/15 disabled:opacity-50"
                      >
                        {hooksBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        MORE HOOKS
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadSheet(clip)}
                        className="px-2.5 py-1.5 border border-[#00e5ff]/50 text-[#00e5ff] text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-[#00e5ff]/15"
                      >
                        <Download className="w-3.5 h-3.5" />
                        DOWNLOAD .TXT
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void run(async () => {
                            await onSendBack(clip);
                            if (expandedId === clip.id) {
                              setExpandedId(null);
                              setDraft(null);
                            }
                          }, 'Could not send that video back to drafts.')
                        }
                        className="px-2.5 py-1.5 border border-white/25 text-white/80 text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-white/10"
                      >
                        <Undo2 className="w-3.5 h-3.5" />
                        SEND BACK TO DRAFTS
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void run(async () => {
                            await onDeleteClip(clip);
                            if (expandedId === clip.id) {
                              setExpandedId(null);
                              setDraft(null);
                            }
                          }, 'Could not delete that video.')
                        }
                        className="px-2.5 py-1.5 border border-[#ff4466]/45 text-[#ff6680] text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-[#ff4466]/15"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        DELETE
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ['hook', 'Copy Hook', view.hook],
                          ['script', 'Copy Full Script', view.script],
                          [
                            'caption',
                            'Copy Caption + Hashtags',
                            `${view.caption}\n\n${view.hashtags.join(' ')}`.trim(),
                          ],
                          [
                            'broll',
                            'Copy B-Roll Prompts',
                            view.broll_prompts
                              .map((line, index) => `${index + 1}. ${line}`)
                              .join('\n'),
                          ],
                        ] as const
                      ).map(([name, label, value]) => (
                        <button
                          key={name}
                          type="button"
                          onClick={() => void copyText(copyKey(name), value)}
                          className="px-2 py-1 border border-[#ffb000]/35 text-[10px] font-bold text-[#ffe8b3] hover:bg-[#ffb000]/15 cursor-pointer flex items-center gap-1"
                        >
                          <Copy className="w-3 h-3" />
                          {copiedKey === copyKey(name) ? 'Copied!' : label}
                        </button>
                      ))}
                    </div>

                    {open && cardDraft && (
                      <div className="space-y-2.5 border-t border-[#00ff66]/25 pt-3">
                        <Field label="WORKING TITLE">
                          <input
                            value={cardDraft.title}
                            onChange={(event) =>
                              setDraft({ ...cardDraft, title: event.target.value })
                            }
                            className={fieldClass}
                          />
                        </Field>
                        <Field label="TOPIC">
                          <input
                            value={cardDraft.topic}
                            onChange={(event) =>
                              setDraft({ ...cardDraft, topic: event.target.value })
                            }
                            className={fieldClass}
                          />
                        </Field>
                        <Field label="MAIN HOOK (0–3s)">
                          <textarea
                            rows={2}
                            value={cardDraft.hook}
                            onChange={(event) =>
                              setDraft({ ...cardDraft, hook: event.target.value })
                            }
                            className={fieldClass}
                          />
                        </Field>
                        <div className="space-y-2">
                          <span className="text-[9px] font-bold tracking-wider text-[#ffb000]/80">
                            ALTERNATE HOOKS
                          </span>
                          {cardDraft.alt_hooks.map((alt, index) => (
                            <div key={`${clip.id}-alt-${index}`} className="flex gap-2">
                              <textarea
                                rows={2}
                                value={alt}
                                onChange={(event) => {
                                  const alt_hooks = [...cardDraft.alt_hooks];
                                  alt_hooks[index] = event.target.value;
                                  setDraft({ ...cardDraft, alt_hooks });
                                }}
                                className={fieldClass}
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const alt_hooks = [...cardDraft.alt_hooks];
                                  const nextHook = alt_hooks[index]?.trim();
                                  if (!nextHook) return;
                                  alt_hooks[index] = cardDraft.hook;
                                  setDraft({ ...cardDraft, hook: nextHook, alt_hooks });
                                }}
                                className="shrink-0 px-2 py-1 border border-[#00e5ff]/50 text-[#00e5ff] text-[10px] font-bold cursor-pointer hover:bg-[#00e5ff]/15"
                              >
                                Swap as Main Hook
                              </button>
                            </div>
                          ))}
                        </div>
                        <Field label="ON-SCREEN TEXT">
                          <textarea
                            rows={2}
                            value={cardDraft.on_screen_text}
                            onChange={(event) =>
                              setDraft({
                                ...cardDraft,
                                on_screen_text: event.target.value,
                              })
                            }
                            className={fieldClass}
                          />
                        </Field>
                        <Field label="VISUAL FIRST FRAME">
                          <textarea
                            rows={2}
                            value={cardDraft.visual_first_frame}
                            onChange={(event) =>
                              setDraft({
                                ...cardDraft,
                                visual_first_frame: event.target.value,
                              })
                            }
                            className={fieldClass}
                          />
                        </Field>
                        <Field label="FULL SCRIPT">
                          <textarea
                            rows={8}
                            value={cardDraft.script}
                            onChange={(event) =>
                              setDraft({ ...cardDraft, script: event.target.value })
                            }
                            className={`${fieldClass} font-mono whitespace-pre-wrap`}
                          />
                        </Field>
                        <Field label="B-ROLL PROMPTS (ONE PER LINE)">
                          <textarea
                            rows={4}
                            value={cardDraft.broll_prompts.join('\n')}
                            onChange={(event) =>
                              setDraft({
                                ...cardDraft,
                                broll_prompts: event.target.value.split('\n'),
                              })
                            }
                            className={fieldClass}
                          />
                        </Field>
                        <Field label="CAPTION">
                          <textarea
                            rows={3}
                            value={cardDraft.caption}
                            onChange={(event) =>
                              setDraft({ ...cardDraft, caption: event.target.value })
                            }
                            className={fieldClass}
                          />
                        </Field>
                        <Field label="HASHTAGS">
                          <input
                            value={cardDraft.hashtags}
                            onChange={(event) =>
                              setDraft({ ...cardDraft, hashtags: event.target.value })
                            }
                            className={fieldClass}
                          />
                        </Field>
                        <button
                          type="button"
                          disabled={busyKey === `${clip.id}:save`}
                          onClick={() =>
                            void run(async () => {
                              setBusyKey(`${clip.id}:save`);
                              try {
                                await onSaveClip(clip, cardDraft);
                                setSavedId(clip.id);
                                window.setTimeout(() => {
                                  setSavedId((current) =>
                                    current === clip.id ? null : current
                                  );
                                }, 1600);
                              } finally {
                                setBusyKey(null);
                              }
                            }, 'Could not save those edits.')
                          }
                          className="px-3 py-1.5 bg-[#00ff66]/20 hover:bg-[#00ff66]/35 border border-[#00ff66] text-[#00ff66] text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          {busyKey === `${clip.id}:save`
                            ? 'SAVING...'
                            : savedId === clip.id
                              ? 'SAVED'
                              : 'SAVE CHANGES'}
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
