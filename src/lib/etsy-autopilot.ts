import { NEGATIVE_GUARDRAIL } from '@/lib/etsy-art';
import { formatErrorMessage } from '@/lib/errors';
import { generateMerchImage } from '@/lib/etsy-image';
import { getOpenAIClient, getOpenAIScoutModel } from '@/lib/openai';
import {
  buildPrintifyImageUpload,
  formatPrintifyError,
  getPrintifyApiToken,
  getPrintifyShopId,
  isPrintifyResourceId,
  listPrintifyShops,
  printifyDraftUrl,
  printifyJson,
  resolvePrintifyDraftSetup,
  retailPriceCents,
} from '@/lib/printify';
import { SUNDAY_STEM_BRAND } from '@/lib/sunday-stem';
import { getAdminSupabase } from '@/lib/supabase';
import { ROOM_IDS } from '@/types/ultron';

export interface EtsyHeroConcept {
  concept_title: string;
  short_quote: string;
  art_prompt: string;
  etsy_description: string;
  etsy_tags: string[];
}

export interface EtsyDraftResult {
  label: string;
  productType: string;
  ok: boolean;
  printifyId?: string;
  printifyUrl?: string;
  error?: string;
}

export interface EtsyDailyDropResult {
  ok: boolean;
  concept?: EtsyHeroConcept;
  winner?: 'A' | 'B';
  reason?: string;
  imageId?: string;
  drafts: EtsyDraftResult[];
  error?: string;
  logs: { id: string; level: string; message: string }[];
}

const PACK: { label: string; productType: string; fallbackType?: string; price: number }[] = [
  { label: '9oz Soy Candle', productType: '9oz Soy Candle (Candlebuilders)', price: 44 },
  {
    label: 'Heavyweight Crewneck Sweatshirt',
    productType: 'Heavyweight Crewneck Sweatshirt (Lane Seven LS14004)',
    price: 72,
  },
  {
    label: 'Heavyweight Unisex T-Shirt',
    productType: 'Heavyweight Unisex T-Shirt (Comfort Colors 1717)',
    price: 42,
  },
  {
    label: '16oz Iced Coffee Glass',
    productType: '16oz Iced Coffee Glass (Printed Mint)',
    fallbackType: 'Ceramic Mug',
    price: 44,
  },
  { label: 'Heavy Canvas Tote Bag', productType: 'Heavy Canvas Tote Bag', price: 38 },
];

function extractJson(raw: string): string {
  const stripped = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start === -1 || end <= start) return '{}';
  return stripped.slice(start, end + 1);
}

function words(value: string, max: number): string {
  return value
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .slice(0, max)
    .join(' ');
}

function asConcept(value: unknown): EtsyHeroConcept | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const title = typeof record.concept_title === 'string' ? record.concept_title.trim() : '';
  const quote = typeof record.short_quote === 'string' ? words(record.short_quote, 5) : '';
  const prompt = typeof record.art_prompt === 'string' ? record.art_prompt.trim() : '';
  const description = typeof record.etsy_description === 'string' ? record.etsy_description.trim() : '';
  const tags = Array.isArray(record.etsy_tags)
    ? record.etsy_tags
        .filter((tag): tag is string => typeof tag === 'string' && tag.trim().length > 0)
        .map((tag) => tag.trim())
        .slice(0, 13)
    : [];
  if (!title || !quote || !prompt || !description) return null;
  return {
    concept_title: title,
    short_quote: quote,
    art_prompt: prompt,
    etsy_description: description,
    etsy_tags: tags,
  };
}

async function existingConceptText(): Promise<string> {
  const supabase = getAdminSupabase();
  if (!supabase) return '';
  const { data } = await supabase
    .from('pipeline_items')
    .select('title, metadata')
    .eq('room_id', ROOM_IDS['etsy-commerce'])
    .limit(80);
  const lines = (data || []).map((row) => {
    const record = row as { title?: string; metadata?: { slogan?: string; concept_title?: string } };
    return [record.title, record.metadata?.slogan, record.metadata?.concept_title].filter(Boolean).join(' — ');
  });
  return lines.filter(Boolean).slice(0, 40).join('\n');
}

