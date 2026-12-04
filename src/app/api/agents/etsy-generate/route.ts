import { NextRequest, NextResponse } from 'next/server';
import { buildMerchArtPrompt, readMerchArtSettings } from '@/lib/etsy-art';
import { generateMerchImage } from '@/lib/etsy-image';
import { getOpenAIClient } from '@/lib/openai';
import { getAdminSupabase, isServerLiveMode } from '@/lib/supabase';
import {
  SUNDAY_STEM_BRAND,
  SUNDAY_STEM_CATALOG,
  SUNDAY_STEM_DROP_ONE,
  SUNDAY_STEM_TAGLINE,
  buildSundayStemItem,
  catalogPromptBlock,
  createSundayStemDrop,
  createSundayStemForge,
  getSundayStemProduct,
  type SundayStemConcept,
} from '@/lib/sunday-stem';
import { ROOM_IDS, type PipelineItem } from '@/types/ultron';

export const maxDuration = 300;

const PRODUCT_IDS = SUNDAY_STEM_CATALOG.map((product) => product.id).join(', ');

const COPYWRITING_SYSTEM_PROMPT = `You are the autonomous copywriter for ${SUNDAY_STEM_BRAND} ("${SUNDAY_STEM_TAGLINE}").
Brand: Sunday & Stem — quiet, witty, minimalist boutique aesthetic for women 28–55 (pets, iced coffee/matcha, reading, Pilates/wellness, houseplants, cozy nights in).
Voice: understated, warm, a little wry. Never loud, never industrial, never streetwear, never sci-fi, never bro-y.

Supported product catalog and pricing. Use only these products and these exact retail prices. Do not invent SKUs, blanks, or prices:
${catalogPromptBlock()}

Return a JSON object {"items": [...]} with exactly 2 concepts for the requested product_id.
Each item must include:
- product_id (one of: ${PRODUCT_IDS})
- title (Etsy SEO title, max 90 characters, led by the slogan)
- subtitle (the exact words printed on the product, max 42 characters)
- description (50-80 words, gift-ready, naming the physical product and the everyday ritual)
- seo_tags (array of 6 high-intent lowercase Etsy search tags)
- image_brief (one sentence naming the single small continuous-line or botanical focal illustration)
- price (the catalog retail number, unchanged)
- blueprint (the catalog product name, unchanged)`;

interface CopyItem {
  product_id?: string;
  title?: string;
  subtitle?: string;
  description?: string;
  seo_tags?: string[];
  image_brief?: string;
  price?: number;
  blueprint?: string;
}

function demoLog(agentName: string, level: 'info' | 'success', message: string) {
  return {
    id: `log-etsy-${crypto.randomUUID()}`,
    room_id: ROOM_IDS['etsy-commerce'],
    agent_name: agentName,
    level,
    message,
    created_at: new Date().toISOString(),
  };
}

