import { createViralClipSvg } from '@/lib/svg-forge';
import {
  PipelineItem,
  PipelineItemMetadata,
  PipelineItemStatus,
  ROOM_IDS,
  ViralProductionStage,
} from '@/types/ultron';

export const VIRAL_PRESETS = [
  {
    id: 'baysight',
    label: 'BaySight (3D WMS)',
    topic: '3-second warehouse hack',
  },
  {
    id: 'sunday-stem',
    label: 'Sunday & Stem',
    topic: 'fragrance layering myth',
  },
  {
    id: 'custom',
    label: 'Custom Idea',
    topic: '',
  },
] as const;

export const HOOK_STYLES = [
  'Mix All',
  'Contrarian',
  'Curiosity Gap',
  'Outcome / Proof First',
  'Specific Number',
  'POV / Relatable',
] as const;

export const TARGET_LENGTHS = ['15s Fast Hook', '30s Punchy', '60s Story'] as const;

export const PRODUCTION_STAGES: ViralProductionStage[] = [
  'Queued',
  'Filming',
  'Edited',
  'Posted',
];

export type ViralPresetId = (typeof VIRAL_PRESETS)[number]['id'];
export type ViralHookStyle = (typeof HOOK_STYLES)[number];
export type ViralTargetLength = (typeof TARGET_LENGTHS)[number];

export interface ViralGenerateRequest {
  topic: string;
  preset: ViralPresetId;
  hookStyle: ViralHookStyle;
  targetLength: ViralTargetLength;
}

export interface ViralDraft {
  title: string;
  topic: string;
  hook: string;
  alt_hooks: string[];
  on_screen_text: string;
  visual_first_frame: string;
  script: string;
  broll_prompts: string[];
  caption: string;
  hashtags: string;
}

export interface ViralView {
  topic: string;
  title: string;
  hook: string;
  alt_hooks: string[];
  on_screen_text: string;
  visual_first_frame: string;
  script: string;
  broll_prompts: string[];
  caption: string;
  hashtags: string[];
  hook_style: string;
  target_length: string;
  preset: string;
  production_stage: ViralProductionStage;
  hookScore: number;
  estViews: string;
  affiliateOffer: string;
}

export interface ViralItemPatch {
  niche?: string;
  title?: string;
  description?: string;
  seo_tags?: string[];
  image_url?: string;
  status?: PipelineItemStatus;
  metadata?: PipelineItemMetadata;
}