async function discoverHeroConcept(excluded: string): Promise<EtsyHeroConcept> {
  const client = getOpenAIClient();
  const excludedBlock = excluded
    ? `\nDo not repeat these titles or concepts already in the shop:\n${excluded}`
    : '';
  const response = await client.responses.create({
    model: getOpenAIScoutModel(),
    tools: [
      {
        type: 'web_search',
        external_web_access: true,
        search_context_size: 'medium',
      },
    ],
    input: `Search the live web for current high-converting Etsy botanical, slow-living, and plant-lover merch trends.
Pick exactly one winning hero concept for the Sunday & Stem brand: quiet luxury, editorial botanical, warm cream and espresso ink, no clutter.
${excludedBlock}

short_quote must be 2 to 5 words, spelled exactly as it should print. No punctuation unless it is part of the phrase.
art_prompt describes one isolated print graphic (not a product mockup) that includes that exact quote.
etsy_tags is an array of exactly 13 Etsy SEO tags.

Return strict JSON only:
{"concept_title":"","short_quote":"","art_prompt":"","etsy_description":"","etsy_tags":["","","","","","","","","","","","",""]}`,
  });
  const parsed = JSON.parse(extractJson(response.output_text || '{}')) as unknown;
  const concept = asConcept(parsed);
  if (!concept) throw new Error('Sunday & Stem research did not return a usable hero concept.');
  return concept;
}

function artworkPrompt(concept: EtsyHeroConcept, variant: 'A' | 'B'): string {
  const layout =
    variant === 'A'
      ? 'Variant A. Center the quote in a refined serif with a large empty field around it and one small botanical motif beneath the words.'
      : 'Variant B. Center the same quote, but place a single botanical stem to the left of the words and keep the right side almost empty. Different arrangement from Variant A.';
  return [
    `Sunday & Stem editorial botanical print. Exact quote, spelled perfectly: "${concept.short_quote}".`,
    concept.art_prompt,
    layout,
    'Palette: Warm Cream #F5F0E7, Espresso #3D302B, Soft Sage #A4AE99, Muted Terracotta #B77965. One or two inks. Crisp edges. Transparent background.',
    NEGATIVE_GUARDRAIL,
  ].join('\n');
}

async function judgeArtwork(
  concept: EtsyHeroConcept,
  variantA: string,
  variantB: string
): Promise<{ winner: 'A' | 'B'; reason: string }> {
  const client = getOpenAIClient();
  const response = await client.responses.create({
    model: getOpenAIScoutModel(),
    input: [
      {
        role: 'user',
        content: [
          {
            type: 'input_text',
            text: `You are judging two transparent print graphics for Sunday & Stem.
The quote that must be spelled exactly is: "${concept.short_quote}".
Score print clarity, centered composition, typography accuracy, and editorial botanical fit.
Choose exactly one winner. Return strict JSON only: {"winner":"A","reason":""}`,
          },
          { type: 'input_text', text: 'Variant A' },
          { type: 'input_image', image_url: variantA, detail: 'auto' },
          { type: 'input_text', text: 'Variant B' },
          { type: 'input_image', image_url: variantB, detail: 'auto' },
        ],
      },
    ],
  });
  const parsed = JSON.parse(extractJson(response.output_text || '{}')) as {
    winner?: string;
    reason?: string;
  };
  const winner = parsed.winner?.trim().toUpperCase() === 'B' ? 'B' : 'A';
  const reason = typeof parsed.reason === 'string' && parsed.reason.trim() ? parsed.reason.trim() : 'Clearer print.';
  return { winner, reason };
}

