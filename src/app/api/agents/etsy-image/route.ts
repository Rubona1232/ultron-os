import { NextRequest, NextResponse } from 'next/server';
import {
  artworkFamily,
  artworkSize,
  buildMerchArtPrompt,
  readMerchArtSettings,
  type ImageQuality,
} from '@/lib/etsy-art';
import { generateMerchImage } from '@/lib/etsy-image';
import { getSundayStemProduct, SUNDAY_STEM_CATALOG } from '@/lib/sunday-stem';
import { getAdminSupabase, isServerLiveMode } from '@/lib/supabase';
import { ROOM_IDS, type PipelineItem, type PipelineItemMetadata } from '@/types/ultron';

export const maxDuration = 180;

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const itemId = typeof body.itemId === 'string' ? body.itemId.trim() : '';
    if (!itemId) {
      return NextResponse.json({ ok: false, error: 'Missing artwork id.' }, { status: 400 });
    }
    if (!isServerLiveMode()) {
      return NextResponse.json(
        { ok: false, error: 'Image generation runs in LIVE mode. Add OPENAI_API_KEY to .env.local.' },
        { status: 400 }
      );
    }

    const supabase = getAdminSupabase();
    if (!supabase) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Supabase admin client is unavailable. Set SUPABASE_SERVICE_ROLE_KEY so artwork updates are not blocked by RLS.',
        },
        { status: 500 }
      );
    }

    const existing = await supabase.from('pipeline_items').select('*').eq('id', itemId).maybeSingle();
    const snapshot =
      body.item && typeof body.item === 'object' ? (body.item as PipelineItem) : null;
    const source = (existing.data as PipelineItem | null) || snapshot;
    if (!source) {
      return NextResponse.json({ ok: false, error: 'That artwork is no longer in the bay.' }, { status: 404 });
    }

    const metadata = (source.metadata || {}) as PipelineItemMetadata;
    const product =
      getSundayStemProduct(metadata.productId || '') ??
      SUNDAY_STEM_CATALOG.find((entry) => entry.name === metadata.blueprint) ??
      SUNDAY_STEM_CATALOG[0];
    const qualityOverride = body.quality === 'high' ? 'high' : undefined;
    const settings = readMerchArtSettings(
      {
        ...body,
        ...(qualityOverride ? { quality: qualityOverride } : {}),
      },
      product
    );
    const reusePrompt = body.reusePrompt === true && typeof metadata.imagePrompt === 'string';
    const imagePrompt = reusePrompt
      ? metadata.imagePrompt!.trim()
      : buildMerchArtPrompt({
          productName: product.name,
          family: artworkFamily(product),
          styleId: settings.styleId,
          artDirection: settings.artDirection || metadata.artDirection,
          slogan: metadata.slogan,
          niche: metadata.conceptNote || source.niche,
        });
    const size = artworkSize(settings.family);
    const quality: ImageQuality = qualityOverride || settings.quality;

    const image = await generateMerchImage({
      prompt: imagePrompt,
      modelChoice: settings.model,
      size,
      quality,
      background: settings.background,
    });

    const nextMetadata: PipelineItemMetadata = {
      ...metadata,
      imagePrompt,
      imageModel: image.model,
      imageQuality: quality,
      imageBackground: settings.background,
      imageSize: size,
      artStyle: settings.styleId,
      ...(settings.artDirection ? { artDirection: settings.artDirection } : {}),
    };
    const updated: PipelineItem = {
      ...source,
      title: source.title,
      description: source.description,
      seo_tags: source.seo_tags,
      image_url: image.dataUrl,
      metadata: nextMetadata,
    };

    if (existing.data) {
      const saved = await supabase
        .from('pipeline_items')
        .update({ image_url: image.dataUrl, metadata: nextMetadata })
        .eq('id', itemId)
        .select('*')
        .maybeSingle();
      if (saved.error) {
        console.error('[Etsy image] save failed', saved.error.message);
      } else if (saved.data) {
        updated.id = saved.data.id;
        updated.title = saved.data.title;
        updated.description = saved.data.description;
        updated.seo_tags = saved.data.seo_tags;
      }
    }

    const { data: logs } = await supabase
      .from('activity_logs')
      .insert([
        {
          id: crypto.randomUUID(),
          room_id: ROOM_IDS['etsy-commerce'],
          agent_name: 'DESIGN-FORGE',
          level: 'success',
          message:
            quality === 'high'
              ? `Upgraded "${source.title}" to high-quality ${image.model} artwork. Listing copy was left unchanged.`
              : `Regenerated the image for "${source.title}" with ${image.model} at ${quality}. Listing copy was left unchanged.`,
        },
      ])
      .select();

    return NextResponse.json({
      mode: 'LIVE',
      ok: true,
      item: updated,
      logs: logs || [],
    });
  } catch (error) {
    const message = errorMessage(error, 'OpenAI image generation failed.');
    console.error('[Etsy image]', message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