function conceptFromCopy(
  item: CopyItem,
  fallbackProductId: string
): SundayStemConcept {
  const product =
    getSundayStemProduct(item.product_id) ??
    getSundayStemProduct(fallbackProductId) ??
    SUNDAY_STEM_CATALOG[0];
  const slogan = (item.subtitle || item.title || 'A Small Daily Luxury.').trim();
  return {
    productId: product.id,
    slogan: slogan.slice(0, 42),
    title: (item.title || `${slogan} — ${product.shortLabel}`).trim(),
    description:
      item.description?.trim() ||
      `${product.name} from Sunday & Stem. ${slogan} Printed with one small line illustration and vintage serif type for an everyday ritual.`,
    seoTags: Array.isArray(item.seo_tags)
      ? item.seo_tags.filter((tag): tag is string => typeof tag === 'string')
      : [product.shortLabel.toLowerCase(), 'sunday and stem', 'everyday ritual gift'],
    focal:
      item.image_brief?.trim() ||
      'one small understated continuous-line or botanical illustration',
    motif: product.motif,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const conceptNote =
      typeof body.conceptNote === 'string' && body.conceptNote.trim()
        ? body.conceptNote.trim()
        : typeof body.niche === 'string'
          ? body.niche.trim()
          : '';
    const requestedProduct =
      getSundayStemProduct(
        typeof body.productType === 'string' ? body.productType : ''
      ) ?? SUNDAY_STEM_CATALOG[0];
    const drop = body.drop === true;

    if (!isServerLiveMode()) {
      const items = drop
        ? createSundayStemDrop()
        : createSundayStemForge(requestedProduct.id, conceptNote);
      return NextResponse.json({
        mode: 'DEMO',
        ok: true,
        items,
        logs: drop
          ? [
              demoLog(
                'DESIGN-FORGE',
                'success',
                `Queued Sunday & Stem Drop #1: 5 artworks for approval — Comfort Colors Tee $42, Heavyweight Crewneck $72, Canvas Tote $38, 9oz Soy Candle $44, 16oz Iced Coffee Glass $44.`
              ),
            ]
          : [
              demoLog(
                'TREND-RADAR',
                'info',
                `Held ${SUNDAY_STEM_BRAND} to ${requestedProduct.name} at ${requestedProduct.retail} with a $${requestedProduct.maxCostCeiling.toFixed(2)} cost ceiling.`
              ),
              demoLog(
                'DESIGN-FORGE',
                'success',
                `Forged ${items.length} ${SUNDAY_STEM_BRAND} concepts for ${requestedProduct.shortLabel}.`
              ),
            ],
      });
    }

    const art = readMerchArtSettings(
      body && typeof body === 'object' ? (body as Record<string, unknown>) : {},
      requestedProduct
    );
    const openai = getOpenAIClient();
    const supabase = getAdminSupabase();
    if (!supabase) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Supabase admin client is unavailable. Set SUPABASE_SERVICE_ROLE_KEY so pipeline_items inserts are not blocked by RLS.',
        },
        { status: 500 }
      );
    }

    let concepts: SundayStemConcept[];

    if (drop) {
      concepts = SUNDAY_STEM_DROP_ONE;
    } else {
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        response_format: { type: 'json_object' },
        temperature: 0.7,
        messages: [
          { role: 'system', content: COPYWRITING_SYSTEM_PROMPT },
          {
            role: 'user',
            content: `Brand: ${SUNDAY_STEM_BRAND}. Product: ${requestedProduct.name}. product_id: ${requestedProduct.id}. Retail: ${requestedProduct.retail}. Max cost ceiling: ${requestedProduct.maxCostCeiling.toFixed(2)}. Ritual note: ${conceptNote || 'everyday rituals'}. Write 2 distinct concepts for this exact product. Keep the retail price locked.`,
          },
        ],
      });

      const parsed = JSON.parse(
        completion.choices[0]?.message?.content || '{"items":[]}'
      ) as { items?: CopyItem[] };
      const rawItems = Array.isArray(parsed.items) ? parsed.items.slice(0, 2) : [];
      concepts =
        rawItems.length > 0
          ? rawItems.map((item) => conceptFromCopy(item, requestedProduct.id))
          : createSundayStemForge(requestedProduct.id, conceptNote).map((item) => ({
              productId: item.metadata?.productId || requestedProduct.id,
              slogan: item.metadata?.slogan || requestedProduct.shortLabel,
              title: item.title,
              description: item.description,
              seoTags: item.seo_tags,
              focal: 'one small understated botanical line illustration',
              motif: item.metadata?.motif || requestedProduct.motif,
            }));
    }

    const stamp = Date.now();
    const imageErrors: string[] = [];
    const items: PipelineItem[] = [];
    for (let index = 0; index < concepts.length; index += 1) {
      const concept = concepts[index];
      const product = getSundayStemProduct(concept.productId) ?? requestedProduct;
      const piece = readMerchArtSettings(
        {
          ...(body && typeof body === 'object' ? (body as Record<string, unknown>) : {}),
          transparent: art.transparent,
        },
        product
      );
      const imagePrompt = buildMerchArtPrompt({
        productName: product.name,
        family: piece.family,
        styleId: piece.styleId,
        artDirection: piece.artDirection,
        slogan: concept.slogan,
        focal: concept.focal,
        niche: conceptNote,
      });
      try {
        const image = await generateMerchImage({
          prompt: imagePrompt,
          modelChoice: piece.model,
          size: piece.size,
          quality: piece.quality,
          background: piece.background,
        });
        items.push(
          buildSundayStemItem(concept, {
            id: `${drop ? 'stem-drop1' : 'stem-live'}-${stamp}-${index + 1}`,
            createdAt: new Date(stamp + index).toISOString(),
            conceptNote: drop ? undefined : conceptNote || undefined,
            imagePrompt,
            imageUrl: image.dataUrl,
            imageModel: image.model,
            imageQuality: piece.quality,
            imageBackground: piece.background,
            imageSize: piece.size,
            artStyle: piece.styleId,
            artDirection: piece.artDirection,
          })
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : 'OpenAI image generation failed.';
        imageErrors.push(`${concept.slogan}: ${message}`);
        console.error('[Etsy image]', concept.slogan, message);
      }
    }

    if (items.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: imageErrors.join('\n') || 'OpenAI image generation failed.',
        },
        { status: 500 }
      );
    }

    const imageWarning = imageErrors.length
      ? `Some artworks failed and were not saved.\n${imageErrors.join('\n')}`
      : undefined;
    const rows = items.map(({ id: _id, created_at: _createdAt, ...row }) => row);
    const { data: savedItems, error } = await supabase
      .from('pipeline_items')
      .insert(rows)
      .select();

    if (error) {
      const denied = /permission denied/i.test(error.message || '');
      if (!denied) {
        throw new Error(error.message || 'Failed to save Sunday & Stem items');
      }
      return NextResponse.json({
        mode: 'LIVE',
        ok: true,
        persisted: false,
        items,
        logs: [
          {
            id: crypto.randomUUID(),
            room_id: ROOM_IDS['etsy-commerce'],
            agent_name: 'DESIGN-FORGE',
            level: 'warn',
            message: `Queued ${items.length} Sunday & Stem artworks in the bay. Supabase denied the write to pipeline_items, so this drop is local until anon, authenticated, and service_role are granted insert access.`,
            created_at: new Date().toISOString(),
          },
        ],
      });
    }

    await supabase
      .from('agents')
      .update({
        state: 'awaiting_approval',
        current_task: drop
          ? 'Sunday & Stem Drop #1 (5 items) queued for approval'
          : `${savedItems?.length || items.length} Sunday & Stem artworks queued for approval`,
      })
      .eq('name', 'DESIGN-FORGE');

    const { data: logs } = await supabase
      .from('activity_logs')
      .insert([
        {
          id: crypto.randomUUID(),
          room_id: ROOM_IDS['etsy-commerce'],
          agent_name: 'DESIGN-FORGE',
          level: imageWarning ? 'warn' : 'success',
          message: drop
            ? `Queued Sunday & Stem Drop #1: ${savedItems?.length || items.length} print-ready artworks.`
            : `Forged ${savedItems?.length || items.length} Sunday & Stem concepts for ${requestedProduct.shortLabel} at $${requestedProduct.retail} with ${items[0]?.metadata?.imageModel || 'gpt-image-2.6-flare'} (${art.quality}).`,
        },
      ])
      .select();

    return NextResponse.json({
      mode: 'LIVE',
      ok: true,
      items: savedItems?.length ? savedItems : items,
      logs: logs || [],
      warning: imageWarning,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : error &&
            typeof error === 'object' &&
            'message' in error &&
            typeof error.message === 'string'
          ? error.message
          : 'Failed to generate Etsy items';
    console.error('etsy-generate failed:', message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