async function pushOneProduct(input: {
  token: string;
  shopId: string;
  imageId: string;
  concept: EtsyHeroConcept;
  spec: (typeof PACK)[number];
}): Promise<EtsyDraftResult> {
  const title = `${SUNDAY_STEM_BRAND} — ${input.concept.short_quote} ${input.spec.label}`;
  try {
    let setup;
    let productType = input.spec.productType;
    try {
      setup = await resolvePrintifyDraftSetup(
        productType,
        retailPriceCents(productType, input.spec.price)
      );
    } catch (error) {
      if (!input.spec.fallbackType) throw error;
      productType = input.spec.fallbackType;
      console.log(
        `[ETSY-AUTO] ${input.spec.label} blueprint unavailable (${error instanceof Error ? error.message : 'lookup failed'}). Falling back to ${productType}.`
      );
      setup = await resolvePrintifyDraftSetup(productType, retailPriceCents(productType, input.spec.price));
    }

    const created = await printifyJson(input.token, `/shops/${input.shopId}/products.json`, {
      method: 'POST',
      body: {
        title,
        description: input.concept.etsy_description,
        blueprint_id: setup.blueprintId,
        print_provider_id: setup.printProviderId,
        variants: setup.variants,
        print_areas: [
          {
            variant_ids: setup.variants.map((variant) => variant.id),
            placeholders: [
              {
                position: setup.position,
                images: [{ id: input.imageId, x: 0.5, y: 0.5, scale: 1, angle: 0 }],
              },
            ],
          },
        ],
      },
    });
    if (!created.ok) {
      return {
        label: input.spec.label,
        productType,
        ok: false,
        error: created.error || formatPrintifyError(created.body, created.status),
      };
    }
    const id = isPrintifyResourceId((created.body as { id?: unknown } | null)?.id)
      ? String((created.body as { id: string }).id).trim()
      : '';
    if (!id) {
      return {
        label: input.spec.label,
        productType,
        ok: false,
        error: `Printify returned HTTP ${created.status} without a 24-character product id.`,
      };
    }
    return {
      label: input.spec.label,
      productType,
      ok: true,
      printifyId: id,
      printifyUrl: printifyDraftUrl(id),
    };
  } catch (error) {
    return {
      label: input.spec.label,
      productType: input.spec.productType,
      ok: false,
      error: error instanceof Error ? error.message : 'Printify push failed.',
    };
  }
}