interface ModelClip {
  topic?: string;
  title?: string;
  hook?: string;
  alt_hooks?: unknown;
  on_screen_text?: string;
  visual_first_frame?: string;
  script?: string;
  broll_prompts?: unknown;
  caption?: string;
  hashtags?: unknown;
  seo_tags?: unknown;
  hookScore?: number;
  estViews?: string;
  affiliateOffer?: string;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(id: string): boolean {
  return UUID_RE.test(id);
}

export function isPreset(value: unknown): value is ViralPresetId {
  return VIRAL_PRESETS.some((preset) => preset.id === value);
}

export function isHookStyle(value: unknown): value is ViralHookStyle {
  return HOOK_STYLES.some((style) => style === value);
}

export function isTargetLength(value: unknown): value is ViralTargetLength {
  return TARGET_LENGTHS.some((length) => length === value);
}

export function isProductionStage(value: unknown): value is ViralProductionStage {
  return PRODUCTION_STAGES.some((stage) => stage === value);
}

export function presetLabel(preset: ViralPresetId): string {
  return VIRAL_PRESETS.find((item) => item.id === preset)?.label ?? 'Custom Idea';
}

export function presetBrief(preset: ViralPresetId): string {
  if (preset === 'baysight') {
    return 'BaySight is a 3D warehouse management system: a custom-mapped warehouse where any SKU lights up without moving a box. Use that product only because this preset is BaySight.';
  }
  if (preset === 'sunday-stem') {
    return 'Sunday & Stem is a lifestyle brand built around fragrance, clothing, and slow rituals. Do not mention warehouses, WMS software, or BaySight.';
  }
  return 'This is a custom idea. Follow the topic exactly. Do not mention BaySight, warehouses, or Sunday & Stem unless the topic itself asks for them.';
}

export function offerForPreset(preset: ViralPresetId): string {
  if (preset === 'baysight') return 'BaySight 5-Min Demo Funnel';
  if (preset === 'sunday-stem') return 'Sunday & Stem shop link';
  return 'Profile link';
}

export function durationForLength(length: ViralTargetLength): number {
  if (length.startsWith('15')) return 15;
  if (length.startsWith('60')) return 60;
  return 30;
}

export function parseGenerateRequest(body: unknown): ViralGenerateRequest {
  const record =
    body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const preset = isPreset(record.preset) ? record.preset : 'custom';
  const hookStyle = isHookStyle(record.hookStyle) ? record.hookStyle : 'Mix All';
  const targetLength = isTargetLength(record.targetLength)
    ? record.targetLength
    : '30s Punchy';
  const typed = typeof record.topic === 'string' ? record.topic.trim() : '';
  const fallback = preset === 'custom' ? '' : presetTopic(preset);
  return {
    topic: typed || fallback,
    preset,
    hookStyle,
    targetLength,
  };
}

export function presetTopic(preset: ViralPresetId): string {
  return VIRAL_PRESETS.find((item) => item.id === preset)?.topic ?? '';
}

export function parseModelJson<T>(raw: string): T {
  const stripped = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  return JSON.parse(stripped) as T;
}

export function asStringList(value: unknown, max: number): string[] {
  if (Array.isArray(value)) {
    return value
      .map((entry) => (typeof entry === 'string' ? entry.trim() : ''))
      .filter(Boolean)
      .slice(0, max);
  }
  if (typeof value === 'string') {
    return value
      .split(/\n|\|/)
      .map((entry) => entry.replace(/^\s*\d+[\).\-\s]+/, '').trim())
      .filter(Boolean)
      .slice(0, max);
  }
  return [];
}

export function clampWords(text: string, max: number): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  const parts = cleaned.split(' ');
  if (parts.length <= max) return cleaned;
  return parts.slice(0, max).join(' ');
}

export function normalizeHashtags(value: unknown, fallback: string[]): string[] {
  const list = asStringList(value, 8);
  const source = list.length ? list : fallback;
  const tags: string[] = [];
  for (const tag of source) {
    const clean = tag.replace(/\s+/g, '');
    if (!clean) continue;
    const hashed = clean.startsWith('#') ? clean : `#${clean}`;
    if (!tags.some((existing) => existing.toLowerCase() === hashed.toLowerCase())) {
      tags.push(hashed);
    }
    if (tags.length >= 8) break;
  }
  return tags;
}

export function parseHashtagInput(value: string): string[] {
  return normalizeHashtags(value.split(/[\s,]+/), []);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function clipText(value: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= max) return trimmed;
  return trimmed.slice(0, max).trim();
}

function clampScore(value: unknown, fallback: number): number {
  const score = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(score)) return fallback;
  return Math.max(84, Math.min(98, Math.round(score)));
}

function defaultTags(preset: ViralPresetId, topic: string): string[] {
  if (preset === 'baysight') {
    return ['#warehousetok', '#3dwarehouse', '#operations', '#supplychain', '#baysight'];
  }
  if (preset === 'sunday-stem') {
    return ['#sundayandstem', '#fragrance', '#scenttok', '#ritual', '#slowmorning'];
  }
  const words = topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((word) => word.length > 2)
    .slice(0, 3)
    .map((word) => `#${word}`);
  return words.length ? [...words, '#fyp', '#storytime'] : ['#fyp', '#storytime'];
}