export async function runEtsyDailyDrop(): Promise<EtsyDailyDropResult> {
  const logs: EtsyDailyDropResult['logs'] = [];
  const note = (level: string, message: string) => {
    const clean =
      level === 'error' || /<!doctype|<html|cloudflare/i.test(message)
        ? formatErrorMessage(message, 'Printify')
        : message;
    console.log(clean);
    logs.push({ id: crypto.randomUUID(), level, message: clean });
  };

  const supabase = getAdminSupabase();
  if (!supabase) {
    return { ok: false, drafts: [], error: 'Supabase admin client is unavailable.', logs };
  }

  const concept = await discoverHeroConcept(await existingConceptText());
  note('info', `[ETSY-AUTO] Hero concept: ${concept.concept_title} (“${concept.short_quote}”)`);

  const [variantA, variantB] = await Promise.all([
    generateMerchImage({
      prompt: artworkPrompt(concept, 'A'),
      modelChoice: 'flare',
      size: '1024x1024',
      quality: 'medium',
      background: 'transparent',
    }),
    generateMerchImage({
      prompt: artworkPrompt(concept, 'B'),
      modelChoice: 'flare',
      size: '1024x1024',
      quality: 'medium',
      background: 'transparent',
    }),
  ]);

  let winner: 'A' | 'B' = 'A';
  let reason = 'Variant A kept as the default.';
  try {
    const judged = await judgeArtwork(concept, variantA.dataUrl, variantB.dataUrl);
    winner = judged.winner;
    reason = judged.reason;
  } catch (error) {
    reason = `Judge failed (${error instanceof Error ? error.message : 'vision error'}). Kept Variant A.`;
  }
  note('success', `[ETSY-AUTO] Selected Variant ${winner}: ${reason}`);
  const hero = winner === 'B' ? variantB.dataUrl : variantA.dataUrl;

  const token = getPrintifyApiToken();
  if (!token) {
    return { ok: false, concept, winner, reason, drafts: [], error: 'PRINTIFY_API_TOKEN is missing.', logs };
  }
  const shops = await listPrintifyShops(token);
  if (!shops.ok) {
    return { ok: false, concept, winner, reason, drafts: [], error: shops.error || 'Printify shops lookup failed.', logs };
  }
  const shopId = getPrintifyShopId();
  const shop = shops.shops.find((entry) => entry.id === shopId);
  if (!shop) {
    return {
      ok: false,
      concept,
      winner,
      reason,
      drafts: [],
      error: `PRINTIFY_SHOP_ID "${shopId || ''}" does not match a Printify shop.`,
      logs,
    };
  }

  const upload = await printifyJson(token, '/uploads/images.json', {
    method: 'POST',
    body: buildPrintifyImageUpload(hero, `daily-${Date.now().toString(36)}`),
  });
  if (!upload.ok) {
    return {
      ok: false,
      concept,
      winner,
      reason,
      drafts: [],
      error: upload.error || 'Printify image upload failed.',
      logs,
    };
  }
  const imageId = isPrintifyResourceId((upload.body as { id?: unknown } | null)?.id)
    ? String((upload.body as { id: string }).id).trim()
    : '';
  if (!imageId) {
    return {
      ok: false,
      concept,
      winner,
      reason,
      drafts: [],
      error: 'Printify image upload did not return a 24-character image id.',
      logs,
    };
  }

  const drafts: EtsyDraftResult[] = [];
  for (const spec of PACK) {
    const draft = await pushOneProduct({ token, shopId: shop.id, imageId, concept, spec });
    drafts.push(draft);
    if (draft.ok && draft.printifyId) {
      const price = spec.price;
      const inserted = await supabase
        .from('pipeline_items')
        .insert({
          room_id: ROOM_IDS['etsy-commerce'],
          niche: SUNDAY_STEM_BRAND,
          title: `${SUNDAY_STEM_BRAND} — ${concept.short_quote} ${spec.label}`,
          description: concept.etsy_description,
          seo_tags: concept.etsy_tags,
          image_url: hero,
          external_id: draft.printifyId,
          status: 'pushed',
          metadata: {
            price,
            blueprint: draft.productType,
            concept_title: concept.concept_title,
            slogan: concept.short_quote,
            art_variant: winner,
            art_reason: reason,
            printify_shop_id: shop.id,
            printify_shop_title: shop.title,
            printify_product_url: draft.printifyUrl,
            printify_image_id: imageId,
            autopilot: true,
          },
        })
        .select('id')
        .single();
      if (inserted.error && /check constraint|status/i.test(inserted.error.message || '')) {
        const retry = await supabase.from('pipeline_items').insert({
          room_id: ROOM_IDS['etsy-commerce'],
          niche: SUNDAY_STEM_BRAND,
          title: `${SUNDAY_STEM_BRAND} — ${concept.short_quote} ${spec.label}`,
          description: concept.etsy_description,
          seo_tags: concept.etsy_tags,
          image_url: hero,
          external_id: draft.printifyId,
          status: 'published',
          metadata: {
            price,
            blueprint: draft.productType,
            concept_title: concept.concept_title,
            slogan: concept.short_quote,
            autopilot: true,
            stored_status: 'pushed',
            printify_product_url: draft.printifyUrl,
            printify_image_id: imageId,
          },
        });
        if (retry.error) {
          note('error', `[ETSY-AUTO] ${spec.label} draft ${draft.printifyId} was created but not saved: ${retry.error.message}`);
        } else {
          note(
            'warn',
            `[ETSY-AUTO] ${spec.label} saved as published because status "pushed" is not allowed yet. Run the autopilot SQL migration.`
          );
        }
      } else if (inserted.error) {
        note('error', `[ETSY-AUTO] ${spec.label} draft ${draft.printifyId} was created but not saved: ${inserted.error.message}`);
      } else {
        note('success', `[ETSY-AUTO] Pushed ${spec.label} draft ${draft.printifyId}`);
      }
    } else {
      note('error', `[ETSY-AUTO] ${spec.label} failed: ${draft.error || 'Printify rejected the draft.'}`);
    }
  }

  const pushed = drafts.filter((draft) => draft.ok).length;
  await supabase.from('activity_logs').insert(
    logs.map((entry) => ({
      id: entry.id,
      room_id: ROOM_IDS['etsy-commerce'],
      agent_name: 'PRINT-SYNC',
      level: entry.level,
      message: entry.message,
    }))
  );

  return {
    ok: pushed > 0,
    concept,
    winner,
    reason,
    imageId,
    drafts,
    error: pushed === 0 ? 'No Printify drafts were created.' : undefined,
    logs,
  };
}