export function deterministicAltHooks(hook: string, topic: string): string[] {
  const subject = clampWords(topic || hook, 8);
  return [
    clampWords(`Nobody shows the real version of ${subject}`, 15),
    clampWords(`Here is the result after fixing ${subject}`, 15),
    clampWords(`POV: ${subject} finally clicks in one take`, 15),
  ];
}

export function takeAltHooks(value: unknown, hook: string, topic: string): string[] {
  const incoming = asStringList(value, 6);
  if (incoming.length >= 3) return incoming.slice(0, 3);
  const merged: string[] = [];
  for (const line of [...incoming, ...deterministicAltHooks(hook, topic)]) {
    if (merged.length >= 3) break;
    if (!line.trim()) continue;
    if (merged.some((existing) => existing.toLowerCase() === line.toLowerCase())) continue;
    merged.push(line.trim());
  }
  while (merged.length < 3) {
    merged.push(clampWords(`Another angle on ${topic || hook} ${merged.length + 1}`, 15));
  }
  return merged.slice(0, 3);
}

export function takeBroll(
  value: unknown,
  topic: string,
  firstFrame: string
): string[] {
  const incoming = asStringList(value, 3);
  if (incoming.length >= 2) return incoming.slice(0, 3);
  const pads = [
    firstFrame,
    `Close-up, hands in frame, demonstrating ${topic}. Natural light, no logo wall.`,
    `Creator to camera for one sentence, then a hard cut to the proof of ${topic}.`,
  ];
  const merged = [...incoming];
  for (const line of pads) {
    if (merged.length >= 3) break;
    if (!merged.some((existing) => existing.toLowerCase() === line.toLowerCase())) {
      merged.push(line);
    }
  }
  return merged.slice(0, 3);
}

function firstSpokenLine(script: string): string {
  const line = script
    .split('\n')
    .map((entry) => entry.replace(/^\[CUT\]\s*/i, '').trim())
    .find(Boolean);
  return clampWords(line || '', 15);
}

function extractSpokenHook(script: string, title: string): string {
  const quoted = script.match(/"([^"]{8,160})"/);
  if (quoted?.[1]) return clampWords(quoted[1], 15);
  const labeled = script.match(/HOOK\]\s*([^[\n]+)/i);
  if (labeled?.[1]) {
    const spoken = labeled[1].replace(/^[\s"'“”]+|[\s"'“”]+$/g, '').trim();
    if (spoken) return clampWords(spoken, 15);
  }
  return firstSpokenLine(script) || clampWords(title, 15);
}

export function productionStageOf(item: PipelineItem): ViralProductionStage {
  const stage = item.metadata?.production_stage;
  if (isProductionStage(stage)) return stage;
  return 'Queued';
}

export function readViral(item: PipelineItem): ViralView {
  const meta = item.metadata ?? {};
  const preset = isPreset(meta.preset) ? meta.preset : 'custom';
  const topic = text(meta.topic) || item.niche || 'Untitled topic';
  const title = item.title || topic;
  const script = text(meta.script) || item.description || title;
  const hook = text(meta.hook) || extractSpokenHook(script, title);
  const onScreen = text(meta.on_screen_text) || clampWords(title, 10);
  const firstFrame =
    text(meta.visual_first_frame) ||
    `Opening shot for ${topic}, with the hook text already on screen.`;
  const hashtags = normalizeHashtags(
    Array.isArray(meta.hashtags) && meta.hashtags.length ? meta.hashtags : item.seo_tags,
    defaultTags(preset, topic)
  );
  return {
    topic,
    title,
    hook,
    alt_hooks: takeAltHooks(meta.alt_hooks, hook, topic),
    on_screen_text: onScreen,
    visual_first_frame: firstFrame,
    script,
    broll_prompts: takeBroll(meta.broll_prompts, topic, firstFrame),
    caption: text(meta.caption) || title,
    hashtags,
    hook_style: text(meta.hook_style) || 'Mix All',
    target_length: text(meta.target_length) || '30s Punchy',
    preset,
    production_stage: productionStageOf(item),
    hookScore: typeof meta.hookScore === 'number' ? meta.hookScore : 90,
    estViews: text(meta.estViews) || '40K – 120K',
    affiliateOffer: text(meta.affiliateOffer) || offerForPreset(preset),
  };
}

export function draftFromItem(item: PipelineItem): ViralDraft {
  const view = readViral(item);
  return {
    title: view.title,
    topic: view.topic,
    hook: view.hook,
    alt_hooks: [...view.alt_hooks],
    on_screen_text: view.on_screen_text,
    visual_first_frame: view.visual_first_frame,
    script: view.script,
    broll_prompts: [...view.broll_prompts],
    caption: view.caption,
    hashtags: view.hashtags.join(' '),
  };
}

export function itemWithDraft(item: PipelineItem, draft: ViralDraft): PipelineItem {
  const current = readViral(item);
  const topic = draft.topic.trim() || current.topic;
  const title = draft.title.trim() || item.title;
  const hook = draft.hook.trim() || current.hook;
  const altHooks = draft.alt_hooks.map((line) => line.trim()).filter(Boolean);
  const onScreen = draft.on_screen_text.trim() || current.on_screen_text;
  const firstFrame = draft.visual_first_frame.trim() || current.visual_first_frame;
  const script = draft.script.trim() || current.script;
  const broll = draft.broll_prompts.map((line) => line.trim()).filter(Boolean).slice(0, 3);
  const caption = draft.caption.trim() || current.caption;
  const hashtags = parseHashtagInput(draft.hashtags);
  const tags = hashtags.length ? hashtags : current.hashtags;
  return {
    ...item,
    niche: topic,
    title,
    description: script,
    seo_tags: tags,
    metadata: {
      ...item.metadata,
      topic,
      hook,
      alt_hooks: altHooks.length ? altHooks : current.alt_hooks,
      on_screen_text: onScreen,
      visual_first_frame: firstFrame,
      script,
      broll_prompts: broll.length ? broll : current.broll_prompts,
      caption,
      hashtags: tags,
    },
  };
}

export function mergeViralPatch(item: PipelineItem, patch: ViralItemPatch): PipelineItem {
  return {
    ...item,
    niche: patch.niche ?? item.niche,
    title: patch.title ?? item.title,
    description: patch.description ?? item.description,
    seo_tags: patch.seo_tags ?? item.seo_tags,
    image_url: patch.image_url ?? item.image_url,
    status: patch.status ?? item.status,
    metadata: patch.metadata ? { ...item.metadata, ...patch.metadata } : item.metadata,
  };
}

export function sortViralItems(items: PipelineItem[]): PipelineItem[] {
  return [...items].sort((a, b) => {
    const byTime = b.created_at.localeCompare(a.created_at);
    if (byTime !== 0) return byTime;
    return a.id.localeCompare(b.id);
  });
}

export function materializeViralClip(
  raw: ModelClip,
  request: ViralGenerateRequest,
  index: number,
  id: string,
  createdAt?: string
): PipelineItem {
  const topic = clipText(raw.topic || request.topic || 'Custom video', 80);
  const title = clipText(raw.title || `${topic} — cut ${index + 1}`, 140);
  const hook = clampWords(raw.hook || title, 15);
  const onScreen = clampWords(raw.on_screen_text || title, 10);
  const firstFrame = clipText(
    raw.visual_first_frame || `Hard opening frame that pattern-interrupts ${topic}.`,
    400
  );
  const script = clipText(
    raw.script ||
      `${hook}\n[CUT] ${firstFrame}\n[CUT] Show the proof of ${topic}.\n[CUT] Land the CTA and stop talking.`,
    4000
  );
  const caption = clipText(raw.caption || title, 500);
  const hashtags = normalizeHashtags(
    raw.hashtags ?? raw.seo_tags,
    defaultTags(request.preset, topic)
  );
  const score = clampScore(raw.hookScore, 88 + ((index * 3) % 9));
  const metadata: PipelineItemMetadata = {
    topic,
    hook,
    alt_hooks: takeAltHooks(raw.alt_hooks, hook, topic),
    on_screen_text: onScreen,
    visual_first_frame: firstFrame,
    script,
    broll_prompts: takeBroll(raw.broll_prompts, topic, firstFrame),
    caption,
    hashtags,
    hook_style: request.hookStyle,
    target_length: request.targetLength,
    preset: request.preset,
    production_stage: null,
    hookScore: score,
    platform: 'TikTok / Reels / Shorts',
    estViews: text(raw.estViews) || '40K – 120K',
    affiliateOffer: text(raw.affiliateOffer) || offerForPreset(request.preset),
    durationSec: durationForLength(request.targetLength),
  };
  return {
    id,
    room_id: ROOM_IDS['viral-clips'],
    niche: topic,
    title,
    description: script,
    seo_tags: hashtags,
    image_url: createViralClipSvg(hook || title, score, '#ffb000'),
    external_id: null,
    status: 'needs_approval',
    metadata,
    created_at: createdAt || new Date().toISOString(),
  };
}

export function clipsFromModelPayload(payload: unknown): ModelClip[] {
  const record =
    payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const list = record.clips ?? record.videos ?? record.items;
  if (Array.isArray(list)) return list.filter((entry) => entry && typeof entry === 'object');
  if (text(record.hook) || text(record.script) || text(record.title)) {
    return [record as ModelClip];
  }
  return [];
}

function scriptFor(
  hook: string,
  frame: string,
  topic: string,
  length: ViralTargetLength
): string {
  if (length.startsWith('15')) {
    return `${hook}\n[CUT] ${frame}\n[CUT] One proof beat about ${topic}.\n[CUT] On-screen CTA. Stop talking.`;
  }
  if (length.startsWith('60')) {
    return `${hook}\n[CUT] ${frame}\n[CUT] Set the scene around ${topic} in one sentence.\n[CUT] The mistake everyone makes.\n[CUT] The turn: what actually works.\n[CUT] Proof, specific and visual.\n[CUT] Payoff line.\n[CUT] CTA and end card.`;
  }
  return `${hook}\n[CUT] ${frame}\n[CUT] Name the problem with ${topic} in one line.\n[CUT] Show the fix while you say it.\n[CUT] Land the result.\n[CUT] CTA.`;
}

function styleHooks(style: ViralHookStyle, topic: string): [string, string] {
  const subject = clampWords(topic, 8);
  const table: Record<ViralHookStyle, [string, string]> = {
    'Mix All': [
      `Nobody is showing the real version of ${subject}`,
      `Watch this before you try ${subject} again`,
    ],
    Contrarian: [
      `Stop doing ${subject} the way you were taught`,
      `Unpopular take: ${subject} has been backwards`,
    ],
    'Curiosity Gap': [
      `The last step of ${subject} is the part they hide`,
      `I tried ${subject} and the ending surprised me`,
    ],
    'Outcome / Proof First': [
      `This is the result after I fixed ${subject}`,
      `Here is proof that ${subject} actually works`,
    ],
    'Specific Number': [
      `3 mistakes hiding inside ${subject} right now`,
      `I tested ${subject} for 7 days straight`,
    ],
    'POV / Relatable': [
      `POV: you finally understand ${subject} in one take`,
      `POV: ${subject} clicks before the video ends`,
    ],
  };
  return [clampWords(table[style][0], 15), clampWords(table[style][1], 15)];
}

export function buildDemoViralBatch(request: ViralGenerateRequest): PipelineItem[] {
  const topic = request.topic.trim() || presetTopic(request.preset) || 'custom video idea';
  const [firstHook, secondHook] = styleHooks(request.hookStyle, topic);
  const stamp = Date.now();
  const frames = [
    `Hard cut in on ${topic}, hook text already on screen, no intro logo.`,
    `Over-the-shoulder first frame of the proof for ${topic}, then a snap zoom.`,
  ];
  const specs: ModelClip[] = [0, 1].map((index) => {
    const hook = index === 0 ? firstHook : secondHook;
    const frame = frames[index];
    return {
      topic,
      title: index === 0 ? `${topic}: the cut people finish` : `${topic}: what to film first`,
      hook,
      alt_hooks: deterministicAltHooks(hook, topic),
      on_screen_text: clampWords(index === 0 ? topic : `Watch the ${topic} proof`, 10),
      visual_first_frame: frame,
      script: scriptFor(hook, frame, topic, request.targetLength),
      broll_prompts: [
        `Wide shot establishing ${topic} in the real location, 2 seconds.`,
        `Detail shot of the proof, hands in frame, no talking-head overlap.`,
        `End card with the hook text locked for the last second.`,
      ],
      caption:
        index === 0
          ? `The short version of ${topic}. Save this and film the first frame exactly.`
          : `A second angle on ${topic}, built for the ${request.targetLength.toLowerCase()} cut.`,
      hookScore: 92 - index * 3,
      estViews: index === 0 ? '50K – 140K' : '30K – 90K',
    };
  });
  return specs.map((spec, index) =>
    materializeViralClip(
      spec,
      { ...request, topic },
      index,
      `demo-viral-${stamp}-${index + 1}`,
      new Date(stamp + (specs.length - index) * 10).toISOString()
    )
  );
}

export function buildCustomScoredClip(hookHeadline: string, score: number): PipelineItem {
  const hook = hookHeadline.trim();
  const request: ViralGenerateRequest = {
    topic: clampWords(hook, 12) || 'Custom hook',
    preset: 'custom',
    hookStyle: 'Mix All',
    targetLength: '30s Punchy',
  };
  return materializeViralClip(
    {
      topic: 'Custom Hook Lab',
      title: hook,
      hook,
      alt_hooks: deterministicAltHooks(hook, hook),
      on_screen_text: clampWords(hook, 10),
      visual_first_frame: 'Creator already mid-sentence, hook text burned in, no cold open.',
      script: scriptFor(
        hook,
        'Creator already mid-sentence, hook text burned in, no cold open.',
        hook,
        '30s Punchy'
      ),
      caption: hook,
      hookScore: score,
      estViews: '50K – 150K',
    },
    request,
    0,
    `custom-viral-${crypto.randomUUID()}`,
    new Date().toISOString()
  );
}

export function freshAltHooks(hook: string, topic: string, style: string): string[] {
  const resolved = isHookStyle(style) ? style : 'Mix All';
  const [primary, secondary] = styleHooks(resolved, topic || hook);
  return takeAltHooks([primary, secondary], hook, topic || hook);
}

export function buildGenerateSystemPrompt(): string {
  return `You write viral short-form video packages for TikTok, Reels, and Shorts.
The creator chooses the niche. Do not default to warehouses, BaySight, logistics, or Sunday & Stem unless the preset context or the topic says so.
Return a JSON object with this exact shape:
{"clips":[{"topic":"","title":"","hook":"","alt_hooks":["","",""],"on_screen_text":"","visual_first_frame":"","script":"","broll_prompts":["",""],"caption":"","hashtags":["#tag"],"hookScore":92,"estViews":"40K - 120K"}]}
Rules for every clip:
- topic: short niche label for the idea
- title: working video title
- hook: spoken 0-3 second opener, 8 to 15 words, no hashtags
- alt_hooks: exactly 3 different spoken hooks for A/B tests, each 8 to 15 words
- on_screen_text: opening text overlay, 6 to 10 words
- visual_first_frame: the exact opening shot / pattern interrupt a filmmaker can set up
- script: full spoken script with [CUT] visual pacing cues matched to the target length
- broll_prompts: 2 or 3 concrete filming or AI-video shot prompts
- caption: post caption, no hashtag dump
- hashtags: 5 to 7 tags
- hookScore: integer from 84 to 98
- estViews: a range string
Generate exactly 2 clips. Same idea, different angles.`;
}

export function buildGenerateUserPrompt(request: ViralGenerateRequest): string {
  const words =
    request.targetLength.startsWith('15')
      ? '35-55 spoken words and 3-4 [CUT] cues'
      : request.targetLength.startsWith('60')
        ? '140-180 spoken words and 8-12 [CUT] cues'
        : '70-100 spoken words and 5-7 [CUT] cues';
  return `Preset: ${presetLabel(request.preset)}
Preset context: ${presetBrief(request.preset)}
Video idea / topic: ${request.topic}
Hook style: ${request.hookStyle}
Target length / format: ${request.targetLength}
Script length: ${words}
Hook style notes:
- Mix All: vary the two clips and their alt hooks across contrarian, curiosity, proof, number, and POV
- Contrarian: attack a common belief in the first line
- Curiosity Gap: open a loop the visuals close
- Outcome / Proof First: lead with the result
- Specific Number: put a concrete number in the first line
- POV / Relatable: start from a first-person moment, POV welcome
Only mention BaySight or a 3D WMS when the preset is BaySight or the topic asks for it.
Only mention Sunday & Stem when the preset is Sunday & Stem or the topic asks for it.`;
}

export function buildHooksSystemPrompt(): string {
  return `You write alternate spoken hooks for an existing short-form video.
Return JSON {"alt_hooks":["","",""]}.
Exactly 3 hooks. Each is 8 to 15 words, spoken out loud, different from the current hook and from each other.
Do not rewrite the script. Do not return the script. Do not change the topic.`;
}

export function buildHooksUserPrompt(input: {
  topic: string;
  title: string;
  hook: string;
  script: string;
  hookStyle: string;
  preset: string;
}): string {
  const preset = isPreset(input.preset) ? input.preset : 'custom';
  return `Hook style: ${input.hookStyle}
Preset context: ${presetBrief(preset)}
Topic: ${input.topic}
Title: ${input.title}
Current hook (do not repeat it): ${input.hook}
Script for context only, do not rewrite it:
${input.script}`;
}

export function buildProductionSheet(item: PipelineItem): string {
  const view = readViral(item);
  const broll = view.broll_prompts.map((line, index) => `${index + 1}. ${line}`).join('\n');
  const alts = view.alt_hooks.map((line, index) => `${index + 1}. ${line}`).join('\n');
  return [
    'VIRAL PRODUCTION SHEET',
    `Title: ${view.title}`,
    `Topic: ${view.topic}`,
    `Format: ${view.target_length}`,
    `Hook style: ${view.hook_style}`,
    `Stage: ${view.production_stage}`,
    '',
    'HOOK',
    view.hook,
    '',
    'ALTERNATE HOOKS',
    alts,
    '',
    'ON-SCREEN TEXT',
    view.on_screen_text,
    '',
    'VISUAL FIRST FRAME',
    view.visual_first_frame,
    '',
    'SCRIPT',
    view.script,
    '',
    'B-ROLL PROMPTS',
    broll,
    '',
    'CAPTION',
    view.caption,
    '',
    'HASHTAGS',
    view.hashtags.join(' '),
    '',
  ].join('\n');
}

export function productionSheetFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[<>:"/\\|?*]+/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${slug || 'viral-video'}-production-sheet.txt`;
}

export function toViralInsertRow(item: PipelineItem, createdAt?: string) {
  return {
    id: isUuid(item.id) ? item.id : crypto.randomUUID(),
    room_id: ROOM_IDS['viral-clips'],
    niche: item.niche,
    title: item.title,
    description: item.description,
    seo_tags: item.seo_tags,
    image_url: item.image_url || '',
    external_id: null,
    status: item.status,
    metadata: item.metadata ?? {},
    created_at: createdAt || item.created_at,
  };
}
